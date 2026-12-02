import { h, p, rich, icon, pageHead, section, checkItem, liveProgress, bind, listLink, seasonActive, toast, menu } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { SITUATIONS, EMERGENCY, TOXIC, HOME_DANGERS, SEASONAL, SHOPPING, GLOSSARY } from '../data/reference.js';
import { MEMO, MEMO_NOTES, DEFAULT_CONTACTS } from '../data/dog.js';
import { SKILLS } from '../data/skills.js';
import { notFound } from './plan.js';
import * as sync from '../sync.js';

const GROUP_ORDER = ['Еда и здоровье', 'Туалет', 'Поведение', 'Сон и тревога'];
const GROUP_ICON = { 'Еда и здоровье': ['food', 't-rose'], 'Туалет': ['leaf', 't-sage'], 'Поведение': ['paw', 't-apricot'], 'Сон и тревога': ['star', 't-lilac'] };

function sosLink(title, desc) {
  return h('a.sos', { href: '#/emergency' }, h('span.sos-ico', null, icon('sos')), h('div', null, h('div.t', null, title), h('div.d', null, desc)));
}

const GROUP_SLUG = { 'Еда и здоровье': 'health', 'Туалет': 'potty', 'Поведение': 'behavior', 'Сон и тревога': 'sleep' };
const GROUP_DESC = {
  'Еда и здоровье': 'Не ест, рвота, понос, клещ, чешется, глаза',
  'Туалет': 'Лужи не там, не ходит на пелёнку',
  'Поведение': 'Кусается, грызёт, лает, прыгает',
  'Сон и тревога': 'Скулит ночью и в манеже, боится, один дома',
};

export function refView() {
  const t = D.today();
  const root = h('div');
  root.append(pageHead('Справочник', { sos: true }));

  const search = h('input.search', { type: 'search', placeholder: 'Что случилось? Кусается, понос, скулит…', 'aria-label': 'Поиск по ситуациям', autocomplete: 'off' });
  const results = h('div');
  const body = h('div');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    if (!q) { results.replaceChildren(); body.hidden = false; return; }
    body.hidden = true;
    const words = q.split(/\s+/);
    const found = SITUATIONS.filter((s) => words.every((w) => [s.title, s.short, ...(s.steps || [])].join(' ').toLowerCase().includes(w)));
    results.replaceChildren(found.length
      ? h('div.list', null, found.map(sitLink))
      : h('div.card.empty', null, 'Ничего не нашлось. Попробуйте другое слово или откройте «Срочно к врачу», если тревожно.'));
  });
  root.append(search, results);

  body.append(sosLink('Срочно к врачу', 'Опасные признаки и первая помощь'));
  body.append(section('Что делать, если…'), menu(GROUP_ORDER.filter((g) => SITUATIONS.some((s) => s.group === g)).map((g) => {
    const [ic, tint] = GROUP_ICON[g] || ['paw', 't-apricot'];
    return { href: '#/ref/' + GROUP_SLUG[g], title: g, desc: GROUP_DESC[g], ico: ic, tint: tint.slice(2), right: h('span.badge', null, SITUATIONS.filter((s) => s.group === g).length) };
  })));

  const active = SEASONAL.filter((s) => seasonActive(s, t));
  body.append(section('Безопасность'), menu([
    { href: '#/toxic', title: 'Что ему нельзя', desc: 'Еда, лекарства, растения, мелкие предметы', ico: 'food', tint: 'rose' },
    { href: '#/dangers', title: 'Опасности дома', desc: 'Балкон, провода, диван, ёлка', ico: 'home', tint: 'rose' },
    { href: '#/ref/seasons', title: 'Сезонные советы', desc: active.length ? 'Сейчас: ' + active.map((s) => s.title).join(', ') : 'Новый год, зима, клещи', ico: 'snow', tint: 'butter' },
  ]));

  body.append(section('Документы и контакты'), menu([
    { href: '#/contacts', title: 'Контакты', desc: 'Ветклиники, грумер, чип', ico: 'phone', tint: 'sky' },
    { href: '#/memo', title: 'Памятка заводчицы', desc: 'Перевод с польского', ico: 'memo', tint: 'apricot' },
    { href: '#/shopping', title: 'Что купить', desc: 'Чек-лист покупок', ico: 'cart', tint: 'sage' },
    { href: '#/glossary', title: 'Польский словарик', desc: 'Для ветклиники и зоомагазина', ico: 'lang', tint: 'lilac' },
  ]));

  body.append(section('Приложение'), menu([
    { href: '#/family', title: 'Семья и синхронизация', desc: 'Общие отметки на двух телефонах', ico: 'users', tint: 'sage' },
    { href: '#/settings', title: 'Резервная копия', desc: 'Сохранить или восстановить данные', ico: 'gear', tint: 'butter' },
  ]));
  root.append(body);
  return root;
}

