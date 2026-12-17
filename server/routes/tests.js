'use strict';

const express = require('express');
const db = require('../db');
const rateLimit = require('../middleware/rate-limit');
const { text, oneOf } = require('../validate');

const TEST_KEYS = ['personality', 'anxiety', 'match'];

const router = express.Router();
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 60, message: 'Слишком много запросов. Попробуйте позже' });

router.post('/', limiter, (req, res) => {
  const body = req.body || {};
  const testKey = oneOf(body.test_key, 'Тест', TEST_KEYS);
  const result = text(body.result, 'Результат', { max: 500 });
  db.prepare('INSERT INTO test_results (user_id, test_key, result) VALUES (?, ?, ?)').run(req.user ? req.user.id : null, testKey, result);
  res.status(201).json({ ok: true });
});

module.exports = router;
