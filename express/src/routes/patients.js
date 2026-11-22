// Patient search and per-patient lists (admissions, nurses)
import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment } from '../admission-utils.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const q = req.query.q?.trim();
    const result = q
      ? await pool.query(
          `SELECT * FROM patients
           WHERE nric ILIKE $1 OR full_name ILIKE $1
           ORDER BY full_name`,
          [`%${q}%`],
        )
      : await pool.query('SELECT * FROM patients ORDER BY full_name');
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get('/:nric/admissions', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT a.*, n.nurse_name
       FROM admissions a
       LEFT JOIN nurses n ON n.nurse_id=a.nurse_id
       WHERE a.nric=$1
       ORDER BY COALESCE(a.datetime_in, a.assessed_at::timestamp) DESC, a.admission_id DESC`,
      [req.params.nric],
    );
    res.json(result.rows.map((admission) => hideStaffAssessment(admission, req.user)));
  } catch (error) {
    next(error);
  }
});

router.get('/:nric/nurses', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT n.*
       FROM patientnurses pn
       JOIN nurses n ON n.nurse_id=pn.nurse_id
       WHERE pn.nric=$1
       ORDER BY n.nurse_name`,
      [req.params.nric],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});
