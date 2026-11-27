// Appointments (HTA 2.3): search and filter, a doctor's day in 30-minute slots,
// and booking, rescheduling, cancelling and recording the outcome.
//
// Clinic rules: weekdays, 09:00 to 17:00, 30-minute slots (09:00, 09:30, ... 16:30).
// Times are the clinic's local wall-clock time (the column is TIMESTAMP without a zone), so "now"
// is taken in CLINIC_TIMEZONE. The database enforces the slot grid (chk_appt_slot), no double booking
// (appointments_doctor_slot_exclusion), and no new work for resigned doctors or archived patients.
import { Router } from 'express';
import { pool } from '../db.js';
import { checkBody } from '../validation.js';

export const router = Router();

export const CLINIC = { open: 9, close: 17, slotMinutes: 30, timezone: process.env.CLINIC_TIMEZONE || 'Asia/Singapore' };
const SLOTS_PER_DAY = ((CLINIC.close - CLINIC.open) * 60) / CLINIC.slotMinutes;
const STATUSES = ['Scheduled', 'Completed', 'Cancelled', 'No-show'];
const TYPES = ['New', 'Follow-up', 'Referral'];
const URGENCIES = ['low', 'medium', 'high', 'critical'];
const LOCAL_TIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::00)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[1-9]\d{0,8}$/;
const NOW = `(now() AT TIME ZONE '${CLINIC.timezone.replace(/'/g, '')}')`;   // clinic's local time

const pad = (n) => String(n).padStart(2, '0');
const isRealDate = (s) => {
  const t = DATE_RE.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;   // NaN for 2026-13-01
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};

