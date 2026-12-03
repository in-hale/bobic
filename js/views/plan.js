import { h, p, rich, icon, pageHead, section, checkItem, liveProgress, bind, progress } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { STAGES } from '../data/plan.js';
import { SKILLS } from '../data/skills.js';
import { SOCIAL, SOCIAL_RULES, SOCIAL_UNTIL_WEEK } from '../data/social.js';
import { currentStage, taskId, socialId, leftovers } from './today.js';
import { dailyInRange, stepOf, stepBlock } from './daily.js';
import { weeklyCard } from './weekly.js';

const skillId = (s) => 'skill:' + s.id;

function seg(active) {
  const tabs = [['#/plan', 'Этапы', 'stages'], ['#/plan/skills', 'Навыки', 'skills'], ['#/plan/social', 'Социализация', 'social']];
  return h('nav.seg', null, tabs.map(([href, label, key]) => h('a' + (key === active ? '.on' : ''), { href }, label)));
}

function stageDates(stage) {
  return [D.weekDate(DOG.birth, stage.fromWeek), D.add(D.weekDate(DOG.birth, stage.toWeek), -1)];
}

function ageRange(stage) {
  const f = stage.fromWeek, t = stage.toWeek;
  if (t <= 26) return `${f}–${t} нед`;
  return `${Math.round(f / 4.345)}–${Math.round(t / 4.345)} мес`;
}

export function stagesView() {
  const t = D.today();
  const weeks = D.age(DOG.birth, t).weeks;
  const cur = currentStage(weeks);
  const root = h('div');
  root.append(pageHead('План', { sub: 'Чему учить и когда — по возрасту Бобица' }), seg('stages'));
  const weekly = weeklyCard(t);
  if (weekly) root.append(weekly);
  const item = (stage, { compact = false } = {}) => {
    const [from, to] = stageDates(stage);
    const ids = stage.tasks.map(taskId);
    const isCur = stage === cur;
    const past = !isCur && D.diff(to, t) > 0;
    const card = h('a.card.card-link' + (isCur ? '.accent' : ''), { href: '#/stage/' + stage.id },
      h('div.row.between', null,
        h('div.eyebrow', { style: { margin: 0 } }, `${ageRange(stage)} · ${D.fmtShort(from)} – ${D.fmtShort(to)}`),
        isCur ? h('span.badge.now', null, 'сейчас') : null,
      ),
      h('h3', { style: { marginTop: '8px' } }, stage.title),
      compact ? null : p(stage.focus, 'small muted'),
      liveProgress(ids),
    );
    return h('div.tl-item' + (isCur ? '.now' : past ? '.past' : ''), null, h('span.tl-dot', null, past ? icon('check') : null), card);
  };
  const idx = STAGES.indexOf(cur);
  const past = STAGES.slice(0, idx);
  // Прошедшие этапы свёрнуты, чтобы текущий всегда был сверху
  if (past.length) {
    root.append(h('details.acc', null,
      h('summary', null, icon('check'), `Прошедшие этапы (${past.length})`),
      h('div.inner', null, h('div.timeline', null, past.map((s) => item(s, { compact: true })))),
    ));
  }
  root.append(h('div.timeline', null, STAGES.slice(idx).map((s) => item(s))));
  return root;
}

