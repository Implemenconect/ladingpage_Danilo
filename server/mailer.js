'use strict';
/**
 * Optional e-mail delivery (password recovery, notifications).
 * Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in the environment.
 * Without SMTP the message is written to the server log so an administrator
 * running the server can still complete a recovery.
 */
let transport = null;

function configured() {
  return !!process.env.SMTP_HOST;
}

function getTransport() {
  if (transport || !configured()) return transport;
  try {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  } catch (err) {
    process.stderr.write(`[mail] nodemailer indisponível: ${err.message}\n`);
  }
  return transport;
}

async function send(to, subject, text) {
  const t = getTransport();
  if (!t) {
    process.stdout.write(`\n[mail] SMTP não configurado. Mensagem para ${to}:\n${subject}\n${text}\n\n`);
    return false;
  }
  await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
  return true;
}

module.exports = { send, configured };
