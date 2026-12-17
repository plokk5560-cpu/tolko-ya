'use strict';

const express = require('express');
const db = require('../db');
const rateLimit = require('../middleware/rate-limit');
const { HttpError, text, oneOf, localDate } = require('../validate');

// Должны совпадать с вариантами в форме записи (public/index.html).
const TIMES = ['10:00', '12:00', '15:00', '18:00'];
const FORMATS = ['Онлайн', 'Очно · Саранск'];

const router = express.Router();
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, message: 'Слишком много заявок. Попробуйте позже или позвоните нам' });

router.post('/', limiter, (req, res) => {
  const body = req.body || {};
  const specialist = db.prepare('SELECT id, name FROM specialists WHERE id = ? AND is_active = 1').get(Number(body.specialist_id) || 0);
  if (!specialist) throw new HttpError(400, 'Выберите специалиста из списка');

  const date = text(body.date, 'Дата', { max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new HttpError(400, 'Укажите корректную дату');
  if (date < localDate()) throw new HttpError(400, 'Нельзя записаться на прошедшую дату');

  const appointment = {
    user_id: req.user ? req.user.id : null,
    specialist_id: specialist.id,
    specialist_name: specialist.name,
    name: text(body.name, 'Ваше имя', { max: 80 }),
    contact: text(body.contact, 'Телефон или e-mail', { max: 120 }),
    date,
    time: oneOf(body.time, 'Время', TIMES),
    format: oneOf(body.format, 'Формат', FORMATS)
  };
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO appointments (user_id, specialist_id, specialist_name, name, contact, date, time, format)
    VALUES (@user_id, @specialist_id, @specialist_name, @name, @contact, @date, @time, @format)
  `).run(appointment);
  res.status(201).json({ id: Number(lastInsertRowid) });
});

module.exports = router;
