'use strict';

const { PROFILE_SAMPLE_SIZE } = require('../config');
const { appLog } = require('../utils/logger');
const db         = require('../db');

let profilesBuilt = false;

// Reads the loaded CSV rows and writes IP behaviour baselines into SQLite.
// These baselines are later used to detect unusual activity times and locations.
function buildProfiles(csvData) {
  if (profilesBuilt || !csvData.length) return;
  profilesBuilt = true;

  appLog('INFO', 'Building user/device profiles from CSV data…');

  db.prepare('DELETE FROM user_profiles').run();
  db.prepare('DELETE FROM device_profiles').run();

  const insProfile = db.prepare(`
    INSERT INTO user_profiles (ip, hour, day_of_week, country, count)
    VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(ip, hour, day_of_week, country)
    DO UPDATE SET count = count + 1
  `);

  const insDevice = db.prepare(`
    INSERT INTO device_profiles (ip, port, protocol, count)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(ip, port, protocol)
    DO UPDATE SET count = count + 1
  `);

  const sample = csvData.slice(0, PROFILE_SAMPLE_SIZE);

  db.transaction(() => {
    for (const r of sample) {
      const ip = r.Source_IP || r.IPV4_SRC_ADDR || '';
      if (!ip) continue;

      const hr  = parseInt(r.HOUR, 10);
      const dow = parseInt(r.DAY_OF_WEEK, 10);
      const cty = (r.SRC_COUNTRY || '').trim();
      if (Number.isFinite(hr) && hr >= 0 && hr <= 23 &&
          Number.isFinite(dow) && dow >= 0 && dow <= 6 && cty) {
        insProfile.run(ip, hr, dow, cty);
      }

      const port  = parseInt(r.L4_DST_PORT, 10);
      const proto = (r.PROTOCOL || '').trim();
      if (Number.isFinite(port) && port > 0 && proto) {
        insDevice.run(ip, port, proto);
      }
    }
  })();

  const { n } = db.prepare('SELECT COUNT(DISTINCT ip) as n FROM user_profiles').get();
  appLog('INFO', `Profiles built for ${n} IPs`);
}

module.exports = { buildProfiles };
