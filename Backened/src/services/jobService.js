const prisma = require('../utils/prisma');

// ── Jobs ─────────────────────────────────────────────────────────────────────

const getAll = async ({ status, customerId } = {}) => {
  return prisma.job.findMany({
    where: {
      ...(status && { status }),
      ...(customerId && { customerId: parseInt(customerId) }),
    },
    include: {
      customer: true,
      assignedTo: { select: { id: true, fullName: true, email: true } },
      _count: { select: { materials: true, photos: true, lineItems: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
};

// Everything the home dashboard needs, in one call.
const DAY = 24 * 60 * 60 * 1000;
const QUOTE_FOLLOW_UP_DAYS = 14;   // quote sent, no deposit after this long → follow up
const MEASURE_TO_QUOTE_DAYS = 3;   // measured, no quote sent after this long → send quote

const getDashboard = async () => {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const weekAhead    = new Date(startOfToday.getTime() + 8 * DAY - 1);   // today + next 7 days

  const jobSummary = { id: true, title: true, status: true, shop: true, jobRef: true,
    customer: { select: { id: true, name: true } } };

  const [statusGroups, openJobs, unpaidInvoices, monthPayments, schedule, loansOut, recentJobs] = await Promise.all([
    prisma.job.groupBy({ by: ['status'], _count: true }),
    prisma.job.findMany({
      where: { status: { notIn: ['completed', 'cancelled'] } },
      select: { ...jobSummary, createdAt: true, finalQuote: true, sellPrice: true,
        measuredDate: true, quoteSentDate: true, depositDate: true, workOrderDate: true },
    }),
    prisma.invoice.findMany({
      where: { status: { not: 'paid' } },
      select: { id: true, invoiceNumber: true, dueDate: true, totalAmount: true,
        payments: { select: { amount: true } }, job: { select: jobSummary } },
    }),
    prisma.payment.aggregate({ _sum: { amount: true }, _count: true, where: { paidOn: { gte: startOfMonth } } }),
    prisma.scheduleEntry.findMany({
      where: { date: { gte: startOfToday, lte: weekAhead }, status: { not: 'cancelled' } },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
      take: 12,
      include: { job: { select: { ...jobSummary, siteStreet: true, siteTown: true } } },
    }),
    prisma.loanEntry.findMany({
      where: { returnedDate: null },
      select: { id: true, loanedTo: true, description: true, dueBack: true, loanedDate: true },
    }),
    prisma.job.findMany({
      take: 6,
      orderBy: { createdAt: 'desc' },
      select: { ...jobSummary, createdAt: true, finalQuote: true, sellPrice: true },
    }),
  ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count]));
  const value = (j) => j.finalQuote || j.sellPrice || 0;
  const daysSince = (d) => Math.floor((startOfToday - new Date(d)) / DAY);

  // Where each open job sits in the workflow, from its milestone dates
  const stages = { lead: 0, measured: 0, quoteSent: 0, deposit: 0, workOrder: 0 };
  for (const j of openJobs) {
    if (j.workOrderDate)      stages.workOrder++;
    else if (j.depositDate)   stages.deposit++;
    else if (j.quoteSentDate) stages.quoteSent++;
    else if (j.measuredDate)  stages.measured++;
    else                      stages.lead++;
  }

  // Money owed on invoices not yet fully paid
  let owed = 0, overdue = 0, overdueCount = 0;
  const attention = [];
  for (const inv of unpaidInvoices) {
    const balance = inv.totalAmount - inv.payments.reduce((s, p) => s + p.amount, 0);
    if (balance <= 0.005) continue;
    owed += balance;
    if (inv.dueDate && inv.dueDate < startOfToday) {
      overdue += balance; overdueCount++;
      attention.push({ kind: 'invoice', days: daysSince(inv.dueDate), amount: balance,
        label: `Invoice ${inv.invoiceNumber} overdue`, job: inv.job });
    }
  }

  for (const j of openJobs) {
    if (j.quoteSentDate && !j.depositDate && daysSince(j.quoteSentDate) >= QUOTE_FOLLOW_UP_DAYS) {
      attention.push({ kind: 'quote', days: daysSince(j.quoteSentDate), amount: value(j),
        label: 'Quote sent, no deposit yet', job: j });
    } else if (j.measuredDate && !j.quoteSentDate && daysSince(j.measuredDate) >= MEASURE_TO_QUOTE_DAYS) {
      attention.push({ kind: 'measure', days: daysSince(j.measuredDate), amount: value(j),
        label: 'Measured, quote not sent', job: j });
    }
  }

  for (const l of loansOut) {
    if (l.dueBack && l.dueBack < startOfToday) {
      attention.push({ kind: 'loan', days: daysSince(l.dueBack), amount: null,
        label: `Samples not returned${l.description ? `: ${l.description}` : ''}`, loanedTo: l.loanedTo });
    }
  }

  const kindOrder = { invoice: 0, quote: 1, measure: 2, loan: 3 };
  attention.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || b.days - a.days);

  // Strip internal fields from job summaries in the attention list
  const slim = (j) => j && { id: j.id, title: j.title, jobRef: j.jobRef, customer: j.customer };

  return {
    byStatus,
    totalJobs: statusGroups.reduce((s, g) => s + g._count, 0),
    open: { count: openJobs.length, value: openJobs.reduce((s, j) => s + value(j), 0) },
    stages,
    completed: byStatus.completed || 0,
    money: {
      owed, overdue, overdueCount,
      receivedThisMonth: monthPayments._sum.amount || 0,
      paymentsThisMonth: monthPayments._count,
    },
    loansOut: loansOut.length,
    attention: attention.slice(0, 10).map((a) => ({ ...a, job: slim(a.job) })),
    attentionTotal: attention.length,
    schedule,
    recentJobs,
  };
};

const getOne = async (id) => {
  const job = await prisma.job.findUnique({
    where: { id },
    include: {
      customer: true,
      assignedTo: { select: { id: true, fullName: true, email: true } },
      materials: true,
      photos: true,
      timeline: { orderBy: { createdAt: 'desc' } },
      lineItems: { orderBy: { sortOrder: 'asc' } },
    },
  });
  if (!job) {
    const err = new Error('Job not found');
    err.status = 404;
    throw err;
  }
  return job;
};

const create = async (data) => {
  const {
    title, description, status = 'pending',
    startDate, endDate, costPrice = 0, sellPrice = 0,
    customerId, assignedToId,
    leadNumber, jobCategory, shop, jobSource, terms,
    customerName, siteStreet, siteTown, siteState, siteCountry, siteZip,
    billingStreet, billingTown, billingState, billingZip, billingCountry,
    projectName, contactName, contactPhone, contactEmail, contactFax, jobRef,
    quoteDate, initiatedDate, floorType,
    measuredDate, quoteSentDate, workOrderDate, depositDate,
  } = data;

  return prisma.job.create({
    data: {
      title: title || `${customerName || 'New'} Job`,
      description,
      status,
      startDate:     startDate     ? new Date(startDate)     : null,
      endDate:       endDate       ? new Date(endDate)       : null,
      quoteDate:     quoteDate     ? new Date(quoteDate)     : null,
      initiatedDate: initiatedDate ? new Date(initiatedDate) : null,
      measuredDate:  measuredDate  ? new Date(measuredDate)  : null,
      quoteSentDate: quoteSentDate ? new Date(quoteSentDate) : null,
      workOrderDate: workOrderDate ? new Date(workOrderDate) : null,
      depositDate:   depositDate   ? new Date(depositDate)   : null,
      costPrice:  parseFloat(costPrice)  || 0,
      sellPrice:  parseFloat(sellPrice)  || 0,
      ...(customerId   && { customerId:   parseInt(customerId) }),
      ...(assignedToId && { assignedToId: parseInt(assignedToId) }),
      // Job meta
      ...(leadNumber   !== undefined && { leadNumber }),
      ...(jobCategory  !== undefined && { jobCategory }),
      ...(shop         !== undefined && { shop }),
      ...(jobSource    !== undefined && { jobSource }),
      ...(terms        !== undefined && { terms }),
      ...(projectName  !== undefined && { projectName }),
      ...(jobRef       !== undefined && { jobRef }),
      ...(floorType    !== undefined && { floorType }),
      // Contact
      ...(contactName  !== undefined && { contactName }),
      ...(contactPhone !== undefined && { contactPhone }),
      ...(contactEmail !== undefined && { contactEmail }),
      ...(contactFax   !== undefined && { contactFax }),
      // Site address
      ...(siteStreet   !== undefined && { siteStreet }),
      ...(siteTown     !== undefined && { siteTown }),
      ...(siteState    !== undefined && { siteState }),
      ...(siteZip      !== undefined && { siteZip }),
      ...(siteCountry  !== undefined && { siteCountry }),
      // Billing address
      ...(billingStreet   !== undefined && { billingStreet }),
      ...(billingTown     !== undefined && { billingTown }),
      ...(billingState    !== undefined && { billingState }),
      ...(billingZip      !== undefined && { billingZip }),
      ...(billingCountry  !== undefined && { billingCountry }),
      timeline: { create: { message: 'Job created' } },
    },
    include: { customer: true },
  });
};

const update = async (id, data) => {
  await getOne(id); // throws 404 if not found

  const {
    title, description, status,
    startDate, endDate, costPrice, sellPrice,
    customerId, assignedToId,
    markup, gstRate, finalQuote,
    leadNumber, jobCategory, shop, jobSource, terms, projectName, jobRef,
    quoteDate, initiatedDate, floorType,
    measuredDate, quoteSentDate, workOrderDate, depositDate,
    contactName, contactPhone, contactEmail, contactFax,
    siteStreet, siteTown, siteState, siteZip, siteCountry,
    billingStreet, billingTown, billingState, billingZip, billingCountry,
  } = data;

  const updated = await prisma.job.update({
    where: { id },
    data: {
      ...(title        !== undefined && { title }),
      ...(description  !== undefined && { description }),
      ...(status       !== undefined && { status }),
      ...(startDate    !== undefined && { startDate:     startDate     ? new Date(startDate)     : null }),
      ...(endDate      !== undefined && { endDate:       endDate       ? new Date(endDate)       : null }),
      ...(quoteDate    !== undefined && { quoteDate:     quoteDate     ? new Date(quoteDate)     : null }),
      ...(initiatedDate !== undefined && { initiatedDate: initiatedDate ? new Date(initiatedDate) : null }),
      ...(measuredDate  !== undefined && { measuredDate:  measuredDate  ? new Date(measuredDate)  : null }),
      ...(quoteSentDate !== undefined && { quoteSentDate: quoteSentDate ? new Date(quoteSentDate) : null }),
      ...(workOrderDate !== undefined && { workOrderDate: workOrderDate ? new Date(workOrderDate) : null }),
      ...(depositDate   !== undefined && { depositDate:   depositDate   ? new Date(depositDate)   : null }),
      ...(costPrice    !== undefined && { costPrice:    parseFloat(costPrice) }),
      ...(sellPrice    !== undefined && { sellPrice:    parseFloat(sellPrice) }),
      ...(markup       !== undefined && { markup:       parseFloat(markup) }),
      ...(gstRate      !== undefined && { gstRate:      parseFloat(gstRate) }),
      ...(finalQuote   !== undefined && { finalQuote:   parseFloat(finalQuote) }),
      ...(customerId   !== undefined && { customerId:   parseInt(customerId) }),
      ...(assignedToId !== undefined && { assignedToId: parseInt(assignedToId) }),
      // Job meta
      ...(leadNumber  !== undefined && { leadNumber }),
      ...(jobCategory !== undefined && { jobCategory }),
      ...(shop        !== undefined && { shop }),
      ...(jobSource   !== undefined && { jobSource }),
      ...(terms       !== undefined && { terms }),
      ...(projectName !== undefined && { projectName }),
      ...(jobRef      !== undefined && { jobRef }),
      ...(floorType   !== undefined && { floorType }),
      // Contact
      ...(contactName  !== undefined && { contactName }),
      ...(contactPhone !== undefined && { contactPhone }),
      ...(contactEmail !== undefined && { contactEmail }),
      ...(contactFax   !== undefined && { contactFax }),
      // Site address
      ...(siteStreet  !== undefined && { siteStreet }),
      ...(siteTown    !== undefined && { siteTown }),
      ...(siteState   !== undefined && { siteState }),
      ...(siteZip     !== undefined && { siteZip }),
      ...(siteCountry !== undefined && { siteCountry }),
      // Billing address
      ...(billingStreet   !== undefined && { billingStreet }),
      ...(billingTown     !== undefined && { billingTown }),
      ...(billingState    !== undefined && { billingState }),
      ...(billingZip      !== undefined && { billingZip }),
      ...(billingCountry  !== undefined && { billingCountry }),
    },
    include: { customer: true, lineItems: { orderBy: { sortOrder: 'asc' } } },
  });

  // Add timeline entry
  await prisma.timeline.create({
    data: { jobId: id, message: `Job updated` },
  });

  return updated;
};

const updateStatus = async (id, status) => {
  await getOne(id);
  const job = await prisma.job.update({
    where: { id },
    data: { status },
  });
  await prisma.timeline.create({
    data: { jobId: id, message: `Status changed to ${status}` },
  });
  return job;
};

const remove = async (id) => {
  await getOne(id);
  return prisma.job.delete({ where: { id } });
};

// ── Line Items ────────────────────────────────────────────────────────────────

const getLineItems = async (jobId) => {
  await getOne(jobId);
  return prisma.lineItem.findMany({
    where: { jobId },
    orderBy: { sortOrder: 'asc' },
  });
};

const addLineItem = async (jobId, data) => {
  await getOne(jobId);
  const count = await prisma.lineItem.count({ where: { jobId } });

  return prisma.lineItem.create({
    data: {
      jobId,
      tag: data.tag || '',
      description: data.description || '',
      qty: parseFloat(data.qty) || 1,
      unitCost: parseFloat(data.unitCost) || 0,
      costTax: parseFloat(data.costTax) || 10,
      type: data.type || 'M',
      unitSell: parseFloat(data.unitSell) || 0,
      sellTax: parseFloat(data.sellTax) || 10,
      actOn: Boolean(data.actOn),
      isHeader: Boolean(data.isHeader),
      sortOrder: count,
    },
  });
};

const updateLineItem = async (jobId, liId, data) => {
  const item = await prisma.lineItem.findFirst({ where: { id: liId, jobId } });
  if (!item) {
    const err = new Error('Line item not found');
    err.status = 404;
    throw err;
  }

  return prisma.lineItem.update({
    where: { id: liId },
    data: {
      ...(data.tag !== undefined && { tag: data.tag }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.qty !== undefined && { qty: parseFloat(data.qty) }),
      ...(data.unitCost !== undefined && { unitCost: parseFloat(data.unitCost) }),
      ...(data.costTax !== undefined && { costTax: parseFloat(data.costTax) }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.unitSell !== undefined && { unitSell: parseFloat(data.unitSell) }),
      ...(data.sellTax !== undefined && { sellTax: parseFloat(data.sellTax) }),
      ...(data.actOn !== undefined && { actOn: Boolean(data.actOn) }),
      ...(data.sortOrder !== undefined && { sortOrder: parseInt(data.sortOrder) }),
    },
  });
};

const removeLineItem = async (liId) => {
  return prisma.lineItem.delete({ where: { id: liId } });
};

// Bulk save — deletes all existing line items and recreates from payload
// Also recalculates and saves costPrice + sellPrice on the job
const saveLineItems = async (jobId, body) => {
  const { items = [], markup = 0, gstRate = 10, finalQuote = 0 } = body;

  await getOne(jobId);

  // Recalculate totals
  const grossCost = items
    .filter(i => !i.isHeader)
    .reduce((s, li) => s + (parseFloat(li.qty) || 0) * (parseFloat(li.unitCost) || 0), 0);

  const netSell = items
    .filter(i => !i.isHeader && parseFloat(i.unitSell) > 0)
    .reduce((s, li) => s + (parseFloat(li.qty) || 0) * (parseFloat(li.unitSell) || 0), 0);

  // Run in a transaction — delete old, insert new, update job totals
  const [, , updatedJob] = await prisma.$transaction([
    // 1. Delete all existing line items for this job
    prisma.lineItem.deleteMany({ where: { jobId } }),

    // 2. Create all new line items
    prisma.lineItem.createMany({
      data: items.map((item, idx) => ({
        jobId,
        tag: item.tag || '',
        description: item.description || '',
        qty: parseFloat(item.qty) || 0,
        unitCost: parseFloat(item.unitCost) || 0,
        costTax: parseFloat(item.costTax) || 10,
        type: item.type || 'M',
        unitSell: parseFloat(item.unitSell) || 0,
        sellTax: parseFloat(item.sellTax) || 10,
        actOn: Boolean(item.actOn),
        isHeader: Boolean(item.isHeader),
        sortOrder: idx,
      })),
    }),

    // 3. Update job cost/sell totals
    prisma.job.update({
      where: { id: jobId },
      data: {
        costPrice: grossCost,
        sellPrice: parseFloat(finalQuote) || 0,
        markup: parseFloat(markup) || 0,
        gstRate: parseFloat(gstRate) || 10,
        finalQuote: parseFloat(finalQuote) || 0,
      },
      include: { lineItems: { orderBy: { sortOrder: 'asc' } } },
    }),
  ]);

  // Timeline entry. The page auto-saves while staff type, so a run of saves
  // updates the latest entry instead of adding one per save.
  const message = `Cost & Sell updated — Gross Cost $${grossCost.toFixed(2)}, Final Quote $${(parseFloat(finalQuote) || 0).toFixed(2)}`;
  const last = await prisma.timeline.findFirst({ where: { jobId }, orderBy: { id: 'desc' } });
  if (last && last.message.startsWith('Cost & Sell updated') && Date.now() - new Date(last.createdAt).getTime() < 10 * 60 * 1000) {
    await prisma.timeline.update({ where: { id: last.id }, data: { message, createdAt: new Date() } });
  } else {
    await prisma.timeline.create({ data: { jobId, message } });
  }

  return updatedJob;
};

module.exports = {
  getAll, getDashboard, getOne,
  create, update, updateStatus, remove,
  getLineItems, addLineItem, updateLineItem, removeLineItem, saveLineItems,
};
