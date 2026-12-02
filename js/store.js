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
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    return { ...DEFAULTS(), ...JSON.parse(raw) };
  } catch {
    return DEFAULTS();
  }
}

let state = load();
const listeners = new Set();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    alert('Не получилось сохранить: в памяти браузера не хватает места. Попробуйте поменять фото на меньшее.');
  }
  listeners.forEach((fn) => fn());
}

export const get = () => state;
export const isDone = (id) => Boolean(state.done[id]);
export const doneDate = (id) => state.done[id] || null;

export function setDone(id, on, date = today()) {
  if (on) state.done[id] = date;
  else delete state.done[id];
  save();
}

export function update(fn) {
  fn(state);
  save();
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
