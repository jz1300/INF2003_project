// Appointments list (optional status filter)
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM appointments
       ${req.query.status ? 'WHERE appointment_status=$1' : ''}
       ORDER BY scheduled_time`,
      req.query.status ? [req.query.status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});
