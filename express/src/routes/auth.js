// Login (HTA 4.3)
//   POST /api/auth/login   { username, password } -> { token, expires_at, user }
//   GET  /api/auth/me      the logged-in user (needs the token)
// Logging out = the frontend forgets the token (tokens expire after 8 hours).
import { Router } from 'express';
import { pool } from '../db.js';
import { dummyPasswordHash, publicUser, requireLogin, signToken, verifyPassword } from '../auth.js';

export const router = Router();

// Brute-force protection: 5 wrong passwords for one username from one address
// locks that pair out for 15 minutes. (In memory: resets when the API restarts.)
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const failures = new Map(); // "ip|username" -> { count, first }

function lockedFor(key, now) {
  const entry = failures.get(key);
  if (!entry) return 0;
  if (now - entry.first > LOCK_MS) {
    failures.delete(key);
    return 0;
  }
  return entry.count >= MAX_FAILURES ? LOCK_MS - (now - entry.first) : 0;
}

function recordFailure(key, now) {
  const entry = failures.get(key);
  if (!entry || now - entry.first > LOCK_MS) failures.set(key, { count: 1, first: now });
  else entry.count += 1;
}

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string'
        || !username.trim() || !password || username.length > 50 || password.length > 200) {
      return res.status(400).json({ error: 'username and password are required' });
    }
    const name = username.trim().toLowerCase();
    const key = `${req.ip}|${name}`;
    const now = Date.now();
    const wait = lockedFor(key, now);
    if (wait) {
      res.set('Retry-After', String(Math.ceil(wait / 1000)));
      return res.status(429).json({ error: 'Too many failed logins. Try again later.' });
    }

    const { rows: [user] } = await pool.query(
      `SELECT user_id, username, password_hash, role, doctor_id, nurse_id, is_active
       FROM app_users WHERE username = $1`,
      [name],
    );
    // Always check a hash, so unknown usernames are not faster to reject.
    const passwordOk = await verifyPassword(password, user?.password_hash ?? await dummyPasswordHash());
    if (!user || !passwordOk || !user.is_active) {
      recordFailure(key, now);
      return res.status(401).json({ error: 'Wrong username or password' }); // same message for every case
    }

    failures.delete(key);
    const { token, expires_at } = signToken(user);
    res.json({ token, expires_at, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

router.get('/me', requireLogin, (req, res) => {
  res.json(req.user);
});
