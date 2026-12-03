// Синхронизация между телефонами семьи через наш сервер на Cloudflare.
// Состояние раскладывается на маленькие записи (key → value). У каждой записи — время изменения;
// при встрече побеждает более позднее. Так две галочки с разных телефонов не затирают друг друга.
import * as store from './store.js';
import { defaultVetq } from './data/health.js';

export const SYNC_URL = 'https://bobic-sync.bobic-pudel.workers.dev';
const META_KEY = 'bobic.sync';
const listeners = new Set();

function loadMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    return { family: null, rev: 0, ts: {}, pending: [], last: null, error: null, ...m };
  } catch {
    return { family: null, rev: 0, ts: {}, pending: [], last: null, error: null };
  }
}
let meta = loadMeta();
// Камера семьи по последнему ответу сервера: включена ли, с какого времени, сколько звуков (не сохраняем: устаревает)
let camera = { on: false, start: null, sounds: 0 };
let pending = new Set(meta.pending);
const saveMeta = () => {
  meta.pending = [...pending];
  localStorage.setItem(META_KEY, JSON.stringify(meta));
  listeners.forEach((fn) => fn(status()));
};

// ---------- Раскладка состояния на записи ----------
export function units(s) {
  const u = {};
  for (const [id, d] of Object.entries(s.done || {})) u['done:' + id] = d;
  for (const w of s.weights || []) u['weight:' + w.date] = w.kg;
  for (const e of s.events || []) u['event:' + e.id] = e;
  for (const q of s.vetq || []) u['vetq:' + q.id] = { text: q.text, answer: q.answer || '', done: Boolean(q.done), n: q.n };
  for (const [id, r] of Object.entries(s.care || {})) u['care:' + id] = r;
  for (const [k, v] of Object.entries(s.profile || {})) u['profile:' + k] = v;
  for (const [date, day] of Object.entries(s.daily || {})) for (const [id, n] of Object.entries(day)) u[`daily:${date}:${id}`] = n;
  for (const [id, n] of Object.entries(s.steps || {})) u['step:' + id] = n;
  for (const [id, a] of Object.entries(s.appts || {})) u['appt:' + id] = a;
  for (const [id, v] of Object.entries(s.visits || {})) u['visit:' + id] = v;
  for (const [id, a] of Object.entries(s.alone || {})) u['alone:' + id] = a;
  if (s.contacts) u.contacts = s.contacts;
  if (s.schedule) u.schedule = s.schedule;
  if (s.photo) u.photo = s.photo;
  return u;
}

function applyUnit(s, key, v) {
  const i = key.indexOf(':');
  const kind = i < 0 ? key : key.slice(0, i);
  const id = i < 0 ? '' : key.slice(i + 1);
  switch (kind) {
    case 'done': if (v == null) delete s.done[id]; else s.done[id] = v; break;
    case 'weight':
      s.weights = (s.weights || []).filter((w) => w.date !== id);
      if (v != null) s.weights.push({ date: id, kg: v });
      s.weights.sort((a, b) => a.date.localeCompare(b.date));
      break;
    case 'event':
      s.events = (s.events || []).filter((e) => e.id !== id);
      if (v != null) s.events.push(v);
      s.events.sort((a, b) => a.date.localeCompare(b.date));
      break;
    case 'vetq':
      s.vetq = (s.vetq || []).filter((q) => q.id !== id);
      if (v != null) s.vetq.push({ id, ...v });
      s.vetq.sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
      break;
    case 'care': s.care = s.care || {}; if (v == null) delete s.care[id]; else s.care[id] = v; break;
    case 'profile': s.profile = s.profile || {}; if (v == null) delete s.profile[id]; else s.profile[id] = v; break;
    case 'daily': {
      const date = id.slice(0, 10), item = id.slice(11);
      s.daily = s.daily || {};
      const day = { ...(s.daily[date] || {}) };
      if (v == null) delete day[item]; else day[item] = v;
      if (Object.keys(day).length) s.daily[date] = day; else delete s.daily[date];
      break;
    }
    case 'step': s.steps = s.steps || {}; if (v == null) delete s.steps[id]; else s.steps[id] = v; break;
    case 'appt': s.appts = { ...(s.appts || {}) }; if (v == null) delete s.appts[id]; else s.appts[id] = v; break;
    case 'visit': s.visits = { ...(s.visits || {}) }; if (v == null) delete s.visits[id]; else s.visits[id] = v; break;
    case 'alone': s.alone = { ...(s.alone || {}) }; if (v == null) delete s.alone[id]; else s.alone[id] = v; break;
    case 'contacts': s.contacts = v; break;
    case 'schedule': s.schedule = v; break;
    case 'photo': s.photo = v; break;
    default: break;
  }
}

