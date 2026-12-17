'use strict';

// Стартовые специалисты (раньше были зашиты в script.js). Загружаются один раз — при создании базы.
const SPECIALISTS = [
  { name: 'Семён Лобанов', age: 26, experience: '5 лет', focus: 'Тревога, депрессия и ПТСР', methods: 'КПТ, техники стабилизации, работа с травмой', about: 'Помогаю справляться с тревогой, выгоранием и последствиями травм. Работаю честно, структурно и бережно.', tags: ['тревога', 'самооценка'], photo: '/images/photo-2.jpg.jpg' },
  { name: 'Анастасия Кисегач', age: 31, experience: '12 лет', focus: 'Отношения и семейные кризисы', methods: 'Системная семейная терапия, эмоционально-фокусированный подход', about: 'Бережно работаю с кризисами, сложностями в отношениях и поиском внутренней опоры.', tags: ['отношения', 'самооценка'], photo: '/images/photo-3.jpg.jpg' },
  { name: 'Фил Ричардс', age: 25, experience: '8 лет', focus: 'Депрессия, стресс и адаптация', methods: 'КПТ, ACT, практики осознанности', about: 'Помогаю вернуть энергию и интерес к жизни, пройти через перемены и сложные периоды.', tags: ['тревога', 'стресс'], photo: '/images/photo-4.jpg.jpg' },
  { name: 'Люба Скрябина', age: 38, experience: '6 лет', focus: 'Самооценка и личные границы', methods: 'Гештальт-подход, поддерживающая терапия', about: 'Помогаю бережнее относиться к себе, выстраивать границы и снижать чувство вины.', tags: ['самооценка', 'отношения'], photo: '/images/photo-5.jpg.jpg' },
  { name: 'Борис Левин', age: 24, experience: '15 лет', focus: 'Панические атаки и стресс', methods: 'КПТ, экспозиционные техники, психообразование', about: 'Спокойно и по делу разбираем то, что мешает жить полной жизнью и чувствовать устойчивость.', tags: ['тревога', 'стресс'], photo: '/images/photo-6.jpg.jpg' },
  { name: 'Варвара Черноус', age: 22, experience: '10 лет', focus: 'Кризисы и самоопределение', methods: 'Экзистенциальная терапия, ACT, нарративный подход', about: 'Поддерживаю в период перемен и помогаю услышать собственные желания и ценности.', tags: ['самооценка', 'отношения'], photo: '/images/photo-7.jpg.jpg' }
];

function seedSpecialists(db) {
  const insert = db.prepare(`
    INSERT INTO specialists (name, age, experience, focus, methods, about, tags, photo, sort_order)
    VALUES (@name, @age, @experience, @focus, @methods, @about, @tags, @photo, @sort_order)
  `);
  SPECIALISTS.forEach((person, index) => insert.run({ ...person, tags: JSON.stringify(person.tags), sort_order: index + 1 }));
}

module.exports = { seedSpecialists };
