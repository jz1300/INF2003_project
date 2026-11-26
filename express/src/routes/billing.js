// Billing (HTA 2.7)
// GET /api/billing/preview/:admissionId: everything the checkout screen needs
// GET /api/billing/balances: each patient's outstanding balance (view v_patient_balances)
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment, visitError } from '../admission-utils.js';

export const router = Router();

// Linking rule (HTA 1.2): a stay's invoice bills its own bed (days x the ward's daily_rate) and the same
// patient's completed operations and prescriptions that are not on ANY invoice yet (each is billed once).
// Each item comes with its stored cost, which the checkout screen fills in.
router.get('/preview/:admissionId', async (req, res, next) => {
  try {
    const admissionId = req.params.admissionId;
    if (!/^[1-9]\d{0,8}$/.test(admissionId)) return res.status(400).json({ error: 'admissionId must be a positive whole number' });
    const [admission, operations, prescriptions, invoices, bedLine] = await Promise.all([
      pool.query(`SELECT a.*,p.full_name,b.ward_id
                  FROM admissions a JOIN patients p ON p.nric=a.nric
                  LEFT JOIN beds b ON b.bed_id=a.bed_id
                  WHERE a.admission_id=$1`, [admissionId]),
      pool.query(`SELECT o.* FROM operations o
                  JOIN admissions a ON a.nric=o.nric
                  WHERE a.admission_id=$1 AND o.operation_status='Completed'
                    AND NOT EXISTS (SELECT 1 FROM invoiceoperations io WHERE io.operation_id=o.operation_id)
                  ORDER BY o.scheduled_start`, [admissionId]),
      pool.query(`SELECT rx.* FROM prescriptions rx
                  JOIN admissions a ON a.nric=rx.nric
                  WHERE a.admission_id=$1
                    AND NOT EXISTS (SELECT 1 FROM invoiceprescriptions ip WHERE ip.prescription_id=rx.prescription_id)
                  ORDER BY rx.prescription_id`, [admissionId]),
      pool.query(`SELECT * FROM v_invoice_balances WHERE admission_id=$1 ORDER BY invoice_id`, [admissionId]),
      pool.query(`SELECT EXISTS (
                    SELECT 1 FROM invoices i JOIN invoicebeds ib ON ib.invoice_id=i.invoice_id
                    JOIN admissions a ON a.admission_id=i.admission_id
                    WHERE i.admission_id=$1 AND ib.bed_id=a.bed_id
                  ) AS bed_already_billed`, [admissionId]),
    ]);
    if (!admission.rowCount) return res.status(404).json({ error: 'Admission not found' });
    const admissionRow = admission.rows[0];
    if (!['Admitted', 'Discharged'].includes(admissionRow.admission_status)) {
      throw visitError(409, 'Inpatient billing requires an admitted or discharged visit.');
    }
    const bed = admissionRow.bed_id
      ? (await pool.query('SELECT * FROM beds WHERE bed_id=$1', [admissionRow.bed_id])).rows[0] ?? null
      : null;
    const ward = bed
      ? (await pool.query('SELECT * FROM wards WHERE ward_id=$1', [bed.ward_id])).rows[0] ?? null
      : null;
    const balance = (await pool.query('SELECT outstanding FROM v_patient_balances WHERE nric=$1', [admissionRow.nric])).rows[0];
    res.json({
      admission: hideStaffAssessment(admissionRow, req.user),
      bed,
      ward,
      operations: operations.rows,
      prescriptions: prescriptions.rows,
      existing_invoices: invoices.rows,
      bed_already_billed: bedLine.rows[0].bed_already_billed,
      patient_outstanding: Number(balance?.outstanding ?? 0),   // owed on this patient's earlier invoices
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/billing/balances[?nric=][&all=1]
// Each patient's billed total, paid and outstanding balance, largest balance first.
// Without all=1, only patients who still owe something.
router.get('/balances', async (req, res, next) => {
  try {
    const nric = typeof req.query.nric === 'string' ? req.query.nric.trim().toUpperCase() : '';
    if (nric && !/^[STFGM]\d{7}[A-Z]$/.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    const where = [];
    const values = [];
    if (nric) { values.push(nric); where.push(`nric = $${values.length}`); }
    if (req.query.all !== '1' && !nric) where.push('outstanding > 0');
    const result = await pool.query(
      `SELECT * FROM v_patient_balances ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY outstanding DESC, full_name`, values);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});
