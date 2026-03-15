const nodemailer = require('nodemailer');
const logger     = require('./logger');

const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST,
  port:   Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

/**
 * Send an email notification
 * @param {string} to
 * @param {string} subject
 * @param {string} html
 */
const sendEmail = async (to, subject, html) => {
  if (process.env.NODE_ENV === 'test') return; // skip in tests
  try {
    await transporter.sendMail({
      from:    process.env.EMAIL_FROM,
      to, subject, html,
    });
    logger.info(`Email sent to ${to}: ${subject}`);
  } catch (err) {
    logger.error(`Email send failed to ${to}: ${err.message}`);
  }
};

// ── Email templates ──────────────────────────────────────────────────────────
const templates = {
  bookingConfirmed: (user, event, tickets) => ({
    subject: `Booking confirmed — ${event.title}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:auto;color:#1a1a2e">
        <h2 style="color:#7c6dfa">Your booking is confirmed! 🎉</h2>
        <p>Hi ${user.name},</p>
        <p>You've successfully booked <strong>${tickets}</strong> ticket(s) for <strong>${event.title}</strong>.</p>
        <table style="border-collapse:collapse;width:100%;margin:1rem 0">
          <tr><td style="padding:8px 0;color:#666">Date</td><td><strong>${new Date(event.date).toLocaleString()}</strong></td></tr>
          <tr><td style="padding:8px 0;color:#666">Venue</td><td><strong>${event.location}</strong></td></tr>
          <tr><td style="padding:8px 0;color:#666">Tickets</td><td><strong>${tickets}</strong></td></tr>
          <tr><td style="padding:8px 0;color:#666">Total</td><td><strong>₹${(event.price * tickets).toLocaleString()}</strong></td></tr>
        </table>
        <p style="color:#666;font-size:0.875rem">See you there! — EventFlow Team</p>
      </div>`,
  }),

  bookingCancelled: (user, event) => ({
    subject: `Booking cancelled — ${event.title}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:auto;color:#1a1a2e">
        <h2 style="color:#ef4444">Booking cancelled</h2>
        <p>Hi ${user.name},</p>
        <p>Your booking for <strong>${event.title}</strong> has been cancelled.</p>
        <p>If you paid, a refund will be processed within 5–7 business days.</p>
        <p style="color:#666;font-size:0.875rem">— EventFlow Team</p>
      </div>`,
  }),

  eventReminder: (user, event) => ({
    subject: `Reminder: ${event.title} is tomorrow!`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:auto;color:#1a1a2e">
        <h2 style="color:#7c6dfa">See you tomorrow! ⏰</h2>
        <p>Hi ${user.name},</p>
        <p><strong>${event.title}</strong> is happening tomorrow at <strong>${new Date(event.date).toLocaleTimeString()}</strong>.</p>
        <p>📍 ${event.location}</p>
        <p style="color:#666;font-size:0.875rem">— EventFlow Team</p>
      </div>`,
  }),
};

module.exports = { sendEmail, templates };