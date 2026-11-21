// Prescriptions list with the prescribing doctor
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT p.*, d.doctor_name
      FROM prescriptions p
      JOIN doctors d ON d.doctor_id=p.doctor_id
      ORDER BY p.prescription_id
    `);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});
