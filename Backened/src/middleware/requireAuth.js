'use strict';

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/config');

// Reads the login token from the Authorization header ("Bearer …") or, for
// requests the browser makes through the frontend's /api proxy, from the
// fm_token cookie that the login page sets.
function getToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);

  const cookies = req.headers.cookie;
  if (!cookies) return null;
  for (const part of cookies.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === 'fm_token') return decodeURIComponent(rest.join('='));
  }
  return null;
}

function requireAuth(req, res, next) {
  if (req.method === 'OPTIONS') return next(); // CORS preflight
  const token = getToken(req);
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth, getToken };
