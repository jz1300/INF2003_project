// Invoices (HTA 2.7): list with totals and balances, detail, create (one transaction),
// record payments, and void a wrong charge. Totals are summed from the three line tables
// (view v_invoice_balances in db/views.sql); invoices.amount_paid holds the money received.
// Who may change invoices: staff (front desk / billing) and admin (auth.js POLICY).
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment, visitError } from '../admission-utils.js';
import { checkBody } from '../validation.js';

export const router = Router();

const ID_RE = /^[1-9]\d{0,8}$/;
const LINE = {   // line kind -> its table and key column
  bed: { table: 'invoicebeds', key: 'bed_id', rules: 'invoicebeds' },
  operation: { table: 'invoiceoperations', key: 'operation_id', rules: 'invoiceoperations' },
  prescription: { table: 'invoiceprescriptions', key: 'prescription_id', rules: 'invoiceprescriptions' },
};

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Status that matches the money: nothing paid = Unpaid, all paid = Paid, otherwise Partial. */
function statusFor(paid, total) {
  if (paid <= 0) return 'Unpaid';
  return paid >= total ? 'Paid' : 'Partial';
}

async function invoiceTotal(client, invoiceId) {
  return Number((await client.query(
    'SELECT total_amount FROM v_invoice_balances WHERE invoice_id = $1', [invoiceId])).rows[0]?.total_amount ?? 0);
}

