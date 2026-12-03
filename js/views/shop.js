// Сроки покупок: «до визита к ветеринару», «до первых прогулок», «сразу».
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { SHOPPING } from '../data/reference.js';
import { allEvents } from './health.js';

export const shopKey = (it) => 'shop:' + it.id;

// { date, label } — к какому дню нужно купить; null — без срока
export function shopDeadline(it) {
  if (!it.by) return null;
  if (it.by === 'now') return { date: DOG.home, label: it.byLabel };
  if (it.by.startsWith('week:')) return { date: D.weekDate(DOG.birth, Number(it.by.slice(5))), label: it.byLabel };
  const ev = allEvents().find((e) => e.id === it.by);
  if (!ev || store.isDone(ev.id)) return null;
  return { date: ev.date, label: it.byLabel };
}

// Ещё не куплено и есть срок — по порядку сроков
export function shopUrgent() {
  return SHOPPING.filter((it) => !store.isDone(shopKey(it)))
    .map((it) => ({ it, due: shopDeadline(it) }))
    .filter((x) => x.due)
    .sort((a, b) => a.due.date.localeCompare(b.due.date));
}

export function dueText(due, t = D.today()) {
  const n = D.diff(t, due.date);
  const when = n < 0 ? (due.label === 'сразу' ? 'нужно уже сейчас' : `срок прошёл ${D.relative(due.date, t)}`) : n === 0 ? 'сегодня' : `до ${D.fmt(due.date)}, ${D.relative(due.date, t)}`;
  return { text: `${due.label} — ${when}`, late: n <= 0, soon: n > 0 && n <= 3 };
}
