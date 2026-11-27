// Patient search and per-patient lists (admissions, nurses)
// HTA 2.1: list filters, archive instead of delete, and the patient's full history (/overview).
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment } from '../admission-utils.js';

export const router = Router();

const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['Female', 'Male', 'Other'];
// ?status= on the list: which visit the patient is on now
const STATUS_FILTERS = {
  admitted: `cur.admission_status = 'Admitted'`,
  waiting: `cur.admission_status IN ('Triage','Pending')`,   // triaged, waiting for a bed or a decision
  none: 'cur.admission_status IS NULL',                       // no open visit
};

// GET /api/patients?q=&blood_type=&gender=&status=admitted|waiting|none&archived=include|only
// Archived patients are left out unless ?archived= asks for them.
// Each row has current_status: the open visit's status (Triage, Pending, Admitted) or null.
router.get('/', async (req, res, next) => {
  try {
    const str = (v) => (typeof v === 'string' ? v.trim() : '');
    const q = str(req.query.q);
    const bloodType = str(req.query.blood_type);
    const gender = str(req.query.gender);
    const status = str(req.query.status);
    const archived = str(req.query.archived);
    const problems = [];
    if (q.length > 100) problems.push('q must be at most 100 characters');
    if (bloodType && !BLOOD_TYPES.includes(bloodType)) problems.push(`blood_type must be one of ${BLOOD_TYPES.join(', ')}`);
    if (gender && !GENDERS.includes(gender)) problems.push(`gender must be one of ${GENDERS.join(', ')}`);
    if (status && !Object.hasOwn(STATUS_FILTERS, status)) problems.push(`status must be one of ${Object.keys(STATUS_FILTERS).join(', ')}`);
    if (archived && !['include', 'only'].includes(archived)) problems.push('archived must be include or only');
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });

    const where = [];
    const values = [];
    const param = (value) => { values.push(value); return `$${values.length}`; };
    if (q) {
      const like = param(`%${q}%`);
      where.push(`(p.nric::text ILIKE ${like} OR p.full_name ILIKE ${like})`);
    }
    if (bloodType) where.push(`p.blood_type = ${param(bloodType)}`);
    if (gender) where.push(`p.gender = ${param(gender)}`);
    if (status) where.push(STATUS_FILTERS[status]);
    if (archived === 'only') where.push('p.archived_at IS NOT NULL');
    else if (archived !== 'include') where.push('p.archived_at IS NULL');

    const result = await pool.query(
      `SELECT p.*, cur.admission_status AS current_status
       FROM patients p
       LEFT JOIN LATERAL (
         SELECT a.admission_status FROM admissions a
         WHERE a.nric = p.nric AND a.admission_status IN ('Triage','Pending','Admitted')
         ORDER BY (a.admission_status = 'Admitted') DESC, a.admission_id DESC
         LIMIT 1
       ) cur ON TRUE
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.full_name`,
      values,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// DELETE /api/patients/:nric archives the patient instead of deleting them (admin only, see auth.js),
// so their visits, bills and notes are kept. db/triggers.sql refuses while a visit, appointment or
// operation is still open, and blocks new work for an archived patient.
router.delete('/:nric', async (req, res, next) => {
  try {
    const nric = String(req.params.nric).toUpperCase();
    if (!NRIC_RE.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    const result = await pool.query(
      'UPDATE patients SET archived_at = COALESCE(archived_at, now()) WHERE nric = $1 RETURNING *',
      [nric],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Patient not found' });
    res.json(result.rows[0]);
  } catch (error) {
    if (error?.code === '23514') return res.status(409).json({ error: error.message });
    next(error);
  }
});

// POST /api/patients/:nric/restore brings an archived patient back (admin only).
router.post('/:nric/restore', async (req, res, next) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: `Your role (${req.user?.role}) cannot restore patients` });
    }
    const nric = String(req.params.nric).toUpperCase();
    if (!NRIC_RE.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    const result = await pool.query('UPDATE patients SET archived_at = NULL WHERE nric = $1 RETURNING *', [nric]);
    if (!result.rowCount) return res.status(404).json({ error: 'Patient not found' });
    res.json(result.rows[0]);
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
      appointmentsResult,
      operationsResult,
      prescriptionsResult,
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
      // HTA 2.1: appointments and prescriptions too, so the record shows the full history
      pool.query(
        `SELECT ap.*, d.doctor_name, d.department
         FROM appointments ap
         LEFT JOIN doctors d ON d.doctor_id = ap.doctor_id
         WHERE ap.nric = $1
         ORDER BY ap.scheduled_time DESC`,
        [nric],
      ),
      pool.query(
        `SELECT o.*, d.doctor_name
         FROM operations o
         LEFT JOIN doctors d ON d.doctor_id = o.doctor_id
         WHERE o.nric = $1
         ORDER BY o.scheduled_start DESC, o.operation_id DESC`,
        [nric],
      ),
      pool.query(
        `SELECT pr.*, d.doctor_name,
           (SELECT ip.invoice_id FROM invoiceprescriptions ip
            WHERE ip.prescription_id = pr.prescription_id LIMIT 1) AS invoice_id
         FROM prescriptions pr
         LEFT JOIN doctors d ON d.doctor_id = pr.doctor_id
         WHERE pr.nric = $1
         ORDER BY pr.prescription_id DESC`,
        [nric],
      ),
      // bills with their totals, amount_paid and balance (view v_invoice_balances, HTA 2.7)
      pool.query('SELECT * FROM v_invoice_balances WHERE nric = $1 ORDER BY invoice_id DESC', [nric]),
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
      appointments: appointmentsResult.rows,
      operations: operationsResult.rows,
      prescriptions: prescriptionsResult.rows,
      bills: billsResult.rows,
      vitals,
      // Same rule as /api/notes (auth.js POLICY.READ.notes): front desk / billing can't read clinical notes
      notes: ['admin', 'doctor', 'nurse'].includes(req.user?.role) ? notes : [],
    });
  } catch (error) {
    next(error);
  }
});
