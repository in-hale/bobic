// Ежедневные занятия: список на сегодня, шаги навыков и полоска недели.
import { h, p, rich, icon, bind, checkItem, refreshBindings } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { DAILY } from '../data/daily.js';
import { SKILLS } from '../data/skills.js';
import { SOCIAL } from '../data/social.js';
import { alonePanel, running, target } from './alone.js';

const HOME_CATS = ['sounds', 'surfaces', 'touch']; // знакомства, которые легко устроить дома
const socialKey = (it) => 'soc:' + it.id;
const weeksOn = (date) => D.diff(DOG.birth, date) / 7;

// Какие занятия положены в этот день (по возрасту и дням дома)
export function dailyFor(date) {
  const weeks = weeksOn(date);
  const dayHome = D.diff(DOG.home, date);
  if (dayHome < 0) return [];
  return DAILY.filter((d) => weeks >= d.fromWeek && weeks < d.toWeek && dayHome >= (d.fromDay || 0));
}

export const dailyInRange = (fromWeek, toWeek) => DAILY.filter((d) => d.fromWeek < toWeek && d.toWeek > fromWeek);

// ---------- Счётчики подходов: state.daily[дата][id] = сколько сделали ----------
const countOf = (date, id) => store.get().daily?.[date]?.[id] || 0;
function setCount(date, id, n) {
  store.update((s) => {
    s.daily = { ...(s.daily || {}) };
    const day = { ...(s.daily[date] || {}) };
    if (n > 0) day[id] = n; else delete day[id];
    if (Object.keys(day).length) s.daily[date] = day; else delete s.daily[date];
  });
}

// ---------- Знакомства дня: стабильный набор на дату, из того, что ещё не пройдено ----------
function seeded(str) {
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) x = Math.imul(x ^ str.charCodeAt(i), 16777619);
  return () => {
    x = Math.imul(x ^ (x >>> 15), 2246822507);
    x = Math.imul(x ^ (x >>> 13), 3266489909);
    x ^= x >>> 16;
    return (x >>> 0) / 2 ** 32;
  };
}

const socialGoal = (item, date) => (weeksOn(date) < 12 ? item.social[0] : item.social[1]);

export function socialPicks(date, n) {
  const rnd = seeded('soc:' + date);
  const shuffle = (arr) => arr.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  // Подходит всё, что не пройдено раньше этого дня (сегодняшние отметки остаются в списке)
  const open = (it) => { const d = store.doneDate(socialKey(it)); return !d || d >= date; };
  const home = shuffle(SOCIAL.filter((c) => HOME_CATS.includes(c.id)).flatMap((c) => c.items.filter(open)));
  const away = shuffle(SOCIAL.filter((c) => !HOME_CATS.includes(c.id)).flatMap((c) => c.items.filter(open)));
  // С 12 недель одно знакомство в день — вне дома или с людьми (на руках)
  const nAway = weeksOn(date) >= 12 ? 1 : 0;
  const picks = [...away.slice(0, nAway), ...home.slice(0, n - nAway)];
  for (const it of [...home, ...away]) { if (picks.length >= n) break; if (!picks.includes(it)) picks.push(it); }
  return picks;
}

// ---------- Прогресс ----------
export function goalOf(item, date) {
  return item.social ? socialGoal(item, date) : item.count || 1;
}
export function progressOf(item, date) {
  if (item.social) {
    // знакомства, отмеченные в этот день (сколько бы их ни было — до цели)
    const n = SOCIAL.flatMap((c) => c.items).filter((it) => store.doneDate(socialKey(it)) === date).length;
    return Math.min(n, goalOf(item, date));
  }
  return countOf(date, item.id);
}
export function dayProgress(date) {
  const items = dailyFor(date);
  const done = items.filter((it) => progressOf(it, date) >= goalOf(it, date)).length;
  return { done, total: items.length };
}

// ---------- Шаги навыков: state.steps[навык] = номер текущего шага ----------
export const stepOf = (skillId) => store.get().steps?.[skillId] || 0;
export function setStep(skill, i) {
  store.update((s) => {
    s.steps = { ...(s.steps || {}), [skill.id]: Math.max(0, Math.min(i, skill.steps.length)) };
    if (i >= skill.steps.length) s.done['skill:' + skill.id] = D.today();
  });
}

