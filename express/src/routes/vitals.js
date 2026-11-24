// Live vitals ingestion (3.1) and vitals trends (3.2) backed by MongoDB Telemetry_Collection
import { Router } from 'express';
import { mongo, connectMongo } from '../db.js';

export const router = Router();

const COLLECTION_NAME = 'Telemetry_Collection';

// POST /api/vitals — ingest a single live vitals reading into MongoDB (Task 3.1)
router.post('/', async (req, res, next) => {
  try {
    // Support either nested metadata ({ metadata: { nric, bed_id } }) or top-level fields
    const nric = req.body.metadata?.nric ?? req.body.nric ?? req.body.patient_id;
    const bedId = Number(req.body.metadata?.bed_id ?? req.body.bed_id);
    const heartRate = Number(req.body.heart_rate);
    const spo2 = Number(req.body.spo2);
    const bpSystolic = Number(req.body.bp_systolic ?? req.body.systolic_bp);
    const bpDiastolic = Number(req.body.bp_diastolic ?? req.body.diastolic_bp);
    const temperature = Number(req.body.temperature);

    // Basic presence and numeric validation
    if (
      !nric ||
      Number.isNaN(bedId) ||
      [heartRate, spo2, bpSystolic, bpDiastolic, temperature].some(Number.isNaN)
    ) {
      return res.status(400).json({
        error: 'nric, bed_id, heart_rate, spo2, bp_systolic, bp_diastolic, and temperature are required',
      });
    }

    // Use provided timestamp (as Date) or default to current time
    const parsedTs = req.body.timestamp ? new Date(req.body.timestamp) : new Date();
    if (Number.isNaN(parsedTs.getTime())) {
      return res.status(400).json({ error: 'Invalid timestamp' });
    }

    // Build document matching TelemetryReading in src/types/nonRelational.ts
    const readingDoc = {
      timestamp: parsedTs,
      metadata: {
        nric: String(nric).trim(),
        bed_id: bedId,
      },
      heart_rate: heartRate,
      spo2,
      bp_systolic: bpSystolic,
      bp_diastolic: bpDiastolic,
      temperature,
    };

    // Ensure MongoDB connection is open before running collection operations
    const db = await connectMongo();

    // TODO: Insert `readingDoc` into `db.collection(COLLECTION_NAME)` using `insertOne`
    // and store the result in `insertResult`, await will return a promise so line 60 will not be undefined and the insert can finish
    const insertResult = await db.collection(COLLECTION_NAME).insertOne(readingDoc);

    res.status(201).json({
      _id: insertResult.insertedId,
      ...readingDoc,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/vitals/:nric — fetch chronological vitals trend for a patient (Task 3.2)
router.get('/:nric', async (req, res, next) => {
  try {
    const nric = String(req.params.nric ?? '').trim();
    if (!nric) {
      return res.status(400).json({ error: 'Patient NRIC is required' });
    }

    // Match both nested metadata.nric (live ingestion) and legacy flat patient_id (CSV import)
    const filter = {
      $or: [{ 'metadata.nric': nric }, { patient_id: nric }],
    };

    // Optional time range filtering (?from=...&to=...)
    const { from, to } = req.query;
    if (from || to) {
      const range = {};
      if (from) {
        const fromDate = new Date(String(from));
        if (Number.isNaN(fromDate.getTime())) {
          return res.status(400).json({ error: 'Invalid "from" timestamp' });
        }
        range.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(String(to));
        if (Number.isNaN(toDate.getTime())) {
          return res.status(400).json({ error: 'Invalid "to" timestamp' });
        }
        range.$lte = toDate;
      }
      filter.timestamp = range;
    }

    const db = await connectMongo();

    // TODO: Query `db.collection(COLLECTION_NAME)` with `filter`, sort by `{ timestamp: 1 }`,
    // and convert the cursor to an array using `.toArray()`
    const rawDocs = await db.collection(COLLECTION_NAME).find(filter).sort({ timestamp: 1 }).toArray();

    // Normalize legacy CSV documents so every item matches TelemetryReading in src/types/nonRelational.ts
    const readings = rawDocs.map((doc) => ({
      _id: doc._id,
      timestamp: doc.timestamp,
      metadata: {
        nric: doc.metadata?.nric ?? doc.patient_id,
        bed_id: doc.metadata?.bed_id ?? doc.bed_id ?? null,
      },
      heart_rate: doc.heart_rate,
      spo2: doc.spo2,
      bp_systolic: doc.bp_systolic ?? doc.systolic_bp,
      bp_diastolic: doc.bp_diastolic ?? doc.diastolic_bp,
      temperature: doc.temperature,
    }));

    res.json(readings);
  } catch (error) {
    next(error);
  }
});