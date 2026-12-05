'use strict';

const NODE_ENV     = process.env.NODE_ENV || 'development';
const APP_PORT     = parseInt(process.env.APP_PORT, 10) || 5001;
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
  : ['http://localhost:3000', 'http://192.168.1.145:3000'];

// ── Auth ─────────────────────────────────────────────────────
// In production a real secret is mandatory: anyone who knows the secret can
// forge a login token, so refuse to start with a missing or placeholder value.
const DEV_JWT_SECRET = 'fm-dev-only-secret';
const JWT_SECRET  = process.env.JWT_SECRET || DEV_JWT_SECRET;
const JWT_EXPIRES = process.env.JWT_EXPIRES || '8h';
if (NODE_ENV === 'production' && (JWT_SECRET === DEV_JWT_SECRET || JWT_SECRET.length < 32 || /change-me/i.test(JWT_SECRET))) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production');
}

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = parseInt(process.env.SMTP_PORT, 10) || 587;
const SMTP_USER = process.env.SMTP_USER || 'divinefirm30@gmail.com';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || 'Divine Firm <divinefirm30@gmail.com>';
const SMTP_TO   = process.env.SMTP_TO || 'divinefirm30@gmail.com';

module.exports = { NODE_ENV, APP_PORT, CORS_ORIGINS, JWT_SECRET, JWT_EXPIRES, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_TO };