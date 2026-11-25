// Vitals retention and downsampling (HTA 3.4), MongoDB
//
// Raw readings (Telemetry_Collection) are rolled up into ONE document per patient per hour
// in Telemetry_Hourly, shaped like TelemetryHourly in src/types/nonRelational.ts:
//   { _id: 'S1234567A|2026-03-28T00:00:00.000Z', hour, metadata: { nric, bed_id }, sample_count,
//     heart_rate, spo2, bp_systolic, bp_diastolic, temperature,   <- hourly averages
//     min: { heart_rate, ... }, max: { heart_rate, ... }, updated_at }
// Old raw readings are then deleted, but only for hours that already have a summary, so the
// hourly averages can still be queried after the raw data is gone.
//
//   GET  /api/vitals/:nric/hourly?from=&to=   hourly summaries for one patient, oldest first
//   GET  /api/vitals/retention                settings, how much data is kept, the last run
//   POST /api/vitals/retention/run            run it now (admin only); body { older_than_days? }
//
// The API also runs it on a timer (startVitalsRetention, called from server.js):
//   VITALS_ROLLUP_MINUTES  how often, in minutes (default 60; 0 turns the timer off)
//   RAW_RETENTION_DAYS     delete raw readings older than this many days. Not set = summarise
//                          only and keep every raw reading. That is the default, so the demo
//                          CSV (readings from March 2026) is not deleted the first time the API starts.
//
// How one run works:
//   1. Summarise every complete hour that is not final yet ($group by patient + $dateTrunc
//      hour, then $merge into Telemetry_Hourly). Re-running replaces a summary with the same
//      numbers, so it is safe to run as often as you like.
//   2. Delete raw readings older than the cutoff (rounded down to a whole hour). Those hours
//      were summarised in step 1, so no hour loses its data.
//   3. Remember the cutoff as `sealed_before`. Hours before it are final: their summaries are
//      never recomputed, and raw readings that turn up later for them (e.g. the CSV importer
//      run again) are deleted on the next run instead of overwriting the summary.
import { Router } from 'express';
import { connectMongo } from '../db.js';
import { NORMALISE, TELEMETRY_COLLECTION, VITAL_THRESHOLDS } from './alerts.js';
import { sendMongoError } from './notes.js';

export const router = Router();

export const HOURLY_COLLECTION = 'Telemetry_Hourly';
export const RETENTION_STATE_COLLECTION = 'Telemetry_Retention'; // one document, _id 'raw'
/** How Telemetry_Collection is created: the same in mongo-init/01-init.js and timeseries/import_vitals.py. */
export const TELEMETRY_TIMESERIES = Object.freeze({ timeField: 'timestamp', metaField: 'metadata', granularity: 'minutes' });

const VITALS = Object.keys(VITAL_THRESHOLDS); // heart_rate, spo2, bp_systolic, bp_diastolic, temperature
const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_DAYS = 3650;

const truncHour = (date) => new Date(Math.floor(date.getTime() / HOUR_MS) * HOUR_MS);
const isDays = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_DAYS;

// ---------------------------------------------------------------------------
// Collection setup: the database itself rejects malformed hourly summaries.
// ---------------------------------------------------------------------------
const nullableNumber = { bsonType: ['number', 'null'] };
const perVital = {
  bsonType: 'object',
  required: VITALS,
  properties: Object.fromEntries(VITALS.map((vital) => [vital, nullableNumber])),
};
const hourlyValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['_id', 'hour', 'metadata', 'sample_count', ...VITALS, 'min', 'max', 'updated_at'],
    properties: {
      _id: { bsonType: 'string' },
      hour: { bsonType: 'date' },
      metadata: {
        bsonType: 'object',
        required: ['nric'],
        properties: { nric: { bsonType: 'string', pattern: NRIC_RE.source }, bed_id: nullableNumber },
      },
      sample_count: { bsonType: 'number', minimum: 1 },
      ...Object.fromEntries(VITALS.map((vital) => [vital, nullableNumber])), // hourly averages
      min: perVital,
      max: perVital,
      updated_at: { bsonType: 'date' },
    },
  },
};

