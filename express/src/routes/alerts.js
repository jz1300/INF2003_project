// Vitals threshold alerts (HTA 3.3), computed in MongoDB from Telemetry_Collection
//
//   GET /api/alerts                 current alerts: each patient's LATEST reading, vitals out of range
//                                   optional: ?nric=S1234567A
//   GET /api/alerts/history         every out-of-range reading in a time window, newest first
//                                   optional: ?nric=&from=ISO&to=ISO&limit=200
//   GET /api/alerts/thresholds      the limits used (same numbers as src/lib/vitals.ts)
//
// Each alert = VitalsAlert in src/types/api.ts: { nric, bed_id, timestamp, vital, value }.
// The dashboard summary uses currentAlerts() for its vitals_alerts list.
import { Router } from 'express';
import { connectMongo } from '../db.js';
import { sendMongoError } from './notes.js';

export const router = Router();

export const TELEMETRY_COLLECTION = 'Telemetry_Collection';

/**
 * A reading is an alert when value < min or value > max.
 * MUST match VITAL_THRESHOLDS in src/lib/vitals.ts (the frontend highlights with those).
 */
export const VITAL_THRESHOLDS = Object.freeze({
  heart_rate: { min: 50, max: 120 },     // bpm
  spo2: { min: 92, max: 100 },           // %
  bp_systolic: { min: 90, max: 180 },    // mmHg
  bp_diastolic: { min: 50, max: 110 },   // mmHg
  temperature: { min: 35.0, max: 38.0 }, // °C
});

const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 1000;

// ---------------------------------------------------------------------------
// Pipeline stages
// ---------------------------------------------------------------------------

/**
 * Readings exist in two shapes:
 *   - timeseries/import_vitals.py:   { patient_id, bed_id, systolic_bp, diastolic_bp, ... }
 *   - frontend TelemetryReading:     { metadata: { nric, bed_id }, bp_systolic, bp_diastolic, ... }
 * This stage maps both to one shape so the rest of the query does not care.
 * Also used by the hourly rollup (routes/vitals-retention.js).
 */
export const NORMALISE = {
  $project: {
    _id: 0,
    nric: { $ifNull: ['$metadata.nric', '$patient_id'] },
    bed_id: { $ifNull: ['$metadata.bed_id', '$bed_id'] },
    timestamp: 1,
    heart_rate: 1,
    spo2: 1,
    bp_systolic: { $ifNull: ['$bp_systolic', '$systolic_bp'] },
    bp_diastolic: { $ifNull: ['$bp_diastolic', '$diastolic_bp'] },
    temperature: 1,
  },
};

/** One output row per (reading, vital) that is outside its limits. */
const BREACHES = [
  {
    $project: {
      nric: 1,
      bed_id: 1,
      timestamp: 1,
      vital: {
        $objectToArray: Object.fromEntries(Object.keys(VITAL_THRESHOLDS).map((k) => [k, `$${k}`])),
      },
    },
  },
  { $unwind: '$vital' },
  {
    // Missing/null values never match: $lt/$gt with a number only compare numbers.
    $match: {
      $or: Object.entries(VITAL_THRESHOLDS).map(([vital, { min, max }]) => ({
        'vital.k': vital,
        $or: [{ 'vital.v': { $lt: min } }, { 'vital.v': { $gt: max } }],
      })),
    },
  },
  { $project: { nric: 1, bed_id: 1, timestamp: 1, vital: '$vital.k', value: '$vital.v' } },
];

/** Match on patient/time BEFORE normalising, so MongoDB can use its indexes. */
function readingFilter({ nric, from, to }) {
  const filter = {};
  if (nric) filter.$or = [{ 'metadata.nric': nric }, { patient_id: nric }];
  if (from || to) {
    filter.timestamp = {};
    if (from) filter.timestamp.$gte = from;
    if (to) filter.timestamp.$lte = to;
  }
  return filter;
}

// ---------------------------------------------------------------------------
// Queries (also used by the dashboard)
// ---------------------------------------------------------------------------

/** Alerts from each patient's most recent reading: "who is out of range right now". */
export async function currentAlerts({ nric } = {}) {
  const mongo = await connectMongo();
  return mongo.collection(TELEMETRY_COLLECTION).aggregate([
    { $match: readingFilter({ nric }) },
    NORMALISE,
    { $sort: { nric: 1, timestamp: -1 } },
    { $group: { _id: '$nric', latest: { $first: '$$ROOT' } } },
    { $replaceWith: '$latest' },
    ...BREACHES,
    { $sort: { timestamp: -1, nric: 1, vital: 1 } },
  ]).toArray();
}

/** Every out-of-range reading in a window, newest first. */
export async function alertHistory({ nric, from, to, limit = DEFAULT_LIMIT } = {}) {
  const mongo = await connectMongo();
  return mongo.collection(TELEMETRY_COLLECTION).aggregate([
    { $match: readingFilter({ nric, from, to }) },
    { $sort: { timestamp: -1 } },
    NORMALISE,
    ...BREACHES,
    { $limit: limit },
  ]).toArray();
}

// ---------------------------------------------------------------------------
// Input checks
// ---------------------------------------------------------------------------
function parseQuery(query, { allowWindow }) {
  const problems = [];
  const out = {};
  const { nric, from, to, limit } = query;

  if (nric !== undefined) {
    out.nric = typeof nric === 'string' ? nric.trim().toUpperCase() : '';
    if (!NRIC_RE.test(out.nric)) problems.push('nric must look like S1234567A');
  }
  if (allowWindow) {
    for (const [name, value] of [['from', from], ['to', to]]) {
      if (value === undefined) continue;
      const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
      if (Number.isNaN(date.getTime())) problems.push(`${name} must be an ISO date/time`);
      else out[name] = date;
    }
    if (out.from && out.to && out.from > out.to) problems.push('from must be before to');
    if (limit !== undefined) {
      const n = Number(limit);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_LIMIT) out.limit = n;
      else problems.push(`limit must be 1-${MAX_LIMIT}`);
    }
  }
  return { problems, query: out };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
router.get('/thresholds', (_req, res) => {
  res.json(VITAL_THRESHOLDS);
});

router.get('/history', async (req, res, next) => {
  try {
    const { problems, query } = parseQuery(req.query, { allowWindow: true });
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });
    res.json(await alertHistory(query));
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { problems, query } = parseQuery(req.query, { allowWindow: false });
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });
    res.json(await currentAlerts(query));
  } catch (error) {
    sendMongoError(error, res, next);
  }
});