// GET /api/invoices[?status=Unpaid|Partial|Paid|Outstanding][&nric=]
// Outstanding = not fully paid. Each row: totals per kind, total_amount, amount_paid, balance.
router.get('/', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const nric = typeof req.query.nric === 'string' ? req.query.nric.trim().toUpperCase() : '';
    if (status && !['Unpaid', 'Partial', 'Paid', 'Outstanding'].includes(status)) {
      return res.status(400).json({ error: 'status must be Unpaid, Partial, Paid or Outstanding' });
    }
    if (nric && !/^[STFGM]\d{7}[A-Z]$/.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    const where = [];
    const values = [];
    if (status === 'Outstanding') where.push(`payment_status <> 'Paid'`);
    else if (status) { values.push(status); where.push(`payment_status = $${values.length}`); }
    if (nric) { values.push(nric); where.push(`nric = $${values.length}`); }
    const result = await pool.query(
      `SELECT * FROM v_invoice_balances ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY invoice_id`, values);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get('/:invoiceId', async (req, res, next) => {
  try {
    const invoiceId = req.params.invoiceId;
    if (!ID_RE.test(invoiceId)) return res.status(400).json({ error: 'invoiceId must be a positive whole number' });
    const [invoice, operations, prescriptions, beds, admission] = await Promise.all([
      pool.query('SELECT * FROM v_invoice_balances WHERE invoice_id = $1', [invoiceId]),
      pool.query(`SELECT io.operation_id,o.procedure_name,o.operating_room,o.operation_status,io.cost
                  FROM invoiceoperations io JOIN operations o ON o.operation_id=io.operation_id
                  WHERE io.invoice_id=$1 ORDER BY io.operation_id`, [invoiceId]),
      pool.query(`SELECT ip.prescription_id,p.medication,ip.cost
                  FROM invoiceprescriptions ip JOIN prescriptions p ON p.prescription_id=ip.prescription_id
                  WHERE ip.invoice_id=$1 ORDER BY ip.prescription_id`, [invoiceId]),
      pool.query(`SELECT ib.bed_id,b.ward_id,w.ward_class,w.daily_rate,ib.cost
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

/** Check one list of lines from the request body. Returns cleaned rows or pushes problems. */
function checkLines(kind, rows, problems) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) { problems.push(`${LINE[kind].table === 'invoicebeds' ? 'beds' : `${kind}s`} must be a list`); return []; }
  const { key, rules } = LINE[kind];
  return rows.map((row, i) => {
    const checked = checkBody(rules, row, [key, 'cost']);
    if (checked.error) { problems.push(`${kind} line ${i + 1}: ${checked.error}`); return null; }
    if (checked.values[key] === undefined || checked.values.cost === undefined) {
      problems.push(`${kind} line ${i + 1}: ${key} and cost are required`);
      return null;
    }
    return checked.values;
  }).filter(Boolean);
}

// POST /api/invoices  { admission_id, beds: [{bed_id, cost}], operations: [{operation_id, cost}], prescriptions: [{prescription_id, cost}] }
// Linking rule (HTA 1.2): an invoice belongs to one admitted or discharged stay. It may bill that stay's own bed
// (once per stay), and the same patient's completed operations and prescriptions that are not on any invoice yet.
router.post('/', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const problems = [];
    if (!(Number.isInteger(body.admission_id) && body.admission_id > 0)) problems.push('admission_id must be a positive whole number');
    const beds = checkLines('bed', body.beds, problems);
    const operations = checkLines('operation', body.operations, problems);
    const prescriptions = checkLines('prescription', body.prescriptions, problems);
    if (!problems.length && beds.length + operations.length + prescriptions.length === 0) problems.push('An invoice needs at least one line');
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });

    const invoice = await inTransaction(async (client) => {
      const adm = (await client.query(
        'SELECT admission_id, nric, bed_id, admission_status FROM admissions WHERE admission_id = $1 FOR UPDATE',
        [body.admission_id])).rows[0];
      if (!adm) throw visitError(404, 'Admission not found');
      if (!['Admitted', 'Discharged'].includes(adm.admission_status)) {
        throw visitError(409, 'Inpatient billing requires an admitted or discharged visit.');
      }
      const wrong = [];
      for (const b of beds) if (b.bed_id !== adm.bed_id) wrong.push(`bed ${b.bed_id} is not this stay's bed`);
      if (beds.length > 1) wrong.push('the bed can only be billed once per invoice');
      if (beds.length && (await client.query(
        'SELECT 1 FROM invoicebeds ib JOIN invoices i ON i.invoice_id = ib.invoice_id WHERE i.admission_id = $1 AND ib.bed_id = $2',
        [adm.admission_id, adm.bed_id])).rowCount) wrong.push("this stay's bed is already billed");
      const opIds = operations.map((o) => o.operation_id);
      for (const o of (await client.query(
        `SELECT o.operation_id, o.nric, o.operation_status, EXISTS (SELECT 1 FROM invoiceoperations io WHERE io.operation_id = o.operation_id) AS billed
         FROM operations o WHERE o.operation_id = ANY($1)`, [opIds])).rows) {
        if (o.nric !== adm.nric) wrong.push(`operation ${o.operation_id} is another patient's`);
        else if (o.operation_status !== 'Completed') wrong.push(`operation ${o.operation_id} is ${o.operation_status}, not Completed`);
        else if (o.billed) wrong.push(`operation ${o.operation_id} is already billed`);
        opIds.splice(opIds.indexOf(o.operation_id), 1);
      }
      for (const id of opIds) wrong.push(`operation ${id} does not exist`);
      const rxIds = prescriptions.map((p) => p.prescription_id);
      for (const p of (await client.query(
        `SELECT p.prescription_id, p.nric, EXISTS (SELECT 1 FROM invoiceprescriptions ip WHERE ip.prescription_id = p.prescription_id) AS billed
         FROM prescriptions p WHERE p.prescription_id = ANY($1)`, [rxIds])).rows) {
        if (p.nric !== adm.nric) wrong.push(`prescription ${p.prescription_id} is another patient's`);
        else if (p.billed) wrong.push(`prescription ${p.prescription_id} is already billed`);
        rxIds.splice(rxIds.indexOf(p.prescription_id), 1);
      }
      for (const id of rxIds) wrong.push(`prescription ${id} does not exist`);
      if (wrong.length) throw visitError(409, `Can't bill: ${wrong.join('; ')}`);

      const inv = (await client.query(
        `INSERT INTO invoices (admission_id, payment_status, amount_paid) VALUES ($1, 'Unpaid', 0) RETURNING *`,
        [adm.admission_id])).rows[0];
      for (const b of beds) {
        await client.query('INSERT INTO invoicebeds (invoice_id,bed_id,cost) VALUES ($1,$2,$3)', [inv.invoice_id, b.bed_id, b.cost]);
      }
      for (const o of operations) {
        await client.query('INSERT INTO invoiceoperations (invoice_id,operation_id,cost) VALUES ($1,$2,$3)', [inv.invoice_id, o.operation_id, o.cost]);
      }
      for (const p of prescriptions) {
        await client.query('INSERT INTO invoiceprescriptions (invoice_id,prescription_id,cost) VALUES ($1,$2,$3)', [inv.invoice_id, p.prescription_id, p.cost]);
      }
      return inv;
    });
    res.status(201).json(invoice);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/invoices/:id/payment
//   { "amount": 150 }            records a payment of that amount (at most the balance)
//   { "payment_status": "Paid" } settles the whole remaining balance
// The status follows the money: part paid = Partial, all paid = Paid.
router.patch('/:invoiceId/payment', async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    if (!ID_RE.test(invoiceId)) return res.status(400).json({ error: 'invoiceId must be a positive whole number' });
    const body = req.body ?? {};
    const settle = body.payment_status === 'Paid' && body.amount === undefined;
    let amount = null;
    if (!settle) {
      const checked = checkBody('invoicebeds', { cost: body.amount }, ['cost']);   // same money rule as a cost
      if (body.amount === undefined || checked.error || checked.values.cost <= 0) {
        return res.status(400).json({ error: 'Send { "amount": <more than 0, 2 decimals> }, or { "payment_status": "Paid" } to settle in full' });
      }
      amount = checked.values.cost;
    }
    const row = await inTransaction(async (client) => {
      const inv = (await client.query('SELECT * FROM invoices WHERE invoice_id = $1 FOR UPDATE', [invoiceId])).rows[0];
      if (!inv) throw visitError(404, 'Invoice not found');
      const total = await invoiceTotal(client, invoiceId);
      const balance = Math.round((total - Number(inv.amount_paid)) * 100) / 100;
      if (balance <= 0) throw visitError(409, 'This invoice is already settled');
      const pay = settle ? balance : amount;
      if (pay > balance) throw visitError(400, `That is more than the balance of ${balance.toFixed(2)}`);
      const paid = Math.round((Number(inv.amount_paid) + pay) * 100) / 100;
      return (await client.query(
        'UPDATE invoices SET amount_paid = $2, payment_status = $3 WHERE invoice_id = $1 RETURNING *',
        [invoiceId, paid, statusFor(paid, total)])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});

// POST /api/invoices/:id/void-line  { kind: "bed" | "operation" | "prescription", id }
// Takes a wrong charge off an invoice that is not settled yet. The item can then be billed again.
// Refused if the money already paid would be more than the new total.
router.post('/:invoiceId/void-line', async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    const { kind, id } = req.body ?? {};
    if (!ID_RE.test(invoiceId)) return res.status(400).json({ error: 'invoiceId must be a positive whole number' });
    if (!Object.hasOwn(LINE, kind) || !(Number.isInteger(id) && id > 0)) {
      return res.status(400).json({ error: 'Send { "kind": "bed" | "operation" | "prescription", "id": <its id> }' });
    }
    const row = await inTransaction(async (client) => {
      const inv = (await client.query('SELECT * FROM invoices WHERE invoice_id = $1 FOR UPDATE', [invoiceId])).rows[0];
      if (!inv) throw visitError(404, 'Invoice not found');
      if (inv.payment_status === 'Paid') throw visitError(409, 'This invoice is settled: its charges can no longer be voided');
      const { table, key } = LINE[kind];
      const removed = await client.query(`DELETE FROM ${table} WHERE invoice_id = $1 AND ${key} = $2`, [invoiceId, id]);
      if (!removed.rowCount) throw visitError(404, `This invoice has no ${kind} line for ${id}`);
      const total = await invoiceTotal(client, invoiceId);
      const paid = Number(inv.amount_paid);
      if (paid > total) throw visitError(409, `Already paid ${paid.toFixed(2)}, more than the new total ${total.toFixed(2)}: refund first`);
      return (await client.query(
        'UPDATE invoices SET payment_status = $2 WHERE invoice_id = $1 RETURNING *',
        [invoiceId, total > 0 ? statusFor(paid, total) : 'Unpaid'])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});