async function setUpCollections() {
  const mongo = await connectMongo();
  const options = { validator: hourlyValidator, validationLevel: 'strict', validationAction: 'error' };
  const exists = (name) => mongo.listCollections({ name }, { nameOnly: true }).hasNext();
  if (await exists(HOURLY_COLLECTION)) {
    await mongo.command({ collMod: HOURLY_COLLECTION, ...options }); // update the rules in place
  } else {
    await mongo.createCollection(HOURLY_COLLECTION, options);
  }
  await mongo.collection(HOURLY_COLLECTION).createIndex({ 'metadata.nric': 1, hour: 1 }, { name: 'nric_hour' });

  // Raw readings (HTA 1.3): a real time-series collection, as mongo-init/01-init.js and
  // timeseries/import_vitals.py create it. Creating it here too means that on a MongoDB without
  // the Docker init script, the first POST /api/vitals can't turn it into an ordinary collection.
  // A collection that already exists is left as it is.
  if (!(await exists(TELEMETRY_COLLECTION))) {
    try {
      await mongo.createCollection(TELEMETRY_COLLECTION, { timeseries: TELEMETRY_TIMESERIES });
    } catch (error) {
      if (error?.codeName !== 'NamespaceExists') throw error; // created meanwhile: fine
    }
  }
  const raw = mongo.collection(TELEMETRY_COLLECTION);
  await raw.createIndex({ 'metadata.nric': 1, timestamp: 1 }, { name: 'nric_time' }); // one patient over time
  await raw.createIndex({ timestamp: 1 }, { name: 'by_timestamp' });                  // rollup and purge by time
  return mongo;
}

// Run the setup once, on first use. If MongoDB was down, try again next time.
let setUp = null;
function ensureCollections() {
  setUp ??= setUpCollections().catch((error) => {
    setUp = null;
    throw error;
  });
  return setUp;
}

// ---------------------------------------------------------------------------
// Downsampling: raw readings -> one summary per patient per hour
// ---------------------------------------------------------------------------
function rollupPipeline({ from, before, stamp }) {
  const timestamp = { $lt: before }; // a Date range also skips readings whose timestamp is not a date
  if (from) timestamp.$gte = from;
  return [
    { $match: { timestamp } },
    NORMALISE, // importer format and API format -> one shape (routes/alerts.js)
    // Only readings that name a patient; anything else could not be linked to one anyway.
    { $match: { nric: { $regex: NRIC_RE.source } } },
    { $sort: { timestamp: 1 } },
    {
      $group: {
        _id: { nric: '$nric', hour: { $dateTrunc: { date: '$timestamp', unit: 'hour' } } },
        bed_id: { $last: '$bed_id' },
        sample_count: { $sum: 1 },
        ...Object.fromEntries(VITALS.flatMap((v) => [
          [`${v}_avg`, { $avg: `$${v}` }],
          [`${v}_min`, { $min: `$${v}` }],
          [`${v}_max`, { $max: `$${v}` }],
        ])),
      },
    },
    {
      $project: {
        // One summary per patient per hour, e.g. 'S0227680N|2026-03-28T00:00:00.000Z'
        _id: { $concat: ['$_id.nric', '|', { $dateToString: { date: '$_id.hour', format: '%Y-%m-%dT%H:%M:%S.%LZ' } }] },
        hour: '$_id.hour',
        metadata: { nric: '$_id.nric', bed_id: { $ifNull: ['$bed_id', null] } },
        sample_count: 1,
        ...Object.fromEntries(VITALS.map((v) => [v, { $ifNull: [{ $round: [`$${v}_avg`, 2] }, null] }])),
        // Rounded like the averages, so float noise such as 36.900000000000006 shows as 36.9
        min: Object.fromEntries(VITALS.map((v) => [v, { $ifNull: [{ $round: [`$${v}_min`, 2] }, null] }])),
        max: Object.fromEntries(VITALS.map((v) => [v, { $ifNull: [{ $round: [`$${v}_max`, 2] }, null] }])),
        updated_at: { $literal: stamp },
      },
    },
    // Same _id (patient + hour) = replace the old summary; new hour = insert.
    { $merge: { into: HOURLY_COLLECTION, on: '_id', whenMatched: 'replace', whenNotMatched: 'insert' } },
  ];
}

