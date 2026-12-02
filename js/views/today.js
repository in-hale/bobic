import { h, p, rich, icon, poodle, section, checkItem, liveProgress, bind, seasonActive, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG, FEEDING } from '../data/dog.js';
import { STAGES } from '../data/plan.js';
import { SOCIAL, SOCIAL_UNTIL_WEEK } from '../data/social.js';
import { SEASONAL } from '../data/reference.js';
import { upcoming, eventCard } from './health.js';
import { nowCard } from './schedule.js';
import { careDueCard } from './care.js';

export function currentStage(weeks) {
  if (weeks < STAGES[0].fromWeek) return STAGES[0];
  return STAGES.find((s) => weeks >= s.fromWeek && weeks < s.toWeek) || STAGES.at(-1);
}

export const taskId = (t) => 'task:' + t.id;
export const socialId = (it) => 'soc:' + it.id;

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

// Россыпь лапок на фоне шапки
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

function ageStat(days) {
  if (days < 7 * 26) {
    const w = Math.floor(days / 7), d = days % 7;
    return [h('b', null, w, h('small', null, ' нед')), h('span', null, d ? `и ${D.pl(d, 'день', 'дня', 'дней')}` : 'ровно')];
  }
  const m = Math.floor(days / 30.44);
  return [h('b', null, m, h('small', null, ' мес')), h('span', null, 'возраст')];
}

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
  const vaccDays = nextVacc ? D.diff(t, nextVacc.date) : null;
  const bday = birthdayLine(t);

  return h('div.hero', null,
    paws(),
    h('div.hero-top', null, avatar, input,
      h('div.grow', null,
        h('h1', null, DOG.name),
        h('p.breed', null, `${DOG.breed}, ${DOG.color}`),
        bday ? h('span.bday', null, bday) : null,
      ),
    ),
    h('div.stats', null,
      h('div.stat', null, ...ageStat(a.days)),
      daysHome > 0
        ? h('div.stat', null, h('b', null, daysHome), h('span', null, daysHome === 1 ? 'первый день дома' : D.plural(daysHome, 'день', 'дня', 'дней') + ' дома'))
        : h('div.stat', null, h('b', null, -daysHome + 1), h('span', null, 'до приезда')),
      nextVacc
        ? h('div.stat', null, h('b', null, vaccDays, h('small', null, ' дн')), h('span', null, 'до прививки'))
        : h('div.stat', null, h('b', null, Math.max(0, 365 - a.days), h('small', null, ' дн')), h('span', null, 'до года')),
    ),
  );
}

function installHint() {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone) return null;
  const card = h('div.card.accent', null,
    h('div.eyebrow', null, 'Совет'),
    h('h3', null, 'Поставьте Бобица на экран «Домой»'),
    p('В Safari нажмите **«Поделиться»** (квадрат со стрелкой) → **«На экран „Домой“»**. Приложение будет открываться как обычное и работать без интернета.', 'small'),
    p('Отметки хранятся на этом телефоне. Перенести их на другой можно в «Справочник → Резервная копия».', 'small muted'),
    h('button.btn.small.secondary', { type: 'button', onclick: () => store.update((s) => { s.dismissed.install = true; }) }, 'Понятно'),
  );
  return bind(h('div'), (el) => el.replaceChildren(store.get().dismissed.install ? '' : card));
}

function seasonalCards(t) {
  return SEASONAL.filter((s) => seasonActive(s, t)).slice(0, 2).map((s) =>
    h('a.card.card-link.warn', { href: '#/season/' + s.id },
      h('div.row', { style: { alignItems: 'flex-start' } },
        h('span.ico.t-butter', { style: { background: 'var(--surface)' } }, icon(s.id === 'nye' ? 'spark' : s.id === 'ticks' ? 'leaf' : 'snow')),
        h('div.grow', null,
          h('div.eyebrow', null, 'Сейчас актуально'),
          h('h3', null, s.title),
          s.body?.[0] ? h('p.small', null, rich(s.body[0])) : null,
          h('span.more', { style: { marginTop: '4px' } }, 'Подробнее'),
        ),
      ),
    ),
  );
}

function stageCard(stage) {
  const from = D.weekDate(DOG.birth, stage.fromWeek), to = D.add(D.weekDate(DOG.birth, stage.toWeek), -1);
  const ids = stage.tasks.map(taskId);
  const list = h('ul.checklist');
  const pending = stage.tasks.filter((x) => !store.isDone(taskId(x)));
  const show = (pending.length ? pending : stage.tasks).slice(0, 5);
  show.forEach((task) => list.append(checkItem(taskId(task), task.text, {
    links: task.skill ? [['Как научить', '#/skill/' + task.skill]] : [],
  })));
  return h('div.card', null,
    h('div.row.between', null,
      h('div.eyebrow', { style: { margin: 0 } }, `${D.fmtShort(from)} – ${D.fmtShort(to)}`),
      h('span.badge.now', null, 'этот этап'),
    ),
    h('h3', { style: { marginTop: '8px' } }, stage.title),
    p(stage.focus, 'small muted'),
    liveProgress(ids),
    pending.length ? null : p('Все дела этапа отмечены — отлично! Можно заглянуть в следующий этап.', 'small'),
    list,
    h('a.more', { href: '#/stage/' + stage.id }, `Весь этап · ${stage.tasks.length} дел`),
  );
}

