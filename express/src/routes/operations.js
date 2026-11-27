// Operation scheduling (HTA 2.5): doctors schedule procedures with an operating room, start and end time and cost,
// update the status, and see the operating schedule by room or by surgeon.
//
// Clashes are refused twice: here with a clear 409 that names what is in the way, and in the database by the
// exclusion constraints operations_room_clash and operations_surgeon_clash (db/indexes.sql).
// Times are local wall-clock time, like appointments (the columns are TIMESTAMP without a zone).
import { Router } from 'express';
import { pool } from '../db.js';
import { checkBody } from '../validation.js';
import { CLINIC } from './appointments.js';

export const router = Router();

export const OPERATING_ROOMS = ['OR-1', 'OR-2', 'OR-3', 'OR-4'];
const STATUSES = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'];
// Allowed status changes. Completed and Cancelled are final.
const NEXT_STATUS = { Scheduled: ['In Progress', 'Cancelled'], 'In Progress': ['Completed', 'Cancelled'] };
const MAX_HOURS = 16;
const LOCAL_TIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::00)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[1-9]\d{0,8}$/;
const NOW = `(now() AT TIME ZONE '${CLINIC.timezone.replace(/'/g, '')}')`;

const isRealDate = (s) => {
  const t = DATE_RE.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};