/** RAW_RETENTION_DAYS from .env, or null when it is not set (or not a valid number of days). */
export function configuredRetentionDays() {
  const text = process.env.RAW_RETENTION_DAYS?.trim();
  if (!text) return null;
  const days = Number(text);
  if (isDays(days)) return days;
  console.warn(`RAW_RETENTION_DAYS=${text} is not a whole number of days (1-${MAX_DAYS}); raw readings are kept.`);
  return null;
}

async function doRun({ now = new Date(), olderThanDays = configuredRetentionDays() } = {}) {
  const mongo = await ensureCollections();
  const raw = mongo.collection(TELEMETRY_COLLECTION);
  const hourly = mongo.collection(HOURLY_COLLECTION);
  const stateCollection = mongo.collection(RETENTION_STATE_COLLECTION);

  const state = await stateCollection.findOne({ _id: 'raw' });
  const previouslySealed = state?.sealed_before ?? null;
  const currentHour = truncHour(now); // the hour still filling up is summarised next time
  const cutoff = olderThanDays ? truncHour(new Date(now.getTime() - olderThanDays * DAY_MS)) : null;
  const sealedBefore = [previouslySealed, cutoff].filter(Boolean)
    .reduce((a, b) => (a && a > b ? a : b), null);

  // 1. Summarise every complete hour that is not final yet.
  const stamp = new Date();
  await raw.aggregate(rollupPipeline({ from: previouslySealed, before: currentHour, stamp })).toArray();
  const hoursSummarised = await hourly.countDocuments({ updated_at: stamp });

  // 2. Delete raw readings from final hours. Readings before the previous cutoff arrived
  //    after their hour was already final; they are counted separately.
  let rawDeleted = 0;
  let lateReadingsDeleted = 0;
  if (sealedBefore) {
    if (previouslySealed) lateReadingsDeleted = await raw.countDocuments({ timestamp: { $lt: previouslySealed } });
    rawDeleted = (await raw.deleteMany({ timestamp: { $lt: sealedBefore } })).deletedCount;
  }

  // 3. Remember what is final, and what this run did.
  const result = {
    ran_at: now,
    older_than_days: olderThanDays ?? null,
    deleted_before: cutoff,
    sealed_before: sealedBefore,
    hours_summarised: hoursSummarised,
    raw_deleted: rawDeleted,
    late_readings_deleted: lateReadingsDeleted,
  };
  await stateCollection.updateOne(
    { _id: 'raw' },
    { $set: { sealed_before: sealedBefore, last_run: result } },
    { upsert: true },
  );
  return result;
}

// One run at a time: a manual run waits for a timer run (and the other way round).
let queue = Promise.resolve();
/**
 * Summarise complete hours, then delete raw readings older than `olderThanDays`
 * (default: RAW_RETENTION_DAYS; none = summarise only).
 */
