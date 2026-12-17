'use strict';

// Создаёт администратора или выдаёт права админа существующему пользователю (пароль заменяется).
// Использование: npm run create-admin -- admin@example.ru "Имя Фамилия"
// Пароль спрашивается в терминале скрытым вводом, чтобы он не попал в историю команд.
// Для скриптов пароль можно передать первой строкой через stdin: ... | npm run create-admin -- admin@example.ru

const bcrypt = require('bcryptjs');
const db = require('./db');
const { email, password, text } = require('./validate');

function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    let value = '';
    const finish = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const onData = chunk => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          finish();
          return resolve(value);
        }
        if (char === '\u0003') {
          finish();
          return reject(new Error('отменено'));
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

function readFirstLine() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { data += chunk; });
    // Windows PowerShell при передаче текста через | добавляет в начало BOM (U+FEFF) — он не часть пароля.
    process.stdin.on('end', () => resolve(data.replace(/^﻿/, '').split(/\r?\n/)[0]));
    process.stdin.on('error', reject);
  });
}

async function readPassword() {
  if (!process.stdin.isTTY) return password(await readFirstLine());
  const pass = password(await askHidden('Пароль (не короче 6 символов): '));
  if (pass !== await askHidden('Повторите пароль: ')) throw new Error('пароли не совпадают');
  return pass;
}

async function main() {
  const [mailArg, ...nameParts] = process.argv.slice(2);
  if (!mailArg) {
    console.log('Использование: npm run create-admin -- admin@example.ru "Имя Фамилия"');
    process.exit(1);
  }

  const mail = email(mailArg);
  const name = text(nameParts.join(' ') || 'Администратор', 'Имя', { max: 80 });
  const pass = await readPassword();

  const hash = bcrypt.hashSync(pass, 10);
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(mail);
  if (existing) {
    db.prepare("UPDATE users SET role = 'admin', password_hash = ? WHERE id = ?").run(hash, existing.id);
    console.log(`Пользователь ${mail} теперь администратор, пароль обновлён.`);
  } else {
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')").run(name, mail, hash);
    console.log(`Администратор ${mail} создан.`);
  }
}

main().catch(error => {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
});
