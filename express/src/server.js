import 'dotenv/config';
import { app } from './app.js';
import { pool, mongoClient } from './db.js';
import { startVitalsRetention } from './routes/vitals-retention.js';

const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, () => {
  console.log(`Express API listening on http://localhost:${port}`);
});

// Hourly vitals summaries and raw-reading retention (HTA 3.4)
const stopVitalsRetention = startVitalsRetention();

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down`);
  stopVitalsRetention();
  server.close(async () => {
    await pool.end();
    await mongoClient.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