function socialCard(weeks, t) {
  if (weeks >= SOCIAL_UNTIL_WEEK + 2) return null;
  const until = D.weekDate(DOG.birth, SOCIAL_UNTIL_WEEK);
  const left = D.diff(t, until);
  const ids = SOCIAL.flatMap((c) => c.items.map(socialId));
  return h('a.card.card-link.sage', { href: '#/plan/social' },
    h('div.row', { style: { alignItems: 'flex-start', gap: '14px' } },
      h('div.grow', null,
        h('div.eyebrow', null, 'Окно социализации'),
        h('h3', null, left > 0 ? 'Знакомим с миром' : 'Окно закрывается'),
        p(left > 0
          ? `До ~${SOCIAL_UNTIL_WEEK} недель (${D.fmt(until)}) всё новое запоминается как «нормальное». Пара знакомств в день: люди, звуки, места.`
          : 'Новое теперь осваивается медленнее, но знакомить с миром по-прежнему важно — спокойно и с лакомством.', 'small'),
      ),
      left > 0 ? h('div', { style: { textAlign: 'center', flex: 'none', minWidth: '64px' } },
        h('div.big-num', { style: { color: 'var(--sage-fg)' } }, left),
        h('div.tiny.muted', { style: { fontWeight: 650 } }, D.plural(left, 'день', 'дня', 'дней')),
      ) : null,
    ),
    liveProgress(ids),
    h('span.more', { style: { marginTop: '6px' } }, 'Чек-лист знакомств'),
  );
}

function weightNudge(t) {
  const ws = store.get().weights;
  const last = ws.at(-1);
  if (last && D.diff(last.date, t) < 7) return null;
  return h('div.list', null, h('a', { href: '#/health?to=weight' },
    h('span.ico.t-sky', null, icon('scale')),
    h('div.grow', null,
      h('div.title', null, last ? 'Пора взвесить' : 'Взвесьте Бобица'),
      h('div.desc', null, last ? `Последний раз — ${D.relative(last.date, t)}, ${last.kg.toLocaleString('ru-RU')} кг` : 'Раз в неделю — и будет виден рост'),
    ),
    h('span.chev', null, '›'),
  ));
}

function tile(href, ico, text, tint) {
  return h('a.tile.t-' + tint, { href }, h('span.tile-ico', null, icon(ico)), h('span.t', null, text));
}

export function todayView() {
  const t = D.today();
  const a = D.age(DOG.birth, t);
  const stage = currentStage(a.weeks);
  const root = h('div');

  const weekday = D.parse(t).toLocaleDateString('ru-RU', { weekday: 'long' });
  root.append(h('div.dateline', null, `${weekday}, ${D.fmt(t)}`));
  root.append(hero(t));
  root.append(nowCard());
  root.append(careDueCard());
  const hint = installHint();
  if (hint) root.append(hint);
  root.append(...seasonalCards(t));

  const next = h('div');
  bind(next, (el) => {
    const evs = upcoming().filter((e) => D.diff(t, e.date) <= 45).slice(0, 3);
    el.replaceChildren(
      evs.length ? section('Ближайшее', ['Здоровье', '#/health']) : '',
      ...evs.map((e) => h('a.card-link', { href: '#/health' }, eventCard(e, { compact: true }))),
    );
  });
  root.append(next);

  root.append(section('Чем заняться', ['План', '#/plan']), stageCard(stage));
  const sc = socialCard(a.weeks, t);
  if (sc) root.append(sc);
  const wn = weightNudge(t);
  if (wn) root.append(wn);

  root.append(h('a.card.card-link', { href: '#/health?to=feeding' },
    h('div.row', { style: { alignItems: 'flex-start' } },
      h('span.ico.t-butter', null, icon('food')),
      h('div.grow', null,
        h('div.eyebrow', null, 'Кормление'),
        store.get().profile?.food ? h('div', { style: { fontWeight: 650, marginBottom: '4px' } }, store.get().profile.food) : null,
        p(FEEDING.short, 'small'),
      ),
      h('span.chev.muted', { style: { fontSize: '24px', lineHeight: 1 } }, '›'),
    ),
  ));

  root.append(section('Под рукой'),
    h('a.sos', { href: '#/emergency' }, h('span.sos-ico', null, icon('sos')), h('div', null, h('div.t', null, 'Срочно к врачу?'), h('div.d', null, 'Опасные признаки и первая помощь'))),
    h('div.grid2', null,
      tile('#/schedule', 'calendar', 'Режим дня', 'lilac'),
      tile('#/vet', 'flag', 'Вопросы к ветеринару', 'rose'),
      tile('#/memo', 'memo', 'Памятка заводчицы', 'apricot'),
      tile('#/contacts', 'phone', 'Контакты', 'sky'),
      tile('#/dangers', 'home', 'Опасности дома', 'butter'),
      tile('#/shopping', 'cart', 'Что купить', 'sage'),
    ),
  );
  return root;
}
