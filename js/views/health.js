import { h, p, rich, icon, pageHead, section, bind, toast, menu } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { HISTORY, EVENTS, EVENT_TYPES } from '../data/health.js';
import { DOG, FEEDING, GROOMING } from '../data/dog.js';
import { openVetCount } from './vet.js';
import { careSection, careStatus } from './care.js';
import { CARE } from '../data/care.js';
import { isVetEvent, vetActions } from './visit.js';

// ---------- События ----------
export function allEvents() {
  const custom = (store.get().events || []).map((e) => ({ ...e, mode: 'on', custom: true, todo: [] , why: e.note || '' }));
  // Записались к врачу — событие встаёт на дату записи
  const appts = store.get().appts || {};
  const plan = EVENTS.map((e) => (appts[e.id] ? { ...e, date: appts[e.id].date, mode: 'on', appt: appts[e.id] } : e));
  return [...plan, ...custom].sort((a, b) => a.date.localeCompare(b.date));
}

// Событие закрыто: отмечено вручную или выполнено через «Регулярный уход» (doneBy: 'care:ticks')
function eventDone(e) {
  if (store.isDone(e.id)) return true;
  if (e.doneBy?.startsWith('care:')) return Boolean(store.get().care?.[e.doneBy.slice(5)]?.history?.length);
  return false;
}

export function upcoming() {
  return allEvents().filter((e) => !eventDone(e));
}

function whenLabel(ev) {
  const d = D.fmt(ev.date);
  if (ev.appt) return `запись ${d}${ev.appt.time ? ' в ' + ev.appt.time : ''}`;
  return { from: `можно с ${d}`, about: `около ${d}`, by: `до ${d}`, on: d }[ev.mode] || d;
}

function relLabel(ev, t = D.today()) {
  const n = D.diff(t, ev.date);
  if (ev.mode === 'from') return n <= 0 ? { text: 'уже можно', soon: true } : { text: D.relative(ev.date, t), late: false };
  if (ev.mode === 'by') {
    if (n < 0) return { text: `срок прошёл ${D.relative(ev.date, t)}`, late: true };
    if (n === 0) return { text: 'последний день', late: true };
    return { text: `осталось ${D.pl(n, 'день', 'дня', 'дней')}`, late: n <= 5 };
  }
  if (ev.mode === 'about' && Math.abs(n) <= 2) return { text: 'примерно сейчас', soon: true };
  if (n < 0) return { text: `${D.relative(ev.date, t)} — отметьте, если сделали`, late: true };
  return { text: D.relative(ev.date, t), late: false };
}

export function eventCard(ev, { compact = false } = {}) {
  const dm = D.dayMonth(ev.date);
  const rel = relLabel(ev);
  const type = EVENT_TYPES[ev.type] || EVENT_TYPES.other;
  const card = h('div.card');
  const actions = h('div.row', { style: { marginTop: '12px', flexWrap: 'wrap' } },
    h('button.btn.small', {
      type: 'button',
      onclick: () => { store.setDone(ev.id, true); toast('Отмечено: ' + ev.title); },
    }, icon('check'), 'Сделано'),
    ev.custom ? h('button.btn.small.secondary', {
      type: 'button',
      onclick: () => {
        if (!confirm('Удалить событие «' + ev.title + '»?')) return;
        store.update((s) => { s.events = s.events.filter((e) => e.id !== ev.id); });
      },
    }, 'Удалить') : null,
  );
  card.append(h('div.event', null,
    h('div.when.t-' + type.tint, null, h('div.d', null, dm.d), h('div.m', null, dm.m)),
    h('div.info', null,
      h('div.tiny.muted', null, `${type.label} · ${whenLabel(ev)}`),
      h('h3', null, ev.title),
      h('div.rel' + (rel.late ? '.late' : rel.soon ? '.soon' : ''), null, rel.text),
      !compact && ev.why ? h('p.small', { style: { marginTop: '8px' } }, rich(ev.why)) : null,
      !compact && ev.todo?.length ? h('ul.dots.small', null, ev.todo.map((t) => h('li', null, rich(t)))) : null,
      !compact && ['vet', 'deworm', 'vaccine'].includes(ev.type) ? h('a.more', { href: '#/vet', style: { marginTop: '8px' } }, `Вопросы к визиту (${openVetCount()})`) : null,
      compact ? null : isVetEvent(ev) ? vetActions(ev) : actions,
    ),
  ));
  return card;
}