export function groupView(slug) {
  const g = Object.keys(GROUP_SLUG).find((k) => GROUP_SLUG[k] === slug);
  if (!g) return notFound('#/ref');
  const root = h('div');
  root.append(pageHead(g, { back: '#/ref', sos: true }));
  root.append(h('div.list', null, SITUATIONS.filter((s) => s.group === g).map(sitLink)));
  return root;
}

export function seasonsView() {
  const t = D.today();
  const root = h('div');
  root.append(pageHead('Сезонные советы', { back: '#/ref' }));
  root.append(menu(SEASONAL.map((s) => ({
    href: '#/season/' + s.id, title: s.title, desc: `с ${mdLabel(s.from)} по ${mdLabel(s.to)}`,
    ico: s.id === 'nye' ? 'spark' : s.id === 'ticks' ? 'leaf' : 'snow', tint: seasonActive(s, t) ? 'butter' : 'sky',
    right: seasonActive(s, t) ? h('span.badge.warn', null, 'сейчас') : null,
  }))));
  return root;
}

function mdLabel(md) {
  return D.fmt(`2000-${md}`).replace(' 2000', '');
}

function sitLink(s) {
  return listLink('#/sit/' + s.id, { title: s.title, desc: s.short, right: s.urgent ? h('span.badge.danger', null, 'может быть срочно') : null });
}

export function situationView(id) {
  const s = SITUATIONS.find((x) => x.id === id);
  if (!s) return notFound('#/ref');
  const root = h('div');
  root.append(pageHead(s.title, { back: '#/ref/' + (GROUP_SLUG[s.group] || ''), sub: s.group }));
  root.append(h('div.card.accent', null, p(s.short)));
  if (s.urgent) {
    root.append(h('a.card.card-link.danger', { href: '#/emergency' },
      h('h3', null, 'Может быть срочно'),
      p(s.vet || 'Если состояние ухудшается — сразу к ветеринару.', 'small'),
      h('span.more', null, 'Признаки, при которых ехать сразу'),
    ));
  }
  root.append(section('Что делать'), h('div.card', null, h('ol.steps', null, s.steps.map((x) => h('li', null, rich(x))))));
  if (s.avoid?.length) root.append(section('Чего не делать'), h('div.card', null, h('ul.dots.x', null, s.avoid.map((x) => h('li', null, rich(x))))));
  if (s.vet && !s.urgent) root.append(section('Когда к ветеринару'), h('div.card.warn', null, p(s.vet, 'small')));
  const skill = s.skill && SKILLS.find((k) => k.id === s.skill);
  if (skill) root.append(section('Как научить'), h('div.list', null, listLink('#/skill/' + skill.id, { title: skill.title, desc: skill.summary, ico: 'star' })));
  return root;
}

function contactsList() {
  const saved = store.get().contacts;
  if (!saved) return DEFAULT_CONTACTS;
  // Новые поля из обновлений приложения добавляем к сохранённым, пустые — заполняем значениями по умолчанию.
  const merged = saved.map((s) => {
    const d = DEFAULT_CONTACTS.find((x) => x.key === s.key);
    if (!d) return s;
    const empty = !s.value && !s.phone;
    return { ...s, label: d.label, ...(empty ? { value: d.value, phone: d.phone } : {}) };
  });
  const order = (k) => { const i = DEFAULT_CONTACTS.findIndex((d) => d.key === k); return i < 0 ? 99 : i; };
  return [...merged, ...DEFAULT_CONTACTS.filter((d) => !saved.some((s) => s.key === d.key))].sort((a, b) => order(a.key) - order(b.key));
}

function telHref(phone) {
  const digits = String(phone).replace(/[^\d+]/g, '');
  if (!digits) return null;
  return 'tel:' + (digits.startsWith('+') ? digits : digits.length === 9 ? '+48' + digits : digits);
}

