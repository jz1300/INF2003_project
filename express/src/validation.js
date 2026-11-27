// Server-side input validation (HTA 4.3) for the generic CRUD routes in crud.js.
// The browser forms validate too, but anyone can call the API directly, so the
// server checks every value before it reaches SQL. The database's own
// constraints (CHECK, FOREIGN KEY, NOT NULL) remain the last line of defence.
//
// Rules mirror db/schema.sql: lengths = VARCHAR sizes, lists = CHECK constraints.

const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const PHONE_RE = /^\+?\d[\d -]{2,18}$/;
const MAX_INT = 2147483647;

const ok = (value) => ({ value });
const fail = (error) => ({ error });

// ---------------------------------------------------------------------------
// Rule builders: each returns (value) => { value } | { error }
// ---------------------------------------------------------------------------
const nric = () => (v) => {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return NRIC_RE.test(s) ? ok(s) : fail('must be an NRIC/FIN like S1234567A');
};

const text = (max) => (v) => (typeof v === 'string' && v.trim() && v.length <= max
  ? ok(v.trim())
  : fail(`must be text of 1-${max} characters`));

const int = (min, max) => (v) => {
  const n = typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : v;
  return Number.isInteger(n) && n >= min && n <= max ? ok(n) : fail(`must be a whole number from ${min} to ${max}`);
};
const id = () => int(1, MAX_INT);

const oneOf = (list) => (v) => (list.includes(v) ? ok(v) : fail(`must be one of ${list.join(', ')}`));

const date = ({ notFuture = false } = {}) => (v) => {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return fail('must be a date YYYY-MM-DD');
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return fail('is not a real date');
  // A DATE has no time zone: "today" in Singapore (UTC+8) can still be yesterday in UTC, so allow
  // a date up to 14 hours ahead of UTC (the furthest-ahead time zone) before calling it the future.
  if (notFuture && d.getTime() > Date.now() + 14 * 3600e3) return fail('cannot be in the future');
  if (d.getUTCFullYear() < 1900) return fail('is too far in the past');
  return ok(v);
};

const timestamp = () => (v) => (typeof v === 'string' && TIMESTAMP_RE.test(v.trim()) && !Number.isNaN(Date.parse(v.trim().replace(' ', 'T')))
  ? ok(v.trim())
  : fail('must be a date-time like 2026-11-21T14:30'));

const money = () => (v) => {
  const n = typeof v === 'string' && /^\d+(\.\d{1,2})?$/.test(v.trim()) ? Number(v) : v;
  // At most 2 decimals. Compare with a tolerance: 18.4 * 100 is 1839.9999999999998 in floating point.
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 99999999.99 && Math.abs(Math.round(n * 100) - n * 100) < 1e-6
    ? ok(n)
    : fail('must be an amount of 0 or more with at most 2 decimals');
};

const phone = () => (v) => (typeof v === 'string' && PHONE_RE.test(v.trim()) ? ok(v.trim()) : fail('must be a phone number'));

const nullable = (rule) => (v) => (v === null ? ok(null) : rule(v));

