'use strict';

const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const router   = express.Router();
const prisma   = require('../utils/prisma');

const { JWT_SECRET, JWT_EXPIRES } = require('../config/config');
const { getToken } = require('../middleware/requireAuth');

// ── Brute-force protection: 10 failed logins per IP per 15 minutes ──────────
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const failures  = new Map(); // ip -> { count, first }

function tooManyFailures(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) { failures.delete(ip); return false; }
  return f.count >= MAX_FAILS;
}
function recordFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.first > WINDOW_MS) failures.set(ip, { count: 1, first: Date.now() });
  else f.count += 1;
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const ip = req.ip;
    if (tooManyFailures(ip))
      return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });

    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Email and password are required' });

    const user = await prisma.user.findUnique({ where: { email: String(email).trim().toLowerCase() } })
              || await prisma.user.findUnique({ where: { email: String(email).trim() } });
    const valid = !!(user && user.password) && await bcrypt.compare(String(password), user.password);
    if (!valid) {
      recordFailure(ip);
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    failures.delete(ip);

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );

    res.json({
      token,
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
    });
  } catch (err) {
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// GET /api/auth/me  — verify token & return current user
router.get('/me', async (req, res) => {
  try {
    const token = getToken(req);
    if (!token) return res.status(401).json({ error: 'No token' });

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, fullName: true, role: true },
    });
    if (!user) return res.status(401).json({ error: 'User not found' });
    res.json(user);
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

module.exports = router;
