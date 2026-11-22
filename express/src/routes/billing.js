// GET /api/billing/preview/:admissionId: everything the checkout screen needs
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment, visitError } from '../admission-utils.js';

export const router = Router();

router.get('/preview/:admissionId', async (req, res, next) => {
  try {
    const admissionId = req.params.admissionId;
    const [admission, operations, prescriptions, invoices, bedLine] = await Promise.all([
      pool.query(`SELECT a.*,p.full_name,b.ward_id
                  FROM admissions a JOIN patients p ON p.nric=a.nric
                  LEFT JOIN beds b ON b.bed_id=a.bed_id
                  WHERE a.admission_id=$1`, [admissionId]),
      pool.query(`SELECT o.* FROM operations o
                  JOIN admissions a ON a.nric=o.nric
                  WHERE a.admission_id=$1 AND o.operation_status='Completed'
                    AND NOT EXISTS (SELECT 1 FROM invoiceoperations io JOIN invoices i ON i.invoice_id=io.invoice_id
                                    WHERE io.operation_id=o.operation_id AND i.admission_id=$1)`, [admissionId]),
      pool.query(`SELECT rx.* FROM prescriptions rx
                  JOIN admissions a ON a.nric=rx.nric
                  WHERE a.admission_id=$1
                    AND NOT EXISTS (SELECT 1 FROM invoiceprescriptions ip JOIN invoices i ON i.invoice_id=ip.invoice_id
                                    WHERE ip.prescription_id=rx.prescription_id AND i.admission_id=$1)`, [admissionId]),
      pool.query(`SELECT * FROM invoices WHERE admission_id=$1 ORDER BY invoice_id`, [admissionId]),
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
    res.json({
      admission: hideStaffAssessment(admissionRow, req.user),
      bed,
      ward,
      operations: operations.rows,
      prescriptions: prescriptions.rows,
      existing_invoices: invoices.rows,
      bed_already_billed: bedLine.rows[0].bed_already_billed,
    });
  } catch (error) {
    next(error);
  }
});