export function stageView(id) {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) return notFound('#/plan');
  const [from, to] = stageDates(stage);
  const idx = STAGES.indexOf(stage);
  const root = h('div');
  root.append(pageHead(stage.title, { back: '#/plan', sub: `${ageRange(stage)} · ${D.fmt(from)} – ${D.fmt(to)}` }));
  root.append(h('div.card.accent', null, h('div.eyebrow', null, 'Главное'), p(stage.focus), liveProgress(stage.tasks.map(taskId))));
  if (stage.warnings?.length) {
    root.append(h('div.card.warn', null, h('h3', null, 'Внимание'), h('ul.dots.small', null, stage.warnings.map((w) => h('li', null, rich(w))))));
  }
  // На текущем этапе — то, что не успели раньше
  const weeks = D.age(DOG.birth, D.today()).weeks;
  if (currentStage(weeks) === stage) {
    const left = leftovers(stage);
    if (left.length) {
      root.append(section('Не успели раньше'));
      root.append(h('div.card', null, h('ul.checklist', null, left.map(({ task, st }) => checkItem(taskId(task), task.text, {
        details: `С этапа «${st.title}». ${task.details || ''}`,
        links: task.skill && SKILLS.some((s) => s.id === task.skill) ? [['Как научить: ' + SKILLS.find((s) => s.id === task.skill).title, '#/skill/' + task.skill]] : [],
      })))));
    }
  }
  root.append(section('Дела'));
  root.append(h('div.card', null, h('ul.checklist', null, stage.tasks.map((task) => checkItem(taskId(task), task.text, {
    details: task.details,
    links: task.skill && SKILLS.some((s) => s.id === task.skill) ? [['Как научить: ' + SKILLS.find((s) => s.id === task.skill).title, '#/skill/' + task.skill]] : [],
  })))));
  const daily = dailyInRange(stage.fromWeek, stage.toWeek);
  if (daily.length) {
    root.append(section('Каждый день в этом возрасте'));
    root.append(h('div.list', null, daily.map((d) => h(d.skill ? 'a' : 'div', d.skill ? { href: '#/skill/' + d.skill } : null,
      h('div.grow', null, h('div.title', null, d.title), h('div.desc', null, d.text)),
      d.skill ? h('span.chev', null, '›') : null,
    ))));
    root.append(p('Эти занятия появляются в «Занятиях на сегодня» на главном экране и обнуляются каждое утро.', 'note'));
  }
  const nav = h('div.row.between', { style: { marginTop: '16px' } },
    idx > 0 ? h('a.btn.secondary.small', { href: '#/stage/' + STAGES[idx - 1].id }, '‹ ' + STAGES[idx - 1].title) : h('span'),
    idx < STAGES.length - 1 ? h('a.btn.secondary.small', { href: '#/stage/' + STAGES[idx + 1].id }, STAGES[idx + 1].title + ' ›') : h('span'),
  );
  nav.querySelectorAll('a').forEach((a) => { a.style.maxWidth = '48%'; a.style.overflow = 'hidden'; a.style.textOverflow = 'ellipsis'; a.style.whiteSpace = 'nowrap'; a.style.display = 'block'; a.style.lineHeight = '22px'; });
  root.append(nav);
  return root;
}

export function skillsView() {
  const weeks = D.age(DOG.birth, D.today()).weeks;
  const root = h('div');
  root.append(pageHead('План', { sub: 'Пошаговые инструкции: как научить' }), seg('skills'));
  root.append(liveProgress(SKILLS.map(skillId)));
  const groups = [...new Set(SKILLS.map((s) => s.group))];
  groups.forEach((g) => {
    root.append(section(g));
    root.append(h('div.list', null, SKILLS.filter((s) => s.group === g).map((s) => {
      const right = h('span');
      bind(right, (el) => {
        el.replaceChildren(store.isDone(skillId(s))
          ? h('span.badge.ok', null, '✓ умеет')
          : s.startWeek > weeks ? h('span.badge', null, `с ${s.startWeek} нед`) : h('span.badge.warn', null, 'учим'));
      });
      return h('a', { href: '#/skill/' + s.id },
        h('div.grow', null, h('div.title', null, s.title), h('div.desc', null, rich(s.summary))),
        right,
        h('span.chev', null, '›'),
      );
    })));
  });
  return root;
}

