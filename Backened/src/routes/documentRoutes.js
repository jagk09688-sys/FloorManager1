/**
 * src/routes/documentRoutes.js
 *
 * Mounted at /api/jobs. PDF generation and email for:
 *   POST /api/jobs/:id/quote/pdf             → stream quote PDF
 *   POST /api/jobs/:id/quote/email           → email quote PDF
 *   POST /api/jobs/:id/invoice/:invId/pdf    → stream tax invoice PDF
 *   POST /api/jobs/:id/invoice/:invId/email  → email tax invoice PDF
 *
 * Invoice routes accept optional { scope, terms, payLabel } in the body so the
 * PDF matches what staff edited on the Tax Invoice tab.
 *
 * Needs: npm install python-shell nodemailer · pip install reportlab
 * .env:  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 */

const express = require('express');
const router  = express.Router();
const prisma  = require('../utils/prisma');
const {
  generatePDF, sendDocument, streamPdf, safeName,
  buildQuotePayload, buildInvoicePayload,
} = require('../utils/documents');

const fail = (res, err) => res.status(err.status || 500).json({ error: err.message });

// ── Quote ─────────────────────────────────────────────────────────────────────

router.post('/:id/quote/pdf', async (req, res) => {
  try {
    const payload = await buildQuotePayload(req.params.id);
    const pdfPath = await generatePDF('generate_quote', payload);
    streamPdf(res, pdfPath, `Quote-${payload.quote_number}.pdf`);
  } catch (err) { fail(res, err); }
});

router.post('/:id/quote/email', async (req, res) => {
  try {
    const { to, subject, body } = req.body || {};
    const payload = await buildQuotePayload(req.params.id);
    const emailTo = to || payload._job.customer?.email || payload._job.contactEmail;
    if (!emailTo) return res.status(400).json({ error: 'No recipient email address found' });

    const pdfPath = await generatePDF('generate_quote', payload);
    await sendDocument({
      to:       emailTo,
      subject:  subject || `Quote ${payload.quote_number} — Carpet World Hallam`,
      text:     body || `Please find attached your quote ${payload.quote_number}.\n\nThank you for choosing Carpet World Hallam.`,
      filename: `Quote-${safeName(payload.quote_number)}.pdf`,
      pdfPath,
    });

    await prisma.timeline.create({
      data: { jobId: parseInt(req.params.id, 10), message: `Quote ${payload.quote_number} emailed to ${emailTo}` },
    });
    res.json({ ok: true, sentTo: emailTo });
  } catch (err) { fail(res, err); }
});

// ── Tax invoice ───────────────────────────────────────────────────────────────

router.post('/:id/invoice/:invId/pdf', async (req, res) => {
  try {
    const payload = await buildInvoicePayload(req.params.invId, req.body || {}, req.params.id);
    const pdfPath = await generatePDF('generate_invoice', payload);
    streamPdf(res, pdfPath, `Tax-Invoice-${payload.invoice_number}.pdf`);
  } catch (err) { fail(res, err); }
});

router.post('/:id/invoice/:invId/email', async (req, res) => {
  try {
    const { to, subject, body } = req.body || {};
    const payload = await buildInvoicePayload(req.params.invId, req.body || {}, req.params.id);
    const job = payload._invoice.job;
    const emailTo = to || job.customer?.email || job.contactEmail;
    if (!emailTo) return res.status(400).json({ error: 'No recipient email address found' });

    const pdfPath = await generatePDF('generate_invoice', payload);
    await sendDocument({
      to:       emailTo,
      subject:  subject || `Tax Invoice ${payload.invoice_number} — Carpet World Hallam`,
      text:     body || `Please find attached your tax invoice ${payload.invoice_number}.\n\nThank you for your business.`,
      filename: `Tax-Invoice-${safeName(payload.invoice_number)}.pdf`,
      pdfPath,
    });

    await prisma.invoice.update({
      where: { id: payload._invoice.id },
      data:  { sent: true, sentAt: new Date() },
    });
    await prisma.timeline.create({
      data: { jobId: payload._invoice.jobId, message: `Invoice ${payload.invoice_number} emailed to ${emailTo}` },
    });
    res.json({ ok: true, sentTo: emailTo });
  } catch (err) { fail(res, err); }
});

module.exports = router;
