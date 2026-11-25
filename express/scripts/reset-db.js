// npm run db:reset  (HTA 1.4: one command reloads the full dataset)
//
// Drops the PostgreSQL database named in express/.env (PGDATABASE), creates it again and loads every
// file in db/load-order.txt: schema, all seed files in number order, triggers, indexes, views and
// security (login accounts and database roles). Then it prints the row counts so you can check them.
//
//   npm run db:reset            asks before deleting anything
//   npm run db:reset -- --yes   no question (for scripts)
//
// It connects with PGHOST / PGPORT / PGUSER / PGPASSWORD from .env. That user must be allowed to create
// databases and roles (e.g. postgres). If the API itself uses the least-privilege hospital_app role,
// set PGADMIN_USER and PGADMIN_PASSWORD in .env for this script instead.
// No psql needed: it uses the same `pg` package as the API.
import 'dotenv/config';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import pg from 'pg';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOAD_ORDER = join(ROOT, 'db', 'load-order.txt');
const PROTECTED = new Set(['postgres', 'template0', 'template1']);
const EXPECTED_TABLES = [
  'patients', 'wards', 'beds', 'doctors', 'nurses', 'admissions', 'appointments', 'operations', 'invoices',
  'prescriptions', 'invoiceoperations', 'invoiceprescriptions', 'invoicebeds', 'invoiceappointment',
  'patientnurses', 'doctorwards', 'app_users',
];

/** The files to load, relative to the project folder, with "folder/*.sql" expanded and sorted by name. */
export function filesToLoad() {
  const files = [];
  for (const raw of readFileSync(LOAD_ORDER, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.endsWith('/*.sql')) {
      const folder = line.slice(0, -'/*.sql'.length);
      readdirSync(join(ROOT, folder)).filter((f) => f.endsWith('.sql')).sort()
        .forEach((f) => files.push(`${folder}/${f}`));
    } else {
      files.push(line);
    }
  }
  return files;
}

/** Line number of a PostgreSQL error inside the file, from error.position (1-based character offset). */
const lineOf = (sql, position) => (position ? sql.slice(0, Number(position)).split('\n').length : null);

async function main() {
  const database = process.env.PGDATABASE?.trim();
  const user = process.env.PGADMIN_USER?.trim() || process.env.PGUSER;
  const password = process.env.PGADMIN_USER?.trim() ? process.env.PGADMIN_PASSWORD : process.env.PGPASSWORD;
  const connection = {
    host: process.env.PGHOST,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    user,
    password,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  };
  if (!database) throw new Error('PGDATABASE is not set in express/.env');
  if (PROTECTED.has(database.toLowerCase())) throw new Error(`Refusing to drop the "${database}" database`);

  const files = filesToLoad();
  console.log(`This DELETES the PostgreSQL database "${database}" on ${connection.host ?? 'localhost'}:${connection.port ?? 5432}`);
  console.log(`and rebuilds it as user "${user}" from ${files.length} files (db/load-order.txt).`);
  if (!process.argv.includes('--yes')) {
    if (!process.stdin.isTTY) throw new Error('Not run in a terminal: add --yes to confirm');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Continue? (y/N) ');
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log('Nothing changed.');
      return;
    }
  }

  // 1. Drop and create the database (from the always-present "postgres" database).
  const admin = new pg.Client({ ...connection, database: 'postgres' });
  await admin.connect();
  try {
    const name = admin.escapeIdentifier(database);
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }
  console.log(`\nCreated an empty "${database}". Loading:`);

  // 2. Load every file in order. Each file is sent as one batch (like psql -f).
  const client = new pg.Client({ ...connection, database });
  await client.connect();
  try {
    for (const file of files) {
      const sql = readFileSync(join(ROOT, file), 'utf8').replace(/^﻿/, '');
      const started = Date.now();
      try {
        await client.query(sql);
      } catch (error) {
        const line = lineOf(sql, error.position);
        throw new Error(`${file}${line ? ` line ${line}` : ''}: ${error.message}`);
      }
      console.log(`  ok  ${file.padEnd(42)} ${Date.now() - started} ms`);
    }

    // 3. Row counts, so the result can be checked at a glance.
    const counts = {};
    for (const table of EXPECTED_TABLES) {
      const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${client.escapeIdentifier(table)}`);
      counts[table] = rows[0].n;
    }
    console.log('\nRow counts:');
    console.table(counts);
    console.log(`Done: "${database}" was rebuilt from ${files.length} files with no errors.`);
    if ((process.env.PGUSER ?? '').trim() === 'hospital_app') {
      console.log("The API connects as hospital_app: security.sql set its password back to 'change_me_app'.");
      console.log('Run ALTER ROLE hospital_app PASSWORD \'...\' again if your .env uses a different one.');
    }
  } finally {
    await client.end();
  }
}

// Run only when started as a script (tests can import filesToLoad without dropping anything).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\ndb:reset failed: ${error.message}`);
    process.exitCode = 1;
  });
}