// ---------- Отслеживание локальных изменений ----------
const snap = (s) => Object.fromEntries(Object.entries(units(s)).map(([k, v]) => [k, JSON.stringify(v)]));
let prev = snap(store.get());
let timer = null;

store.onSave((s, fromRemote) => {
  const now = snap(s);
  const keys = new Set([...Object.keys(prev), ...Object.keys(now)]);
  let changed = false;
  for (const k of keys) {
    if (prev[k] === now[k]) continue;
    changed = true;
    if (!fromRemote && meta.family) { meta.ts[k] = Date.now(); pending.add(k); }
  }
  prev = now;
  if (changed && !fromRemote && meta.family) {
    saveMeta();
    clearTimeout(timer);
    timer = setTimeout(syncNow, 1500);
  }
});

// ---------- Обмен с сервером ----------
let inflight = null;
const remoteListeners = new Set();
export const onRemoteChange = (fn) => { remoteListeners.add(fn); return () => remoteListeners.delete(fn); };

export function syncNow() {
  if (!meta.family) return Promise.resolve();
  if (inflight) return inflight;
  inflight = (async () => {
    const cur = units(store.get());
    const payload = {};
    for (const k of pending) payload[k] = { v: k in cur ? cur[k] : null, t: meta.ts[k] || Date.now() };
    try {
      const res = await fetch(`${SYNC_URL}/f/${meta.family}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ since: meta.rev, units: payload }),
      });
      if (!res.ok) throw new Error('сервер ответил ' + res.status);
      const data = await res.json();
      for (const [k, u] of Object.entries(payload)) if (meta.ts[k] === u.t) pending.delete(k);
      const incoming = Object.entries(data.units || {}).filter(([k, u]) => u.t > (meta.ts[k] || 0));
      if (incoming.length) {
        for (const [k, u] of incoming) { meta.ts[k] = u.t; pending.delete(k); }
        store.applyRemote((s) => { for (const [k, u] of incoming) applyUnit(s, k, u.v); });
        remoteListeners.forEach((fn) => fn(incoming.length));
      }
      meta.rev = data.rev;
      camera = { on: Boolean(data.camera), start: data.camStart || null, sounds: data.camSounds || 0 };
      meta.last = Date.now();
      meta.error = null;
    } catch (e) {
      meta.error = navigator.onLine === false ? 'нет интернета' : e.message;
      camera = { on: false, start: null, sounds: 0 };
    } finally {
      saveMeta();
      inflight = null;
    }
    if (pending.size && !meta.error) { clearTimeout(timer); timer = setTimeout(syncNow, 1500); }
  })();
  return inflight;
}

// ---------- Семья ----------
function randomCode(len = 24) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

// Создать семью: все данные этого телефона становятся общими.
export async function createFamily() {
  const s = store.get();
  // Вопросы к ветеринару по умолчанию тоже делаем общими, чтобы ответы врача синхронизировались
  if (!s.vetq) store.update((st) => { st.vetq = defaultVetq(); }, { silent: true });
  const now = Date.now();
  meta = { family: randomCode(), rev: 0, ts: {}, pending: [], last: null, error: null };
  pending = new Set();
  for (const k of Object.keys(units(store.get()))) { meta.ts[k] = now; pending.add(k); }
  prev = snap(store.get());
  saveMeta();
  await syncNow();
  return meta.family;
}

// Подключиться к семье: данные с сервера главнее, но то, чего там нет, добавится отсюда.
export async function joinFamily(code) {
  if (!/^[A-Za-z0-9]{20,64}$/.test(code)) throw new Error('Неверный код семьи');
  meta = { family: code, rev: 0, ts: {}, pending: [], last: null, error: null };
  pending = new Set();
  // t = 1: при совпадении записей побеждает то, что уже есть на сервере
  for (const k of Object.keys(units(store.get()))) { meta.ts[k] = 1; pending.add(k); }
  prev = snap(store.get());
  saveMeta();
  await syncNow();
  if (meta.error) throw new Error(meta.error);
}

export function leaveFamily() {
  meta = { family: null, rev: 0, ts: {}, pending: [], last: null, error: null };
  camera = { on: false, start: null, sounds: 0 };
  pending = new Set();
  saveMeta();
}

export function inviteLink() {
  if (!meta.family) return null;
  return `${location.origin}${location.pathname}#/join/${meta.family}`;
}

export function status() {
  return { family: meta.family, last: meta.last, error: meta.error, pending: pending.size, camera: camera.on, camStart: camera.start, camSounds: camera.sounds };
}
export const onStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// Автосинхронизация: при запуске, при возвращении в приложение, раз в 30 секунд и при появлении сети.
export function startAutoSync() {
  if (meta.family) syncNow();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 30000);
}
