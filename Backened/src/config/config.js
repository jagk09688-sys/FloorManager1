'use strict';

const NODE_ENV     = process.env.NODE_ENV || 'development';
const APP_PORT     = parseInt(process.env.APP_PORT, 10) || 5000;
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
  : ['http://localhost:3000', 'http://192.168.1.145:3000'];

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = parseInt(process.env.SMTP_PORT, 10) || 587;
const SMTP_USER = process.env.SMTP_USER || 'divinefirm30@gmail.com';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || 'Divine Firm <divinefirm30@gmail.com>';
const SMTP_TO   = process.env.SMTP_TO || 'divinefirm30@gmail.com';

module.exports = { NODE_ENV, APP_PORT, CORS_ORIGINS, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_TO };