export function skillView(id) {
  const s = SKILLS.find((x) => x.id === id);
  if (!s) return notFound('#/plan/skills');
  const root = h('div');
  root.append(pageHead(s.title, { back: '#/plan/skills', sub: `${s.group} · начинать с ${s.startWeek} недель` }));
  root.append(h('div.card.accent', null, p(s.summary)));
  if (s.setup?.length) {
    const ids = s.setup.map((it) => `skill:${s.id}:setup:${it.id}`);
    root.append(section('Подготовка'), h('div.card', null,
      liveProgress(ids),
      h('ul.checklist', null, s.setup.map((it, i) => checkItem(ids[i], it.text, { details: it.details }))),
    ));
  }
  root.append(section('Сейчас'), h('div.card.accent', null, stepBlock(s, { link: false })));
  const steps = h('ol.steps');
  bind(steps, (el) => {
    const cur = stepOf(s.id);
    el.replaceChildren(...s.steps.map((st, i) => h('li' + (i < cur ? '.past' : i === cur ? '.cur' : ''), null, rich(st))));
  });
  root.append(section('Шаги'), h('div.card', null, steps));
  if (s.mistakes?.length) root.append(section('Частые ошибки'), h('div.card', null, h('ul.dots.x', null, s.mistakes.map((m) => h('li', null, rich(m))))));
  if (s.doneWhen) root.append(section('Когда считать освоенным'), h('div.card.ok', null, p(s.doneWhen)));
  const btn = h('button.btn.block', { type: 'button', style: { marginTop: '8px' }, onclick: () => store.setDone(skillId(s), !store.isDone(skillId(s))) });
  bind(btn, (el) => {
    const on = store.isDone(skillId(s));
    el.className = 'btn block' + (on ? ' secondary' : '');
    el.replaceChildren(on ? 'Освоено ✓ (нажмите, чтобы снять)' : 'Бобиц это умеет');
  });
  root.append(btn);
  const used = STAGES.filter((st) => st.tasks.some((tk) => tk.skill === s.id));
  if (used.length) {
    root.append(section('В каких этапах'), h('div.list', null, used.map((st) => h('a', { href: '#/stage/' + st.id }, h('div.grow', null, h('div.title', null, st.title), h('div.desc', null, ageRange(st))), h('span.chev', null, '›')))));
  }
  return root;
}

export function socialView() {
  const t = D.today();
  const until = D.weekDate(DOG.birth, SOCIAL_UNTIL_WEEK);
  const left = D.diff(t, until);
  const root = h('div');
  root.append(pageHead('План', { sub: 'Знакомство с миром — чек-лист' }), seg('social'));
  const allIds = SOCIAL.flatMap((c) => c.items.map(socialId));
  root.append(h('div.card.accent', null,
    h('div.eyebrow', null, 'Окно социализации'),
    h('h3', null, left > 0 ? `До ${D.fmt(until)} — ещё ${D.pl(left, 'день', 'дня', 'дней')}` : 'Окно уже закрылось'),
    p(left > 0
      ? 'Сейчас всё новое запоминается как «нормальное». Цель — чтобы Бобиц спокойно встретил каждый пункт хотя бы раз, а лучше несколько, и с лакомством.'
      : 'Знакомьте с новым и дальше — спокойно, понемногу и с лакомством.', 'small'),
    liveProgress(allIds),
  ));
  root.append(h('details.acc', null,
    h('summary', null, icon('star'), 'Как знакомить безопасно'),
    h('div.inner', null, h('ul.dots.small', null, SOCIAL_RULES.map((r) => h('li', null, rich(r))))),
  ));
  SOCIAL.forEach((cat) => {
    const ids = cat.items.map(socialId);
    const counter = h('span.badge');
    bind(counter, (el) => { el.textContent = `${ids.filter(store.isDone).length}/${ids.length}`; });
    root.append(h('h2.section.row.between', null, h('span', null, cat.title), counter));
    root.append(h('div.card', null, h('ul.checklist', null, cat.items.map((it) => checkItem(socialId(it), it.text, { details: it.tip })))));
  });
  return root;
}

export function notFound(back) {
  return h('div', null, pageHead('Не найдено', { back }), h('div.card.empty', null, 'Такой страницы нет.'));
}
