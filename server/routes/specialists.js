'use strict';

const express = require('express');
const db = require('../db');

const router = express.Router();

function parseSpecialist(row) {
  return { ...row, tags: JSON.parse(row.tags), is_active: row.is_active === 1 };
}

router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT id, name, age, experience, focus, methods, about, tags, photo, is_active
    FROM specialists WHERE is_active = 1 ORDER BY sort_order, id
  `).all();
  res.json({ specialists: rows.map(parseSpecialist).map(({ is_active, ...person }) => person) });
});

module.exports = { router, parseSpecialist };
