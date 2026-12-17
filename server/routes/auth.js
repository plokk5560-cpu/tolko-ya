'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../db');
const rateLimit = require('../middleware/rate-limit');
const { issueCode, verifyCode, consumeCode } = require('../registration-codes');
const { HttpError, text, email, password } = require('../validate');

const router = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Слишком много попыток. Попробуйте через 15 минут' });
const sendCodeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Слишком много запросов кода. Попробуйте через 15 минут' });

const publicUser = ({ id, name, email: mail, role }) => ({ id, name, email: mail, role });
const findUser = db.prepare('SELECT * FROM users WHERE email = ?');
const insertUser = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
const registerUser = db.transaction((user, hash, verificationId) => {
  consumeCode(user.email, verificationId);
  if (findUser.get(user.email)) throw new HttpError(409, 'Этот e-mail уже зарегистрирован');
  const { lastInsertRowid } = insertUser.run(user.name, user.email, hash);
  return Number(lastInsertRowid);
});

// Новый id сессии после входа защищает от подмены сессии (session fixation).
function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.userId = userId;
      resolve();
    });
  });
}

router.post('/register/code', sendCodeLimiter, async (req, res) => {
  const verificationId = await issueCode(email(req.body?.email));
  res.status(202).json({ verificationId });
});

router.post('/register', limiter, async (req, res) => {
  const body = req.body || {};
  const user = { name: text(body.name, 'Ваше имя', { max: 80 }), email: email(body.email), role: 'user' };
  const pass = password(body.password);
  const { verificationId, code } = body;
  verifyCode(user.email, verificationId, code);

  const hash = await bcrypt.hash(pass, 10);
  user.id = registerUser.immediate(user, hash, verificationId);
  await startSession(req, user.id);
  res.status(201).json({ user });
});

router.post('/login', limiter, async (req, res) => {
  const body = req.body || {};
  const user = findUser.get(email(body.email));
  const pass = typeof body.password === 'string' ? body.password : '';
  if (!user || !(await bcrypt.compare(pass, user.password_hash))) throw new HttpError(401, 'Неверный e-mail или пароль');

  await startSession(req, user.id);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie(config.sessionCookie);
    res.json({ ok: true });
  });
});

router.get('/me', (req, res) => res.json({ user: req.user }));

module.exports = router;
