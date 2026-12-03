// Визиты к ветеринару: запись (дата, время, клиника), сборы накануне и «что сделали» после визита.
import { h, p, rich, icon, bind, pageHead, section, checkItem, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { EVENTS } from '../data/health.js';
import { contact, clinics, telHref } from '../contacts.js';
import { markCare } from './care.js';
import { openVetCount } from './vet.js';

export const VET_TYPES = ['vet', 'deworm', 'vaccine'];
export const isVetEvent = (ev) => VET_TYPES.includes(ev.type) && !ev.custom;

// ---------- Запись: state.appts[id события] = { date, time, clinic } ----------
export const apptOf = (id) => store.get().appts?.[id] || null;
function setAppt(id, appt) {
  store.update((s) => {
    s.appts = { ...(s.appts || {}) };
    if (appt) s.appts[id] = appt; else delete s.appts[id];
  });
}

export function clinicName(key) {
  const c = contact(key);
  return c ? c.label : key || '';
}

// Строка «11 декабря в 11:00 · Ближайшая ветклиника»
export function apptLine(a) {
  return `${D.fmt(a.date)}${a.time ? ' в ' + a.time : ''}${a.clinic ? ' · ' + clinicName(a.clinic) : ''}`;
}

function callButtons(only) {
  const list = clinics().filter((c) => c.phone && (!only || c.key === only));
  return list.map((c) => h('a.btn.small.secondary', { href: telHref(c.phone) }, icon('phone'), list.length > 1 ? c.label : 'Позвонить'));
}

// Кнопки для карточки события: записаться / изменить запись / позвонить / записать визит
export function vetActions(ev) {
  const a = apptOf(ev.id);
  const wrap = h('div');
  const form = h('div');
  const openForm = () => form.replaceChildren(apptForm(ev, () => form.replaceChildren()));
  wrap.append(
    a ? h('div.appt-line', null, icon('calendar'), 'Запись: ' + apptLine(a)) : null,
    h('div.row', { style: { marginTop: '10px', flexWrap: 'wrap', gap: '8px' } },
      h('button.btn.small' + (a ? '.secondary' : ''), { type: 'button', onclick: openForm }, icon('calendar'), a ? 'Изменить запись' : 'Записались — указать время'),
      ...callButtons(a?.clinic),
      h('a.btn.small' + (a ? '' : '.secondary'), { href: '#/visit/' + ev.id }, icon('check'), 'Были — записать, что сделали'),
    ),
    form,
  );
  return wrap;
}

function apptForm(ev, close) {
  const a = apptOf(ev.id) || {};
  const date = h('input', { type: 'date', required: true, value: a.date || (ev.date > D.today() ? ev.date : D.today()) });
  const time = h('input', { type: 'time', value: a.time || '', step: 300 });
  const clinic = h('select', null, clinics().map((c) => h('option', { value: c.key, selected: c.key === a.clinic }, c.label)));
  return h('form.card.appt-form', {
    onsubmit: (e) => {
      e.preventDefault();
      setAppt(ev.id, { date: date.value, time: time.value, clinic: clinic.value });
      toast('Запись сохранена');
      close();
    },
  },
    h('div.row', null,
      h('label.field.grow', null, h('span', null, 'Дата'), date),
      h('label.field.grow', null, h('span', null, 'Время'), time),
    ),
    h('label.field', null, h('span', null, 'Клиника'), clinic),
    h('div.row', { style: { gap: '8px' } },
      h('button.btn.small', { type: 'submit' }, 'Сохранить'),
      a.date ? h('button.btn.small.ghost', { type: 'button', onclick: () => { setAppt(ev.id, null); close(); } }, 'Убрать запись') : null,
      h('button.btn.small.ghost', { type: 'button', onclick: close }, 'Отмена'),
    ),
  );
}

// ---------- Главный экран: сборы накануне и «как прошёл визит» ----------
const PACK = [
  'Ветпаспорт',
  'Переноска — на пол клиники его не ставить, прививки не закончены',
  'Пелёнка и влажные салфетки',
  'Лакомства — чтобы врач стал другом',
];

function minutesUntil(a) {
  const [hh, mm] = (a.time || '12:00').split(':').map(Number);
  const at = D.parse(a.date);
  at.setHours(hh, mm, 0, 0);
  return (at - Date.now()) / 60000;
}

export function visitCard(t) {
  const items = EVENTS.filter((ev) => isVetEvent(ev) && apptOf(ev.id) && !store.isDone(ev.id))
    .map((ev) => ({ ev, a: apptOf(ev.id) }))
    .sort((x, y) => (x.a.date + x.a.time).localeCompare(y.a.date + y.a.time));
  // Визит уже прошёл (через 2 часа после времени записи), а что сделали — не записано
  const past = items.find(({ a }) => minutesUntil(a) < -120);
  if (past) {
    return h('a.card.card-link.visit-card.t-rose', { href: '#/visit/' + past.ev.id },
      h('div.eyebrow', null, 'Ветеринар · ' + D.relative(past.a.date, t)),
      h('h3', null, 'Как прошёл визит?'),
      p('Запишите, что сделали и что назначил врач, — следующие даты сами попадут в план.', 'small'),
      h('span.btn.small', null, 'Записать'),
    );
  }
  // Сегодня или завтра — что взять с собой
  const soon = items.find(({ a }) => D.diff(t, a.date) >= 0 && D.diff(t, a.date) <= 1);
  if (!soon) return null;
  const { ev, a } = soon;
  const when = D.diff(t, a.date) === 0 ? 'Сегодня' : 'Завтра';
  const c = contact(a.clinic);
  return h('div.card.visit-card.t-rose', null,
    h('div.eyebrow', null, `Ветеринар · ${when}${a.time ? ' в ' + a.time : ''}`),
    h('h3', null, ev.title),
    c ? p(`**${c.label}**${c.value ? ' — ' + c.value.split('.')[0] : ''}`, 'small') : null,
    h('div.row', { style: { gap: '8px', flexWrap: 'wrap', margin: '6px 0 4px' } }, ...callButtons(a.clinic)),
    h('div.eyebrow', { style: { marginTop: '10px' } }, 'Взять с собой'),
    h('ul.checklist', null,
      ...PACK.map((text, i) => checkItem(`pack:${ev.id}:${i}`, text)),
      checkItem(`pack:${ev.id}:q`, `Вопросы к врачу (${openVetCount()})`, { links: [['Открыть список', '#/vet']] }),
    ),
  );
}

// ---------- После визита: что сделали ----------
export function visitView(id) {
  const ev = EVENTS.find((e) => e.id === id);
  if (!ev) { location.replace('#/health/events'); return h('div'); }
  const a = apptOf(id);
  const root = h('div');
  root.append(pageHead('Что сделали у врача', { back: '#/health/events', sub: ev.title }));

  const date = h('input', { type: 'date', required: true, value: a?.date && a.date <= D.today() ? a.date : D.today() });
  const chk = (label, extra) => {
    const box = h('input', { type: 'checkbox' });
    const row = h('label.visit-opt', null, box, h('span', null, label));
    const body = extra ? h('div.visit-extra', { hidden: true }, extra) : null;
    if (body) box.addEventListener('change', () => { body.hidden = !box.checked; });
    return { box, el: h('div', null, row, body) };
  };
  const dewormProduct = h('input', { type: 'text', placeholder: 'Препарат (необязательно)', maxlength: 60 });
  const deworm = chk('Таблетка от глистов', h('label.field', null, dewormProduct));
  const vaccKind = h('select', null,
    h('option', { value: 'combo' }, 'Комплексная (№3)'),
    h('option', { value: 'rabies' }, 'От бешенства'),
    h('option', { value: 'both' }, 'Комплексная и от бешенства'),
    h('option', { value: 'other' }, 'Другая'),
  );
  if (ev.id === 'ev-rabies') vaccKind.value = 'rabies';
  const vaccOther = h('input', { type: 'text', placeholder: 'Какая (например, лептоспироз)', maxlength: 60 });
  const vacc = chk('Прививка', h('div', null, h('label.field', null, vaccKind), h('label.field', null, vaccOther)));
  const tickProduct = h('input', { type: 'text', placeholder: 'Препарат (не Simparica TRIO)', maxlength: 60 });
  const tickEvery = h('select', null, h('option', { value: '30' }, 'Раз в месяц'), h('option', { value: '90' }, 'Раз в 3 месяца'));
  const ticks = chk('Таблетка от клещей', h('div.row', null, h('label.field.grow', null, tickProduct), h('label.field', null, tickEvery)));
  const chip = chk('Проверили чип');
  if (ev.type === 'deworm') deworm.box.checked = true, deworm.el.querySelector('.visit-extra').hidden = false;
  if (ev.type === 'vaccine') vacc.box.checked = true, vacc.el.querySelector('.visit-extra').hidden = false;
  const weight = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Например: 1,8', maxlength: 5 });
  const nextDeworm = h('input', { type: 'date' });
  const nextVacc = h('input', { type: 'date' });
  const nextVaccWhat = h('input', { type: 'text', placeholder: 'Какая прививка', maxlength: 60 });
  const note = h('textarea', { rows: 3, placeholder: 'Что сказал врач: рекомендации, когда можно гулять…', maxlength: 500 });

  root.append(h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const d = date.value;
      const did = ['Осмотр'];
      const kg = parseFloat(weight.value.replace(',', '.'));
      store.update((s) => {
        s.done[id] = d;
        if (deworm.box.checked) did.push('от глистов' + (dewormProduct.value.trim() ? ': ' + dewormProduct.value.trim() : ''));
        if (vacc.box.checked) {
          const k = vaccKind.value;
          did.push('прививка: ' + ({ combo: 'комплексная', rabies: 'от бешенства', both: 'комплексная и от бешенства', other: vaccOther.value.trim() || 'другая' })[k]);
          if (k === 'combo' || k === 'both') s.done['ev-vacc-3'] = s.done['ev-vacc-3'] || d;
          if (k === 'rabies' || k === 'both') s.done['ev-rabies'] = s.done['ev-rabies'] || d;
        }
        if (ticks.box.checked) {
          did.push('от клещей' + (tickProduct.value.trim() ? ': ' + tickProduct.value.trim() : ''));
          s.care = { ...(s.care || {}) };
          const r = { history: [], ...(s.care.ticks || {}) };
          r.every = Number(tickEvery.value);
          if (tickProduct.value.trim()) r.product = tickProduct.value.trim();
          s.care.ticks = r;
        }
        if (chip.box.checked) did.push('чип проверили');
        if (kg > 0 && kg < 40) {
          did.push(`вес ${String(kg).replace('.', ',')} кг`);
          s.weights = [...s.weights.filter((w) => w.date !== d), { date: d, kg }].sort((x, y) => x.date.localeCompare(y.date));
        }
        const add = (title, type, when, n) => s.events.push({ id: `c-${Date.now()}-${n}`, title, type, date: when, note: 'Назначил врач ' + D.fmt(d) });
        if (nextDeworm.value) add('От глистов', 'deworm', nextDeworm.value, 1);
        if (nextVacc.value) add('Прививка' + (nextVaccWhat.value.trim() ? ': ' + nextVaccWhat.value.trim() : ''), 'vaccine', nextVacc.value, 2);
        s.visits = { ...(s.visits || {}), [id]: { date: d, did, note: note.value.trim() } };
      });
      if (deworm.box.checked) markCare('deworm', d);
      if (ticks.box.checked) markCare('ticks', d);
      toast('Визит записан');
      location.hash = '#/health/events';
    },
  },
    h('div.card', null, h('label.field', { style: { margin: 0 } }, h('span', null, 'Дата визита'), date)),
    section('Что сделали'),
    h('div.card', null, deworm.el, vacc.el, ticks.el, chip.el,
      h('label.field', { style: { marginTop: '12px' } }, h('span', null, 'Вес у врача, кг'), weight)),
    section('Что назначил врач'),
    h('div.card', null,
      h('label.field', null, h('span', null, 'Следующая таблетка от глистов'), nextDeworm),
      h('div.row', null,
        h('label.field.grow', null, h('span', null, 'Следующая прививка'), nextVacc),
        h('label.field.grow', null, h('span', null, 'Какая'), nextVaccWhat),
      ),
      h('label.field', { style: { margin: 0 } }, h('span', null, 'Заметка'), note),
    ),
    h('button.btn.block', { type: 'submit', style: { marginTop: '6px' } }, icon('check'), 'Сохранить визит'),
    p('Даты, которые назначил врач, появятся в «Прививках и визитах» и на главном экране. Главный документ — ветпаспорт: врач вписывает туда всё.', 'note'),
  ));
  return root;
}