// Текущий шаг навыка с кнопками «получается» и «назад»
export function stepBlock(skill, { link = true } = {}) {
  const box = h('div.step-block');
  return bind(box, (el) => {
    const i = stepOf(skill.id), n = skill.steps.length;
    const learned = store.isDone('skill:' + skill.id) || i >= n;
    el.replaceChildren(
      learned
        ? h('div', null, h('div.step-no', null, 'Навык освоен'), p('Продолжайте коротко закреплять — в новых местах и с отвлечениями.', 'small'))
        : h('div', null, h('div.step-no', null, `Шаг ${i + 1} из ${n}`), h('div.step-text', null, rich(skill.steps[i]))),
      h('div.step-actions', null,
        !learned ? h('button.btn.small', { type: 'button', onclick: () => setStep(skill, i + 1) }, i + 1 >= n ? 'Получается — навык освоен' : 'Получается — следующий шаг') : null,
        i > 0 && !learned ? h('button.btn.small.ghost', { type: 'button', onclick: () => setStep(skill, i - 1) }, '‹ Назад') : null,
        link ? h('a.btn.small.ghost', { href: '#/skill/' + skill.id }, 'Вся инструкция ›') : null,
      ),
    );
  });
}

// ---------- Полоска недели: 7 дней, заполненность — доля сделанного ----------
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
function weekStrip(t) {
  return h('div.week-strip', null, [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const date = D.add(t, -back);
    const { done, total } = dayProgress(date);
    const pct = total ? Math.round((done / total) * 100) : 0;
    const before = D.diff(DOG.home, date) < 0;
    return h('div.wd' + (back === 0 ? '.today' : '') + (before ? '.none' : ''), { title: total ? `${done} из ${total}` : '' },
      h('span.ring', { style: { '--p': pct + '%' } }),
      h('span.wd-name', null, back === 0 ? 'Сег' : WD[D.parse(date).getDay()]),
    );
  }));
}

// ---------- Карточка «Занятия на сегодня» ----------
// Раскрытые пункты помним на уровне модуля: экран перерисовывается, когда приходят отметки со второго телефона
const open = new Set();

export function dailyCard(t) {
  const card = h('div.card.daily');
  return bind(card, (el) => {
    const items = dailyFor(t);
    el.hidden = !items.length;
    if (!items.length) { el.replaceChildren(); return; }
    const { done, total } = dayProgress(t);
    el.replaceChildren(
      h('div.eyebrow', null, 'Занятия на сегодня'),
      h('div.daily-head', null,
        h('div.daily-count', null, done === total ? 'Всё сделано!' : `${done} из ${total}`),
        weekStrip(t),
      ),
      h('div.daily-list', null, items.map((it) => row(it, t, open))),
    );
  });
}

function row(item, t, open) {
  const n = progressOf(item, t), goal = goalOf(item, t), done = n >= goal;
  const isOpen = open.has(item.id);
  const toggleOpen = () => { if (isOpen) open.delete(item.id); else open.add(item.id); refreshBindings(); };
  const box = h('button.box', {
    type: 'button', 'aria-label': (done ? 'Снять отметку: ' : 'Отметить: ') + item.title,
    onclick: () => {
      if (item.social || item.id === 'alone') { open.add(item.id); refreshBindings(); return; } // отмечаются внутри
      setCount(t, item.id, done ? 0 : n + 1);
      if (!done && navigator.vibrate) navigator.vibrate(12);
    },
  }, icon('check'));
  const dots = goal > 1 ? h('span.dots', null, Array.from({ length: goal }, (_, i) => h('span.dot' + (i < n ? '.on' : '')))) : null;
  const skill = item.skill && SKILLS.find((s) => s.id === item.skill);
  const head = h('div.daily-row' + (done ? '.done' : '') + (isOpen ? '.open' : ''), null,
    box,
    h('button.daily-main', { type: 'button', onclick: toggleOpen, 'aria-expanded': isOpen ? 'true' : 'false' },
      h('span.daily-title', null, item.title, item.social ? ` (${n}/${goal})` : '', item.id === 'alone' ? (running() ? ' · идёт' : ` · ${target()} мин`) : ''),
      h('span.daily-text', null, item.text),
    ),
    dots,
    h('span.chev', null, '›'),
  );
  if (!isOpen) return head;
  const body = h('div.daily-body');
  if (item.social) {
    body.append(
      h('ul.checklist', null, socialPicks(t, goal).map((it) => checkItem(socialKey(it), it.text, { details: it.tip }))),
      h('a.btn.small.ghost', { href: '#/plan/social' }, 'Все знакомства ›'),
    );
  } else if (item.id === 'alone') {
    body.append(alonePanel(t));
  } else if (skill) {
    body.append(stepBlock(skill));
  }
  return h('div', null, head, body);
}