export function emergencyView() {
  const root = h('div');
  root.append(pageHead('Срочно к врачу', { back: '#/ref' }));
  root.append(h('div.card.danger', null, p(EMERGENCY.intro)));
  const calls = contactsList().filter((c) => c.phone && ['vet2', 'clinic24', 'vet'].includes(c.key))
    .sort((a, b) => ['vet2', 'clinic24', 'vet'].indexOf(a.key) - ['vet2', 'clinic24', 'vet'].indexOf(b.key));
  root.append(h('div.list', null,
    ...calls.map((c) => h('a', { href: telHref(c.phone) }, h('span.ico.red', null, icon('phone')), h('div.grow', null, h('div.title', null, 'Позвонить: ' + c.label), h('div.desc', null, c.phone)), h('span.chev', null, '›'))),
    calls.some((c) => c.key === 'clinic24') ? null : listLink('#/contacts', { title: 'Добавьте круглосуточную клинику', desc: 'Найдите заранее — ночью искать некогда', ico: 'plus', icoClass: 'yellow' }),
  ));
  root.append(section('Сразу к ветеринару, если'), h('div.card', null, h('ul.dots', null, EMERGENCY.signs.map((x) => h('li', null, rich(x))))));
  root.append(section('Первая помощь по дороге к врачу'));
  EMERGENCY.firstAid.forEach((f) => root.append(h('details.acc', null,
    h('summary', null, f.title),
    h('div.inner', null, h('ol.steps', null, f.steps.map((x) => h('li', null, rich(x))))),
  )));
  root.append(h('div.list', { style: { marginTop: '16px' } }, listLink('#/toxic', { title: 'Что ему нельзя', ico: 'food', icoClass: 'red' })));
  return root;
}

export function toxicView() {
  const root = h('div');
  root.append(pageHead('Что ему нельзя', { back: '#/ref', sub: 'Если съел что-то из списка — звоните ветеринару, не ждите симптомов.' }));
  TOXIC.forEach((g) => {
    root.append(section(g.group), h('div.card', null, h('div.history', null, g.items.map((it) => h('div.h-item', null,
      h('div.grow', null, h('div', { style: { fontWeight: 650 } }, it.name), h('div.small.muted', null, rich(it.why))),
    )))));
  });
  return root;
}

export function dangersView() {
  const root = h('div');
  root.append(pageHead('Опасности дома', { back: '#/ref', sub: 'Пройдитесь по квартире глазами щенка — на высоте 20 см.' }));
  root.append(h('div.card', null, h('div.history', null, HOME_DANGERS.map((d) => h('div.h-item', null,
    h('div.grow', null, h('div', { style: { fontWeight: 650 } }, d.text), h('div.small.muted', null, rich(d.detail))),
  )))));
  return root;
}

export function seasonView(id) {
  const s = SEASONAL.find((x) => x.id === id);
  if (!s) return notFound('#/ref');
  const root = h('div');
  root.append(pageHead(s.title, { back: '#/ref/seasons', sub: `с ${mdLabel(s.from)} по ${mdLabel(s.to)}` }));
  root.append(h('div.card', null, ...s.body.map((x) => p(x))));
  if (s.checklist?.length) {
    const ids = s.checklist.map((_, i) => `season:${s.id}:${i}`);
    root.append(section('Чек-лист'), h('div.card', null,
      liveProgress(ids),
      h('ul.checklist', null, s.checklist.map((x, i) => checkItem(ids[i], x))),
    ));
  }
  return root;
}

export function memoView() {
  const root = h('div');
  root.append(pageHead('Памятка заводчика', { back: '#/ref', sub: 'Перевод с польского, близко к тексту' }));
  MEMO.forEach((m) => root.append(section(m.title), h('div.card', null, h('ul.dots', null, m.items.map((x) => h('li', null, rich(x)))))));
  root.append(section('Наши примечания'), h('div.card.accent', null, h('ul.dots.small', null, MEMO_NOTES.map((x) => h('li', null, rich(x))))));
  return root;
}

export function shoppingView() {
  const root = h('div');
  const ids = SHOPPING.map((s) => 'shop:' + s.id);
  root.append(pageHead('Что купить', { back: '#/ref', sub: 'Отмечайте, что уже есть' }));
  root.append(h('div.card', null, liveProgress(ids), h('ul.checklist', null, SHOPPING.map((s) => checkItem('shop:' + s.id, s.text, { details: s.note })))));
  return root;
}

export function glossaryView() {
  const root = h('div');
  root.append(pageHead('Польский словарик', { back: '#/ref', sub: 'Для ветклиники, грумера и зоомагазина' }));
  root.append(h('div.card', null, h('table.kv', null, GLOSSARY.map((g) => h('tr', null, h('td', null, g.pl), h('td', null, rich(g.ru)))))));
  return root;
}