// ---------- Вес ----------
function weightChart(weights) {
  const W = 340, H = 170, pad = { l: 34, r: 12, t: 12, b: 24 };
  const xs = weights.map((w) => D.parse(w.date).getTime());
  const ys = weights.map((w) => w.kg);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(0.4, y1 - y0);
  y0 = Math.max(0, y0 - span * 0.25); y1 = y1 + span * 0.25;
  const X = (t) => pad.l + (x1 === x0 ? (W - pad.l - pad.r) / 2 : ((t - x0) / (x1 - x0)) * (W - pad.l - pad.r));
  const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'График веса' });
  const defs = el('defs', {});
  const grad = el('linearGradient', { id: 'wgrad', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(el('stop', { offset: 0, style: 'stop-color: var(--apricot); stop-opacity: .35' }), el('stop', { offset: 1, style: 'stop-color: var(--apricot); stop-opacity: 0' }));
  defs.append(grad);
  svg.append(defs);
  for (let i = 0; i <= 3; i++) {
    const v = y0 + ((y1 - y0) * i) / 3;
    svg.append(el('line', { x1: pad.l, x2: W - pad.r, y1: Y(v), y2: Y(v), class: 'grid' }));
    svg.append(el('text', { x: pad.l - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'lbl' }, v.toFixed(1)));
  }
  const pts = weights.map((w) => [X(D.parse(w.date).getTime()), Y(w.kg)]);
  if (pts.length > 1) {
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    svg.append(el('path', { d: `${line} L${pts.at(-1)[0]},${H - pad.b} L${pts[0][0]},${H - pad.b} Z`, class: 'area' }));
    svg.append(el('path', { d: line, class: 'line' }));
  }
  pts.forEach(([x, y]) => svg.append(el('circle', { cx: x, cy: y, r: 4, class: 'pt' })));
  const first = weights[0].date, last = weights.at(-1).date;
  svg.append(el('text', { x: pad.l, y: H - 6, class: 'lbl' }, D.fmtShort(first)));
  if (last !== first) svg.append(el('text', { x: W - pad.r, y: H - 6, 'text-anchor': 'end', class: 'lbl' }, D.fmtShort(last)));
  return svg;
}

function weightBlock() {
  const wrap = h('div.card', { id: 'weight' });
  const kg = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '1,45', required: true, 'aria-label': 'Вес в килограммах' });
  const date = h('input', { type: 'date', value: D.today(), max: D.today(), required: true });
  const form = h('form.inline-form', {
    onsubmit: (e) => {
      e.preventDefault();
      const v = parseFloat(String(kg.value).replace(',', '.'));
      if (!(v > 0.3 && v < 15)) { toast('Введите вес в килограммах, например 1.45'); return; }
      store.update((s) => {
        s.weights = s.weights.filter((w) => w.date !== date.value);
        s.weights.push({ date: date.value, kg: Math.round(v * 1000) / 1000 });
        s.weights.sort((a, b) => a.date.localeCompare(b.date));
      });
      kg.value = '';
      toast('Вес записан');
    },
  },
    h('label.field', null, h('span', null, 'Вес, кг'), kg),
    h('label.field', null, h('span', null, 'Дата'), date),
    h('button.btn', { type: 'submit', 'aria-label': 'Добавить вес' }, icon('plus')),
  );
  const out = h('div');
  bind(out, (el) => {
    const ws = store.get().weights;
    if (!ws.length) {
      el.replaceChildren(h('p.small.muted', { style: { margin: '12px 0 0' } }, 'Пока нет записей. Взвешивайте раз в неделю, лучше в один и тот же день и время.'));
      return;
    }
    const last = ws.at(-1), prev = ws.at(-2);
    let delta = null;
    if (prev) {
      const g = Math.round((last.kg - prev.kg) * 1000);
      const days = D.diff(prev.date, last.date) || 1;
      delta = `${g >= 0 ? '+' : '−'}${Math.abs(g)} г за ${D.pl(days, 'день', 'дня', 'дней')}`;
    }
    el.replaceChildren(
      h('div.row.between', { style: { marginTop: '14px' } },
        h('div', null, h('div.big-num', null, last.kg.toLocaleString('ru-RU'), h('span', { style: { fontSize: '18px', marginLeft: '4px' } }, 'кг')), h('div.tiny.muted', { style: { marginTop: '4px' } }, D.fmt(last.date))),
        delta ? h('span.badge' + (last.kg >= prev.kg ? '.ok' : '.warn'), null, delta) : null,
      ),
      weightChart(ws),
      h('details', null,
        h('summary.small.muted', { style: { cursor: 'pointer', margin: '6px 0' } }, `Все записи (${ws.length})`),
        h('div.history', null, [...ws].reverse().map((w) => h('div.h-item', null,
          h('div.h-date', null, D.fmtNumeric(w.date)),
          h('div.grow', null, `${w.kg.toLocaleString('ru-RU')} кг`),
          h('button.btn.ghost.small', {
            type: 'button', 'aria-label': 'Удалить запись',
            onclick: () => { if (confirm('Удалить запись ' + D.fmtNumeric(w.date) + '?')) store.update((s) => { s.weights = s.weights.filter((x) => x.date !== w.date); }); },
          }, icon('trash')),
        ))),
      ),
    );
  });
  wrap.append(
    h('h3', null, 'Вес'),
    p('Щенок должен расти плавно, каждую неделю. Если вес не растёт две недели подряд или падает — покажите ветеринару. Рёбра должны прощупываться, но не быть видны.', 'small muted'),
    form,
    out,
  );
  return wrap;
}

