import { Router } from 'express';
import { pool } from '../db.js';
import { inTransaction, validId, visitError } from '../admission-utils.js';

export const router = Router();

router.post('/', async (req, res, next) => {
  try {
    const { nric, nurse_id, reported_condition, assessed_condition, urgency } = req.body ?? {};
    const nurse = req.user?.role === 'nurse';
    const nurseId = nurse ? req.user.nurse_id : nurse_id;
    if (nurse && (!validId(nurseId) || (nurse_id != null && nurse_id !== nurseId))) {
      throw visitError(403, 'A nurse can only triage as themselves.');
    }
    const patientNric = typeof nric === 'string' ? nric.trim().toUpperCase() : '';
    if (!/^[STFGM][0-9]{7}[A-Z]$/.test(patientNric) || !validId(nurseId)) {
      throw visitError(400, 'Enter a valid NRIC and select a nurse.');
    }
    const reported = typeof reported_condition === 'string' ? reported_condition.trim() : '';
    const assessed = typeof assessed_condition === 'string' ? assessed_condition.trim() : '';
    if (reported.length < 3 || reported.length > 1000 || assessed.length < 3 || assessed.length > 1000) {
      throw visitError(400, 'Enter 3 to 1,000 characters for each condition.');
    }
    if (!['low', 'medium', 'high', 'critical'].includes(urgency)) {
      throw visitError(400, 'Select a valid priority.');
    }

    const visit = await inTransaction(async (client) => {
      // Lock this patient so two submissions cannot start two visits.
      const patient = await client.query('SELECT nric FROM patients WHERE nric=$1 FOR NO KEY UPDATE', [patientNric]);
      if (!patient.rowCount) throw visitError(404, 'Patient not found.');
      const openVisit = await client.query(
        `SELECT admission_id FROM admissions WHERE nric=$1
         AND (admission_status='Admitted'
           OR (admission_status IN ('Triage','Pending') AND assessed_at IS NOT NULL))`,
        [patientNric],
      );
      if (openVisit.rowCount) throw visitError(409, 'This patient already has an open visit. Refresh to continue it.');

      await client.query(
        'INSERT INTO patientnurses (nric, nurse_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [patientNric, nurseId],
      );
      const result = await client.query(
        `INSERT INTO admissions
           (nric, admission_status, reported_condition, assessed_condition, urgency, nurse_id, assessed_at)
         VALUES ($1, 'Triage', $2, $3, $4, $5, CURRENT_TIMESTAMP)
         RETURNING *`,
        [patientNric, reported, assessed, urgency, nurseId],
      );
      return result.rows[0];
    });
    res.status(201).json(visit);
  } catch (error) {
    next(error);
  }
});
