import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { router as crudRouter } from './crud.js';
import { router as notesRouter, postTriage } from './routes/notes.js';
import { router as alertsRouter, currentAlerts } from './routes/alerts.js';
import { router as authRouter } from './routes/auth.js';
import { authorize, requireLogin, securityHeaders } from './auth.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // the Vite dev proxy: use the browser's address for login limits
app.use('/api', securityHeaders);
app.use(express.json({ limit: '1mb' }));

const corsOrigin = process.env.CORS_ORIGIN?.trim();
app.use(cors(corsOrigin ? { origin: corsOrigin.split(',').map((origin) => origin.trim()) } : undefined));

app.get('/api/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// ---- Security (HTA 4.3): everything below needs a login; see auth.js for the role rules.
// /api/health (above) and /api/auth/login stay public.
app.use('/api/auth', authRouter);
app.use('/api', requireLogin, authorize);

app.get('/api/dashboard/summary', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM admissions WHERE admission_status='Admitted')::int AS active_admissions,
        (SELECT COUNT(*) FROM admissions WHERE admission_status='Pending')::int AS pending_admissions,
        (SELECT COUNT(*) FROM beds WHERE occupancy_status='Available')::int AS available_beds,
        (SELECT COUNT(*) FROM beds)::int AS total_beds,
        (SELECT COUNT(*) FROM appointments
         WHERE appointment_status='Scheduled'
           AND scheduled_time::date = CURRENT_DATE)::int AS appointments_today,
        (SELECT COUNT(*) FROM operations WHERE operation_status='Scheduled')::int AS scheduled_operations
    `);
    // Latest-reading threshold breaches from MongoDB (routes/alerts.js). If MongoDB
    // is down, still show the PostgreSQL counts rather than failing the whole page.
    const vitals_alerts = await currentAlerts().catch((error) => {
      console.warn(`Dashboard: vitals alerts unavailable (${error.message})`);
      return [];
    });
    res.json({ ...result.rows[0], vitals_alerts });
  } catch (error) {
    next(error);
  }
});

app.get('/api/patients', async (req, res, next) => {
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

app.get('/api/patients/:nric/admissions', async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM admissions WHERE nric=$1 ORDER BY datetime_in DESC',
      [req.params.nric],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/patients/:nric/nurses', async (req, res, next) => {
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

// Assigns the nurse (patientnurses) and saves a triage note in MongoDB: see routes/notes.js
app.post('/api/triage', postTriage);

// Clinical notes (MongoDB): list/search, read, create, update, delete
app.use('/api/notes', notesRouter);

// Vitals threshold alerts (MongoDB telemetry): current, history, thresholds
app.use('/api/alerts', alertsRouter);

app.get('/api/admissions', async (req, res, next) => {
  try {
    const status = req.query.status;
    const where = status ? 'WHERE a.admission_status=$1' : '';
    const values = status ? [status] : [];
    const result = await pool.query(
      `SELECT a.*, p.full_name, b.ward_id
       FROM admissions a
       JOIN patients p ON p.nric=a.nric
       LEFT JOIN beds b ON b.bed_id=a.bed_id
       ${where}
       ORDER BY a.datetime_in DESC`,
      values,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.patch('/api/admissions/:admissionId/discharge', async (req, res, next) => {
  try {
    const result = await pool.query(
      `UPDATE admissions
       SET admission_status='Discharged',
           datetime_out=COALESCE($2, CURRENT_TIMESTAMP)
       WHERE admission_id=$1
       RETURNING *`,
      [req.params.admissionId, req.body.datetime_out ?? null],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Admission not found' });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

app.get('/api/appointments', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM appointments
       ${req.query.status ? 'WHERE appointment_status=$1' : ''}
       ORDER BY scheduled_time`,
      req.query.status ? [req.query.status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/operations', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM operations
       ${req.query.status ? 'WHERE operation_status=$1' : ''}
       ORDER BY operation_id`,
      req.query.status ? [req.query.status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/prescriptions', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT p.*, d.doctor_name
      FROM prescriptions p
      JOIN doctors d ON d.doctor_id=p.doctor_id
      ORDER BY p.prescription_id
    `);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/invoices', async (req, res, next) => {
  try {
    const status = req.query.status;
    const result = await pool.query(
      `SELECT i.*, a.nric,
              p.full_name,
              COALESCE(op.ward_charges,0) AS ward_charges,
              COALESCE(pr.procedure_charges,0) AS procedure_charges,
              COALESCE(rx.pharmacy_charges,0) AS pharmacy_charges,
              COALESCE(op.ward_charges,0)+COALESCE(pr.procedure_charges,0)+COALESCE(rx.pharmacy_charges,0) AS total_amount
       FROM invoices i
       LEFT JOIN admissions a ON a.admission_id=i.admission_id
       LEFT JOIN patients p ON p.nric=a.nric
       LEFT JOIN (SELECT invoice_id, SUM(cost) ward_charges FROM invoicebeds GROUP BY invoice_id) op
         ON op.invoice_id=i.invoice_id
       LEFT JOIN (SELECT invoice_id, SUM(cost) procedure_charges FROM invoiceoperations GROUP BY invoice_id) pr
         ON pr.invoice_id=i.invoice_id
       LEFT JOIN (SELECT invoice_id, SUM(cost) pharmacy_charges FROM invoiceprescriptions GROUP BY invoice_id) rx
         ON rx.invoice_id=i.invoice_id
       ${status ? 'WHERE i.payment_status=$1' : ''}
       ORDER BY i.invoice_id`,
      status ? [status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/invoices/:invoiceId', async (req, res, next) => {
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
      admission: admission.rows[0] ?? null,
      operations: operations.rows,
      prescriptions: prescriptions.rows,
      beds: beds.rows,
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/invoices', async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const invoice = await client.query(
      `INSERT INTO invoices (admission_id,payment_status)
       VALUES ($1,'Unpaid') RETURNING *`,
      [req.body.admission_id],
    );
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

app.patch('/api/invoices/:invoiceId/payment', async (req, res, next) => {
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

app.get('/api/billing/preview/:admissionId', async (req, res, next) => {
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
    const bed = admissionRow.bed_id
      ? (await pool.query('SELECT * FROM beds WHERE bed_id=$1', [admissionRow.bed_id])).rows[0] ?? null
      : null;
    const ward = bed
      ? (await pool.query('SELECT * FROM wards WHERE ward_id=$1', [bed.ward_id])).rows[0] ?? null
      : null;
    res.json({
      admission: admissionRow,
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

const views = new Set([
  'v_patient_current_admission',
  'v_ward_occupancy',
  'v_bed_availability',
  'v_overdue_invoices',
  'mv_invoice_summary',
  'mv_doctor_workload',
]);

app.get('/api/views', (_req, res) => {
  res.json([...views]);
});

app.get('/api/views/:viewName', async (req, res, next) => {
  try {
    if (!views.has(req.params.viewName)) return res.status(404).json({ error: 'View not found' });
    const result = await pool.query(`SELECT * FROM ${req.params.viewName}`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// The hospital_app database role does not own the views, so it refreshes them
// through refresh_report_view() from db/security.sql. Before that script has
// been run, fall back to refreshing directly (works when connected as the owner).
async function refreshReportView(viewName) {
  try {
    await pool.query('SELECT refresh_report_view($1)', [viewName]);
  } catch (error) {
    if (error?.code !== '42883') throw error; // 42883 = function does not exist
    await pool.query(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${viewName}`);
  }
}

app.post('/api/views/mv_invoice_summary/refresh', async (_req, res, next) => {
  try {
    await refreshReportView('mv_invoice_summary');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.post('/api/views/mv_doctor_workload/refresh', async (_req, res, next) => {
  try {
    await refreshReportView('mv_doctor_workload');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.use('/api', crudRouter);

app.use((error, _req, res, _next) => {
  if (error?.code === '23505') return res.status(409).json({ error: 'Duplicate key' });
  if (error?.code === '23503') return res.status(409).json({ error: 'Referenced record does not exist' });
  if (error?.code === '23514' || error?.code === 'check_violation') {
    return res.status(400).json({ error: error.message });
  }
  // Bad input that reached PostgreSQL: answer 400 without echoing SQL details.
  const badInput = {
    '22P02': 'A value has the wrong type',          // e.g. 'abc' for an integer id
    '22007': 'A date/time is not valid',
    '22008': 'A date/time is out of range',
    '22001': 'A value is too long',
    '22003': 'A number is out of range',
    '23502': 'A required value is missing',
  }[error?.code];
  if (badInput) return res.status(400).json({ error: badInput });
  // Body parser errors (malformed JSON, body over 1 MB)
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});
