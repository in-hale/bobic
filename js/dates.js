// Работа с датами в формате 'YYYY-MM-DD' (локальное время, без часовых поясов).
const DAY = 86400000;

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ?today=2026-12-20 в адресе позволяет «перемотать» время для проверки.
const override = new URLSearchParams(location.search).get('today');
export function today() {
  return override && /^\d{4}-\d{2}-\d{2}$/.test(override) ? override : iso(new Date());
}

export function diff(from, to) {
  return Math.round((parse(to) - parse(from)) / DAY);
}

export function add(s, days) {
  const d = parse(s);
  d.setDate(d.getDate() + days);
  return iso(d);
}

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
export const pl = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

export function fmt(s, { year = false, weekday = false } = {}) {
  const d = parse(s);
  let out = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  if (year || d.getFullYear() !== parse(today()).getFullYear()) out += ` ${d.getFullYear()}`;
  if (weekday) out = `${d.toLocaleDateString('ru-RU', { weekday: 'short' })}, ${out}`;
  return out;
}

export function fmtShort(s) {
  const d = parse(s);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function dayMonth(s) {
  const d = parse(s);
  return { d: d.getDate(), m: MONTHS_SHORT[d.getMonth()] };
}

export function fmtNumeric(s) {
  const d = parse(s);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

// «через 3 дня», «сегодня», «вчера», «5 дней назад»
export function relative(target, from = today()) {
  const n = diff(from, target);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  if (n === -1) return 'вчера';
  if (n > 0) return `через ${pl(n, 'день', 'дня', 'дней')}`;
  return `${pl(-n, 'день', 'дня', 'дней')} назад`;
}

// Возраст: дни, недели, «10 недель 5 дней» / «7 месяцев 1 неделя»
export function age(birth, on = today()) {
  const days = diff(birth, on);
  const weeks = days / 7;
  let label;
  if (days < 0) label = 'ещё не родился';
  else if (days < 7 * 26) {
    const w = Math.floor(days / 7), d = days % 7;
    label = pl(w, 'неделя', 'недели', 'недель') + (d ? ' ' + pl(d, 'день', 'дня', 'дней') : '');
  } else {
    const b = parse(birth), t = parse(on);
    let months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
    if (t.getDate() < b.getDate()) months -= 1;
    const anchor = new Date(b.getFullYear(), b.getMonth() + months, b.getDate());
    const rest = Math.round((t - anchor) / DAY);
    const w = Math.floor(rest / 7);
    if (months >= 12) {
      const y = Math.floor(months / 12), m = months % 12;
      label = pl(y, 'год', 'года', 'лет') + (m ? ' ' + pl(m, 'месяц', 'месяца', 'месяцев') : '');
    } else {
      label = pl(months, 'месяц', 'месяца', 'месяцев') + (w ? ' ' + pl(w, 'неделя', 'недели', 'недель') : '');
    }
  }
  return { days, weeks, label };
}

// Дата, когда щенку исполнится N недель
export function weekDate(birth, week) {
  return add(birth, Math.round(week * 7));
}
