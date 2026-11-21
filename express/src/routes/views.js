// Read the SQL views, and refresh the materialized views
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

const views = new Set([
  'v_patient_current_admission',
  'v_ward_occupancy',
  'v_bed_availability',
  'v_overdue_invoices',
  'mv_invoice_summary',
  'mv_doctor_workload',
]);

router.get('/', (_req, res) => {
  res.json([...views]);
});

router.get('/:viewName', async (req, res, next) => {
  try {
    if (!views.has(req.params.viewName)) return res.status(404).json({ error: 'View not found' });
    const result = await pool.query(`SELECT * FROM ${req.params.viewName}`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.post('/mv_invoice_summary/refresh', async (_req, res, next) => {
  try {
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY mv_invoice_summary');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/mv_doctor_workload/refresh', async (_req, res, next) => {
  try {
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY mv_doctor_workload');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