/** Problem with a requested time, or null. Puts the canonical 'YYYY-MM-DD HH:MM:00' in `out.time`. */
function checkSlotTime(value, out) {
  const m = typeof value === 'string' ? LOCAL_TIME_RE.exec(value.trim()) : null;
  if (!m || !isRealDate(m[1])) return 'scheduled_time must be a local date-time like 2026-12-01T10:30 (no time zone)';
  const [hour, minute] = [Number(m[2]), Number(m[3])];
  if (minute % CLINIC.slotMinutes) return `scheduled_time must start on a ${CLINIC.slotMinutes}-minute slot (e.g. 10:00 or 10:30)`;
  if (hour < CLINIC.open || hour >= CLINIC.close) return `the clinic books ${pad(CLINIC.open)}:00 to ${pad(CLINIC.close)}:00 only`;
  const weekday = new Date(`${m[1]}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return 'the clinic is closed on weekends';
  out.time = `${m[1]} ${pad(hour)}:${pad(minute)}:00`;
  return null;
}

// app.js answers errors carrying visitStatus with that status and message.
const fail = (status, message) => Object.assign(new Error(message), { visitStatus: status });

/**
 * Checks that need the database, inside the booking transaction:
 * the slot is in the future, the doctor exists and works here, isn't in surgery then,
 * and neither the doctor nor the patient has another appointment at that time.
 * Locks the doctor row so two bookings for the same doctor run one after the other.
 */
async function checkBookable(client, { doctorId, nric, time, ignoreId = 0 }) {
  const doctor = (await client.query(
    'SELECT doctor_id, doctor_name, resigned_on FROM doctors WHERE doctor_id = $1 FOR UPDATE', [doctorId])).rows[0];
  if (!doctor) throw fail(400, `Doctor ${doctorId} does not exist`);
  if (doctor.resigned_on) throw fail(400, `${doctor.doctor_name} has resigned and cannot take appointments`);
  const { past } = (await client.query(`SELECT $1::timestamp <= ${NOW} AS past`, [time])).rows[0];
  if (past) throw fail(400, 'That slot is in the past: choose a later time');
  const surgery = (await client.query(
    `SELECT operation_id, procedure_name FROM operations
     WHERE doctor_id = $1 AND operation_status IN ('Scheduled','In Progress')
       AND tsrange(scheduled_start, scheduled_end) && tsrange($2::timestamp, $2::timestamp + interval '${CLINIC.slotMinutes} minutes')
     LIMIT 1`, [doctorId, time])).rows[0];
  if (surgery) throw fail(409, `${doctor.doctor_name} is in surgery then (${surgery.procedure_name}, operation ${surgery.operation_id})`);
  const taken = (await client.query(
    `SELECT appointment_id FROM appointments
     WHERE doctor_id = $1 AND scheduled_time = $2 AND appointment_status = 'Scheduled' AND appointment_id <> $3`,
    [doctorId, time, ignoreId])).rows[0];
  if (taken) throw fail(409, `${doctor.doctor_name} already has an appointment at that time`);
  const clash = (await client.query(
    `SELECT appointment_id FROM appointments
     WHERE nric = $1 AND scheduled_time = $2 AND appointment_status = 'Scheduled' AND appointment_id <> $3`,
    [nric, time, ignoreId])).rows[0];
  if (clash) throw fail(409, `The patient already has appointment ${clash.appointment_id} at that time`);
}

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

const WITH_NAMES = `
  SELECT ap.*, p.full_name, d.doctor_name, d.department
  FROM appointments ap
  JOIN patients p ON p.nric = ap.nric
  JOIN doctors d ON d.doctor_id = ap.doctor_id`;

// GET /api/appointments?status=&doctor_id=&nric=&q=&from=&to=&type=&urgency=
// from / to are dates (YYYY-MM-DD, both included). q searches the patient's name or NRIC.
router.get('/', async (req, res, next) => {
  try {
    const str = (v) => (typeof v === 'string' ? v.trim() : '');
    const f = Object.fromEntries(['status', 'doctor_id', 'nric', 'q', 'from', 'to', 'type', 'urgency'].map((k) => [k, str(req.query[k])]));
    const problems = [];
    if (f.status && !STATUSES.includes(f.status)) problems.push(`status must be one of ${STATUSES.join(', ')}`);
    if (f.type && !TYPES.includes(f.type)) problems.push(`type must be one of ${TYPES.join(', ')}`);
    if (f.urgency && !URGENCIES.includes(f.urgency)) problems.push(`urgency must be one of ${URGENCIES.join(', ')}`);
    if (f.doctor_id && !ID_RE.test(f.doctor_id)) problems.push('doctor_id must be a positive whole number');
    for (const k of ['from', 'to']) if (f[k] && !isRealDate(f[k])) problems.push(`${k} must be a date YYYY-MM-DD`);
    if (f.q.length > 100 || f.nric.length > 9) problems.push('q or nric is too long');
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });

    const where = [];
    const values = [];
    const param = (v) => { values.push(v); return `$${values.length}`; };
    if (f.status) where.push(`ap.appointment_status = ${param(f.status)}`);
    if (f.type) where.push(`ap.appointment_type = ${param(f.type)}`);
    if (f.urgency) where.push(`ap.urgency = ${param(f.urgency)}`);
    if (f.doctor_id) where.push(`ap.doctor_id = ${param(Number(f.doctor_id))}`);
    if (f.nric) where.push(`ap.nric = ${param(f.nric.toUpperCase())}`);
    if (f.from) where.push(`ap.scheduled_time >= ${param(f.from)}::date`);
    if (f.to) where.push(`ap.scheduled_time < ${param(f.to)}::date + 1`);
    if (f.q) {
      const like = param(`%${f.q}%`);
      where.push(`(ap.nric ILIKE ${like} OR p.full_name ILIKE ${like})`);
    }
    const result = await pool.query(
      `${WITH_NAMES} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ap.scheduled_time, ap.appointment_id`,
      values,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET /api/appointments/slots?doctor_id=3&date=2026-12-01
// The doctor's day, one entry per 30-minute slot: free, or what fills it (an appointment, an operation),
// or why it can't be booked (past, resigned). Used to offer free slots and as the doctor's schedule.
router.get('/slots', async (req, res, next) => {
  try {
    const doctorId = String(req.query.doctor_id ?? '');
    const date = String(req.query.date ?? '');
    if (!ID_RE.test(doctorId) || !isRealDate(date)) {
      return res.status(400).json({ error: 'doctor_id (a whole number) and date (YYYY-MM-DD) are required' });
    }
    const doctor = (await pool.query('SELECT doctor_id, doctor_name, department, resigned_on FROM doctors WHERE doctor_id = $1',
      [Number(doctorId)])).rows[0];
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const closed = weekday === 0 || weekday === 6;

    const [appointments, operations, now] = await Promise.all([
      pool.query(
        `SELECT ap.appointment_id, ap.nric, p.full_name, ap.scheduled_time, ap.appointment_type, ap.urgency, ap.appointment_status
         FROM appointments ap JOIN patients p ON p.nric = ap.nric
         WHERE ap.doctor_id = $1 AND ap.scheduled_time >= $2::date AND ap.scheduled_time < $2::date + 1
           AND ap.appointment_status <> 'Cancelled'
         ORDER BY ap.scheduled_time`, [doctor.doctor_id, date]),
      pool.query(
        `SELECT operation_id, nric, procedure_name, operating_room, scheduled_start, scheduled_end, operation_status
         FROM operations
         WHERE doctor_id = $1 AND operation_status <> 'Cancelled'
           AND tsrange(scheduled_start, scheduled_end) && tsrange($2::date, $2::date + 1)
         ORDER BY scheduled_start`, [doctor.doctor_id, date]),
      pool.query(`SELECT to_char(${NOW}, 'YYYY-MM-DD HH24:MI:SS') AS now`),
    ]);
    const nowLocal = now.rows[0].now;
    const slots = closed ? [] : Array.from({ length: SLOTS_PER_DAY }, (_, i) => {
      const minutes = CLINIC.open * 60 + i * CLINIC.slotMinutes;
      const start = `${date} ${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;
      const endMin = minutes + CLINIC.slotMinutes;
      const end = `${date} ${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}:00`;
      const appointment = appointments.rows.find((a) => a.scheduled_time.startsWith(start.slice(0, 16)));
      const operation = operations.rows.find((o) => o.scheduled_start < end && start < o.scheduled_end);
      const reason = appointment ? 'booked' : operation ? 'surgery' : doctor.resigned_on ? 'resigned' : start <= nowLocal ? 'past' : null;
      return {
        time: start.slice(0, 16).replace(' ', 'T'),
        available: reason === null,
        reason,
        appointment: appointment ?? null,
        operation: operation ?? null,
      };
    });
    res.json({
      doctor, date, closed, slot_minutes: CLINIC.slotMinutes,
      free: slots.filter((s) => s.available).length,
      slots,
      operations: operations.rows,   // the day's operations in full (they can start before 09:00 or end after 17:00)
    });
  } catch (error) {
    next(error);
  }
});

