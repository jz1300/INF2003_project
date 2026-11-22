// Invoices: list with totals, detail, create (one transaction), payment update
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment, visitError } from '../admission-utils.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status;
    const invoiceSource = ['Unpaid', 'Partial', 'Outstanding'].includes(status)
      ? 'v_outstanding_invoices'
      : 'invoices';
    const filterByStatus = status && status !== 'Outstanding';
    const result = await pool.query(
      `SELECT i.*, a.nric,
              p.full_name,
              COALESCE(op.ward_charges,0) AS ward_charges,
              COALESCE(pr.procedure_charges,0) AS procedure_charges,
              COALESCE(rx.pharmacy_charges,0) AS pharmacy_charges,
              COALESCE(op.ward_charges,0)+COALESCE(pr.procedure_charges,0)+COALESCE(rx.pharmacy_charges,0) AS total_amount
       FROM ${invoiceSource} i
       LEFT JOIN admissions a ON a.admission_id=i.admission_id
       LEFT JOIN patients p ON p.nric=a.nric
       LEFT JOIN (SELECT invoice_id, SUM(cost) ward_charges FROM invoicebeds GROUP BY invoice_id) op
         ON op.invoice_id=i.invoice_id
       LEFT JOIN (SELECT invoice_id, SUM(cost) procedure_charges FROM invoiceoperations GROUP BY invoice_id) pr
         ON pr.invoice_id=i.invoice_id
       LEFT JOIN (SELECT invoice_id, SUM(cost) pharmacy_charges FROM invoiceprescriptions GROUP BY invoice_id) rx
         ON rx.invoice_id=i.invoice_id
       ${filterByStatus ? 'WHERE i.payment_status=$1' : ''}
       ORDER BY i.invoice_id`,
      filterByStatus ? [status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get('/:invoiceId', async (req, res, next) => {
  try {
    const invoiceId = req.params.invoiceId;
    const [invoice, operations, prescriptions, beds, admission] = await Promise.all([
      pool.query(`SELECT i.*, a.nric, p.full_name,
        (SELECT COALESCE(SUM(cost),0) FROM invoicebeds WHERE invoice_id=i.invoice_id) AS ward_charges,
        (SELECT COALESCE(SUM(cost),0) FROM invoiceoperations WHERE invoice_id=i.invoice_id) AS procedure_charges,
        (SELECT COALESCE(SUM(cost),0) FROM invoiceprescriptions WHERE invoice_id=i.invoice_id) AS pharmacy_charges,
        (SELECT COALESCE(SUM(cost),0) FROM invoicebeds WHERE invoice_id=i.invoice_id)
        +(SELECT COALESCE(SUM(cost),0) FROM invoiceoperations WHERE invoice_id=i.invoice_id)
        +(SELECT COALESCE(SUM(cost),0) FROM invoiceprescriptions WHERE invoice_id=i.invoice_id) AS total_amount
        FROM invoices i LEFT JOIN admissions a ON a.admission_id=i.admission_id
        LEFT JOIN patients p ON p.nric=a.nric WHERE i.invoice_id=$1`, [invoiceId]),
      pool.query(`SELECT io.operation_id,o.procedure_name,o.operating_room,o.operation_status,io.cost
                  FROM invoiceoperations io JOIN operations o ON o.operation_id=io.operation_id
                  WHERE io.invoice_id=$1`, [invoiceId]),
      pool.query(`SELECT ip.prescription_id,p.medication,ip.cost
                  FROM invoiceprescriptions ip JOIN prescriptions p ON p.prescription_id=ip.prescription_id
                  WHERE ip.invoice_id=$1`, [invoiceId]),
      pool.query(`SELECT ib.bed_id,b.ward_id,w.ward_class,ib.cost
                  FROM invoicebeds ib JOIN beds b ON b.bed_id=ib.bed_id
                  JOIN wards w ON w.ward_id=b.ward_id
                  WHERE ib.invoice_id=$1`, [invoiceId]),
      pool.query(`SELECT a.* FROM invoices i JOIN admissions a ON a.admission_id=i.admission_id
                  WHERE i.invoice_id=$1`, [invoiceId]),
    ]);
    if (!invoice.rowCount) return res.status(404).json({ error: 'Invoice not found' });
    res.json({
      ...invoice.rows[0],
      admission: hideStaffAssessment(admission.rows[0] ?? null, req.user),
      operations: operations.rows,
      prescriptions: prescriptions.rows,
      beds: beds.rows,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const invoice = await client.query(
      `INSERT INTO invoices (admission_id,payment_status)
       SELECT admission_id, 'Unpaid' FROM admissions
       WHERE admission_id=$1 AND admission_status IN ('Admitted','Discharged')
       RETURNING *`,
      [req.body.admission_id],
    );
    if (!invoice.rowCount) throw visitError(409, 'Inpatient billing requires an admitted or discharged visit.');
    const invoiceId = invoice.rows[0].invoice_id;
    for (const row of req.body.beds ?? []) {
      await client.query(
        'INSERT INTO invoicebeds (invoice_id,bed_id,cost) VALUES ($1,$2,$3)',
        [invoiceId, row.bed_id, row.cost],
      );
    }
    for (const row of req.body.operations ?? []) {
      await client.query(
        'INSERT INTO invoiceoperations (invoice_id,operation_id,cost) VALUES ($1,$2,$3)',
        [invoiceId, row.operation_id, row.cost],
      );
    }
    for (const row of req.body.prescriptions ?? []) {
      await client.query(
        'INSERT INTO invoiceprescriptions (invoice_id,prescription_id,cost) VALUES ($1,$2,$3)',
        [invoiceId, row.prescription_id, row.cost],
      );
    }
    await client.query('COMMIT');
    res.status(201).json(invoice.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

router.patch('/:invoiceId/payment', async (req, res, next) => {
  try {
    const result = await pool.query(
      'UPDATE invoices SET payment_status=$2 WHERE invoice_id=$1 RETURNING *',
      [req.params.invoiceId, req.body.payment_status],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Invoice not found' });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});
