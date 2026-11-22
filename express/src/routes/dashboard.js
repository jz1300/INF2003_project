import { Router } from 'express';
import { pool } from '../db.js';
import { currentAlerts } from './alerts.js';

const router = Router();

// GET /api/dashboard/summary → the four dashboard cards
router.get('/summary', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT
      (SELECT count(*) FROM admissions WHERE admission_status = 'Admitted')::int AS active_admissions,
      (SELECT count(*) FROM admissions
         WHERE admission_status = 'Pending' AND assessed_at IS NOT NULL)::int   AS pending_admissions,
      (SELECT count(*) FROM beds WHERE occupancy_status = 'Available')::int      AS available_beds,
      (SELECT count(*) FROM beds)::int                                           AS total_beds,
      (SELECT count(*) FROM appointments
         WHERE appointment_status = 'Scheduled'
           AND scheduled_time >= CURRENT_DATE
           AND scheduled_time < CURRENT_DATE + 1)::int                           AS appointments_today,
      (SELECT count(*) FROM operations WHERE operation_status = 'Scheduled')::int AS scheduled_operations
  `);
  // Latest-reading threshold breaches from MongoDB (routes/alerts.js). If MongoDB
  // is down, still show the PostgreSQL counts rather than failing the whole page.
  const vitals_alerts = await currentAlerts().catch((error) => {
    console.warn(`Dashboard: vitals alerts unavailable (${error.message})`);
    return [];
  });
  res.json({ ...rows[0], vitals_alerts });
});

export default router;
