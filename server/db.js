//This is a setup file that prepares the database connections the rest of the backend uses
import pg from 'pg';
import { MongoClient } from 'mongodb';

// Translate PostgreSQL values as they arrive:
// DATE stays as text 'YYYY-MM-DD' (no JS Date object, so no time-zone shift)
// NUMERIC text like "900.00" becomes a number, 900
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, (v) => parseFloat(v));

//pool keeping a set of ready-to-use connections open
export const pool = new pg.Pool({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  database: 'INF2003_project',
});

const mongoClient = new MongoClient('mongodb://localhost:27017', { serverSelectionTimeoutMS: 2000 });
export const mongo = mongoClient.db('hospital_operations');