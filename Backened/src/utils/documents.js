'use strict';

/**
 * src/utils/documents.js
 *
 * Shared by documentRoutes.js and invoicePdRoute.js:
 *   generatePDF()          run a Python PDF script, resolve with the file path
 *   buildQuotePayload()    data for generate_quote.py
 *   buildInvoicePayload()  data for generate_invoice.py
 *   sendDocument()         email a generated PDF, always removing the temp file
 */

const path = require('path');
const fs   = require('fs');
const os   = require('os');
const crypto = require('crypto');
const { PythonShell } = require('python-shell');
const nodemailer = require('nodemailer');
const prisma = require('./prisma');

const TIME_ZONE = 'Australia/Melbourne';

const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST || 'smtp.gmail.com',
  port:   parseInt(process.env.SMTP_PORT || '587', 10),
  secure: process.env.SMTP_SECURE === 'true',
  auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

// Dates as staff and customers expect them, e.g. "8 Dec 2026", in Melbourne
// time (the server may run in UTC).
function auDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
}

const safeName = (s) => String(s).replace(/[^\w.-]/g, '_');
const joinParts = (parts, sep = ' ') => parts.map(p => String(p ?? '').trim()).filter(Boolean).join(sep);

function generatePDF(scriptName, data) {
  const outPath = path.join(os.tmpdir(), `${scriptName}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.pdf`);
  // python-shell v5: run() returns a Promise (the old callback form never fires)
  return PythonShell.run(
    path.join(__dirname, `${scriptName}.py`),
    { args: [JSON.stringify({ ...data, _job: undefined, _invoice: undefined, output_path: outPath })],
      pythonPath: process.env.PYTHON_PATH || 'python' }
  ).then((results) => {
    if (!(results || []).some(r => String(r).startsWith('OK:'))) throw new Error('PDF script did not return OK');
    return outPath;
  });
}

// Turn mail-server errors into something staff can act on.
function emailError(err) {
  const raw = `${err.code || ''} ${err.responseCode || ''} ${err.response || err.message || ''}`;
  let msg;
  if (err.code === 'EAUTH' || /\b535\b|Username and Password not accepted|BadCredentials/i.test(raw)) {
    msg = 'Email login failed: the mail server did not accept SMTP_USER / SMTP_PASS in Backened\\.env. '
        + 'For Gmail, SMTP_PASS must be a 16-letter App Password (Google Account → Security → App passwords), not the normal password.';
  } else if (['ESOCKET', 'ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND'].includes(err.code)) {
    msg = 'Could not reach the email server. Check the internet connection, or SMTP_HOST / SMTP_PORT in Backened\\.env.';
  } else if (err.code === 'EENVELOPE' || /\b55[0-3]\b/.test(raw)) {
    msg = `The email address was refused: ${err.response || err.message}`;
  } else {
    msg = `Email could not be sent: ${err.message}`;
  }
  const e = new Error(msg);
  e.status = 502;
  return e;
}

async function sendDocument({ to, subject, text, filename, pdfPath }) {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      const e = new Error('Email is not set up yet: add SMTP_USER and SMTP_PASS (a Gmail App Password) to Backened\\.env, then restart the app.');
      e.status = 503;
      throw e;
    }
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      replyTo: process.env.SMTP_REPLY_TO || undefined,
      to, subject, text,
      attachments: [{ filename, path: pdfPath }],
    });
  } catch (err) {
    if (err.status) throw err;
    console.error('Email send failed:', err.code || '', err.response || err.message);
    throw emailError(err);
  } finally {
    fs.unlink(pdfPath, () => {});
  }
}

function streamPdf(res, pdfPath, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${safeName(filename)}"`);
  const stream = fs.createReadStream(pdfPath);
  const cleanup = () => fs.unlink(pdfPath, () => {});
  stream.on('close', cleanup);
  stream.pipe(res);
}

// ── Quote ─────────────────────────────────────────────────────────────────────
// Used when a quote was never saved with its own payment terms (matches the Quote tab default)
const DEFAULT_QUOTE_TERMS = `PAYMENT TERMS: Initial deposit 30%. Balance to be paid 3 working days prior to installation.
All orders that are $1000 or under are to be paid in full upon acceptance of quotation.

Payment can be made with CASH, CHEQUE or CREDIT CARD. Alternatively, payment can be made by
ELECTRONIC TRANSFER [please put job name or number as reference].
BSB 063 237, ACCOUNT NO. 1048 7235`;

function parseQuoteData(description) {
  try {
    const q = description ? JSON.parse(description) : {};
    return (q && typeof q === 'object') ? q : {};
  } catch {
    return {};
  }
}

