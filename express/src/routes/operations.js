// Operations list (optional status filter)
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM operations
       ${req.query.status ? 'WHERE operation_status=$1' : ''}
       ORDER BY operation_id`,
      req.query.status ? [req.query.status] : [],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});
