// Карточка «Главное сейчас»: три фокуса по возрасту и «что нормально» под спойлером.
import { h, rich } from '../ui.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { WEEKLY } from '../data/weekly.js';

export function weeklyFor(date) {
  const weeks = D.diff(DOG.birth, date) / 7;
  return WEEKLY.find((w) => weeks >= w.fromWeek && weeks < w.toWeek) || null;
}

export function weeklyCard(t) {
  const w = weeklyFor(t);
  if (!w) return null;
  return h('div.card.weekly', null,
    h('div.eyebrow', null, `Главное сейчас · ${w.fromWeek}–${w.toWeek} недель`),
    h('h3', null, w.title),
    h('ol.weekly-focus', null, w.focus.map((f) => h('li', null, rich(f)))),
    h('details.weekly-normal', null,
      h('summary', null, 'Что нормально в этом возрасте'),
      h('ul.dots.small', null, w.normal.map((n) => h('li', null, rich(n)))),
    ),
  );
}
