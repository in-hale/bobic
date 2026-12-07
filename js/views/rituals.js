// Карточки по времени суток: утро, перед сном, ночь — по вашему распорядку из «Режима дня».
import { h, p, rich, icon, bind, pageHead, menu } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { RITUALS } from '../data/rituals.js';
import { toMin } from '../data/schedule.js';
import { scheduleSettings } from './schedule.js';
import { todayRation } from './food.js';

const byId = (id) => RITUALS.find((r) => r.id === id);
const inWindow = (now, from, to) => { const f = (from + 1440) % 1440, t = (to + 1440) % 1440; return f <= t ? now >= f && now < t : now >= f || now < t; };

// Какой ритуал сейчас: ночь — от сна до подъёма, «перед сном» — за 75 минут до сна, утро — 1,5 часа после подъёма
export function ritualNow(date = new Date()) {
  const { wake, bed } = scheduleSettings();
  const W = toMin(wake), B = toMin(bed), now = date.getHours() * 60 + date.getMinutes();
  if (inWindow(now, B, W)) return byId('night');
  if (inWindow(now, B - 75, B)) return byId('bedtime');
  if (inWindow(now, W, W + 90)) return byId('morning');
  return null;
}

// Галочки ритуала живут в ежедневных отметках: state.daily[дата]['r-<ритуал>-<номер>']
const key = (r, i) => `r-${r.id}-${i}`;
const isOn = (date, r, i) => Boolean(store.get().daily?.[date]?.[key(r, i)]);
function toggle(date, r, i) {
  store.update((s) => {
    s.daily = { ...(s.daily || {}) };
    const day = { ...(s.daily[date] || {}) };
    if (day[key(r, i)]) delete day[key(r, i)]; else day[key(r, i)] = 1;
    if (Object.keys(day).length) s.daily[date] = day; else delete s.daily[date];
  });
}

// Подставить граммы на сегодня
function fill(text) {
  if (!text.includes('{')) return text;
  const f = todayRation();
  return text.replace(/\{(dry|wet|treats)\}/g, (_, k) => (k === 'wet' ? f.wetMeal : f[k]));
}

function ritualBody(r, date) {
  if (r.points) return h('ul.dots.small', null, r.points.map((pt) => h('li', null, rich(pt))));
  const list = h('div.ritual-steps');
  return bind(list, (el) => el.replaceChildren(...r.steps.map((st, i) => {
    const on = isOn(date, r, i);
    return h('button.ritual-step' + (on ? '.done' : ''), { type: 'button', onclick: () => toggle(date, r, i), 'aria-pressed': on ? 'true' : 'false' },
      h('span.box', null, icon('check')),
      h('span.ritual-text', null, rich(fill(st))),
    );
  })));
}

// Карточка для главного экрана — или null, если сейчас обычное время дня
export function ritualCard(t) {
  const r = ritualNow();
  if (!r) return null;
  const count = h('span.ritual-count');
  if (r.steps) bind(count, (el) => { el.textContent = `${r.steps.filter((_, i) => isOn(t, r, i)).length}/${r.steps.length}`; });
  return h('div.card.ritual.t-' + r.tint, null,
    h('div.ritual-head', null,
      h('span.ico', null, icon(r.icon)),
      h('div.grow', null, h('div.eyebrow', null, r.sub), h('h3', null, r.title)),
      r.steps ? count : null,
    ),
    ritualBody(r, t),
    h('div.ritual-foot', null,
      r.id === 'night' ? h('a', { href: '#/emergency' }, 'SOS: тревожные признаки') : h('span'),
      h('a', { href: '#/schedule' }, 'Режим дня ›'),
    ),
  );
}

export function ritualView(id) {
  const r = byId(id);
  if (!r) { location.replace('#/schedule'); return h('div'); }
  const root = h('div');
  root.append(pageHead(r.title, { back: '#/schedule', sub: r.sub }));
  root.append(h('div.card', null, ritualBody(r, D.today())));
  if (r.steps) root.append(p('Галочки обнуляются каждый день. На главном экране этот список появляется сам в нужное время.', 'note'));
  return root;
}

export const ritualMenu = () => menu(RITUALS.map((r) => ({ href: '#/ritual/' + r.id, title: r.title, desc: r.sub, ico: r.icon, tint: r.tint })));
