// Generic CRUD for every table: GET list, GET one, POST, PUT, PATCH, DELETE
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

const entities = {
  patients: {
    table: 'patients',
    key: 'nric',
    columns: ['nric', 'full_name', 'dob', 'blood_type', 'pre_existing_conditions'],
  },
  wards: {
    table: 'wards',
    key: 'ward_id',
    columns: ['floor', 'unit', 'ward_class', 'bed_capacity'],
  },
  doctors: {
    table: 'doctors',
    key: 'doctor_id',
    columns: ['doctor_name', 'department', 'contact'],
  },
  beds: {
    table: 'beds',
    key: 'bed_id',
    columns: ['ward_id', 'occupancy_status'],
  },
  nurses: {
    table: 'nurses',
    key: 'nurse_id',
    columns: ['nurse_name', 'contact', 'ward_id'],
  },
  admissions: {
    table: 'admissions',
    key: 'admission_id',
    columns: ['nric', 'bed_id', 'datetime_in', 'datetime_out', 'admission_status'],
  },
  appointments: {
    table: 'appointments',
    key: 'appointment_id',
    columns: ['nric', 'doctor_id', 'scheduled_time', 'appointment_status'],
  },
  operations: {
    table: 'operations',
    key: 'operation_id',
    columns: ['nric', 'doctor_id', 'procedure_name', 'operating_room', 'operation_status'],
  },
  invoices: {
    table: 'invoices',
    key: 'invoice_id',
    columns: ['admission_id', 'payment_status'],
  },
  prescriptions: {
    table: 'prescriptions',
    key: 'prescription_id',
    columns: ['nric', 'doctor_id', 'medication'],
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

function bodyColumns(entity, body, allowKey = false) {
  return entity.columns
    .filter((column) => (allowKey || ![entity.key].flat().includes(column)) && Object.hasOwn(body, column))
    .map((column) => column);
}

function getKeyParams(entity, req) {
  return [entity.key].flat().map((key) => req.params[key]);
}

for (const [name, entity] of Object.entries(entities)) {
  router.get(`/${name}`, async (_req, res, next) => {
    try {
      const result = await pool.query(`SELECT * FROM ${entity.table} ORDER BY 1`);
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  const keyPath = [entity.key].flat().map((key) => `/:${key}`).join('/');

  router.get(`/${name}${keyPath}`, async (req, res, next) => {
    try {
      const keys = [entity.key].flat();
      const values = getKeyParams(entity, req);
      const where = keys.map((key, index) => `${key} = $${index + 1}`).join(' AND ');
      const result = await pool.query(`SELECT * FROM ${entity.table} WHERE ${where}`, values);
      if (!result.rowCount) return res.status(404).json({ error: `${name} not found` });
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.post(`/${name}`, async (req, res, next) => {
    try {
      const columns = bodyColumns(entity, req.body, true);
      if (!columns.length) return res.status(400).json({ error: 'No valid fields supplied' });
      const values = columns.map((column) => req.body[column]);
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
      const columns = bodyColumns(entity, req.body);
      if (!columns.length) return res.status(400).json({ error: 'No valid fields supplied' });
      const keys = [entity.key].flat();
      const keyValues = getKeyParams(entity, req);
      const set = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
      const where = keys.map((key, index) => `${key} = $${columns.length + index + 1}`).join(' AND ');
      const values = [...columns.map((column) => req.body[column]), ...keyValues];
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
      const columns = bodyColumns(entity, req.body);
      if (!columns.length) return res.status(400).json({ error: 'No valid fields supplied' });
      const keys = [entity.key].flat();
      const keyValues = getKeyParams(entity, req);
      const set = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
      const where = keys.map((key, index) => `${key} = $${columns.length + index + 1}`).join(' AND ');
      const values = [...columns.map((column) => req.body[column]), ...keyValues];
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
