'use strict';

const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const multer = require('multer');
const path = require('path');
const config = require('../config');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { parseSpecialist } = require('./specialists');
const { HttpError, text, oneOf, optionalInt, id, localDate } = require('../validate');

const STATUSES = ['new', 'confirmed', 'done', 'cancelled'];
const PHOTO_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const router = express.Router();
router.use(requireAdmin);

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (req, file, callback) => callback(null, crypto.randomUUID() + PHOTO_TYPES[file.mimetype])
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!PHOTO_TYPES[file.mimetype]) return callback(new HttpError(400, 'Фото должно быть в формате JPG, PNG или WebP'));
    callback(null, true);
  }
});

// Удаляем только загруженные через админку файлы, стартовые фото из public/images не трогаем.
function removeUpload(photo) {
  if (photo && photo.startsWith('/uploads/')) fs.unlink(path.join(config.uploadsDir, path.basename(photo)), () => {});
}

// ---------- Обзор ----------

const APPOINTMENT_SELECT = `
  SELECT a.*, COALESCE(s.name, a.specialist_name) AS specialist_name, u.email AS user_email
  FROM appointments a
  LEFT JOIN specialists s ON s.id = a.specialist_id
  LEFT JOIN users u ON u.id = a.user_id
`;

router.get('/stats', (req, res) => {
  const count = (sql, ...params) => db.prepare(sql).get(...params).n;
  const today = localDate();
  res.json({
    appointments: {
      new: count("SELECT COUNT(*) AS n FROM appointments WHERE status = 'new'"),
      today: count("SELECT COUNT(*) AS n FROM appointments WHERE date = ? AND status IN ('new', 'confirmed')", today),
      upcoming: count("SELECT COUNT(*) AS n FROM appointments WHERE date >= ? AND status = 'confirmed'", today),
      total: count('SELECT COUNT(*) AS n FROM appointments')
    },
    users: count('SELECT COUNT(*) AS n FROM users'),
    specialists: count('SELECT COUNT(*) AS n FROM specialists WHERE is_active = 1'),
    testResults: count('SELECT COUNT(*) AS n FROM test_results'),
    latest: db.prepare(`${APPOINTMENT_SELECT} WHERE a.status = 'new' ORDER BY a.created_at DESC, a.id DESC LIMIT 5`).all()
  });
});

// ---------- Заявки ----------

router.get('/appointments', (req, res) => {
  const where = [];
  const params = [];
  if (STATUSES.includes(req.query.status)) {
    where.push('a.status = ?');
    params.push(req.query.status);
  }
  if (req.query.specialist_id) {
    where.push('a.specialist_id = ?');
    params.push(Number(req.query.specialist_id) || 0);
  }
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  res.json({ appointments: db.prepare(`${APPOINTMENT_SELECT} ${filter} ORDER BY a.created_at DESC, a.id DESC LIMIT 500`).all(...params) });
});

