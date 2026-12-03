import { h, p, rich, icon, poodle, sosPill, checkItem, bind, seasonActive, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG } from '../data/dog.js';
import { STAGES } from '../data/plan.js';
import { SOCIAL, SOCIAL_UNTIL_WEEK } from '../data/social.js';
import { SEASONAL } from '../data/reference.js';
import { CARE } from '../data/care.js';
import { EVENT_TYPES } from '../data/health.js';
import { upcoming } from './health.js';
import { nowCard } from './schedule.js';
import { careStatus, markCare } from './care.js';
import { openVetCount } from './vet.js';
import * as sync from '../sync.js';
import { dailyCard } from './daily.js';
import { ritualCard } from './rituals.js';
import { visitCard, apptOf } from './visit.js';
import { shopUrgent, dueText } from './shop.js';
import { weeklyCard } from './weekly.js';

export function currentStage(weeks) {
  if (weeks < STAGES[0].fromWeek) return STAGES[0];
  return STAGES.find((s) => weeks >= s.fromWeek && weeks < s.toWeek) || STAGES.at(-1);
}

export const taskId = (t) => 'task:' + t.id;

// Незакрытые дела прошлых этапов — не теряются, когда начинается новый
export function leftovers(stage) {
  return STAGES.slice(0, STAGES.indexOf(stage))
    .flatMap((st) => st.tasks.map((task) => ({ task, st })))
    .filter(({ task }) => !store.isDone(taskId(task)));
}
export const socialId = (it) => 'soc:' + it.id;

// ---------- Фото ----------
function photoPicker() {
  const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const url = await squareThumb(file, 360);
      store.update((s) => { s.photo = url; });
      toast('Фото сохранено');
    } catch {
      toast('Не получилось открыть фото');
    }
  });
  return input;
}

