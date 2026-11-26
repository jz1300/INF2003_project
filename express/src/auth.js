// Security (HTA 4.3): password hashing, login tokens, and who-may-do-what.
//
// - Passwords: scrypt with a random salt per user (node:crypto, no extra packages).
// - Tokens: signed JWT (HS256), sent as `Authorization: Bearer <token>`, valid 8 hours.
// - Roles: admin, doctor, nurse, staff (front desk / billing). See POLICY below.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

export const ROLES = ['admin', 'doctor', 'nurse', 'staff'];
export const TOKEN_TTL_SECONDS = 8 * 60 * 60;

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/** Stored as  scrypt$N$r$p$<salt base64>$<hash base64>  in app_users.password_hash */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const { N, r, p, keylen } = SCRYPT;
  const hash = await scrypt(password, salt, keylen, { N, r, p });
  return ['scrypt', N, r, p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(actual, expected);
}

// Checked when the username does not exist, so a wrong username takes as long
// as a wrong password (no timing hint about which accounts exist).
let dummyHash;
export async function dummyPasswordHash() {
  dummyHash ??= await hashPassword(crypto.randomBytes(16).toString('hex'));
  return dummyHash;
}

// ---------------------------------------------------------------------------
// Tokens (JWT, HS256)
// ---------------------------------------------------------------------------
let secret;
function tokenSecret() {
  if (secret) return secret;
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) {
    secret = process.env.AUTH_SECRET;
  } else {
    // Still secure, but everyone is logged out whenever the API restarts.
    secret = crypto.randomBytes(48).toString('base64');
    console.warn('AUTH_SECRET is missing or shorter than 32 characters; using a random one for this run.');
  }
  return secret;
}

const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', tokenSecret()).update(data).digest('base64url');

/** What the frontend gets back about the logged-in user (never the password hash). */
export function publicUser(user) {
  return {
    user_id: Number(user.user_id ?? user.sub),
    username: user.username,
    role: user.role,
    doctor_id: user.doctor_id ?? null,
    nurse_id: user.nurse_id ?? null,
  };
}

export function signToken(user, now = Math.floor(Date.now() / 1000)) {
  const { user_id, ...rest } = publicUser(user);
  const payload = { sub: String(user_id), ...rest, iat: now, exp: now + TOKEN_TTL_SECONDS };
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
  return { token: `${data}.${sign(data)}`, expires_at: new Date(payload.exp * 1000).toISOString() };
}

/** Returns the user in the token, or null if it is forged, malformed or expired. */
export function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = Buffer.from(sign(`${header}.${payload}`));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    if (JSON.parse(Buffer.from(header, 'base64url')).alg !== 'HS256') return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    if (!Number.isInteger(claims.exp) || claims.exp <= Date.now() / 1000) return null;
    if (!ROLES.includes(claims.role)) return null;
    return publicUser(claims);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/** Basic hardening headers on every API response. */
export function securityHeaders(_req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store', // patient data must not sit in browser/proxy caches
  });
  next();
}

/** 401 unless the request carries a valid token; sets req.user. */
export function requireLogin(req, res, next) {
  const match = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '');
  const user = match ? verifyToken(match[1]) : null;
  if (!user) {
    res.set('WWW-Authenticate', 'Bearer');
    return res.status(401).json({ error: 'Please log in' });
  }
  req.user = user;
  next();
}

/**
 * Who may change what, by the first part of the path after /api.
 * - Reading (GET) is open to every logged-in role, except areas listed in READ.
 * - DELETE is admin-only everywhere.
 * - Anything not listed in WRITE is admin-only (deny by default).
 */
const ALL = ROLES;
const BILLING = ['admin', 'staff'];
export const POLICY = {
  READ: {
    notes: ['admin', 'doctor', 'nurse'],    // clinical notes are not for front desk / billing
    reports: ['admin', 'doctor', 'staff'],  // HTA 4.2 complex queries (they include patients' balances)
  },
  WRITE: {
    patients: ALL,
    triage: ['admin', 'nurse'],
    notes: ['admin', 'doctor', 'nurse'],
    admissions: ['admin', 'doctor', 'nurse'],
    appointments: ['admin', 'doctor', 'staff'],
    operations: ['admin', 'doctor'],
    prescriptions: ['admin', 'doctor'],
    invoices: BILLING,
    billing: BILLING,
    invoiceoperations: BILLING,
    invoiceprescriptions: BILLING,
    invoicebeds: BILLING,
    invoiceappointment: BILLING,
    views: BILLING,                          // refreshing the report views
    // wards, beds, doctors, nurses, doctorwards, patientnurses: admin only (default)
  },
};

export function allowedRoles(method, area) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return POLICY.READ[area] ?? ALL;
  if (method === 'DELETE') return ['admin'];
  return POLICY.WRITE[area] ?? ['admin'];
}

/** 403 unless req.user's role may use this method on this area. Mount after requireLogin. */
export function authorize(req, res, next) {
  const area = req.path.split('/')[1] ?? '';
  if (allowedRoles(req.method, area).includes(req.user?.role)) return next();
  const action = req.method === 'GET' ? 'view' : req.method === 'DELETE' ? 'delete' : 'change';
  res.status(403).json({ error: `Your role (${req.user?.role}) cannot ${action} ${area}` });
}
