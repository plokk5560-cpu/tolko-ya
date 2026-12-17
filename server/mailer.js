'use strict';

const nodemailer = require('nodemailer');
const { smtp } = require('./config');
const { HttpError } = require('./validate');

const configured = smtp.host && smtp.from &&
  Number.isInteger(smtp.port) && smtp.port > 0 && smtp.port <= 65535 &&
  Boolean(smtp.user) === Boolean(smtp.pass);
const transport = configured ? nodemailer.createTransport({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.secure,
  requireTLS: !smtp.secure,
  auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
  dnsTimeout: 10000,
  maxRecipients: 1
}, { from: smtp.from }) : null;

async function sendRegistrationCode(email, code, expiresInMinutes) {
  if (!transport) throw new HttpError(503, 'Отправка кодов сейчас недоступна');

  try {
    await transport.sendMail({
      to: { address: email },
      subject: 'Код регистрации на сайте «Только Я»',
      text: `Ваш код подтверждения — ${code}.\n\nКод действует ${expiresInMinutes} минут.`
    });
  } catch (error) {
    console.error('Ошибка отправки кода по SMTP:', error.code || error.name);
    throw new HttpError(503, 'Не удалось отправить код. Попробуйте позже');
  }
}

module.exports = { sendRegistrationCode };
