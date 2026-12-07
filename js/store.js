// Все данные живут в localStorage этого телефона. Ключ версионирован.
import { today } from './dates.js';

const KEY = 'bobic.v1';
const DEFAULTS = () => ({
  done: {},        // id → 'YYYY-MM-DD' (задачи, навыки, социализация, покупки, события здоровья)
  weights: [{ date: '2026-12-02', kg: 1.5 }], // [{ date, kg }] — первое взвешивание дома
  events: [],      // свои события здоровья: [{ id, date, title, type, note }]
  contacts: null,  // null → контакты по умолчанию из dog.js
  photo: null,     // dataURL аватарки
  dismissed: {},   // скрытые подсказки (только на этом телефоне)
  schedule: null,  // { wake: 'HH:MM', bed: 'HH:MM' } — null → значения по умолчанию
  vetq: null,      // вопросы к ветеринару: [{ id, text, answer, done, n }] — null → список по умолчанию
  care: {},        // регулярный уход: id → { history: ['YYYY-MM-DD'], every, product }
  profile: {},     // мелкие поля: food, adultKg, feedAdj/feedAdjPrev/feedCheck/feedBody (поправка нормы корма)
  daily: {},       // ежедневные занятия: 'YYYY-MM-DD' → { id занятия: сколько подходов }
  steps: {},       // шаги навыков: id навыка → номер текущего шага
  appts: {},       // записи к врачу: id события → { date, time, clinic }
  visits: {},      // что сделали у врача: id события → { date, did: [...], note }
  alone: {},       // тренировки «Один дома»: id → { start, end, result }
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS(), ...JSON.parse(raw) } : DEFAULTS();
  } catch {
    return DEFAULTS();
  }
}

let state = load();
const listeners = new Set();
const saveHooks = new Set();
let applyingRemote = false;

function save(silent = false) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    alert('Не получилось сохранить: в памяти браузера не хватает места. Попробуйте поменять фото на меньшее.');
  }
  saveHooks.forEach((fn) => fn(state, applyingRemote));
  if (!silent) listeners.forEach((fn) => fn());
}

// Срабатывает на каждое сохранение (и тихое тоже). fromRemote — изменение пришло с другого телефона.
export function onSave(fn) {
  saveHooks.add(fn);
  return () => saveHooks.delete(fn);
}

// Применить изменения с другого телефона (без повторной отправки на сервер)
export function applyRemote(fn) {
  applyingRemote = true;
  try {
    fn(state);
    save();
  } finally {
    applyingRemote = false;
  }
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
  save();
}

export function reset() {
  state = DEFAULTS();
  save();
}
