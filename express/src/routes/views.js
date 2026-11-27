// Read the SQL views, and refresh the materialized views
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

const views = new Set([
  'v_patient_current_admission',
  'v_ward_occupancy',
  'v_ward_staffing',
  'v_bed_availability',
  'v_overdue_invoices',
  'v_outstanding_invoices',
  'v_invoice_balances',     // HTA 2.7
  'v_patient_balances',     // HTA 2.7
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

router.post('/mv_invoice_summary/refresh', async (_req, res, next) => {
  try {
    await refreshReportView('mv_invoice_summary');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/mv_doctor_workload/refresh', async (_req, res, next) => {
  try {
    await refreshReportView('mv_doctor_workload');
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
