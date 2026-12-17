'use strict';

const db = require('../db');

const findUser = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?');

// Роль читается из базы на каждый запрос, поэтому снятие прав админа действует сразу.
function loadUser(req, res, next) {
  req.user = req.session.userId ? findUser.get(req.session.userId) || null : null;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Войдите в аккаунт администратора' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Недостаточно прав' });
  next();
}

module.exports = { loadUser, requireAdmin };
