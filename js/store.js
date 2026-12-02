// Все данные живут в localStorage этого телефона. Ключ версионирован.
import { today } from './dates.js';

const KEY = 'bobic.v1';
const DEFAULTS = () => ({
  done: {},        // id → 'YYYY-MM-DD' (задачи, навыки, социализация, покупки, события здоровья)
  weights: [],     // [{ date, kg }]
  events: [],      // свои события здоровья: [{ id, date, title, type, note }]
  contacts: null,  // null → берём значения по умолчанию из dog.js
  photo: null,     // dataURL аватарки
  dismissed: {},   // скрытые подсказки
  schedule: null,  // { wake: 'HH:MM', bed: 'HH:MM' } — null → значения по умолчанию
  vetq: null,      // вопросы к ветеринару: [{ id, text, answer, done }] — null → список по умолчанию
  seeded: {},      // какие начальные данные уже добавлены
  care: {},        // регулярный уход: id → { history: ['YYYY-MM-DD'], every, product }
  profile: {},     // мелкие поля: { food }
});

// Начальные данные, известные заранее (добавляются один раз).
function seed(s) {
  if (!s.seeded.weight1) {
    if (!s.weights.some((w) => w.date === '2026-12-02')) s.weights.push({ date: '2026-12-02', kg: 1.5 });
    s.weights.sort((a, b) => a.date.localeCompare(b.date));
    if (!s.done['ev-weigh-first']) s.done['ev-weigh-first'] = '2026-12-02';
    s.seeded.weight1 = true;
  }
  // Новый вопрос к ветеринару для тех, у кого список уже сохранён
  if (!s.seeded.vetqBabesia) {
    const q = 'Нужна ли прививка от бабезиоза? В Мазовии он частый.';
    if (s.vetq && !s.vetq.some((x) => x.text === q)) s.vetq.push({ id: 'q-babesia', text: q, answer: '', done: false });
    s.seeded.vetqBabesia = true;
  }
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? { ...DEFAULTS(), ...JSON.parse(raw) } : DEFAULTS();
    s.seeded = s.seeded || {};
    return seed(s);
  } catch {
    return seed(DEFAULTS());
  }
}

let state = load();
const listeners = new Set();

function save(silent = false) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    alert('Не получилось сохранить: в памяти браузера не хватает места. Попробуйте поменять фото на меньшее.');
  }
  if (!silent) listeners.forEach((fn) => fn());
}

export const get = () => state;
export const isDone = (id) => Boolean(state.done[id]);
export const doneDate = (id) => state.done[id] || null;

export function setDone(id, on, date = today()) {
  if (on) state.done[id] = date;
  else delete state.done[id];
  save();
}

// silent: сохранить, не перерисовывая экран (например, пока человек печатает)
export function update(fn, { silent = false } = {}) {
  fn(state);
  save(silent);
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function exportJSON() {
  return JSON.stringify({ app: 'bobic', version: 1, exported: new Date().toISOString(), state }, null, 2);
}

export function importJSON(text) {
  const data = JSON.parse(text);
  const incoming = data && data.app === 'bobic' ? data.state : data;
  if (!incoming || typeof incoming !== 'object' || !incoming.done) throw new Error('Это не резервная копия Бобица');
  state = { ...DEFAULTS(), ...incoming };
  state.seeded = state.seeded || {};
  save();
}

export function reset() {
  state = DEFAULTS();
  state.seeded = { weight1: true }; // после «стереть всё» начальные данные не возвращаем
  save();
}
