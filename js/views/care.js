import { h, p, rich, icon, bind, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { CARE } from '../data/care.js';

const rec = (id) => store.get().care?.[id] || {};

export function careStatus(item, t = D.today()) {
  const r = rec(item.id);
  const history = [...(r.history || [])].sort();
  const every = r.every || item.every;
  const last = history.at(-1) || null;
  if (!last) return { started: false, every, history };
  const next = D.add(last, every);
  const left = D.diff(t, next);
  return { started: true, last, next, left, due: left <= 0, every, history, product: r.product || '' };
}

function mutate(id, fn, opts) {
  store.update((s) => {
    s.care = s.care || {};
    const r = { history: [], ...(s.care[id] || {}) };
    r.history = [...(r.history || [])];
    fn(r);
    s.care[id] = r;
  }, opts);
}

export function markCare(id, date = D.today()) {
  mutate(id, (r) => { if (!r.history.includes(date)) r.history.push(date); r.history.sort(); });
}

function badge(st) {
  if (!st.started) return null;
  if (st.left < 0) return h('span.badge.danger', null, `пора, +${D.pl(-st.left, 'день', 'дня', 'дней')}`);
  if (st.left === 0) return h('span.badge.danger', null, 'сегодня');
  if (st.left <= 2) return h('span.badge.warn', null, `через ${D.pl(st.left, 'день', 'дня', 'дней')}`);
  return h('span.badge.ok', null, `через ${D.pl(st.left, 'день', 'дня', 'дней')}`);
}

function itemBlock(item) {
  const wrap = h('details.acc');
  const render = (el) => {
    const open = el.open;
    const st = careStatus(item);
    const date = h('input', { type: 'date', value: D.today(), max: D.today() });
    const every = h('select', null, item.options.map(([d, label]) => h('option', { value: d }, label)));
    every.value = String(st.every);
    if (every.value !== String(st.every)) every.prepend(h('option', { value: st.every, selected: true }, `раз в ${st.every} дн.`));
    every.addEventListener('change', () => mutate(item.id, (r) => { r.every = Number(every.value); }));
    const product = item.product ? h('input', { type: 'text', value: st.product || '', placeholder: 'Название препарата', maxlength: 80 }) : null;
    if (product) {
      product.value = st.product || '';
      product.addEventListener('input', () => mutate(item.id, (r) => { r.product = product.value; }, { silent: true }));
    }
    el.replaceChildren(
      h('summary', null,
        h('span.ico.t-' + item.tint, null, icon(item.icon)),
        h('div.grow', null,
          h('div', { style: { fontWeight: 650 } }, item.title),
          h('div.tiny.muted', { style: { fontWeight: 500 } }, st.started ? `последний раз ${D.relative(st.last)}` : 'ещё не отмечали'),
        ),
        badge(st),
      ),
      h('div.inner', null,
        p(item.note, 'small muted'),
        h('button.btn.block', {
          type: 'button',
          onclick: () => { markCare(item.id); toast(`${item.title}: отмечено`); },
        }, icon('check'), 'Сделано сегодня'),
        h('div.inline-form', { style: { marginTop: '12px' } },
          h('label.field', null, h('span', null, 'Или в другой день'), date),
          h('button.btn.secondary', {
            type: 'button',
            onclick: () => { if (date.value) { markCare(item.id, date.value); toast('Записано: ' + D.fmt(date.value)); } },
          }, 'Записать'),
        ),
        h('div.row', { style: { marginTop: '12px', alignItems: 'flex-end' } },
          h('label.field.grow', { style: { margin: 0 } }, h('span', null, 'Как часто'), every),
        ),
        product ? h('label.field', { style: { marginTop: '12px' } }, h('span', null, 'Препарат'), product) : null,
        st.history.length ? h('div.history', { style: { marginTop: '14px' } },
          [...st.history].reverse().slice(0, 6).map((d) => h('div.h-item', null,
            h('div.h-date', null, D.fmtNumeric(d)),
            h('div.grow.small.muted', null, D.relative(d)),
            h('button.btn.ghost.small', {
              type: 'button', 'aria-label': 'Удалить запись',
              onclick: () => { if (confirm('Удалить запись ' + D.fmtNumeric(d) + '?')) mutate(item.id, (r) => { r.history = r.history.filter((x) => x !== d); }); },
            }, icon('trash')),
          )),
        ) : null,
      ),
    );
    el.open = open;
  };
  return bind(wrap, render);
}

export function careSection() {
  return h('div', { id: 'care' },
    p('Отмечайте, когда сделали, — приложение покажет, когда в следующий раз. Ежедневное (глаза, расчёска) — в «Режиме дня».', 'small muted'),
    CARE.map(itemBlock),
  );
}

// Для главного экрана: что уже пора
export function careDueCard() {
  const box = h('div');
  return bind(box, (el) => {
    const due = CARE.map((c) => [c, careStatus(c)]).filter(([, st]) => st.started && st.left <= 1);
    if (!due.length) { el.replaceChildren(); return; }
    el.replaceChildren(h('div.list', null, due.map(([c, st]) => h('div.item', null,
      h('span.ico.t-' + c.tint, null, icon(c.icon)),
      h('div.grow', null,
        h('div.title', null, c.title),
        h('div.desc', null, st.left < 0 ? `пора — было ${D.relative(st.last)}` : st.left === 0 ? 'сегодня' : 'завтра'),
      ),
      h('button.btn.small', { type: 'button', onclick: () => { markCare(c.id); toast(`${c.title}: отмечено`); } }, 'Сделано'),
    ))));
  });
}
