// Тренировка «Один дома»: цель на сегодня, таймер «ушли — вернулись», как он был, и что услышала камера.
import { h, p, icon, bind, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import * as sync from '../sync.js';

// Ступени времени в одиночестве, минуты. Спокойно — следующая ступень, немного скулил — та же, долго плакал — назад.
export const LEVELS = [1, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
const RESULTS = [
  ['calm', 'Спокойно', 'спокойно'],
  ['some', 'Немного скулил', 'немного скулил'],
  ['cried', 'Долго плакал', 'долго плакал'],
];
const RESULT_TEXT = Object.fromEntries(RESULTS.map(([k, , t]) => [k, t]));

// state.alone[id] = { start, end, result }
const sessions = () => Object.entries(store.get().alone || {}).map(([id, s]) => ({ id, ...s })).sort((a, b) => a.start - b.start);
export const running = () => sessions().find((s) => !s.end) || null;

function save(id, data) {
  store.update((s) => { s.alone = { ...(s.alone || {}), [id]: data }; });
}

// Текущая ступень по истории
export function level() {
  let i = 0;
  for (const s of sessions()) {
    if (!s.result || !s.end) continue;
    const minutes = (s.end - s.start) / 60000;
    if (s.result === 'calm' && minutes >= LEVELS[i] * 0.8) i = Math.min(i + 1, LEVELS.length - 1);
    else if (s.result === 'cried') i = Math.max(i - 1, 0);
  }
  return i;
}
export const target = () => LEVELS[level()];

const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const minText = (n) => D.pl(n, 'минута', 'минуты', 'минут');

function markDone(date) {
  store.update((s) => {
    s.daily = { ...(s.daily || {}) };
    s.daily[date] = { ...(s.daily[date] || {}), alone: 1 };
  });
}

// Что записала камера, пока его не было (запоминаем, чтобы не спрашивать сервер при каждой перерисовке)
const camCache = new Map();
function cameraSounds(from, to) {
  const k = from + ':' + to;
  if (!camCache.has(k)) camCache.set(k, fetchSounds(from, to));
  return camCache.get(k);
}
async function fetchSounds(from, to) {
  const fam = sync.status().family;
  if (!fam) return null;
  try {
    const r = await fetch(`${sync.SYNC_URL}/f/${fam}/diary?days=2`, { cache: 'no-store' });
    if (!r.ok) return null;
    const d = await r.json();
    const covered = d.sessions.some((x) => x.start <= to && (x.ended ?? x.last ?? Date.now()) >= from);
    const sounds = d.sounds.filter((x) => x.t >= from && x.t <= to);
    return { covered, count: sounds.length, total: sounds.reduce((a, x) => a + x.dur, 0) };
  } catch {
    return null;
  }
}

export function alonePanel(t) {
  const box = h('div.alone');
  let tick = null;
  const paint = (el) => {
    clearInterval(tick);
    const cur = running();
    const goal = target();
    const unrated = sessions().filter((s) => s.end && !s.result).at(-1);
    if (cur) {
      const timer = h('div.alone-timer', null, mmss(Date.now() - cur.start));
      tick = setInterval(() => { if (!el.isConnected) { clearInterval(tick); return; } timer.textContent = mmss(Date.now() - cur.start); }, 1000);
      el.replaceChildren(
        h('div.alone-row', null, h('div', null, h('div.step-no', null, `Один дома · цель ${minText(goal)}`), timer)),
        h('button.btn.block', { type: 'button', onclick: () => save(cur.id, { start: cur.start, end: Date.now() }) }, icon('home'), 'Вернулся'),
        p(sync.status().camera ? 'Камера включена — потом посмотрим, были ли звуки.' : 'Совет: включите камеру на ноутбуке — потом будет видно, скулил ли он.', 'tiny muted'),
      );
      return;
    }
    if (unrated) {
      const info = h('div.alone-cam', null, 'Смотрю, что записала камера…');
      cameraSounds(unrated.start, unrated.end).then((c) => {
        if (!c || !c.covered) info.replaceChildren(sync.status().family ? 'Камера в это время не работала.' : '');
        else if (!c.count) info.replaceChildren('Камера: ни одного звука — тишина.');
        else info.replaceChildren(`Камера: ${D.pl(c.count, 'звук', 'звука', 'звуков')}, всего ${Math.round(c.total / 1000)} с. `, h('a', { href: '#/camera/diary' }, 'Послушать'));
      });
      el.replaceChildren(
        h('div.step-no', null, `Был один ${mmss(unrated.end - unrated.start)}`),
        h('div.step-text', null, 'Как он был, пока вас не было?'),
        info,
        h('div.alone-results', null, RESULTS.map(([k, label]) => h('button.btn.small.secondary', {
          type: 'button',
          onclick: () => {
            save(unrated.id, { start: unrated.start, end: unrated.end, result: k });
            markDone(D.iso(new Date(unrated.start)));
            toast(k === 'calm' ? 'Отлично! В следующий раз — чуть дольше' : k === 'cried' ? 'В следующий раз — покороче' : 'Повторим ту же цель');
          },
        }, label))),
      );
      return;
    }
    const last = sessions().filter((s) => s.result).slice(-3).reverse();
    el.replaceChildren(
      h('div.step-no', null, 'Цель сегодня'),
      h('div.alone-goal', null, minText(goal)),
      p('После игры и туалета, в манеже с грызалкой. Уходите и возвращайтесь буднично, без прощаний и бурной встречи.', 'small'),
      h('button.btn.block', { type: 'button', onclick: () => { const now = Date.now(); save('a' + now, { start: now }); } }, icon('play'), 'Ухожу — засечь время'),
      last.length ? h('ul.alone-hist', null, last.map((s) => h('li', null,
        `${D.fmtShort(D.iso(new Date(s.start)))} · ${mmss(s.end - s.start)} · ${RESULT_TEXT[s.result]}`))) : null,
      h('a.btn.small.ghost', { href: '#/skill/alone' }, 'Как приучать — пошагово ›'),
    );
  };
  return bind(box, paint);
}
