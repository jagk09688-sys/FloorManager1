'use strict';

/**
 * src/routes/invoicePdRoute.js
 *
 * Mounted at /api/billing
 *
 * POST /api/billing/invoices/:id/pdf    — stream tax invoice PDF
 * POST /api/billing/invoices/:id/email  — generate PDF and email to customer
 *
 * Same PDF as /api/jobs/:id/invoice/:invId/* (see utils/documents.js).
 */

const express = require('express');
const router  = express.Router();
const prisma  = require('../utils/prisma');
const { generatePDF, sendDocument, streamPdf, safeName, buildInvoicePayload } = require('../utils/documents');

const fail = (res, err) => res.status(err.status || 500).json({ error: err.message });

router.post('/invoices/:id/pdf', async (req, res) => {
  try {
    const payload = await buildInvoicePayload(req.params.id, req.body || {});
    const pdfPath = await generatePDF('generate_invoice', payload);
    streamPdf(res, pdfPath, `Tax-Invoice-${payload.invoice_number}.pdf`);
  } catch (err) { fail(res, err); }
});

router.post('/invoices/:id/email', async (req, res) => {
  try {
    const { to, subject, body } = req.body || {};
    const payload = await buildInvoicePayload(req.params.id, req.body || {});
    const job = payload._invoice.job;
    const emailTo = to || job.customer?.email || job.contactEmail;
    if (!emailTo) return res.status(400).json({ error: 'No recipient email address found on this job' });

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
