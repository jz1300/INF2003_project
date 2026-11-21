// Prescriptions list with the prescribing doctor
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

// Existing GET route: fetches all prescriptions with the doctor's name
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

// NEW POST route: creates a new prescription order in PostgreSQL
router.post('/', async (req, res, next) => {
  try {
    // Pull the patient NRIC, doctor ID, and medication name from the incoming JSON body
    const { nric, doctor_id, medication } = req.body;

    // Basic validation to ensure none of the required fields are missing
    if (!nric || !doctor_id || !medication) {
      return res.status(400).json({ error: 'nric, doctor_id, and medication are required' });
    }

    // TODO: Write your SQL INSERT statement into the "prescriptions" table
    // Columns: nric, doctor_id, medication | Placeholders: $1, $2, $3 | End with RETURNING *
    const query = `INSERT INTO prescriptions (nric, doctor_id, medication) VALUES ($1, $2, $3) RETURNING *`;

    // Bind the JavaScript variables safely to $1, $2, and $300
    const values = [nric, doctor_id, medication];

    // Run the SQL query against the PostgreSQL pool
    const result = await pool.query(query, values);

    // Return HTTP 201 (Created) along with the newly inserted prescription row
    res.status(201).json(result.rows[0]);
  } catch (error) {
    // Pass database errors (e.g., invalid foreign key 23503) to app.js error handler
    next(error);
  }
});