async function buildQuotePayload(jobId) {
  const job = await prisma.job.findUnique({
    where: { id: parseInt(jobId, 10) },
    include: { customer: true, lineItems: { orderBy: { sortOrder: 'asc' } } },
  });
  if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });

  // Quote tab text (scope, terms, mode, simple total…) is stored as JSON in job.description
  const quoteData = parseQuoteData(job.description);
  // Extra options (Option 2–4): another carpet at a different sell rate
  const carpetOptions = Array.isArray(quoteData.carpetOptions)
    ? quoteData.carpetOptions.slice(0, 3).map((o) => ({
        description: String(o?.description || ''), rate: Number(o?.rate) || 0, cost: Number(o?.cost) || 0,
      }))
    : [];
  const cust = job.customer || {};

  return {
    // Same number and date format as the Quote tab (e.g. "42494", "8 Dec 2026")
    quote_number:   String(job.leadNumber || job.id),
    quote_date:     auDate(new Date()),
    quote_mode:     quoteData.mode === 'simple' ? 'simple' : 'detailed',
    quote:          { ...quoteData, carpetOptions },
    default_terms:  DEFAULT_QUOTE_TERMS,
    customer_name:  cust.name || job.contactName || job.title,
    customer_lines: [cust.address, joinParts([cust.city, cust.state, cust.postcode])],
    customer_email: cust.email || job.contactEmail || '',
    customer_phone: cust.phone || job.contactPhone || '',
    site_lines:     [job.siteStreet, joinParts([job.siteTown, job.siteState, job.siteZip])],
    rep_name:       '',
    gst_rate:       (job.gstRate || 10) / 100,
    line_items:     job.lineItems.filter(li => !li.isHeader).map(li => ({
      description: li.description, type: li.type, qty: li.qty, unit_sell: li.unitSell, unit_cost: li.unitCost,
    })),
    _job: job,
  };
}

// ── Invoice ───────────────────────────────────────────────────────────────────
// Scope text for the invoice when the Tax Invoice tab didn't send its own.
function defaultInvoiceScope(job) {
  const q = parseQuoteData(job.description);
  const parts = [];
  const supply = [q.supplyInstall && `Carpet: ${q.supplyInstall}`, q.underlay && `Underlay: ${q.underlay}`].filter(Boolean);
  if (supply.length) parts.push(`TO SUPPLY AND INSTALL:\n${supply.join('\n')}`);
  if (q.rooms) parts.push(`AREA:\n${q.rooms}`);
  return parts.join('\n\n') || job.title || '';
}

/**
 * @param invId    invoice id
 * @param extras   optional { scope, terms, payLabel } from the Tax Invoice tab
 * @param jobId    optional: reject if the invoice belongs to another job
 */
async function buildInvoicePayload(invId, extras = {}, jobId = null) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: parseInt(invId, 10) },
    include: {
      payments: { orderBy: { paidOn: 'asc' } },
      job: { include: { customer: true } },
    },
  });
  if (!invoice || (jobId !== null && invoice.jobId !== parseInt(jobId, 10))) {
    throw Object.assign(new Error('Invoice not found'), { status: 404 });
  }

  const { job } = invoice;
  const cust = job.customer || {};
  const totalPaid  = invoice.payments.reduce((s, p) => s + p.amount, 0);
  const balanceDue = Math.max(0, invoice.totalAmount - totalPaid);
  const str = (v) => (typeof v === 'string' ? v.slice(0, 20000) : '');

  return {
    invoice_number:    invoice.invoiceNumber,
    invoice_date:      auDate(invoice.invoiceDate),
    due_date:          auDate(invoice.dueDate),
    customer_name:     cust.name || job.contactName || job.title,
    billing_lines:     [
      job.billingStreet || cust.address || job.siteStreet,
      job.billingStreet
        ? joinParts([job.billingTown, job.billingState, job.billingZip])
        : (cust.address ? joinParts([cust.city, cust.state, cust.postcode]) : joinParts([job.siteTown, job.siteState, job.siteZip])),
    ],
    site_lines:        [job.siteStreet, joinParts([job.siteTown, job.siteState, job.siteZip])],
    contact_phone:     job.contactPhone || cust.phone || '',
    contact_email:     job.contactEmail || cust.email || '',
    job_ref:           job.jobRef || '',
    gst_rate:          (job.gstRate || 10) / 100,
    gross_amount:      invoice.grossAmount,
    credit:            invoice.credit,
    retention_release: invoice.retentionRelease,
    tax_amount:        invoice.taxAmount,
    total_amount:      invoice.totalAmount,
    total_paid:        +totalPaid.toFixed(2),
    balance_due:       +balanceDue.toFixed(2),
    notes:             invoice.notes || '',
    scope:             str(extras.scope) || defaultInvoiceScope(job),
    terms:             str(extras.terms),
    pay_label:         str(extras.payLabel).slice(0, 40),
    payments: invoice.payments.map(p => ({
      paid_on:   auDate(p.paidOn),
      amount:    p.amount,
      method:    p.method,
      reference: p.reference || '',
    })),
    _invoice: invoice,
  };
}

module.exports = {
  auDate, safeName, generatePDF, sendDocument, streamPdf,
  buildQuotePayload, buildInvoicePayload,
};
