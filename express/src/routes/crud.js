// Generic CRUD for every table: GET list, GET one, POST, PUT, PATCH, DELETE
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment } from '../admission-utils.js';
import { checkBody, checkKeys } from '../validation.js';

export const router = Router();

const entities = {
  patients: {
    table: 'patients',
    key: 'nric',
    columns: ['nric', 'full_name', 'dob', 'gender', 'blood_type', 'pre_existing_conditions'],
  },
  wards: {
    table: 'wards',
    key: 'ward_id',
    columns: ['floor', 'unit', 'ward_class', 'bed_capacity', 'daily_rate'],
  },
  doctors: {
    table: 'doctors',
    key: 'doctor_id',
    columns: ['doctor_name', 'department', 'contact', 'resigned_on'], // resigned_on: db/staff.sql (2.4)
  },
  beds: {
    table: 'beds',
    key: 'bed_id',
    columns: ['ward_id', 'occupancy_status'],
  },
  nurses: {
    table: 'nurses',
    key: 'nurse_id',
    columns: ['nurse_name', 'contact', 'ward_id', 'resigned_on'],
  },
  admissions: {
    table: 'admissions',
    key: 'admission_id',
    columns: ['nric', 'bed_id', 'datetime_in', 'datetime_out', 'admission_status'],
  },
  appointments: {
    table: 'appointments',
    key: 'appointment_id',
    columns: ['nric', 'doctor_id', 'scheduled_time', 'appointment_type', 'urgency', 'appointment_status'],
  },
  operations: {
    table: 'operations',
    key: 'operation_id',
    columns: ['nric', 'doctor_id', 'procedure_name', 'operating_room', 'scheduled_start', 'scheduled_end', 'cost', 'operation_status'],
  },
  invoices: {
    table: 'invoices',
    key: 'invoice_id',
    columns: ['admission_id', 'payment_status'],
  },
  prescriptions: {
    table: 'prescriptions',
    key: 'prescription_id',
    columns: ['nric', 'doctor_id', 'medication', 'cost'],
  },
  invoiceoperations: {
    table: 'invoiceoperations',
    key: ['invoice_id', 'operation_id'],
    columns: ['invoice_id', 'operation_id', 'cost'],
  },
  invoiceprescriptions: {
    table: 'invoiceprescriptions',
    key: ['invoice_id', 'prescription_id'],
    columns: ['invoice_id', 'prescription_id', 'cost'],
  },
  invoicebeds: {
    table: 'invoicebeds',
    key: ['invoice_id', 'bed_id'],
    columns: ['invoice_id', 'bed_id', 'cost'],
  },
  invoiceappointment: {
    table: 'invoiceappointment',
    key: ['invoice_id', 'appointment_id'],
    columns: ['invoice_id', 'appointment_id', 'cost'],
  },
  patientnurses: {
    table: 'patientnurses',
    key: ['nric', 'nurse_id'],
    columns: ['nric', 'nurse_id'],
  },
  doctorwards: {
    table: 'doctorwards',
    key: ['doctor_id', 'ward_id'],
    columns: ['doctor_id', 'ward_id'],
  },
};

// Columns a request may set (keys only on create), checked and cleaned by validation.js.
// Returns { columns, values } or sends a 400 and returns null.
function checkedBody(name, entity, req, res, creating = false) {
  const settable = entity.columns.filter((column) => creating || ![entity.key].flat().includes(column));
  const checked = checkBody(name, req.body, settable, { creating });
  if (checked.error) {
    res.status(400).json({ error: checked.error });
    return null;
  }
  return { columns: checked.columns, values: checked.columns.map((column) => checked.values[column]) };
}

function getKeyParams(entity, req) {
  return [entity.key].flat().map((key) => req.params[key]);
}

