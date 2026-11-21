// This is a setup file that prepares the database connections the rest of the backend uses
import pg from 'pg';
import { types } from 'pg';
import { MongoClient } from 'mongodb';

// Keep JSON values aligned with src/types/relational.ts.
// Translate PostgreSQL values as they arrive:
// DATE stays as text 'YYYY-MM-DD' (no JS Date object, so no time-zone shift)
// NUMERIC text like "900.00" becomes a number, 900
types.setTypeParser(1082, (value) => value); // DATE
types.setTypeParser(1114, (value) => value); // TIMESTAMP WITHOUT TIME ZONE
types.setTypeParser(1184, (value) => value); // TIMESTAMP WITH TIME ZONE
types.setTypeParser(1700, (value) => Number(value)); // NUMERIC
types.setTypeParser(20, (value) => Number(value)); // BIGINT (COUNT results)

// Pool keeping a set of ready-to-use connections open (settings come from .env)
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

// MongoDB: vitals telemetry (Telemetry_Collection) and clinical notes.
// Connects on first use; gives up after 2 s so /api/health answers quickly when Mongo is down.
export const mongoClient = new MongoClient(process.env.MONGO_URL ?? 'mongodb://localhost:27017', {
  serverSelectionTimeoutMS: 2000,
});
export const mongo = mongoClient.db(process.env.MONGO_DB ?? 'hospital_operations');

/**
 * Await this before using `mongo`. If MongoDB was down the first time the API
 * touched it, the driver's automatic connect leaves the client closed
 * (MongoTopologyClosedError) until Express restarts; an explicit connect()
 * retries instead. Costs nothing once connected.
 */
export async function connectMongo() {
  await mongoClient.connect();
  return mongo;
}
