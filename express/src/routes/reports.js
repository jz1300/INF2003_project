// Complex queries (HTA 4.2), served read-only for the demo.
// The SQL lives in db/complex_queries.sql (one source for the API, psql and docs/COMPLEX_QUERIES.md).
// Each query there starts with "-- @name: <name>" and "-- @about: <one line>".
//   GET /api/reports          -> [{ name, about, sql }]
//   GET /api/reports/:name    -> { name, about, sql, columns, rows }
import { readFileSync } from 'node:fs';
import { Router } from 'express';
import { pool } from '../db.js';

export const router = Router();

const SQL_FILE = new URL('../../../db/complex_queries.sql', import.meta.url);

/** Split the file into named queries. Exported for the docs script. */
export function loadReports(text = readFileSync(SQL_FILE, 'utf8')) {
  return text.split(/^-- @name:\s*/m).slice(1).map((block) => {
    const [firstLine, ...rest] = block.split(/\r?\n/);
    const about = /^-- @about:\s*(.*)$/m.exec(block)?.[1]?.trim() ?? '';
    const sql = rest.filter((line) => !line.startsWith('-- @about:')).join('\n').trim().replace(/;\s*$/, '');
    return { name: firstLine.trim(), about, sql };
  });
}

let reports = null;
let loadError = null;
try {
  reports = new Map(loadReports().map((r) => [r.name, r]));
} catch (error) {
  loadError = `Could not read db/complex_queries.sql: ${error.message}`;
}

router.get('/', (_req, res) => {
  if (!reports) return res.status(500).json({ error: loadError });
  res.json([...reports.values()]);
});

router.get('/:name', async (req, res, next) => {
  if (!reports) return res.status(500).json({ error: loadError });
  const report = reports.get(req.params.name);   // only names from the file, never SQL from the request
  if (!report) return res.status(404).json({ error: 'Report not found' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');          // a report can never change data
    const result = await client.query(report.sql);
    await client.query('COMMIT');
    res.json({ ...report, columns: result.fields.map((f) => f.name), rows: result.rows });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});
