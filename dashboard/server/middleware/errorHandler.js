'use strict';

const { appLog } = require('../utils/logger');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    appLog('ERROR', `Unhandled error on ${req.method} ${req.path}: ${err.message}`);
    return res.status(status).json({ error: 'Internal server error' });
  }
  // 4xx — send the error message directly (e.g. multer validation errors)
  res.status(status).json({ error: err.message });
}

module.exports = errorHandler;
