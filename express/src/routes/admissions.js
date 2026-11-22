import { Router } from 'express';
import { pool } from '../db.js';
import { hideStaffAssessment, inTransaction, validId, visitError } from '../admission-utils.js';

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
       ${status === 'Pending' ? 'AND a.assessed_at IS NOT NULL' : ''}
       ORDER BY COALESCE(a.datetime_in, a.assessed_at::timestamp) DESC, a.admission_id DESC`,
      values,
    );
    res.json(result.rows.map((admission) => hideStaffAssessment(admission, req.user)));
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { admission_id, bed_id } = req.body ?? {};
    if (!validId(admission_id) || !validId(bed_id)) {
      throw visitError(400, 'Select a visit waiting for admission and an available bed.');
    }
    const admission = await inTransaction(async (client) => {
      const visit = await client.query(
        'SELECT * FROM admissions WHERE admission_id=$1 FOR UPDATE',
        [admission_id],
      );
      const current = visit.rows[0];
      if (!current) throw visitError(404, 'Visit not found.');
      if (current.admission_status === 'Admitted' && current.bed_id === bed_id) return current;
      if (current.admission_status !== 'Pending' || !current.assessed_at) {
        throw visitError(409, 'This visit is no longer waiting for admission.');
      }

      const beds = await client.query('SELECT * FROM beds WHERE bed_id=$1 FOR UPDATE', [bed_id]);
      const bed = beds.rows[0];
      if (!bed) throw visitError(404, 'Bed not found.');
      if (bed.occupancy_status !== 'Available') throw visitError(409, 'This bed is no longer available.');

      const result = await client.query(
        `UPDATE admissions SET admission_status='Admitted', bed_id=$2, datetime_in=CURRENT_TIMESTAMP
         WHERE admission_id=$1 RETURNING *`,
        [admission_id, bed_id],
      );
      return result.rows[0];
    });
    res.json(admission);
  } catch (error) {
    next(error);
  }
});

router.patch('/:admissionId/discharge', async (req, res, next) => {
  try {
    const admissionId = Number(req.params.admissionId);
    const datetimeOut = req.body?.datetime_out ?? null;
    if (!validId(admissionId) || (datetimeOut !== null &&
        (typeof datetimeOut !== 'string' || !Number.isFinite(Date.parse(datetimeOut))))) {
      throw visitError(400, 'Enter a valid admission and discharge time.');
    }
    const result = await pool.query(
      `UPDATE admissions
       SET admission_status='Discharged',
           datetime_out=COALESCE($2::timestamptz, CURRENT_TIMESTAMP)
       WHERE admission_id=$1 AND admission_status='Admitted'
       RETURNING *`,
      [admissionId, datetimeOut],
    );
    if (result.rowCount) return res.json(result.rows[0]);

    const existing = await pool.query('SELECT * FROM admissions WHERE admission_id=$1', [admissionId]);
    if (!existing.rowCount) throw visitError(404, 'Admission not found.');
    if (existing.rows[0].admission_status !== 'Discharged') {
      throw visitError(409, 'Only an admitted patient can be discharged.');
    }
    res.json(existing.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.patch('/:admissionId/triage-outcome', async (req, res, next) => {
  try {
    const admissionId = Number(req.params.admissionId);
    const status = req.body?.admission_status;
    if (!validId(admissionId) || !['Pending', 'Closed'].includes(status)) {
      throw visitError(400, 'Select whether the patient needs admission.');
    }
    const result = await pool.query(
      `UPDATE admissions SET admission_status=$2
       WHERE admission_id=$1 AND assessed_at IS NOT NULL
         AND (admission_status='Triage' OR admission_status=$2
           OR (admission_status='Pending' AND $2='Closed'))
       RETURNING *`,
      [admissionId, status],
    );
    if (!result.rowCount) throw visitError(409, 'This triage visit is no longer open for a decision.');
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});
