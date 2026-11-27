import express from 'express';
import cors from 'cors';
import { router as healthRouter } from './routes/health.js';
import dashboardRouter from './routes/dashboard.js';
import { router as patientsRouter } from './routes/patients.js';
import { router as triageRouter } from './routes/triage.js';
import { router as admissionsRouter } from './routes/admissions.js';
import { router as appointmentsRouter } from './routes/appointments.js';
import { router as operationsRouter } from './routes/operations.js';
import { router as prescriptionsRouter } from './routes/prescriptions.js';
import { router as invoicesRouter } from './routes/invoices.js';
import { router as billingRouter } from './routes/billing.js';
import { router as viewsRouter } from './routes/views.js';
import { router as reportsRouter } from './routes/reports.js';
import { router as crudRouter } from './routes/crud.js';
import { router as notesRouter } from './routes/notes.js';
import { router as alertsRouter } from './routes/alerts.js';
import { router as authRouter } from './routes/auth.js';
import { authorize, requireLogin, securityHeaders } from './auth.js';
import { router as vitalsRouter } from './routes/vitals.js';
import { router as vitalsRetentionRouter } from './routes/vitals-retention.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // the Vite dev proxy: use the browser's address for login limits
app.use('/api', securityHeaders);
app.use(express.json({ limit: '1mb' }));

const corsOrigin = process.env.CORS_ORIGIN?.trim();
app.use(cors(corsOrigin ? { origin: corsOrigin.split(',').map((origin) => origin.trim()) } : undefined));

// Each file in routes/ handles one area. The specific routes are mounted first;
// the generic CRUD router comes last so it only handles what they don't.
app.use('/api/health', healthRouter);

// ---- Security (HTA 4.3): everything below needs a login; see auth.js for the role rules.
// /api/health (above) and /api/auth/login stay public.
app.use('/api/auth', authRouter);
app.use('/api', requireLogin, authorize);

app.use('/api/dashboard', dashboardRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/triage', triageRouter);
app.use('/api/notes', notesRouter);     // clinical notes (MongoDB)
app.use('/api/alerts', alertsRouter);   // vitals threshold alerts (MongoDB telemetry)
app.use('/api/admissions', admissionsRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/operations', operationsRouter);
app.use('/api/prescriptions', prescriptionsRouter);
app.use('/api/invoices', invoicesRouter);
app.use('/api/billing', billingRouter);
app.use('/api/views', viewsRouter);
app.use('/api/reports', reportsRouter);   // complex queries (HTA 4.2), read-only
app.use('/api/vitals', vitalsRetentionRouter); // hourly summaries + retention (3.4); before /:nric below
app.use('/api/vitals', vitalsRouter);
app.use('/api', crudRouter);

app.use((error, req, res, _next) => {
  if (error?.visitStatus) return res.status(error.visitStatus).json({ error: error.message });
  if (error?.code === '23505') return res.status(409).json({ error: 'Duplicate key' });
  if (error?.code === '23P01' && error.constraint === 'appointments_doctor_slot_exclusion') {
    return res.status(409).json({ error: 'This doctor already has an appointment at that time.' });
  }
  // HTA 2.5 exclusion constraints (db/indexes.sql)
  if (error?.code === '23P01' && error.constraint === 'operations_room_clash') {
    return res.status(409).json({ error: 'That operating room is already booked for an overlapping time.' });
  }
  if (error?.code === '23P01' && error.constraint === 'operations_surgeon_clash') {
    return res.status(409).json({ error: 'That surgeon already has an operation at an overlapping time.' });
  }
  // A delete blocked by rows that still point at the record (ON DELETE RESTRICT)
  if (error?.code === '23503' && req.method === 'DELETE') {
    const usedIn = /from table "(\w+)"/.exec(error.detail ?? '')?.[1];
    const staff = /^\/api\/(doctors|nurses)\//.test(req.originalUrl) ? ' Mark them as resigned instead.' : '';
    return res.status(409).json({ error: `Can't delete: this record is still used${usedIn ? ` in ${usedIn}` : ''}.${staff}` });
  }
  if (error?.code === '23503') return res.status(409).json({ error: 'Referenced record does not exist' });
  if (error?.code === '23514' || error?.code === 'check_violation') {
    // Plain-language messages for CHECK constraints that need two fields (db/schema.sql)
    const readable = {
      chk_op_times: 'scheduled_end must be after scheduled_start',
      chk_adm_datetime_order: 'datetime_out cannot be before datetime_in',
      chk_appt_slot: 'scheduled_time must start on a 30-minute slot (e.g. 10:00 or 10:30)',
    }[error.constraint];
    return res.status(400).json({ error: readable ?? error.message });
  }
  // Bad input that reached PostgreSQL: answer 400 without echoing SQL details.
  const badInput = {
    '22P02': 'A value has the wrong type',          // e.g. 'abc' for an integer id
    '22007': 'A date/time is not valid',
    '22008': 'A date/time is out of range',
    '22001': 'A value is too long',
    '22003': 'A number is out of range',
    '23502': 'A required value is missing',
  }[error?.code];
  if (badInput) return res.status(400).json({ error: badInput });
  // Body parser errors (malformed JSON, body over 1 MB)
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});