// ---------------------------------------------------------------------------
// Per-table rules (keys = crud.js entity names)
// required = NOT NULL columns without a default, checked on create only
// ---------------------------------------------------------------------------
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const TABLE_RULES = {
  patients: {
    required: ['nric', 'full_name', 'dob'],
    fields: {
      nric: nric(),
      full_name: text(100),
      dob: date({ notFuture: true }),
      gender: nullable(oneOf(['Female', 'Male', 'Other'])),
      blood_type: nullable(oneOf(BLOOD_TYPES)),
      pre_existing_conditions: nullable(text(2000)),
    },
  },
  wards: {
    required: ['floor', 'unit', 'ward_class', 'bed_capacity', 'daily_rate'],
    fields: { floor: int(-5, 200), unit: int(0, 9999), ward_class: text(3), bed_capacity: int(0, 1000), daily_rate: money() },
  },
  doctors: {
    required: ['doctor_name'],
    // resigned_on: the day they left (null = still working); see db/staff.sql
    fields: { doctor_name: text(100), department: nullable(text(50)), contact: nullable(phone()), resigned_on: nullable(date({ notFuture: true })) },
  },
  beds: {
    required: ['ward_id'],
    fields: { ward_id: id(), occupancy_status: oneOf(['Available', 'Occupied', 'Maintenance']) },
  },
  nurses: {
    required: ['nurse_name'],
    fields: { nurse_name: text(100), contact: nullable(phone()), ward_id: nullable(id()), resigned_on: nullable(date({ notFuture: true })) },
  },
  admissions: {
    required: ['nric', 'datetime_in'],
    fields: {
      nric: nric(),
      bed_id: nullable(id()),
      datetime_in: timestamp(),
      datetime_out: nullable(timestamp()),
      admission_status: oneOf(['Admitted', 'Discharged', 'Pending']),
    },
  },
  appointments: {
    required: ['nric', 'doctor_id', 'scheduled_time'],
    fields: {
      nric: nric(),
      doctor_id: id(),
      scheduled_time: timestamp(),
      appointment_type: oneOf(['New', 'Follow-up', 'Referral']),
      urgency: oneOf(['low', 'medium', 'high', 'critical']),
      appointment_status: oneOf(['Scheduled', 'Completed', 'Cancelled', 'No-show']),
    },
  },
  operations: {
    required: ['nric', 'doctor_id', 'procedure_name', 'scheduled_start', 'scheduled_end'],
    fields: {
      nric: nric(),
      doctor_id: id(),
      procedure_name: text(100),
      operating_room: nullable(text(20)),
      scheduled_start: timestamp(),
      scheduled_end: timestamp(),   // must be after scheduled_start (CHECK chk_op_times)
      cost: nullable(money()),
      operation_status: oneOf(['Scheduled', 'In Progress', 'Completed', 'Cancelled']),
    },
  },
  invoices: {
    required: [],
    fields: { admission_id: nullable(id()), payment_status: oneOf(['Unpaid', 'Partial', 'Paid']) },
  },
  prescriptions: {
    required: ['nric', 'doctor_id', 'medication'],
    fields: { nric: nric(), doctor_id: id(), medication: text(100), cost: nullable(money()) },
  },
  invoiceoperations: {
    required: ['invoice_id', 'operation_id'],
    fields: { invoice_id: id(), operation_id: id(), cost: money() },
  },
  invoiceprescriptions: {
    required: ['invoice_id', 'prescription_id'],
    fields: { invoice_id: id(), prescription_id: id(), cost: money() },
  },
  invoicebeds: {
    required: ['invoice_id', 'bed_id'],
    fields: { invoice_id: id(), bed_id: id(), cost: money() },
  },
  invoiceappointment: {
    required: ['invoice_id', 'appointment_id'],
    fields: { invoice_id: id(), appointment_id: id(), cost: money() },
  },
  patientnurses: {
    required: ['nric', 'nurse_id'],
    fields: { nric: nric(), nurse_id: id() },
  },
  doctorwards: {
    required: ['doctor_id', 'ward_id'],
    fields: { doctor_id: id(), ward_id: id() },
  },
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Check a request body for table `name`.
 * `columns` = the columns this request may set (crud.js decides, e.g. no keys on update).
 * Returns { columns, values } with cleaned values (trimmed, NRIC upper-cased,
 * numbers parsed), or { error } listing every problem.
 */
export function checkBody(name, body, columns, { creating = false } = {}) {
  const rules = TABLE_RULES[name];
  if (!isPlainObject(body)) return { error: 'Request body must be a JSON object' };
  if (!rules) return { error: `No validation rules for ${name}` }; // fail closed
  const present = columns.filter((column) => Object.hasOwn(body, column));
  const problems = [];
  if (creating) {
    for (const column of rules.required) {
      if (!Object.hasOwn(body, column) || body[column] === null) problems.push(`${column} is required`);
    }
  }
  const values = {};
  for (const column of present) {
    if (creating && rules.required.includes(column) && body[column] === null) continue; // already reported
    const rule = rules.fields[column];
    const result = rule ? rule(body[column]) : fail('is not allowed');
    if (result.error) problems.push(`${column} ${result.error}`);
    else values[column] = result.value;
  }
  if (problems.length) return { error: problems.join('; ') };
  if (!present.length) return { error: 'No valid fields supplied' };
  return { columns: present, values };
}

/** Check URL key values (e.g. /patients/:nric, /beds/:bed_id). Returns an error message or null. */
export function checkKeys(name, keys, values) {
  const rules = TABLE_RULES[name];
  if (!rules) return `No validation rules for ${name}`;
  const problems = keys.flatMap((key, i) => {
    // Generated ids (bed_id, ward_id, ...) are not settable columns, so have no field rule.
    const rule = rules.fields[key] ?? id();
    const result = rule(values[i]);
    // URL keys must already be in canonical form (e.g. upper-case NRIC), since they are used as-is.
    if (result.error) return [`${key} ${result.error}`];
    return String(result.value) === values[i] ? [] : [`${key} must be written as ${result.value}`];
  });
  return problems.length ? problems.join('; ') : null;
}