function squareThumb(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------- Шапка ----------
function paws() {
  const spots = [[78, 8, 26, 20], [88, 52, 18, -15], [64, 70, 14, 35], [94, 84, 22, 10], [8, 88, 16, -25]];
  return h('div.paws', null, spots.map(([x, y, s, r]) => {
    const svg = icon('paw');
    Object.assign(svg.style, { left: x + '%', top: y + '%', width: s + 'px', height: s + 'px', transform: `rotate(${r}deg)` });
    return svg;
  }));
}

function birthdayLine(t) {
  const b = D.parse(DOG.birth), now = D.parse(t);
  if (b.getDate() !== now.getDate() || t <= DOG.birth) return null;
  const months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (months % 12 === 0) return `Сегодня ему ${D.pl(months / 12, 'год', 'года', 'лет')}! С днём рождения!`;
  return `Сегодня ему ровно ${D.pl(months, 'месяц', 'месяца', 'месяцев')}!`;
}

function ageText(days) {
  if (days < 7 * 26) {
    const w = Math.floor(days / 7), d = days % 7;
    return `${w} нед${d ? ` ${d} дн` : ''}`;
  }
  return `${Math.floor(days / 30.44)} мес`;
}

// Шапка в одну строку: фото, имя, возраст, дни дома, ближайшая прививка
function hero(t) {
  const a = D.age(DOG.birth, t);
  const daysHome = D.diff(DOG.home, t) + 1;
  const input = photoPicker();
  const avatar = h('button.avatar', { type: 'button', 'aria-label': 'Поменять фото', onclick: () => input.click() });
  bind(avatar, (el) => {
    const photo = store.get().photo;
    el.replaceChildren(photo ? h('img', { src: photo, alt: DOG.name }) : poodle(), h('span.cam', null, icon('camera')));
  });
  const nextVacc = upcoming().find((e) => e.type === 'vaccine' && D.diff(t, e.date) >= 0);
  const bday = birthdayLine(t);
  const facts = [
    ageText(a.days),
    daysHome > 0 ? `${daysHome}-й день дома` : `приедет через ${D.pl(1 - daysHome, 'день', 'дня', 'дней')}`,
    nextVacc ? `прививка ${D.diff(t, nextVacc.date) === 0 ? 'сегодня' : 'через ' + D.pl(D.diff(t, nextVacc.date), 'день', 'дня', 'дней')}` : null,
  ].filter(Boolean);
  return h('div.hero.compact', null,
    paws(),
    h('div.hero-top', null, avatar, input,
      h('div.grow', null,
        h('h1', null, DOG.name),
        h('div.hero-line', null, facts.join(' · ')),
        bday ? h('span.bday', null, bday) : null,
      ),
    ),
  );
}

// ---------- «На сегодня»: всё, что требует действия, в одном списке ----------
function todayList(t, stage) {
  const card = h('div.card.todo');
  return bind(card, (el) => {
    const rows = [];
    // 1) Регулярный уход, который пора сделать
    for (const c of CARE) {
      const st = careStatus(c, t);
      if (!st.started || st.left > 0) continue;
      rows.push(h('div.todo-row', null,
        h('span.ico.t-' + c.tint, null, icon(c.icon)),
        h('div.grow', null, h('div', { style: { fontWeight: 600 } }, c.title), h('div.tiny.muted', null, st.left < 0 ? `пора — было ${D.relative(st.last, t)}` : 'сегодня')),
        h('button.btn.small', { type: 'button', onclick: () => { markCare(c.id); toast(`${c.title}: отмечено`); } }, 'Сделано'),
      ));
    }
    // 2) События здоровья: просроченные и ближайшие 3 дня
    for (const e of upcoming()) {
      const n = D.diff(t, e.date);
      if (apptOf(e.id) && n <= 1) continue; // запись на сегодня-завтра — в карточке визита выше
      const relevant = (e.mode === 'from' && n <= 0) || (n <= 3 && e.mode !== 'from') || (e.mode === 'by' && n <= 5);
      if (!relevant) continue;
      const ty = EVENT_TYPES[e.type] || EVENT_TYPES.other;
      const when = e.mode === 'from' && n <= 0 ? 'уже можно' : n < 0 ? `срок прошёл ${D.relative(e.date, t)}` : n === 0 ? 'сегодня' : D.relative(e.date, t);
      rows.push(h('a.todo-row', { href: '#/health/events' },
        h('span.ico.t-' + ty.tint, null, icon(ty.icon)),
        h('div.grow', null, h('div', { style: { fontWeight: 600 } }, e.title), h('div.tiny.muted', null, `${ty.label} · ${when}`)),
        h('span.chev.muted', { style: { fontSize: '22px' } }, '›'),
      ));
    }
    // 3) Покупки к сроку: к событию — за неделю до него; «сразу» — только первую неделю дома. Не больше трёх
    const firstWeek = D.diff(DOG.home, t) <= 7;
    const shop = shopUrgent();
    const buy = [
      ...shop.filter(({ it, due }) => it.by !== 'now' && D.diff(t, due.date) <= 7),
      ...(firstWeek ? shop.filter(({ it }) => it.by === 'now') : []),
    ].slice(0, 3);
    for (const { it, due } of buy) {
      const d = dueText(due, t);
      rows.push(h('a.todo-row', { href: '#/shopping' },
        h('span.ico.t-sage', null, icon('cart')),
        h('div.grow', null, h('div', { style: { fontWeight: 600 } }, 'Купить: ' + it.text.split(' — ')[0].toLowerCase()), h('div.tiny.muted', null, d.text)),
        h('span.chev.muted', { style: { fontSize: '22px' } }, '›'),
      ));
    }
    // 4) Хвосты прошлых этапов (до двух) и дела текущего.
    // Чтобы карточка не разрасталась: всего строк — не больше пяти, но хотя бы одно дело этапа
    const left = leftovers(stage);
    left.slice(0, 2).forEach(({ task, st }) => rows.push(checkItem(taskId(task), task.text, { details: `С этапа «${st.title}»` })));
    const pend = stage.tasks.filter((x) => !store.isDone(taskId(x)));
    pend.slice(0, Math.max(1, 5 - rows.length)).forEach((task) => rows.push(checkItem(taskId(task), task.text)));
    const doneCount = stage.tasks.length - pend.length;
    el.replaceChildren(
      h('div.eyebrow', { style: { marginTop: '10px' } }, 'Дела'),
      rows.length ? h('div', null, rows) : h('div.todo-empty', null, 'Всё сделано — можно просто играть с Бобицем.'),
      h('div.todo-foot', null,
        h('a', { href: '#/stage/' + stage.id }, `Этап «${stage.title}» · ${doneCount}/${stage.tasks.length}`),
        h('a', { href: '#/plan' }, 'План ›'),
      ),
    );
  });
}

function installHint() {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone) return null;
  return bind(h('div'), (el) => el.replaceChildren(store.get().dismissed.install ? '' : h('div.card.accent', null,
    h('h3', { style: { fontSize: '17px' } }, 'Поставьте Бобица на экран «Домой»'),
    p('Safari → **«Поделиться»** → **«На экран „Домой“»**. Будет открываться как приложение и работать без интернета.', 'small'),
    h('button.btn.small.secondary', { type: 'button', onclick: () => store.update((s) => { s.dismissed.install = true; }) }, 'Понятно'),
  )));
}