export function runVitalsRetention(options) {
  const run = queue.catch(() => {}).then(() => doRun(options));
  queue = run;
  return run;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
/** Hourly summaries for one patient, oldest first. `from`/`to` select hours. */
export async function hourlyVitals({ nric, from, to }) {
  const mongo = await ensureCollections();
  const filter = { 'metadata.nric': nric };
  if (from || to) {
    filter.hour = {};
    if (from) filter.hour.$gte = truncHour(from); // include the hour that `from` falls in
    if (to) filter.hour.$lte = to;
  }
  return mongo.collection(HOURLY_COLLECTION).find(filter).sort({ hour: 1 }).toArray();
}

/** What is kept right now: settings, raw and hourly counts with their time span, last run. */
export async function retentionStatus() {
  const mongo = await ensureCollections();
  const span = async (name, field) => {
    const collection = mongo.collection(name);
    const [oldest] = await collection.find({ [field]: { $type: 'date' } }, { projection: { [field]: 1 } })
      .sort({ [field]: 1 }).limit(1).toArray();
    const [newest] = await collection.find({ [field]: { $type: 'date' } }, { projection: { [field]: 1 } })
      .sort({ [field]: -1 }).limit(1).toArray();
    return { count: await collection.countDocuments(), oldest: oldest?.[field] ?? null, newest: newest?.[field] ?? null };
  };
  const state = await mongo.collection(RETENTION_STATE_COLLECTION).findOne({ _id: 'raw' });
  return {
    raw_retention_days: configuredRetentionDays(),
    sealed_before: state?.sealed_before ?? null,
    raw: await span(TELEMETRY_COLLECTION, 'timestamp'),
    hourly: await span(HOURLY_COLLECTION, 'hour'),
    last_run: state?.last_run ?? null,
  };
}

// ---------------------------------------------------------------------------
// Timer (started by server.js, not app.js, so tests that import the app start no timers)
// ---------------------------------------------------------------------------
/** Runs the job VITALS_ROLLUP_MINUTES apart (first run 10 s after start). Returns a stop function. */
export function startVitalsRetention() {
  // Create Telemetry_Collection (time-series), Telemetry_Hourly and their indexes straight away,
  // before the simulator's first reading, even when the timer is off.
  ensureCollections().catch((error) => console.warn(`Vitals collections not set up yet: ${error.message}`));
  const text = process.env.VITALS_ROLLUP_MINUTES?.trim();
  const minutes = text ? Number(text) : 60;
  if (!(minutes > 0)) {
    console.log('Vitals retention: timer off (VITALS_ROLLUP_MINUTES=0). Run it with POST /api/vitals/retention/run.');
    return () => {};
  }
  const days = configuredRetentionDays();
  console.log(`Vitals retention: hourly summaries every ${minutes} min; raw readings ${
    days ? `deleted after ${days} day(s)` : 'kept (RAW_RETENTION_DAYS not set)'}`);

  const tick = () => runVitalsRetention()
    .then((r) => {
      if (r.raw_deleted) {
        console.log(`Vitals retention: summarised ${r.hours_summarised} hour(s), deleted ${r.raw_deleted} raw reading(s)`);
      }
    })
    .catch((error) => console.warn(`Vitals retention skipped: ${error.message}`));
  const first = setTimeout(tick, 10_000);
  const timer = setInterval(tick, minutes * 60_000);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

// ---------------------------------------------------------------------------
// Routes (mounted at /api/vitals, before routes/vitals.js so /retention is not read as an NRIC)
// ---------------------------------------------------------------------------
function sendError(error, res, next) {
  if (error?.code === 121) return res.status(500).json({ error: 'An hourly summary failed its schema check' });
  return sendMongoError(error, res, next);
}

function parseWindow(query) {
  const problems = [];
  const out = {};
  for (const name of ['from', 'to']) {
    const value = query[name];
    if (value === undefined) continue;
    const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
    if (Number.isNaN(date.getTime())) problems.push(`${name} must be an ISO date/time`);
    else out[name] = date;
  }
  if (out.from && out.to && out.from > out.to) problems.push('from must be before to');
  return { problems, window: out };
}

router.get('/retention', async (_req, res, next) => {
  try {
    res.json(await retentionStatus());
  } catch (error) {
    sendError(error, res, next);
  }
});

// Admin only: POLICY in auth.js has no WRITE rule for 'vitals', so writes default to admin.
router.post('/retention/run', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Body must be a JSON object' });
    }
    let olderThanDays;
    if (body.older_than_days !== undefined && body.older_than_days !== null) {
      if (!isDays(body.older_than_days)) {
        return res.status(400).json({ error: `older_than_days must be a whole number from 1 to ${MAX_DAYS}` });
      }
      olderThanDays = body.older_than_days;
    }
    res.json(await runVitalsRetention(olderThanDays === undefined ? {} : { olderThanDays }));
  } catch (error) {
    sendError(error, res, next);
  }
});

router.get('/:nric/hourly', async (req, res, next) => {
  try {
    const nric = String(req.params.nric).trim().toUpperCase();
    const { problems, window } = parseWindow(req.query);
    if (!NRIC_RE.test(nric)) problems.unshift('nric must look like S1234567A');
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });
    res.json(await hourlyVitals({ nric, ...window }));
  } catch (error) {
    sendError(error, res, next);
  }
});
