import { h, pageHead } from './ui.js';
import { todayView } from './views/today.js';
import { stagesView, stageView, skillsView, skillView, socialView } from './views/plan.js';
import { healthView } from './views/health.js';
import * as ref from './views/ref.js';
import { scheduleView } from './views/schedule.js';
import { vetView } from './views/vet.js';
import { eventsView, careView, weightView, groomingView } from './views/health.js';
import { foodView } from './views/food.js';
import { familyView, joinView } from './views/family.js';
import { cameraView } from './views/camera.js';
import { ritualView } from './views/rituals.js';
import { visitView } from './views/visit.js';
import { startAutoSync, onRemoteChange } from './sync.js';

const routes = [
  [/^\/today$/, todayView, 'today'],
  [/^\/schedule$/, scheduleView, 'today'],
  [/^\/ritual\/(\w+)$/, ritualView, 'today'],
  [/^\/camera(?:\/(send|diary))?$/, cameraView, 'today'],
  [/^\/vet$/, vetView, 'health'],
  [/^\/visit\/([\w-]+)$/, visitView, 'health'],
  [/^\/plan$/, stagesView, 'plan'],
  [/^\/plan\/skills$/, skillsView, 'plan'],
  [/^\/plan\/social$/, socialView, 'plan'],
  [/^\/stage\/([\w-]+)$/, stageView, 'plan'],
  [/^\/skill\/([\w-]+)$/, skillView, 'plan'],
  [/^\/health$/, healthView, 'health'],
  [/^\/health\/events$/, eventsView, 'health'],
  [/^\/health\/care$/, careView, 'health'],
  [/^\/health\/weight$/, weightView, 'health'],
  [/^\/health\/food$/, foodView, 'health'],
  [/^\/health\/grooming$/, groomingView, 'health'],
  [/^\/ref$/, ref.refView, 'ref'],
  [/^\/ref\/seasons$/, ref.seasonsView, 'ref'],
  [/^\/ref\/(health|potty|behavior|sleep)$/, ref.groupView, 'ref'],
  [/^\/family$/, familyView, 'ref'],
  [/^\/join\/([A-Za-z0-9]+)$/, joinView, 'today'],
  [/^\/sit\/([\w-]+)$/, ref.situationView, 'ref'],
  [/^\/emergency$/, ref.emergencyView, 'ref'],
  [/^\/toxic$/, ref.toxicView, 'ref'],
  [/^\/dangers$/, ref.dangersView, 'ref'],
  [/^\/season\/([\w-]+)$/, ref.seasonView, 'ref'],
  [/^\/memo$/, ref.memoView, 'ref'],
  [/^\/shopping$/, ref.shoppingView, 'ref'],
  [/^\/contacts$/, ref.contactsView, 'ref'],
  [/^\/glossary$/, ref.glossaryView, 'ref'],
  [/^\/settings$/, ref.settingsView, 'ref'],
];

const view = document.getElementById('view');
const scrolls = new Map();
let current = null;

function render() {
  const raw = location.hash.replace(/^#/, '') || '/today';
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');
  if (current) scrolls.set(current, window.scrollY);

  let found = null;
  for (const [re, fn, tab] of routes) {
    const m = path.match(re);
    if (m) { found = { fn, tab, args: m.slice(1) }; break; }
  }
  if (!found) { location.replace('#/today'); return; }

  let node;
  try {
    node = found.fn(...found.args);
  } catch (e) {
    console.error(e);
    node = h('div', null, pageHead('Что-то сломалось'), h('div.card', null, h('p', null, 'Ошибка: ' + e.message), h('a.btn', { href: '#/today' }, 'На главную')));
  }
  view.replaceChildren(node);
  document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === found.tab));
  current = raw;

  const target = params.get('to') && document.getElementById(params.get('to'));
  if (target) target.scrollIntoView({ block: 'start' });
  else window.scrollTo(0, scrolls.get(raw) || 0);
}

// Пришли изменения с другого телефона — перерисовать экран (если человек сейчас не печатает).
onRemoteChange(() => {
  if (location.hash.startsWith('#/camera')) return; // не прерывать видео
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return;
  render();
});
startAutoSync();

// Повторное нажатие на активную вкладку — наверх.
document.getElementById('tabbar').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
});

window.addEventListener('hashchange', render);
render();

// Вернулись в приложение — обновить «сейчас по режиму» и даты.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const path = (location.hash.replace(/^#/, '') || '/today').split('?')[0];
  if (path === '/today' || path === '/schedule') render();
});

// Офлайн-режим: только на настоящем сайте, не при локальной разработке.
// Когда выходит новая версия, новый service worker берёт управление — перезагружаемся один раз.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