// ---------- Свои события ----------
function addEventForm() {
  const title = h('input', { type: 'text', placeholder: 'Например: таблетка от клещей', required: true, maxlength: 80 });
  const date = h('input', { type: 'date', value: D.today(), required: true });
  const type = h('select', null, Object.entries(EVENT_TYPES).filter(([k]) => k !== 'weigh').map(([k, v]) => h('option', { value: k }, v.label)));
  type.value = 'deworm';
  const note = h('input', { type: 'text', placeholder: 'Препарат, что сказал врач… (необязательно)', maxlength: 200 });
  const det = h('details.acc', null,
    h('summary', null, icon('plus'), 'Добавить своё событие'),
    h('div.inner', null,
      p('Например, когда ветеринар скажет дату следующей таблетки от глистов или клещей.', 'small muted'),
      h('form', {
        onsubmit: (e) => {
          e.preventDefault();
          if (!title.value.trim()) return;
          store.update((s) => { s.events.push({ id: 'c-' + Date.now(), title: title.value.trim(), date: date.value, type: type.value, note: note.value.trim() }); });
          title.value = ''; note.value = '';
          det.open = false;
          toast('Событие добавлено');
        },
      },
        h('label.field', null, h('span', null, 'Что'), title),
        h('div.row', null,
          h('label.field.grow', null, h('span', null, 'Когда'), date),
          h('label.field.grow', null, h('span', null, 'Тип'), type),
        ),
        h('label.field', null, h('span', null, 'Заметка'), note),
        h('button.btn.block', { type: 'submit' }, 'Добавить'),
      ),
    ),
  );
  return det;
}

// ---------- Экраны ----------
function nearEvents(limit) {
  const t = D.today();
  return upcoming().filter((e) => D.diff(t, e.date) <= 45).slice(0, limit);
}

// Хаб: короткое меню с подсказками-статусами
export function healthView() {
  const root = h('div');
  root.append(pageHead('Здоровье', { sos: true }));
  root.append(h('div.banner', { style: { background: 'var(--rose-bg)' } }, icon('sos'), h('span', null, 'Не давать ', h('strong', null, 'Simparica TRIO'), ' — просьба заводчицы')));

  const near = h('div');
  bind(near, (el) => {
    const evs = nearEvents(2);
    el.replaceChildren(
      evs.length ? section('Ближайшее', ['Все', '#/health/events']) : '',
      ...evs.map((e) => h('a.card-link', { href: '#/health/events' }, eventCard(e, { compact: true }))),
    );
  });
  root.append(near);

  const m = h('div');
  bind(m, (el) => {
    const s = store.get();
    const next = upcoming()[0];
    const due = CARE.filter((c) => { const st = careStatus(c); return st.started && st.left <= 0; });
    const lastW = s.weights.at(-1);
    el.replaceChildren(section('Разделы'), menu([
      { href: '#/health/events', title: 'Прививки и визиты', desc: next ? `Дальше: ${next.title.toLowerCase()}, ${D.fmt(next.date)}` : 'Всё отмечено', ico: 'syringe', tint: 'lilac' },
      { href: '#/health/care', title: 'Регулярный уход', desc: due.length ? `Пора: ${due.map((c) => c.title.toLowerCase()).join(', ')}` : 'Клещи, глисты, когти, уши, зубы, купание', ico: 'scissors', tint: 'apricot', right: due.length ? h('span.badge.danger', null, due.length) : null },
      { href: '#/health/weight', title: 'Вес', desc: lastW ? `${lastW.kg.toLocaleString('ru-RU')} кг · ${D.fmt(lastW.date)}` : 'Ещё не взвешивали', ico: 'scale', tint: 'sky' },
      { href: '#/vet', title: 'Вопросы к ветеринару', desc: `Открытых: ${openVetCount()}`, ico: 'flag', tint: 'rose' },
      { href: '#/health/food', title: 'Кормление', desc: s.profile?.food || DOG.food, ico: 'food', tint: 'butter' },
      { href: '#/health/grooming', title: 'Шерсть, глаза, уши, когти', desc: 'Как и как часто ухаживать', ico: 'star', tint: 'sage' },
    ]), menu([
      { href: '#/emergency', title: 'Срочно к врачу', desc: 'Опасные признаки и первая помощь', ico: 'sos', tint: 'rose' },
      { href: '#/glossary', title: 'Польский словарик', desc: 'szczepienie, odrobaczenie, kleszcze…', ico: 'lang', tint: 'lilac' },
    ]));
  });
  root.append(m);
  return root;
}

