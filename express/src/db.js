import pg from 'pg';
import { types } from 'pg';

// Keep JSON values aligned with src/types/relational.ts.
types.setTypeParser(1082, (value) => value); // DATE
types.setTypeParser(1114, (value) => value); // TIMESTAMP WITHOUT TIME ZONE
types.setTypeParser(1184, (value) => value); // TIMESTAMP WITH TIME ZONE
types.setTypeParser(1700, (value) => Number(value)); // NUMERIC
types.setTypeParser(20, (value) => Number(value)); // BIGINT (COUNT results)

export const pool = new pg.Pool({
  host: process.env.PGHOST,
  port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

export function numericRows(rows) {
  return rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      typeof value === 'string' && /_total$|grand_total/.test(key) ? Number(value) : value,
    ]),
  ));
}
