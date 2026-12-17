'use strict';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, field, { min = 1, max = 200 } = {}) {
  const result = typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
  if (result.length < min) throw new HttpError(400, `Заполните поле «${field}»`);
  if (result.length > max) throw new HttpError(400, `Поле «${field}»: не больше ${max} символов`);
  return result;
}

function email(value) {
  const result = text(value, 'E-mail', { max: 120 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new HttpError(400, 'Введите корректный e-mail');
  return result;
}

function password(value) {
  if (typeof value !== 'string' || value.length < 6) throw new HttpError(400, 'Пароль должен быть не короче 6 символов');
  if (value.length > 200) throw new HttpError(400, 'Слишком длинный пароль');
  return value;
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) throw new HttpError(400, `Недопустимое значение поля «${field}»`);
  return value;
}

// Пустое значение → null; иначе целое число в диапазоне.
function optionalInt(value, field, { min, max }) {
  if (value === undefined || value === null || value === '') return null;
  const result = Number(value);
  if (!Number.isInteger(result) || result < min || result > max) throw new HttpError(400, `Поле «${field}»: число от ${min} до ${max}`);
  return result;
}

function id(value) {
  const result = Number(value);
  if (!Number.isInteger(result) || result <= 0) throw new HttpError(400, 'Некорректный идентификатор');
  return result;
}

// Дата YYYY-MM-DD по часовому поясу сервера.
function localDate(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

module.exports = { HttpError, text, email, password, oneOf, optionalInt, id, localDate };
