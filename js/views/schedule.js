import { h, p, rich, icon, pageHead, section, bind, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { DEFAULT_SCHEDULE, buildSchedule, currentIndex, fmtTime } from '../data/schedule.js';

const TYPE = {
  potty: { icon: 'leaf', tint: 'sage' },
  food: { icon: 'food', tint: 'butter' },
  sleep: { icon: 'star', tint: 'lilac' },
  play: { icon: 'paw', tint: 'apricot' },
  social: { icon: 'users', tint: 'apricot' },
  train: { icon: 'flag', tint: 'sky' },
  groom: { icon: 'scissors', tint: 'rose' },
  calm: { icon: 'home', tint: 'lilac' },
  night: { icon: 'star', tint: 'lilac' },
};

export function scheduleSettings() {
  return { ...DEFAULT_SCHEDULE, ...(store.get().schedule || {}) };
}

export function todaySchedule(t = D.today()) {
  const { wake, bed } = scheduleSettings();
  const weeks = D.age(DOG.birth, t).weeks;
  return buildSchedule({
    weeks, wake, bed,
    outside: store.isDone('ev-walks'),
    fireworks: t.slice(5) >= '12-01' && t.slice(5) <= '12-31' && weeks < 16,
  });
}

// Карточка «Сейчас по режиму» для главного экрана
export function nowCard() {
  const card = h('a.card.card-link', { href: '#/schedule' });
  const render = (el) => {
    const s = todaySchedule();
    const idx = currentIndex(s.items, s.wake, s.bed);
    const cur = s.items[idx], next = s.items[idx + 1];
    const ty = TYPE[cur?.type] || TYPE.night;
    el.replaceChildren(
      h('div.row', { style: { alignItems: 'flex-start' } },
        h('span.ico.t-' + ty.tint, null, icon(idx === -1 ? 'star' : ty.icon)),
        h('div.grow', null,
          h('div.eyebrow', null, 'Режим дня · сейчас'),
          h('h3', { style: { fontSize: '17.5px' } }, idx === -1 ? 'Ночь — Бобиц спит у кровати' : cur.title),
          idx === -1
            ? h('div.small.muted', null, `Подъём около ${fmtTime(s.wake)}. Проснулся и скулит — молча на пелёнку.`)
            : next ? h('div.small.muted', null, `Дальше в ${fmtTime(next.t)}: ${next.title.toLowerCase()}`) : null,
        ),
        h('span.chev.muted', { style: { fontSize: '24px', lineHeight: 1 } }, '›'),
      ),
    );
  };
  render(card);
  return bind(card, render);
}

export function scheduleView() {
  const root = h('div');
  const weeks = D.age(DOG.birth, D.today()).weeks;
  root.append(pageHead('Режим дня', { back: '#/today', sub: `Ориентир под ваш распорядок и возраст Бобица (${Math.floor(weeks)} нед)` }));

  const set = scheduleSettings();
  const wake = h('input', { type: 'time', value: set.wake, step: 900 });
  const bed = h('input', { type: 'time', value: set.bed, step: 900 });
  const save = () => {
    if (!wake.value || !bed.value) return;
    store.update((s) => { s.schedule = { wake: wake.value, bed: bed.value }; });
    toast('Режим обновлён');
  };
  wake.addEventListener('change', save);
  bed.addEventListener('change', save);
  root.append(h('div.card', null,
    h('div.row', null,
      h('label.field.grow', { style: { margin: 0 } }, h('span', null, 'Встаёте'), wake),
      h('label.field.grow', { style: { margin: 0 } }, h('span', null, 'Ложитесь'), bed),
    ),
    p('Время подстраивается само. Щенок не часы: если он уснул раньше или проснулся позже — просто сдвиньтесь. Главное — ритм: **проснулся → туалет → игра или еда → туалет → сон**.', 'small muted'),
  ));

  const list = h('div');
  bind(list, (el) => {
    const s = todaySchedule();
    const idx = currentIndex(s.items, s.wake, s.bed);
    el.replaceChildren(
      section('Сегодня'),
      h('div.card.timeline-day', null, s.items.map((it, i) => {
        const ty = TYPE[it.type] || TYPE.play;
        return h('div.slot' + (i === idx ? '.now' : '') + (i < idx ? '.past' : '') + (it.type === 'sleep' || it.type === 'night' ? '.sleep' : ''), null,
          h('div.slot-time', null, fmtTime(it.t)),
          h('span.ico.t-' + ty.tint, null, icon(ty.icon)),
          h('div.grow', null,
            h('div.slot-title', null, it.title, i === idx ? h('span.badge.now', { style: { marginLeft: '8px' } }, 'сейчас') : null),
            it.text ? h('div.small.muted', null, rich(it.text)) : null,
          ),
        );
      })),
    );
    const cur = el.querySelector('.slot.now');
    if (cur && !scheduleView.scrolled) { scheduleView.scrolled = true; setTimeout(() => cur.scrollIntoView({ block: 'center' }), 50); }
  });
  scheduleView.scrolled = false;
  root.append(list);

  root.append(section('Ночь'), h('div.card', null,
    h('ul.dots.small', null,
      h('li', null, rich('Спальня небольшая, поэтому **на ночь — переноска у кровати**, а манеж остаётся в гостиной для дневного сна.')),
      h('li', null, rich('Пелёнку на ночь положите в спальне, недалеко от переноски, чтобы не носить его через всю квартиру.')),
      h('li', null, rich('Проснулся и скулит — скорее всего, в туалет. **Молча** на пелёнку и обратно, без света, разговоров и игр.')),
      h('li', null, rich('Если просыпается раньше вас — так же: пелёнка и обратно спать. Через пару недель он подстроится под ваш поздний ритм.')),
    ),
  ));

  root.append(section('Работа и уходы из дома'), h('div.card', null,
    h('ul.dots.small', null,
      h('li', null, rich('Пока вы работаете, Бобиц спит в манеже рядом. Между циклами — 5 минут на пелёнку и короткую игру: это и вам перерыв.')),
      h('li', null, rich('**Зал или кофейня.** Пока он не умеет оставаться один, уходите, когда дома второй человек. Или в начале его длинного сна, после туалета — сначала на 10–15 минут.')),
      h('li', null, rich('Время в одиночестве растёт постепенно: к 4–5 месяцам — 1–2 часа. Пошагово — в навыке «Оставаться одному».')),
    ),
    h('a.more', { href: '#/skill/alone' }, 'Оставаться одному'),
  ));
  return root;
}