export function contactsView() {
  const root = h('div');
  root.append(pageHead('Контакты', { back: '#/ref', sub: 'Хранятся только на этом телефоне' }));
  const body = h('div');
  let editing = false;
  const render = () => {
    const list = contactsList();
    if (!editing) {
      body.replaceChildren(
        h('div.list', null, list.map((c) => h('div.item', null,
          h('div.grow', null,
            h('div.desc', null, c.label),
            h('div.title', { style: { wordBreak: 'break-word' } }, c.value || h('span.muted', { style: { fontWeight: 400, fontSize: '15px' } }, c.hint || 'не указано')),
          ),
          c.phone ? h('a.btn.small', { href: telHref(c.phone), 'aria-label': 'Позвонить: ' + c.label }, icon('phone'), c.phone) : null,
        ))),
        h('button.btn.secondary.block', { type: 'button', onclick: () => { editing = true; render(); } }, 'Изменить'),
      );
      return;
    }
    const inputs = list.map((c) => ({
      c,
      value: h('input', { type: 'text', value: c.value || '', placeholder: c.hint || '' }),
      phone: c.phone === null ? null : h('input', { type: 'tel', value: c.phone || '', placeholder: 'Телефон' }),
    }));
    body.replaceChildren(h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        store.update((s) => {
          s.contacts = inputs.map(({ c, value, phone }) => ({ ...c, value: value.value.trim(), phone: phone ? phone.value.trim() : null }));
        });
        editing = false;
        render();
        toast('Сохранено');
      },
    },
      ...inputs.map(({ c, value, phone }) => h('div.card', null,
        h('label.field', null, h('span', null, c.label), value),
        phone ? h('label.field', null, h('span', null, 'Телефон'), phone) : null,
      )),
      h('button.btn.block', { type: 'submit' }, 'Сохранить'),
      h('button.btn.ghost.block', { type: 'button', onclick: () => { editing = false; render(); } }, 'Отмена'),
    ));
  };
  render();
  root.append(body);
  return root;
}

export function settingsView() {
  const root = h('div');
  root.append(pageHead('Резервная копия', { back: '#/ref', sub: 'Файл со всеми данными — на всякий случай. Для общих отметок на двух телефонах есть «Семья и синхронизация».' }));
  root.append(h('div.card', null,
    h('h3', null, 'Сохранить копию'),
    p('Создаст файл со всеми отметками. Его можно отправить себе или открыть на другом телефоне.', 'small muted'),
    h('button.btn.block', {
      type: 'button',
      onclick: async () => {
        const name = `bobic-${D.today()}.json`;
        const blob = new Blob([store.exportJSON()], { type: 'application/json' });
        const file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: 'Бобиц — резервная копия' }); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
        const a = h('a', { href: URL.createObjectURL(blob), download: name });
        document.body.append(a); a.click(); a.remove();
      },
    }, 'Сохранить файл'),
  ));
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      if (!confirm('Заменить все данные на этом телефоне данными из файла?')) return;
      store.importJSON(text);
      toast('Данные восстановлены');
    } catch (e) {
      alert('Не получилось прочитать файл: ' + e.message);
    } finally {
      fileInput.value = '';
    }
  });
  root.append(h('div.card', null,
    h('h3', null, 'Восстановить из копии'),
    p('Все текущие отметки на этом телефоне заменятся данными из файла.', 'small muted'),
    fileInput,
    h('button.btn.secondary.block', { type: 'button', onclick: () => fileInput.click() }, 'Выбрать файл'),
  ));
  root.append(h('div.card', null,
    h('h3', null, 'Как установить на iPhone'),
    h('ol.steps.small', null,
      h('li', null, 'Откройте эту страницу в Safari.'),
      h('li', null, rich('Нажмите **«Поделиться»** (квадрат со стрелкой вверх).')),
      h('li', null, rich('Выберите **«На экран „Домой“»**.')),
      h('li', null, 'Открывайте Бобица с иконки — так данные не потеряются.'),
    ),
  ));
  root.append(h('button.btn.ghost.block', {
    type: 'button', style: { color: 'var(--danger)', marginTop: '8px' },
    onclick: () => {
      const inFamily = Boolean(sync.status().family);
      const msg = inFamily
        ? 'Телефон отключится от семьи, и все данные сотрутся ТОЛЬКО на этом телефоне (у остальных останутся). Продолжить?'
        : 'Стереть все отметки, вес, фото и контакты на этом телефоне? Это нельзя отменить.';
      if (!confirm(msg)) return;
      if (inFamily) sync.leaveFamily(); // иначе стирание разошлось бы на все телефоны
      store.reset();
      toast('Данные стёрты');
    },
  }, 'Стереть все данные'));
  root.append(p('Медицинские советы в приложении — общие. Решения о прививках, лекарствах и лечении принимает ветеринар.', 'note'));
  return root;
}