router.patch('/appointments/:id', (req, res) => {
  const appointmentId = id(req.params.id);
  const body = req.body || {};
  const current = db.prepare('SELECT status, admin_note FROM appointments WHERE id = ?').get(appointmentId);
  if (!current) throw new HttpError(404, 'Заявка не найдена');

  const status = body.status === undefined ? current.status : oneOf(body.status, 'Статус', STATUSES);
  const note = body.admin_note === undefined ? current.admin_note : text(body.admin_note, 'Комментарий', { min: 0, max: 1000 });
  db.prepare('UPDATE appointments SET status = ?, admin_note = ? WHERE id = ?').run(status, note, appointmentId);
  res.json({ appointment: db.prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`).get(appointmentId) });
});

router.delete('/appointments/:id', (req, res) => {
  const { changes } = db.prepare('DELETE FROM appointments WHERE id = ?').run(id(req.params.id));
  if (!changes) throw new HttpError(404, 'Заявка не найдена');
  res.json({ ok: true });
});

// ---------- Специалисты ----------

function readSpecialist(body) {
  const tags = [...new Set(String(body.tags || '').split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean))];
  if (tags.length > 8 || tags.some(tag => tag.length > 30)) throw new HttpError(400, 'Не больше 8 тегов, каждый до 30 символов');
  return {
    name: text(body.name, 'Имя и фамилия', { max: 80 }),
    age: optionalInt(body.age, 'Возраст', { min: 18, max: 100 }),
    experience: text(body.experience, 'Стаж', { min: 0, max: 40 }),
    focus: text(body.focus, 'С чем работает', { max: 200 }),
    methods: text(body.methods, 'Методы', { min: 0, max: 300 }),
    about: text(body.about, 'О специалисте', { min: 0, max: 1000 }),
    tags: JSON.stringify(tags),
    is_active: body.is_active === '1' ? 1 : 0,
    sort_order: optionalInt(body.sort_order, 'Порядок показа', { min: 0, max: 9999 }) || 0
  };
}

const getSpecialist = specialistId => {
  const row = db.prepare('SELECT * FROM specialists WHERE id = ?').get(specialistId);
  return row ? parseSpecialist(row) : null;
};

router.get('/specialists', (req, res) => {
  const rows = db.prepare('SELECT * FROM specialists ORDER BY sort_order, id').all();
  res.json({ specialists: rows.map(parseSpecialist) });
});

router.post('/specialists', upload.single('photo'), (req, res) => {
  const photo = req.file ? `/uploads/${req.file.filename}` : '';
  try {
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO specialists (name, age, experience, focus, methods, about, tags, is_active, sort_order, photo)
      VALUES (@name, @age, @experience, @focus, @methods, @about, @tags, @is_active, @sort_order, @photo)
    `).run({ ...readSpecialist(req.body || {}), photo });
    res.status(201).json({ specialist: getSpecialist(lastInsertRowid) });
  } catch (error) {
    removeUpload(photo);
    throw error;
  }
});

router.put('/specialists/:id', upload.single('photo'), (req, res) => {
  const newPhoto = req.file ? `/uploads/${req.file.filename}` : '';
  try {
    const specialistId = id(req.params.id);
    const current = getSpecialist(specialistId);
    if (!current) throw new HttpError(404, 'Специалист не найден');
    db.prepare(`
      UPDATE specialists SET name = @name, age = @age, experience = @experience, focus = @focus, methods = @methods,
        about = @about, tags = @tags, is_active = @is_active, sort_order = @sort_order, photo = @photo
      WHERE id = @id
    `).run({ ...readSpecialist(req.body || {}), photo: newPhoto || current.photo, id: specialistId });
    if (newPhoto) removeUpload(current.photo);
    res.json({ specialist: getSpecialist(specialistId) });
  } catch (error) {
    removeUpload(newPhoto);
    throw error;
  }
});

// Быстрое скрытие/показ на сайте без открытия формы.
router.patch('/specialists/:id', (req, res) => {
  const specialistId = id(req.params.id);
  const { changes } = db.prepare('UPDATE specialists SET is_active = ? WHERE id = ?').run(req.body && req.body.is_active ? 1 : 0, specialistId);
  if (!changes) throw new HttpError(404, 'Специалист не найден');
  res.json({ specialist: getSpecialist(specialistId) });
});

router.delete('/specialists/:id', (req, res) => {
  const current = getSpecialist(id(req.params.id));
  if (!current) throw new HttpError(404, 'Специалист не найден');
  db.prepare('DELETE FROM specialists WHERE id = ?').run(current.id);
  removeUpload(current.photo);
  res.json({ ok: true });
});

// ---------- Пользователи ----------

router.get('/users', (req, res) => {
  res.json({
    users: db.prepare(`
      SELECT u.id, u.name, u.email, u.role, u.created_at, COUNT(a.id) AS appointments
      FROM users u LEFT JOIN appointments a ON a.user_id = u.id
      GROUP BY u.id ORDER BY u.created_at DESC, u.id DESC
    `).all()
  });
});

router.patch('/users/:id', (req, res) => {
  const userId = id(req.params.id);
  const role = oneOf(req.body && req.body.role, 'Роль', ['user', 'admin']);
  if (userId === req.user.id) throw new HttpError(400, 'Нельзя изменить собственную роль');
  const { changes } = db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId);
  if (!changes) throw new HttpError(404, 'Пользователь не найден');
  res.json({ ok: true });
});

// ---------- Результаты тестов ----------

router.get('/test-results', (req, res) => {
  res.json({
    results: db.prepare(`
      SELECT t.*, u.name AS user_name, u.email AS user_email
      FROM test_results t LEFT JOIN users u ON u.id = t.user_id
      ORDER BY t.created_at DESC, t.id DESC LIMIT 500
    `).all()
  });
});

module.exports = router;