router.get('/wards/availability', async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM v_ward_occupancy ORDER BY ward_id');
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// HTA 2.4: every ward with its free beds and its staff (doctors and nurses), from v_ward_staffing.
// Optional ?ward_id=3 for one ward. Defined before the generic /wards/:ward_id routes below.
router.get('/wards/staffing', async (req, res, next) => {
  try {
    const { ward_id: wardId } = req.query;
    if (wardId !== undefined && !(typeof wardId === 'string' && /^[1-9]\d{0,8}$/.test(wardId))) {
      return res.status(400).json({ error: 'ward_id must be a positive whole number' });
    }
    const result = wardId === undefined
      ? await pool.query('SELECT * FROM v_ward_staffing ORDER BY ward_id')
      : await pool.query('SELECT * FROM v_ward_staffing WHERE ward_id = $1', [Number(wardId)]);
    if (wardId !== undefined && !result.rowCount) return res.status(404).json({ error: 'Ward not found' });
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

for (const [name, entity] of Object.entries(entities)) {
  router.get(`/${name}`, async (_req, res, next) => {
    try {
      const result = await pool.query(`SELECT * FROM ${entity.table} ORDER BY 1`);
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  // e.g. '/:ward_id', or '/:doctor_id/:ward_id' for a two-part key (each part already starts with '/')
  const keyPath = [entity.key].flat().map((key) => `/:${key}`).join('');

  // Reject malformed ids in the URL (e.g. /beds/abc) before any query runs.
  router.all(`/${name}${keyPath}`, (req, res, next) => {
    const problem = checkKeys(name, [entity.key].flat(), getKeyParams(entity, req));
    if (problem) return res.status(400).json({ error: problem });
    next();
  });

  router.get(`/${name}${keyPath}`, async (req, res, next) => {
    try {
      const keys = [entity.key].flat();
      const values = getKeyParams(entity, req);
      const where = keys.map((key, index) => `${key} = $${index + 1}`).join(' AND ');
      const result = await pool.query(`SELECT * FROM ${entity.table} WHERE ${where}`, values);
      if (!result.rowCount) return res.status(404).json({ error: `${name} not found` });
      const row = result.rows[0];
      res.json(name === 'admissions' ? hideStaffAssessment(row, req.user) : row);
    } catch (error) {
      next(error);
    }
  });

  router.post(`/${name}`, async (req, res, next) => {
    try {
      const body = checkedBody(name, entity, req, res, true);
      if (!body) return;
      const { columns, values } = body;
      const placeholders = values.map((_value, index) => `$${index + 1}`).join(', ');
      const returning = [entity.key].flat().join(', ');
      const result = await pool.query(
        `INSERT INTO ${entity.table} (${columns.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        values,
      );
      res.status(201).json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.put(`/${name}${keyPath}`, async (req, res, next) => {
    try {
      const body = checkedBody(name, entity, req, res);
      if (!body) return;
      const { columns } = body;
      const keys = [entity.key].flat();
      const keyValues = getKeyParams(entity, req);
      const set = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
      const where = keys.map((key, index) => `${key} = $${columns.length + index + 1}`).join(' AND ');
      const values = [...body.values, ...keyValues];
      const result = await pool.query(
        `UPDATE ${entity.table} SET ${set} WHERE ${where} RETURNING *`,
        values,
      );
      if (!result.rowCount) return res.status(404).json({ error: `${name} not found` });
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.patch(`/${name}${keyPath}`, async (req, res, next) => {
    try {
      const body = checkedBody(name, entity, req, res);
      if (!body) return;
      const { columns } = body;
      const keys = [entity.key].flat();
      const keyValues = getKeyParams(entity, req);
      const set = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
      const where = keys.map((key, index) => `${key} = $${columns.length + index + 1}`).join(' AND ');
      const values = [...body.values, ...keyValues];
      const result = await pool.query(
        `UPDATE ${entity.table} SET ${set} WHERE ${where} RETURNING *`,
        values,
      );
      if (!result.rowCount) return res.status(404).json({ error: `${name} not found` });
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.delete(`/${name}${keyPath}`, async (req, res, next) => {
    try {
      const keys = [entity.key].flat();
      const values = getKeyParams(entity, req);
      const where = keys.map((key, index) => `${key} = $${index + 1}`).join(' AND ');
      const result = await pool.query(`DELETE FROM ${entity.table} WHERE ${where}`, values);
      if (!result.rowCount) return res.status(404).json({ error: `${name} not found` });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });
}