/** 'YYYY-MM-DD HH:MM:00' from a local date-time, or null. */
function localTime(value) {
  const m = typeof value === 'string' ? LOCAL_TIME_RE.exec(value.trim()) : null;
  if (!m || !isRealDate(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return `${m[1]} ${m[2]}:${m[3]}:00`;
}
const minutes = (a, b) => (Date.parse(b.replace(' ', 'T') + 'Z') - Date.parse(a.replace(' ', 'T') + 'Z')) / 60000;
const fail = (status, message) => Object.assign(new Error(message), { visitStatus: status });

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

/** Check the start / end pair from a request. Returns { start, end } or throws a 400. */
function checkTimes(body) {
  const start = localTime(body?.scheduled_start);
  const end = localTime(body?.scheduled_end);
  const problems = [];
  if (!start) problems.push('scheduled_start must be a local date-time like 2026-12-01T09:00 (no time zone)');
  if (!end) problems.push('scheduled_end must be a local date-time like 2026-12-01T11:30 (no time zone)');
  if (problems.length) throw fail(400, problems.join('; '));
  const length = minutes(start, end);
  if (length <= 0) throw fail(400, 'scheduled_end must be after scheduled_start');
  if (length > MAX_HOURS * 60) throw fail(400, `An operation can be at most ${MAX_HOURS} hours long`);
  return { start, end };
}

/**
 * Everything that would clash with an operation in [start, end): the room, the surgeon's other operations and
 * appointments, and the patient's other operations. Locks the room's and surgeon's rows of the day first
 * (via the doctor row), so two schedulers can't both take the same slot.
 */
async function clashes(client, { room, doctorId, nric, start, end, ignoreId = 0 }) {
  await client.query('SELECT 1 FROM doctors WHERE doctor_id = $1 FOR UPDATE', [doctorId]);
  const overlap = 'tsrange(o.scheduled_start, o.scheduled_end) && tsrange($2::timestamp, $3::timestamp)';
  const found = [];
  const fmt = (t) => String(t).slice(11, 16);
  for (const o of (await client.query(
    `SELECT o.operation_id, o.procedure_name, o.scheduled_start, o.scheduled_end FROM operations o
     WHERE o.operating_room = $1 AND o.operation_status <> 'Cancelled' AND o.operation_id <> $4 AND ${overlap}`,
    [room, start, end, ignoreId])).rows) {
    found.push(`${room} is booked for ${o.procedure_name} (operation ${o.operation_id}) ${fmt(o.scheduled_start)}-${fmt(o.scheduled_end)}`);
  }
  for (const o of (await client.query(
    `SELECT o.operation_id, o.procedure_name, o.operating_room, o.scheduled_start, o.scheduled_end FROM operations o
     WHERE o.doctor_id = $1 AND o.operation_status <> 'Cancelled' AND o.operation_id <> $4 AND ${overlap}`,
    [doctorId, start, end, ignoreId])).rows) {
    found.push(`the surgeon is operating then (${o.procedure_name}, operation ${o.operation_id}, ${o.operating_room ?? 'no room'}, ${fmt(o.scheduled_start)}-${fmt(o.scheduled_end)})`);
  }
  for (const a of (await client.query(
    `SELECT appointment_id, scheduled_time FROM appointments
     WHERE doctor_id = $1 AND appointment_status = 'Scheduled'
       AND tsrange(scheduled_time, scheduled_time + interval '${CLINIC.slotMinutes} minutes') && tsrange($2::timestamp, $3::timestamp)`,
    [doctorId, start, end])).rows) {
    found.push(`the surgeon has appointment ${a.appointment_id} at ${fmt(a.scheduled_time)} (reschedule it first)`);
  }
  for (const o of (await client.query(
    `SELECT o.operation_id, o.procedure_name FROM operations o
     WHERE o.nric = $1 AND o.operation_status <> 'Cancelled' AND o.operation_id <> $4 AND ${overlap}`,
    [nric, start, end, ignoreId])).rows) {
    found.push(`the patient is already in operation ${o.operation_id} (${o.procedure_name}) then`);
  }
  return found;
}

const WITH_NAMES = `
  SELECT o.*, p.full_name, d.doctor_name, d.department
  FROM operations o
  JOIN patients p ON p.nric = o.nric
  JOIN doctors d ON d.doctor_id = o.doctor_id`;

// GET /api/operations?status=&doctor_id=&room=&nric=&from=&to=   (from / to: dates, both included)
router.get('/', async (req, res, next) => {
  try {
    const str = (v) => (typeof v === 'string' ? v.trim() : '');
    const f = Object.fromEntries(['status', 'doctor_id', 'room', 'nric', 'from', 'to'].map((k) => [k, str(req.query[k])]));
    const problems = [];
    if (f.status && !STATUSES.includes(f.status)) problems.push(`status must be one of ${STATUSES.join(', ')}`);
    if (f.doctor_id && !ID_RE.test(f.doctor_id)) problems.push('doctor_id must be a positive whole number');
    if (f.room.length > 20 || f.nric.length > 9) problems.push('room or nric is too long');
    for (const k of ['from', 'to']) if (f[k] && !isRealDate(f[k])) problems.push(`${k} must be a date YYYY-MM-DD`);
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });
    const where = [];
    const values = [];
    const param = (v) => { values.push(v); return `$${values.length}`; };
    if (f.status) where.push(`o.operation_status = ${param(f.status)}`);
    if (f.doctor_id) where.push(`o.doctor_id = ${param(Number(f.doctor_id))}`);
    if (f.room) where.push(`o.operating_room = ${param(f.room)}`);
    if (f.nric) where.push(`o.nric = ${param(f.nric.toUpperCase())}`);
    if (f.from) where.push(`o.scheduled_end > ${param(f.from)}::date`);
    if (f.to) where.push(`o.scheduled_start < ${param(f.to)}::date + 1`);
    const result = await pool.query(
      `${WITH_NAMES} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.scheduled_start, o.operation_id`, values);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /api/operations/schedule?date=2026-12-01[&days=1..14]
// The operating schedule: every room (and every surgeon with work) with that period's operations in time order.
// Cancelled operations are left out. The frontend shows it by room or by surgeon.
router.get('/schedule', async (req, res, next) => {
  try {
    const date = String(req.query.date ?? '');
    const days = req.query.days === undefined ? 1 : Number(req.query.days);
    if (!isRealDate(date) || !Number.isInteger(days) || days < 1 || days > 14) {
      return res.status(400).json({ error: 'date (YYYY-MM-DD) is required; days must be 1 to 14' });
    }
    const ops = (await pool.query(
      `${WITH_NAMES}
       WHERE o.operation_status <> 'Cancelled'
         AND tsrange(o.scheduled_start, o.scheduled_end) && tsrange($1::date, $1::date + $2::int)
       ORDER BY o.scheduled_start, o.operation_id`, [date, days])).rows;
    const rooms = [...new Set([...OPERATING_ROOMS, ...ops.map((o) => o.operating_room).filter(Boolean)])].sort();
    const byRoom = rooms.map((room) => ({ room, operations: ops.filter((o) => o.operating_room === room) }));
    const noRoom = ops.filter((o) => !o.operating_room);
    if (noRoom.length) byRoom.push({ room: null, operations: noRoom });
    const surgeons = new Map();
    for (const o of ops) {
      if (!surgeons.has(o.doctor_id)) surgeons.set(o.doctor_id, { doctor_id: o.doctor_id, doctor_name: o.doctor_name, department: o.department, operations: [] });
      surgeons.get(o.doctor_id).operations.push(o);
    }
    res.json({
      date, days,
      by_room: byRoom,
      by_surgeon: [...surgeons.values()].sort((a, b) => a.doctor_name.localeCompare(b.doctor_name)),
      total: ops.length,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/operations/procedures: procedures done before, with their usual price and length (most common value),
// so the form can fill in the cost and the end time. Plus the list of operating rooms.
router.get('/procedures', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT procedure_name,
             mode() WITHIN GROUP (ORDER BY cost) AS usual_cost,
             mode() WITHIN GROUP (ORDER BY round(extract(epoch FROM scheduled_end - scheduled_start) / 60))::int AS usual_minutes,
             count(*)::int AS times_done
      FROM operations GROUP BY procedure_name ORDER BY procedure_name`);
    res.json({ procedures: result.rows, rooms: OPERATING_ROOMS });
  } catch (error) {
    next(error);
  }
});

// POST /api/operations  { nric, doctor_id, procedure_name, operating_room, scheduled_start, scheduled_end, cost? }
// Doctors and admins (auth.js POLICY). New operations start in the future, need a room, and must not clash.
router.post('/', async (req, res, next) => {
  try {
    const checked = checkBody('operations', req.body,
      ['nric', 'doctor_id', 'procedure_name', 'operating_room', 'scheduled_start', 'scheduled_end', 'cost'], { creating: true });
    if (checked.error) return res.status(400).json({ error: checked.error });
    const v = checked.values;
    if (!v.operating_room) return res.status(400).json({ error: 'operating_room is required to schedule an operation' });
    const { start, end } = checkTimes(req.body);
    const row = await inTransaction(async (client) => {
      const doctor = (await client.query('SELECT doctor_name, resigned_on FROM doctors WHERE doctor_id = $1', [v.doctor_id])).rows[0];
      if (!doctor) throw fail(400, `Doctor ${v.doctor_id} does not exist`);
      if (doctor.resigned_on) throw fail(400, `${doctor.doctor_name} has resigned and cannot be given new work`);
      if ((await client.query(`SELECT $1::timestamp <= ${NOW} AS past`, [start])).rows[0].past) {
        throw fail(400, 'An operation must be scheduled to start in the future');
      }
      const found = await clashes(client, { room: v.operating_room, doctorId: v.doctor_id, nric: v.nric, start, end });
      if (found.length) throw fail(409, `Clash: ${found.join('; ')}`);
      return (await client.query(
        `INSERT INTO operations (nric, doctor_id, procedure_name, operating_room, scheduled_start, scheduled_end, cost, operation_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Scheduled') RETURNING *`,
        [v.nric, v.doctor_id, v.procedure_name, v.operating_room, start, end, v.cost ?? null])).rows[0];
    });
    res.status(201).json(row);
  } catch (error) {
    next(error);
  }
});

/** A Scheduled operation, locked for changing, or a 400 / 404 / 409. */
async function lockOperation(client, id) {
  if (!ID_RE.test(id)) throw fail(400, 'operation_id must be a positive whole number');
  const op = (await client.query('SELECT * FROM operations WHERE operation_id = $1 FOR UPDATE', [Number(id)])).rows[0];
  if (!op) throw fail(404, 'Operation not found');
  return op;
}

// PATCH /api/operations/:id/reschedule  { scheduled_start, scheduled_end, operating_room?, doctor_id? }
// Only Scheduled operations; the new time, room or surgeon must not clash.
router.patch('/:id/reschedule', async (req, res, next) => {
  try {
    const { start, end } = checkTimes(req.body);
    const room = req.body?.operating_room;
    const newDoctor = req.body?.doctor_id;
    if (room !== undefined && !(typeof room === 'string' && room.trim() && room.length <= 20)) {
      return res.status(400).json({ error: 'operating_room must be text of 1-20 characters' });
    }
    if (newDoctor !== undefined && !(Number.isInteger(newDoctor) && newDoctor > 0)) {
      return res.status(400).json({ error: 'doctor_id must be a positive whole number' });
    }
    const row = await inTransaction(async (client) => {
      const op = await lockOperation(client, req.params.id);
      if (op.operation_status !== 'Scheduled') throw fail(409, `Operation ${op.operation_id} is ${op.operation_status}: only scheduled operations can be moved`);
      if ((await client.query(`SELECT $1::timestamp <= ${NOW} AS past`, [start])).rows[0].past) {
        throw fail(400, 'The new start must be in the future');
      }
      const target = { room: room?.trim() ?? op.operating_room, doctorId: newDoctor ?? op.doctor_id };
      if (!target.room) throw fail(400, 'operating_room is required');
      const found = await clashes(client, { ...target, nric: op.nric, start, end, ignoreId: op.operation_id });
      if (found.length) throw fail(409, `Clash: ${found.join('; ')}`);
      return (await client.query(
        `UPDATE operations SET scheduled_start = $2, scheduled_end = $3, operating_room = $4, doctor_id = $5
         WHERE operation_id = $1 RETURNING *`,
        [op.operation_id, start, end, target.room, target.doctorId])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/operations/:id/status  { operation_status }
// Scheduled -> In Progress or Cancelled; In Progress -> Completed or Cancelled. Completed and Cancelled are final.
// A completed operation is then offered at checkout (billing preview) with its cost.
router.patch('/:id/status', async (req, res, next) => {
  try {
    const status = req.body?.operation_status;
    if (!STATUSES.includes(status)) return res.status(400).json({ error: `operation_status must be one of ${STATUSES.join(', ')}` });
    const row = await inTransaction(async (client) => {
      const op = await lockOperation(client, req.params.id);
      if (!(NEXT_STATUS[op.operation_status] ?? []).includes(status)) {
        throw fail(409, `Can't go from ${op.operation_status} to ${status}`
          + (NEXT_STATUS[op.operation_status] ? ` (next: ${NEXT_STATUS[op.operation_status].join(' or ')})` : ' (it is final)'));
      }
      if (status === 'In Progress' && (await client.query(`SELECT $1::timestamp > ${NOW} + interval '1 hour' AS early`, [op.scheduled_start])).rows[0].early) {
        throw fail(409, 'This operation is more than an hour away: reschedule it to start earlier instead');
      }
      return (await client.query('UPDATE operations SET operation_status = $2 WHERE operation_id = $1 RETURNING *',
        [op.operation_id, status])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});