// ---------- Камера: карточка наверху, только когда камера включена ----------
// Статус приходит с каждой синхронизацией (при открытии, при возвращении в приложение и раз в 30 секунд).
function onCamera(el, paint) {
  let last;
  const run = () => {
    const st = sync.status();
    const key = [st.camera, st.camStart, st.camSounds].join();
    if (key !== last) { last = key; paint(el, Boolean(st.camera), st); }
  };
  run();
  const off = sync.onStatus(() => { if (!el.isConnected) { off(); return; } run(); });
  return el;
}

function camLine(st) {
  const parts = [];
  if (st.camStart) {
    const m = Math.round((Date.now() - st.camStart) / 60000);
    parts.push(m < 1 ? 'только что' : m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}`);
  }
  parts.push(st.camSounds ? D.pl(st.camSounds, 'звук', 'звука', 'звуков') : 'тихо');
  return parts.join(' · ');
}

function cameraLive() {
  return onCamera(h('div'), (el, on, st) => el.replaceChildren(on ? h('a.cam-banner', { href: '#/camera' },
    h('span.cam-dot'),
    h('div.grow', null, h('div.t', null, 'Камера включена'), h('div.d', null, camLine(st))),
    h('span.chev', null, '›'),
  ) : ''));
}

function tile(href, ico, title, tint, { badge, sub } = {}) {
  return h('a.tile.t-' + tint, { href },
    h('div.tile-top', null, h('span.tile-ico', null, icon(ico)), badge ? h('span.tile-badge', null, badge) : null),
    h('div', null, h('span.t', null, title), sub ? h('div.tile-sub', null, sub) : null),
  );
}

function tiles(t, weeks) {
  const box = h('div');
  return bind(box, (el) => {
    const s = store.get();
    const until = D.weekDate(DOG.birth, SOCIAL_UNTIL_WEEK);
    const socLeft = D.diff(t, until);
    const socIds = SOCIAL.flatMap((c) => c.items.map(socialId));
    const socDone = socIds.filter(store.isDone).length;
    const careDue = CARE.filter((c) => { const st = careStatus(c, t); return st.started && st.left <= 0; }).length;
    const lastW = s.weights.at(-1);
    el.replaceChildren(h('div.grid2', null,
      tile('#/plan/social', 'users', 'Социализация', 'sage', { badge: socLeft > 0 ? `${socLeft} дн` : null, sub: `${socDone} из ${socIds.length} знакомств` }),
      tile('#/health/care', 'scissors', 'Регулярный уход', 'apricot', { badge: careDue ? `пора: ${careDue}` : null, sub: 'клещи, когти, купание' }),
      tile('#/health/weight', 'scale', 'Вес', 'sky', { sub: lastW ? `${lastW.kg.toLocaleString('ru-RU')} кг · ${D.fmtShort(lastW.date)}` : 'ещё не взвешивали' }),
      tile('#/vet', 'flag', 'Вопросы врачу', 'rose', { badge: String(openVetCount()), sub: 'к ближайшему визиту' }),
    ));
  });
}

export function todayView() {
  const t = D.today();
  const weeks = D.age(DOG.birth, t).weeks;
  const stage = currentStage(weeks);
  const weekday = D.parse(t).toLocaleDateString('ru-RU', { weekday: 'long' });
  const root = h('div');

  root.append(h('div.top-row', null, h('div.dateline', null, `${weekday}, ${D.fmt(t)}`), sosPill()));
  root.append(hero(t));
  root.append(cameraLive());

  const season = SEASONAL.filter((s) => seasonActive(s, t))[0];
  if (season) root.append(h('a.banner', { href: '#/season/' + season.id }, icon(season.id === 'nye' ? 'spark' : season.id === 'ticks' ? 'leaf' : 'snow'), season.title, h('span.chev', null, '›')));

  // Утром, перед сном и ночью — список на это время; в остальное время — «Режим дня · сейчас»
  root.append(ritualCard(t) || nowCard());
  const visit = visitCard(t);
  if (visit) root.append(visit);
  root.append(dailyCard(t));
  root.append(todayList(t, stage));
  // Справка по возрасту — после того, что нужно сделать
  const weekly = weeklyCard(t);
  if (weekly) root.append(weekly);
  const hint = installHint();
  if (hint) root.append(hint);
  root.append(tiles(t, weeks));
  return root;
}
