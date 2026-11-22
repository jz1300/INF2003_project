// Admissions list (filter by status) and discharge
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status;
    const where = status ? 'WHERE a.admission_status=$1' : '';
    const values = status ? [status] : [];
    const result = await pool.query(
      `SELECT a.*, p.full_name, b.ward_id
       FROM admissions a
       JOIN patients p ON p.nric=a.nric
       LEFT JOIN beds b ON b.bed_id=a.bed_id
       ${where}
       ORDER BY a.datetime_in DESC`,
      values,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.patch('/:admissionId/discharge', async (req, res, next) => {
  try {
    const result = await pool.query(
      `UPDATE admissions
       SET admission_status='Discharged',
           datetime_out=COALESCE($2, CURRENT_TIMESTAMP)
       WHERE admission_id=$1
       RETURNING *`,
      [req.params.admissionId, req.body.datetime_out ?? null],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Admission not found' });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});