export function eventsView() {
  const root = h('div');
  root.append(pageHead('Прививки и визиты', { back: '#/health', sub: 'Что впереди и что уже сделано' }));
  const up = h('div');
  bind(up, (el) => {
    const t = D.today();
    const list = upcoming();
    const near = list.filter((e) => D.diff(t, e.date) <= 45);
    const later = list.filter((e) => D.diff(t, e.date) > 45);
    el.replaceChildren(
      section('Впереди'),
      ...(near.length ? near.map((e) => eventCard(e)) : [h('div.card.empty', null, 'В ближайшие недели ничего не запланировано.')]),
      later.length ? h('details.acc', null,
        h('summary', null, icon('calendar'), `Позже (${later.length})`),
        h('div.inner', null, later.map((e) => eventCard(e))),
      ) : null,
    );
  });
  root.append(up, addEventForm());

  const hist = h('div');
  bind(hist, (el) => {
    const visits = store.get().visits || {};
    const doneEvents = allEvents().filter((e) => store.isDone(e.id)).map((e) => ({
      date: store.doneDate(e.id), title: e.title, id: e.id, type: e.type,
      product: visits[e.id] ? visits[e.id].did.join(', ') : (EVENT_TYPES[e.type] || EVENT_TYPES.other).label,
      note: visits[e.id]?.note,
    }));
    const items = [...HISTORY, ...doneEvents].sort((a, b) => b.date.localeCompare(a.date));
    el.replaceChildren(
      section('Сделано'),
      h('div.card.history', null, items.map((it) => h('div.h-item', null,
        h('div.h-date', null, D.fmtNumeric(it.date)),
        h('span.h-dot.t-' + (EVENT_TYPES[it.type] || EVENT_TYPES.other).tint),
        h('div.grow', null,
          h('div', { style: { fontWeight: 600 } }, it.title),
          h('div.small.muted', null, [it.product, it.note].filter(Boolean).join(' — ')),
        ),
        it.id ? h('button.btn.ghost.small', { type: 'button', title: 'Вернуть в «Впереди»', onclick: () => store.setDone(it.id, false) }, 'Отменить') : null,
      ))),
      h('p.note', null, 'Записи до 2 декабря — из ветпаспорта. Главный документ — бумажный паспорт: ветеринар вписывает туда всё.'),
    );
  });
  root.append(hist);
  return root;
}

export function careView() {
  const root = h('div');
  root.append(pageHead('Регулярный уход', { back: '#/health' }));
  root.append(careSection());
  return root;
}

export function weightView() {
  const root = h('div');
  root.append(pageHead('Вес', { back: '#/health', sub: 'Взвешивайте раз в неделю, в один и тот же день' }));
  root.append(weightBlock());
  return root;
}

export function foodView() {
  const root = h('div');
  root.append(pageHead('Кормление', { back: '#/health' }));
  const food = h('input', { type: 'text', placeholder: 'Название с пакета', maxlength: 100 });
  food.value = store.get().profile?.food || DOG.food;
  food.addEventListener('input', () => store.update((s) => { s.profile = { ...(s.profile || {}), food: food.value }; }, { silent: true }));
  root.append(h('div.card', null, h('label.field', { style: { margin: 0 } }, h('span', null, 'Корм сейчас'), food)));
  root.append(h('div.card', null, h('ul.dots', null, FEEDING.points.map((t) => h('li', null, rich(t))))));
  root.append(h('div.card.warn', null, h('h3', null, 'Важно для маленьких щенков'), p(FEEDING.warning, 'small')));
  FEEDING.notes.forEach((n) => root.append(h('p.note', null, rich(n))));
  return root;
}

export function groomingView() {
  const root = h('div');
  root.append(pageHead('Шерсть, глаза, уши, когти', { back: '#/health', sub: 'Отмечать, когда сделали, — в «Регулярном уходе»' }));
  root.append(h('div.card', null,
    h('table.kv', null, GROOMING.map((g) => h('tr', null,
      h('td', null, g.what, h('div.tiny.muted', { style: { fontWeight: 500 } }, g.freq)),
      h('td.small', null, rich(g.how)),
    ))),
  ));
  root.append(menu([{ href: '#/health/care', title: 'Регулярный уход', desc: 'Отметить когти, купание, уши…', ico: 'scissors', tint: 'apricot' }]));
  return root;
}