// Which department fits a patient's condition (pre_existing_conditions or the latest triage assessment).
const CONDITION_DEPARTMENT = [
  [/heart|cardi|cholesterol|hypertension|blood pressure|chest pain|palpitation/i, 'Cardiology'],
  [/arthritis|fracture|bone|joint|knee|hip|back pain|sprain/i, 'Orthopedics'],
  [/stroke|seizure|epilep|migraine|headache|neuro|dizz|numb/i, 'Neurology'],
  [/append|hernia|gall|abdominal|wound|lump/i, 'General Surgery'],
];
// How soon each urgency should be seen (calendar days from now)
const URGENCY_DAYS = { critical: 1, high: 3, medium: 7, low: 14 };

// GET /api/appointments/suggest?nric=S1234567A&urgency=high[&department=Cardiology][&doctor_id=3]
// HTA 2.3 "offer slots based on the patient's condition, urgency and the doctor's availability":
// - condition -> department (children under 16 -> Pediatrics), unless department or doctor_id is given;
// - urgency -> how soon (critical 1 day, high 3, medium 7, low 14);
// - availability -> the earliest free slots of that department's working doctors in that window
//   (no Scheduled appointment, no operation, in the future), built with generate_series.
router.get('/suggest', async (req, res, next) => {
  try {
    const nric = String(req.query.nric ?? '').trim().toUpperCase();
    const urgency = String(req.query.urgency ?? 'low');
    const doctorId = req.query.doctor_id === undefined || req.query.doctor_id === '' ? null : String(req.query.doctor_id);
    let department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
    if (!/^[STFGM]\d{7}[A-Z]$/.test(nric)) return res.status(400).json({ error: 'nric must be an NRIC/FIN like S1234567A' });
    if (!Object.hasOwn(URGENCY_DAYS, urgency)) return res.status(400).json({ error: `urgency must be one of ${URGENCIES.join(', ')}` });
    if (doctorId !== null && !ID_RE.test(doctorId)) return res.status(400).json({ error: 'doctor_id must be a positive whole number' });
    if (department.length > 50) return res.status(400).json({ error: 'department is too long' });

    const patient = (await pool.query(
      `SELECT p.nric, p.full_name, p.dob, p.pre_existing_conditions, date_part('year', age(p.dob))::int AS age_years,
         (SELECT a.assessed_condition FROM admissions a WHERE a.nric = p.nric AND a.assessed_condition IS NOT NULL
          ORDER BY a.assessed_at DESC NULLS LAST LIMIT 1) AS last_assessed
       FROM patients p WHERE p.nric = $1`, [nric])).rows[0];
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    let reason;
    if (doctorId) reason = 'the chosen doctor';
    else if (department) reason = `${department} (chosen)`;
    else {
      const condition = [patient.last_assessed, patient.pre_existing_conditions].filter(Boolean).join('; ');
      const match = CONDITION_DEPARTMENT.find(([re]) => re.test(condition));
      if (patient.age_years < 16) [department, reason] = ['Pediatrics', `patient is ${patient.age_years} years old`];
      else if (match) [department, reason] = [match[1], `condition: ${condition}`];
      else [department, reason] = ['Internal Medicine', condition ? `condition: ${condition}` : 'no condition on record'];
    }

    const days = URGENCY_DAYS[urgency];
    const find = (withinDays) => pool.query(
      `WITH win AS (
         SELECT ${NOW} AS now_local, (${NOW})::date + $1::int AS last_day
       ), candidates AS (
         SELECT d.doctor_id, d.doctor_name, d.department, gs AS slot
         FROM doctors d, win,
              generate_series(win.now_local::date + time '${pad(CLINIC.open)}:00',
                              win.last_day + time '${pad(CLINIC.close)}:00' - interval '${CLINIC.slotMinutes} minutes',
                              interval '${CLINIC.slotMinutes} minutes') AS gs
         WHERE d.resigned_on IS NULL
           AND ($2::int IS NULL OR d.doctor_id = $2) AND ($2::int IS NOT NULL OR d.department = $3)
           AND extract(isodow FROM gs) < 6
           AND gs::time >= time '${pad(CLINIC.open)}:00' AND gs::time < time '${pad(CLINIC.close)}:00'
           AND gs > win.now_local
       )
       SELECT c.doctor_id, c.doctor_name, c.department, to_char(c.slot, 'YYYY-MM-DD"T"HH24:MI') AS time
       FROM candidates c
       WHERE NOT EXISTS (SELECT 1 FROM appointments a WHERE a.doctor_id = c.doctor_id
                           AND a.scheduled_time = c.slot AND a.appointment_status = 'Scheduled')
         AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.nric = $4
                           AND a.scheduled_time = c.slot AND a.appointment_status = 'Scheduled')
         AND NOT EXISTS (SELECT 1 FROM operations o WHERE o.doctor_id = c.doctor_id
                           AND o.operation_status IN ('Scheduled','In Progress')
                           AND tsrange(o.scheduled_start, o.scheduled_end)
                               && tsrange(c.slot, c.slot + interval '${CLINIC.slotMinutes} minutes'))
       ORDER BY c.slot, c.doctor_id
       LIMIT 8`, [withinDays, doctorId === null ? null : Number(doctorId), department, nric]);
    let result = await find(days);
    const withinWindow = result.rowCount > 0;
    if (!withinWindow) result = await find(28);   // nothing soon enough: show the earliest anyway
    res.json({
      patient: { nric: patient.nric, full_name: patient.full_name, age_years: patient.age_years },
      urgency, within_days: days, within_window: withinWindow,
      department: doctorId ? null : department, reason,
      suggestions: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/appointments  { nric, doctor_id, scheduled_time: '2026-12-01T10:30', appointment_type?, urgency? }
router.post('/', async (req, res, next) => {
  try {
    const checked = checkBody('appointments', req.body,
      ['nric', 'doctor_id', 'scheduled_time', 'appointment_type', 'urgency'], { creating: true });
    if (checked.error) return res.status(400).json({ error: checked.error });
    const slot = {};
    const problem = checkSlotTime(req.body.scheduled_time, slot);
    if (problem) return res.status(400).json({ error: problem });
    const v = checked.values;
    const row = await inTransaction(async (client) => {
      await checkBookable(client, { doctorId: v.doctor_id, nric: v.nric, time: slot.time });
      return (await client.query(
        `INSERT INTO appointments (nric, doctor_id, scheduled_time, appointment_type, urgency, appointment_status)
         VALUES ($1, $2, $3, COALESCE($4, 'New'), COALESCE($5, 'low'), 'Scheduled') RETURNING *`,
        [v.nric, v.doctor_id, slot.time, v.appointment_type ?? null, v.urgency ?? null])).rows[0];
    });
    res.status(201).json(row);
  } catch (error) {
    next(error);
  }
});

/** Load a Scheduled appointment for changing (locks it), or throw 400 / 404 / 409. */
async function scheduledAppointment(client, id) {
  if (!ID_RE.test(id)) throw fail(400, 'appointment_id must be a positive whole number');
  const row = (await client.query('SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [Number(id)])).rows[0];
  if (!row) throw fail(404, 'Appointment not found');
  if (row.appointment_status !== 'Scheduled') {
    throw fail(409, `Appointment ${id} is ${row.appointment_status}: only scheduled appointments can be changed`);
  }
  return row;
}

// PATCH /api/appointments/:id/reschedule  { scheduled_time, doctor_id? }  (same doctor unless doctor_id is given)
router.patch('/:id/reschedule', async (req, res, next) => {
  try {
    const slot = {};
    const problem = checkSlotTime(req.body?.scheduled_time, slot);
    if (problem) return res.status(400).json({ error: problem });
    const newDoctor = req.body?.doctor_id;
    if (newDoctor !== undefined && !(Number.isInteger(newDoctor) && newDoctor > 0)) {
      return res.status(400).json({ error: 'doctor_id must be a positive whole number' });
    }
    const row = await inTransaction(async (client) => {
      const appt = await scheduledAppointment(client, req.params.id);
      const doctorId = newDoctor ?? appt.doctor_id;
      if (doctorId === appt.doctor_id && appt.scheduled_time.startsWith(slot.time.slice(0, 16))) {
        throw fail(400, 'That is the current time: choose a different slot');
      }
      await checkBookable(client, { doctorId, nric: appt.nric, time: slot.time, ignoreId: appt.appointment_id });
      return (await client.query(
        'UPDATE appointments SET scheduled_time = $2, doctor_id = $3 WHERE appointment_id = $1 RETURNING *',
        [appt.appointment_id, slot.time, doctorId])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/appointments/:id/cancel   frees the slot; the row is kept as Cancelled
router.patch('/:id/cancel', async (req, res, next) => {
  try {
    const row = await inTransaction(async (client) => {
      const appt = await scheduledAppointment(client, req.params.id);
      return (await client.query(
        `UPDATE appointments SET appointment_status = 'Cancelled' WHERE appointment_id = $1 RETURNING *`,
        [appt.appointment_id])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/appointments/:id/outcome  { appointment_status: 'Completed' | 'No-show' }, once the time has come
router.patch('/:id/outcome', async (req, res, next) => {
  try {
    const status = req.body?.appointment_status;
    if (!['Completed', 'No-show'].includes(status)) {
      return res.status(400).json({ error: 'appointment_status must be Completed or No-show' });
    }
    const row = await inTransaction(async (client) => {
      const appt = await scheduledAppointment(client, req.params.id);
      const { future } = (await client.query(`SELECT $1::timestamp > ${NOW} AS future`, [appt.scheduled_time])).rows[0];
      if (future) throw fail(409, 'This appointment has not started yet: cancel or reschedule it instead');
      return (await client.query(
        'UPDATE appointments SET appointment_status = $2 WHERE appointment_id = $1 RETURNING *',
        [appt.appointment_id, status])).rows[0];
    });
    res.json(row);
  } catch (error) {
    next(error);
  }
});
