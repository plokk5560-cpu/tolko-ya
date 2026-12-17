'use strict';

const { createHmac, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const config = require('./config');
const db = require('./db');
const { sendRegistrationCode } = require('./mailer');
const { HttpError } = require('./validate');

const ttlMinutes = 10;
const resendDelay = 60 * 1000;
const maxAttempts = 5;
const inactiveCode = 'Запросите новый код подтверждения';

const findUser = db.prepare('SELECT 1 FROM users WHERE email = ?');
const findCode = db.prepare('SELECT * FROM registration_codes WHERE email = ?');
const saveCode = db.prepare(`
  INSERT INTO registration_codes (email, verification_id, code_hash, requested_at, expires_at, failed_attempts)
  VALUES (@email, @verification_id, @code_hash, @requested_at, @expires_at, @failed_attempts)
  ON CONFLICT(email) DO UPDATE SET
    verification_id = excluded.verification_id, code_hash = excluded.code_hash,
    requested_at = excluded.requested_at, expires_at = excluded.expires_at,
    failed_attempts = excluded.failed_attempts
`);
const removeCode = db.prepare('DELETE FROM registration_codes WHERE email = ? AND verification_id = ?');
const removeExpired = db.prepare('DELETE FROM registration_codes WHERE expires_at <= ?');
const addFailedAttempt = db.prepare('UPDATE registration_codes SET failed_attempts = failed_attempts + 1 WHERE email = ?');
const consumeActiveCode = db.prepare(`
  DELETE FROM registration_codes
  WHERE email = ? AND verification_id = ? AND expires_at > ? AND failed_attempts < ?
`);

function hashCode(verificationId, code) {
  return createHmac('sha256', config.sessionSecret)
    .update('registration-code\0').update(verificationId).update(code).digest();
}

const reserveCode = db.transaction(record => {
  if (findUser.get(record.email)) throw new HttpError(409, 'Этот e-mail уже зарегистрирован');
  removeExpired.run(record.requested_at);
  const previous = findCode.get(record.email);
  if (previous && record.requested_at - previous.requested_at < resendDelay) {
    throw new HttpError(429, 'Запросите новый код через минуту после предыдущей отправки');
  }
  saveCode.run(record);
  return previous;
});

const restoreCode = db.transaction((email, verificationId, previous) => {
  if (removeCode.run(email, verificationId).changes && previous) saveCode.run(previous);
});

async function issueCode(email) {
  // Принимаем один адрес без имени получателя или других заголовков письма.
  if (/[\u0000-\u001f\u007f()[\]<>\\,;:"]/.test(email)) throw new HttpError(400, 'Введите корректный e-mail');

  const verificationId = randomUUID();
  const code = String(randomInt(1000000)).padStart(6, '0');
  const now = Date.now();
  const previous = reserveCode.immediate({
    email, verification_id: verificationId, code_hash: hashCode(verificationId, code),
    requested_at: now, expires_at: now + ttlMinutes * 60 * 1000, failed_attempts: 0
  });
  try {
    await sendRegistrationCode(email, code, ttlMinutes);
  } catch (error) {
    restoreCode.immediate(email, verificationId, previous);
    throw error;
  }
  return verificationId;
}

const checkCode = db.transaction((email, verificationId, code) => {
  const record = findCode.get(email);
  if (!record || record.verification_id !== verificationId || record.expires_at <= Date.now()) {
    throw new HttpError(400, inactiveCode);
  }
  if (record.failed_attempts >= maxAttempts) {
    throw new HttpError(429, 'Слишком много неверных попыток. Запросите новый код');
  }
  const valid = timingSafeEqual(record.code_hash, hashCode(verificationId, code));
  if (!valid) addFailedAttempt.run(email);
  return valid;
});

function verifyCode(email, verificationId, code) {
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) throw new HttpError(400, 'Введите шестизначный код из письма');
  if (!checkCode.immediate(email, verificationId, code)) throw new HttpError(400, 'Неверный код подтверждения');
}

function consumeCode(email, verificationId) {
  if (!consumeActiveCode.run(email, verificationId, Date.now(), maxAttempts).changes) {
    throw new HttpError(400, inactiveCode);
  }
}

module.exports = { issueCode, verifyCode, consumeCode };
