const prisma = require('../utils/prisma');

// Never return password hashes from the API.
const SAFE_FIELDS = { id: true, fullName: true, email: true, role: true, createdAt: true };

const findAll = async () => {
  return prisma.user.findMany({ select: SAFE_FIELDS, orderBy: { id: 'asc' } });
};

const create = async ({ name, email }) => {
  return prisma.user.create({
    data: { fullName: name || null, email },
    select: SAFE_FIELDS,
  });
};

module.exports = {
  findAll,
  create
};
