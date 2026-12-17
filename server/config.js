'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const smtpSecure = process.env.SMTP_SECURE === '1';
const smtpPort = Number(process.env.SMTP_PORT || (smtpSecure ? 465 : 587));

// Секрет для подписи cookie сессии: из переменной окружения или создаётся один раз в data/.
function readOrCreateSecret(file) {
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const config = {
  port: Number(process.env.PORT) || 3000,
  // HOST=127.0.0.1 — принимать соединения только с этого же сервера (от nginx).
  host: process.env.HOST || undefined,
  publicDir: path.join(ROOT, 'public'),
  dataDir: DATA_DIR,
  dbPath: path.join(DATA_DIR, 'app.db'),
  uploadsDir: path.join(DATA_DIR, 'uploads'),
  sessionCookie: 'tolkoya.sid',
  smtp: {
    host: process.env.SMTP_HOST?.trim(),
    port: smtpPort,
    secure: smtpSecure || smtpPort === 465,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM?.trim()
  },
  // TRUST_PROXY=1 — сайт работает за nginx на этом же сервере: IP посетителя берётся из X-Forwarded-For.
  trustProxy: process.env.TRUST_PROXY === '1',
  // COOKIE_SECURE=1 — сайт открывается только по HTTPS: cookie сессии не уходит по обычному HTTP.
  secureCookie: process.env.COOKIE_SECURE === '1'
};

fs.mkdirSync(config.uploadsDir, { recursive: true });
config.sessionSecret = process.env.SESSION_SECRET || readOrCreateSecret(path.join(DATA_DIR, 'session-secret'));

module.exports = config;
