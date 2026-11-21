import express from 'express';
import { pool, mongo } from './db.js';
import dashboardRoutes from './routes/dashboard.js';

//Create an Express application
const app = express();

app.use(express.json());

// Health check: is each database reachable?
app.get('/api/health', async (req, res) => {
  const status = { postgres: 'down', mongo: 'down' };
  try { await pool.query('SELECT 1'); status.postgres = 'up'; } catch (e) { status.postgres = e.message; }
  try { await mongo.command({ ping: 1 }); status.mongo = 'up'; } catch (e) { status.mongo = e.message; }
  res.json(status);
});

//Mount your routes here
app.use('/api/dashboard', dashboardRoutes);

// Catches all error → { error: "message" }
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

const port = 3000;
app.listen(port, () => console.log(`API running on http://localhost:${port}`));