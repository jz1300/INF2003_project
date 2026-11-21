// GET /api/health: is each database reachable?
import { Router } from 'express';
import { pool, mongo } from '../db.js';

export const router = Router();

router.get('/', async (_req, res) => {
  const status = { ok: false, postgres: 'down', mongo: 'down' };
  try { await pool.query('SELECT 1'); status.postgres = 'up'; } catch (error) { status.postgres = error.message; }
  try { await mongo.command({ ping: 1 }); status.mongo = 'up'; } catch (error) { status.mongo = error.message; }
  status.ok = status.postgres === 'up' && status.mongo === 'up';
  res.status(status.ok ? 200 : 503).json(status);
});
