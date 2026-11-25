// Patient search and per-patient lists (admissions, nurses)
import { Router } from 'express';
import { pool, connectMongo } from '../db.js';
import { hideStaffAssessment } from '../admission-utils.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const q = req.query.q?.trim();
    const result = q
      ? await pool.query(
          `SELECT * FROM patients
           WHERE nric ILIKE $1 OR full_name ILIKE $1
           ORDER BY full_name`,
          [`%${q}%`],
        )
      : await pool.query('SELECT * FROM patients ORDER BY full_name');
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get('/:nric/admissions', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT a.*, n.nurse_name
       FROM admissions a
       LEFT JOIN nurses n ON n.nurse_id=a.nurse_id
       WHERE a.nric=$1
       ORDER BY COALESCE(a.datetime_in, a.assessed_at::timestamp) DESC, a.admission_id DESC`,
      [req.params.nric],
    );
    res.json(result.rows.map((admission) => hideStaffAssessment(admission, req.user)));
  } catch (error) {
    next(error);
  }
});

router.get('/:nric/nurses', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT n.*
       FROM patientnurses pn
       JOIN nurses n ON n.nurse_id=pn.nurse_id
       WHERE pn.nric=$1
       ORDER BY n.nurse_name`,
      [req.params.nric],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /api/patients/:nric/overview — combined relational + MongoDB patient record (Task 4.5)
router.get('/:nric/overview', async (req, res, next) => {
  try {
    const nric = String(req.params.nric ?? '').trim();

    // 1. Fetch core patient demographics from PostgreSQL
    const patientResult = await pool.query(
      'SELECT * FROM patients WHERE nric = $1',
      [nric],
    );
    if (patientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    // 2. Fetch relational records (admissions, operations, bills) and MongoDB records in parallel
    const db = await connectMongo();

    const [
      admissionsResult,
      operationsResult,
      billsResult,
      rawVitals,
      notes,
    ] = await Promise.all([
      pool.query(
        `SELECT a.*, n.nurse_name
         FROM admissions a
         LEFT JOIN nurses n ON n.nurse_id = a.nurse_id
         WHERE a.nric = $1
         ORDER BY COALESCE(a.datetime_in, a.assessed_at::timestamp) DESC, a.admission_id DESC`,
        [nric],
      ),
      pool.query(
        `SELECT o.*, d.doctor_name
         FROM operations o
         LEFT JOIN doctors d ON d.doctor_id = o.doctor_id
         WHERE o.nric = $1
         ORDER BY o.operation_id DESC`,
        [nric],
      ),
      pool.query(
        `SELECT i.*,
           COALESCE(b.ward_charges, 0) AS ward_charges,
           COALESCE(op.procedure_charges, 0) AS procedure_charges,
           COALESCE(pr.pharmacy_charges, 0) AS pharmacy_charges,
           (COALESCE(b.ward_charges, 0) + COALESCE(op.procedure_charges, 0) + COALESCE(pr.pharmacy_charges, 0)) AS total_amount
         FROM invoices i
         JOIN admissions a ON a.admission_id = i.admission_id
         LEFT JOIN (
           SELECT invoice_id, SUM(cost) AS ward_charges FROM invoicebeds GROUP BY invoice_id
         ) b ON b.invoice_id = i.invoice_id
         LEFT JOIN (
           SELECT invoice_id, SUM(cost) AS procedure_charges FROM invoiceoperations GROUP BY invoice_id
         ) op ON op.invoice_id = i.invoice_id
         LEFT JOIN (
           SELECT invoice_id, SUM(cost) AS pharmacy_charges FROM invoiceprescriptions GROUP BY invoice_id
         ) pr ON pr.invoice_id = i.invoice_id
         WHERE a.nric = $1
         ORDER BY i.invoice_id DESC`,
        [nric],
      ),
      db.collection('Telemetry_Collection')
        .find({ $or: [{ 'metadata.nric': nric }, { patient_id: nric }] })
        .sort({ timestamp: 1 })
        .toArray(),
      db.collection('Clinical_Notes_Collection')
        .find({ nric })
        .sort({ created_at: -1 })
        .toArray(),
    ]);

    const vitals = rawVitals.map((doc) => ({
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

    res.json({
      patient: patientResult.rows[0],
      admissions: admissionsResult.rows.map((adm) => hideStaffAssessment(adm, req.user)),
      operations: operationsResult.rows,
      bills: billsResult.rows,
      vitals,
      notes,
    });
  } catch (error) {
    next(error);
  }
});
