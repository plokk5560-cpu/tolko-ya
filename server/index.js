'use strict';

const express = require('express');
const session = require('express-session');
const multer = require('multer');
const config = require('./config');
const db = require('./db');
const SqliteStore = require('./session-store')(session);
const { loadUser } = require('./middleware/auth');
const { HttpError } = require('./validate');

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', 'loopback');

app.use(express.json({ limit: '100kb' }));
app.use(session({
  name: config.sessionCookie,
  secret: config.sessionSecret,
  store: new SqliteStore(db),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.secureCookie, maxAge: 30 * 24 * 60 * 60 * 1000 }
}));
app.use(loadUser);

// Изменяющие запросы к API принимаем только со своего сайта (дополнительно к SameSite cookie).
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let host = null;
  try {
    host = new URL(origin).host;
  } catch {}
  if (host !== req.get('host')) return res.status(403).json({ error: 'Запрос с чужого сайта отклонён' });
  next();
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/specialists', require('./routes/specialists').router);
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/test-results', require('./routes/tests'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Метод API не найден' }));

app.use('/uploads', express.static(config.uploadsDir, { maxAge: '7d' }));
app.use(express.static(config.publicDir));

app.use((error, req, res, next) => {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Фото слишком большое — максимум 5 МБ' : 'Не удалось загрузить файл' });
  }
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Такая запись уже существует' });
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: 'Некорректный запрос' });
  console.error(error);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(config.port, config.host, () => {
  console.log(`«Только Я» запущен: http://localhost:${config.port}`);
  console.log(`Админка: http://localhost:${config.port}/admin/`);
  if (!db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
    console.log('Администратора ещё нет. Создайте его: npm run create-admin -- admin@example.ru "Имя Фамилия"');
  }
});
