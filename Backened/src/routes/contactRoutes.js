'use strict';

const express = require('express');
const nodemailer = require('nodemailer');
const router = express.Router();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: false,
  auth: process.env.SMTP_USER && process.env.SMTP_PASS
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    : undefined,
});

function buildEnquiryText(data) {
  return [
    'New cleaning enquiry',
    '===================',
    `Full name: ${data.fullName || ''}`,
    `Email: ${data.email || ''}`,
    `Phone: ${data.phone || 'Not provided'}`,
    `Service: ${data.service || 'Not specified'}`,
    '',
    'Additional details:',
    data.details || 'No details provided',
    '',
    `Consent to contact: ${data.consent ? 'Yes' : 'No'}`,
  ].join('\n');
}

router.post('/enquiry', async (req, res) => {
  try {
    const { fullName, email, phone, service, details, consent } = req.body || {};

    if (!fullName || !email || !consent) {
      return res.status(400).json({
        error: 'Full name, email and consent are required.',
      });
    }

    const enquiry = {
      fullName: String(fullName).trim(),
      email: String(email).trim(),
      phone: phone ? String(phone).trim() : '',
      service: service || 'Residential Cleaning',
      details: details ? String(details).trim() : '',
      consent: Boolean(consent),
      receivedAt: new Date().toISOString(),
    };

    const recipient = process.env.SMTP_TO || process.env.SMTP_USER || 'divinefirm30@gmail.com';

    if (transporter.options && transporter.options.auth) {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: recipient,
        replyTo: enquiry.email,
        subject: `New enquiry: ${enquiry.service}`,
        text: buildEnquiryText(enquiry),
      });
    }

    return res.status(200).json({
      ok: true,
      message: 'Your enquiry has been received successfully.',
      enquiry,
    });
  } catch (error) {
    console.error('Contact enquiry error:', error);
    return res.status(500).json({
      error: 'Your enquiry could not be submitted right now. Please contact Divine Firm directly by phone or email.',
    });
  }
});

module.exports = router;
