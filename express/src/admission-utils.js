import { pool } from './db.js';

export const validId = (id) => Number.isInteger(id) && id > 0 && id <= 2147483647;

export function visitError(status, message) {
  return Object.assign(new Error(message), { visitStatus: status });
}

export function hideStaffAssessment(admission, user) {
  if (!admission || user?.role !== 'staff') return admission;
  // Apply the clinical-notes access rule to assessments stored in PostgreSQL.
  return { ...admission, reported_condition: null, assessed_condition: null };
}

export async function inTransaction(run) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
