// POST /api/triage: assign a nurse to a patient
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

router.post('/', async (req, res, next) => {
  try {
    const { nric, nurse_id } = req.body;
    if (!nric || !nurse_id) {
      return res.status(400).json({ error: 'nric and nurse_id are required' });
    }
    await pool.query(
      'INSERT INTO patientnurses (nric,nurse_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [nric, nurse_id],
    );
    res.status(201).json({
      nric,
      nurse_id,
      reported_condition: req.body.reported_condition,
      assessed_condition: req.body.assessed_condition,
      urgency: req.body.urgency,
    });
  } catch (error) {
    next(error);
  }
});
