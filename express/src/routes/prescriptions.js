// Pharmacy orders (HTA 2.6): doctors order medication for a patient with its cost; list a patient's prescriptions.
// Orders appear on the patient's record (GET /api/patients/:nric/overview) and feed into billing
// (GET /api/billing/preview/:admissionId lists the patient's unbilled orders with their cost).
import { Router } from 'express';
import { pool } from '../db.js';
import { checkBody } from '../validation.js';

export const router = Router();

const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;

// GET /api/prescriptions[?nric=S1234567A][&billed=yes|no]
// Each row has the doctor's and patient's names and invoice_id (the invoice it was billed on, or null).
router.get('/', async (req, res, next) => {
  try {
    const nric = typeof req.query.nric === 'string' ? req.query.nric.trim().toUpperCase() : '';
    const billed = typeof req.query.billed === 'string' ? req.query.billed : '';
    if (nric && !NRIC_RE.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    if (billed && !['yes', 'no'].includes(billed)) return res.status(400).json({ error: 'billed must be yes or no' });
    const where = [];
    const values = [];
    if (nric) { values.push(nric); where.push(`p.nric = $${values.length}`); }
    if (billed) where.push(`bill.invoice_id IS ${billed === 'yes' ? 'NOT ' : ''}NULL`);
    const result = await pool.query(`
      SELECT p.*, d.doctor_name, pt.full_name, bill.invoice_id
      FROM prescriptions p
      JOIN doctors d ON d.doctor_id = p.doctor_id
      JOIN patients pt ON pt.nric = p.nric
      LEFT JOIN LATERAL (SELECT ip.invoice_id FROM invoiceprescriptions ip
                         WHERE ip.prescription_id = p.prescription_id LIMIT 1) bill ON TRUE
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY p.prescription_id DESC`, values);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /api/prescriptions/medications: the medications ordered before and their usual price
// (the most common cost for each), so the order form can suggest a price.
router.get('/medications', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT medication, mode() WITHIN GROUP (ORDER BY cost) AS usual_cost, count(*)::int AS times_ordered
      FROM prescriptions
      GROUP BY medication
      ORDER BY medication`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// POST /api/prescriptions  { nric, doctor_id, medication, cost }
// Doctors (and admins) only (auth.js POLICY). A doctor orders as themselves: doctor_id must be their own.
// The database refuses orders for archived patients and resigned doctors (db/triggers.sql, db/staff.sql).
router.post('/', async (req, res, next) => {
  try {
    const checked = checkBody('prescriptions', req.body, ['nric', 'doctor_id', 'medication', 'cost'], { creating: true });
    if (checked.error) return res.status(400).json({ error: checked.error });
    const { nric, doctor_id: doctorId, medication, cost } = checked.values;
    if (cost === undefined || cost === null) return res.status(400).json({ error: 'cost is required for a new order' });
    if (req.user?.role === 'doctor' && req.user.doctor_id !== doctorId) {
      return res.status(403).json({ error: 'Doctors can only order prescriptions as themselves' });
    }
    const result = await pool.query(
      'INSERT INTO prescriptions (nric, doctor_id, medication, cost) VALUES ($1, $2, $3, $4) RETURNING *',
      [nric, doctorId, medication, cost],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);   // e.g. unknown patient or doctor (23503) -> 409, archived / resigned (23514) -> 400
  }
});
