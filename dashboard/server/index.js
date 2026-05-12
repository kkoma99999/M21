'use strict';

const express = require('express');
const cors    = require('cors');
const fs      = require('fs');
const path    = require('path');

const {
  PORT, CORS_ORIGIN,
  DATA_DIR, UPLOAD_DIR, TRAINING_DIR, PROFILES_DIR,
  TICK_INTERVAL_MS,
} = require('./config');

// ─── Ensure required directories exist before anything else ──────────────────
for (const dir of [
  DATA_DIR,
  UPLOAD_DIR,
  TRAINING_DIR,
  PROFILES_DIR,
  path.join(PROFILES_DIR, 'temporal'),
  path.join(PROFILES_DIR, 'location'),
]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// ─── Services & utilities (order matters: db < auditLog, csv < streaming) ────
const { appLog }      = require('./utils/logger');
const { loadCSV, getCsvData } = require('./services/csv');
const { tick }        = require('./services/streaming');
const errorHandler    = require('./middleware/errorHandler');

// ─── Express app ─────────────────────────────────────────────────────────────
const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: '1mb' }));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth',        require('./routes/auth'));
app.use('/api/users',       require('./routes/users'));
app.use('/api/audit',       require('./routes/audit'));
app.use('/api/logs',        require('./routes/logs'));
app.use('/api/config',      require('./routes/config'));
app.use('/api/profiles',    require('./routes/profiles'));
app.use('/api/system',      require('./routes/system'));
app.use('/api/admin',       require('./routes/admin'));
app.use('/api',             require('./routes/dashboard'));     // POST /start  POST /stop  GET /dashboard
app.use('/api',             require('./routes/investigation')); // GET /investigation  PUT /investigation/:id  POST /investigation/:id/approve  GET /approved/:ip

// ─── Centralised error handler ────────────────────────────────────────────────
app.use(errorHandler);

// ─── Startup ──────────────────────────────────────────────────────────────────
async function main() {
  await loadCSV();
  setInterval(() => tick(getCsvData().length), TICK_INTERVAL_MS);
  app.listen(PORT, () => appLog('INFO', `API server started on port ${PORT}`));
}

main().catch(e => { appLog('ERROR', `Fatal: ${e.message}`); process.exit(1); });
