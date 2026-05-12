'use strict';

const path   = require('path');
const multer = require('multer');
const { UPLOAD_DIR } = require('../config');

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename:    (_req, file, cb) => cb(null, `upload_${Date.now()}_${path.basename(file.originalname)}`),
  }),
  limits:     { fileSize: 300 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    file.originalname.endsWith('.csv') || file.mimetype === 'text/csv'
      ? cb(null, true) : cb(new Error('Only CSV files allowed')),
});

module.exports = upload;
