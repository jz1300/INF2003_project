import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

// GET /api/dashboard/summary → the four dashboard cards
router.get('/summary', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT
      (SELECT count(*) FROM admissions WHERE admission_status = 'Admitted')::int AS active_admissions,
      (SELECT count(*) FROM admissions WHERE admission_status = 'Pending')::int  AS pending_admissions,
      (SELECT count(*) FROM beds WHERE occupancy_status = 'Available')::int      AS available_beds,
      (SELECT count(*) FROM beds)::int                                           AS total_beds,
      (SELECT count(*) FROM appointments
         WHERE scheduled_time::date = CURRENT_DATE
           AND appointment_status = 'Scheduled')::int                            AS appointments_today,
      (SELECT count(*) FROM operations WHERE operation_status = 'Scheduled')::int AS scheduled_operations
  `);
  res.json({ ...rows[0], vitals_alerts: [] }); // alerts come later, from MongoDB
});

export default router;