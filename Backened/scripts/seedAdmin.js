'use strict';

/**
 * Creates the admin account, or resets its password.
 *
 *   ADMIN_PASSWORD=<strong password> node scripts/seedAdmin.js
 *
 * Optional: ADMIN_EMAIL (default admin@flooringjunction.com.au), ADMIN_NAME.
 *
 * - ADMIN_PASSWORD set      → admin is created, or its password is reset to it.
 * - ADMIN_PASSWORD not set  → nothing is changed (safe to run on every deploy;
 *                             it no longer resets the password to a default).
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../src/utils/prisma');

const ADMIN_EMAIL    = (process.env.ADMIN_EMAIL || 'admin@flooringjunction.com.au').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_NAME     = process.env.ADMIN_NAME     || 'Administrator';

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });

  if (!ADMIN_PASSWORD) {
    if (existing) console.log(`✓ Admin ${ADMIN_EMAIL} already exists — password left unchanged.`);
    else console.log(`! No admin created. Set ADMIN_PASSWORD (and optionally ADMIN_EMAIL) and run again.`);
    return;
  }
  if (ADMIN_PASSWORD.length < 10) {
    console.error('ADMIN_PASSWORD must be at least 10 characters.');
    process.exitCode = 1;
    return;
  }

  const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const user = await prisma.user.upsert({
    where:  { email: ADMIN_EMAIL },
    update: { password: hash, role: 'admin' },
    create: { email: ADMIN_EMAIL, password: hash, role: 'admin', fullName: ADMIN_NAME },
  });

  console.log(`✓ Admin user ${existing ? 'password reset' : 'created'}: ${user.email} (id ${user.id})`);
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
