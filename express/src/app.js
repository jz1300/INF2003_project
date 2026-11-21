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
import { router as crudRouter } from './routes/crud.js';

export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const corsOrigin = process.env.CORS_ORIGIN?.trim();
app.use(cors(corsOrigin ? { origin: corsOrigin.split(',').map((origin) => origin.trim()) } : undefined));

// Each file in routes/ handles one area. The specific routes are mounted first;
// the generic CRUD router comes last so it only handles what they don't.
app.use('/api/health', healthRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/triage', triageRouter);
app.use('/api/admissions', admissionsRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/operations', operationsRouter);
app.use('/api/prescriptions', prescriptionsRouter);
app.use('/api/invoices', invoicesRouter);
app.use('/api/billing', billingRouter);
app.use('/api/views', viewsRouter);
app.use('/api', crudRouter);

app.use((error, _req, res, _next) => {
  if (error?.code === '23505') return res.status(409).json({ error: 'Duplicate key' });
  if (error?.code === '23503') return res.status(409).json({ error: 'Referenced record does not exist' });
  if (error?.code === '23514' || error?.code === 'check_violation') {
    return res.status(400).json({ error: error.message });
  }
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});
