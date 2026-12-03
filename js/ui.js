// Мини-хелперы для построения DOM без фреймворка.
import * as store from './store.js';

export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = name === 'svg' || name === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name || 'div');
  if (classes.length) el.setAttribute('class', classes.join(' '));
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.setAttribute('class', [el.getAttribute('class'), v].filter(Boolean).join(' '));
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v; // только для своих статичных SVG
      else if (k in el && !(el instanceof SVGElement) && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Текст с поддержкой **жирного** — безопасно, без innerHTML.
export function rich(text) {
  const frag = document.createDocumentFragment();
  String(text ?? '').split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
    if (!part) return;
    if (part.startsWith('**') && part.endsWith('**')) frag.append(h('strong', null, part.slice(2, -2)));
    else frag.append(part);
  });
  return frag;
}

export const p = (text, cls) => h('p' + (cls ? '.' + cls : ''), null, rich(text));

// ---------- Привязки: элементы, которые пересчитываются при изменении данных ----------
let bindings = [];
export function bind(el, fn) {
  bindings.push([el, fn]);
  fn(el);
  return el;
}
export function refreshBindings() {
  bindings = bindings.filter(([el]) => el.isConnected);
  for (const [el, fn] of bindings) fn(el);
}
store.onChange(refreshBindings);

// ---------- Иконки ----------
const ICONS = {
  paw: '<path d="M12 13.2c-2.6 0-5.2 2.5-5.2 4.7 0 1.6 1.3 2.4 2.7 2.4 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.4 0 2.7-.8 2.7-2.4 0-2.2-2.6-4.7-5.2-4.7z"/><ellipse cx="6" cy="10.3" rx="1.9" ry="2.4"/><ellipse cx="9.4" cy="6.4" rx="1.9" ry="2.5"/><ellipse cx="14.6" cy="6.4" rx="1.9" ry="2.5"/><ellipse cx="18" cy="10.3" rx="1.9" ry="2.4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  camera: '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3V19H4z"/><circle cx="12" cy="13.4" r="3.3" fill="var(--surface)"/>',
  sos: '<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.2"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  memo: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M9.5 12h6M9.5 15.5h6"/>',
  cart: '<path d="M3.5 4.5h2.2l2 10.5h10l2-7.5H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3.4 2.8-5 5.5-5s4.9 1.6 5.5 5"/><circle cx="17" cy="9.5" r="2.5"/><path d="M15.8 14.6c2.3.1 4 1.5 4.6 4.4"/>',
  food: '<path d="M4 11.5h16a8 8 0 0 1-16 0z"/><path d="M9 8.5c0-2 1.5-2 1.5-4M13.5 8.5c0-2 1.5-2 1.5-4"/>',
  scale: '<rect x="4" y="4.5" width="16" height="15" rx="3"/><path d="M8.5 9.5a5 5 0 0 1 7 0l-2.3 2.6"/>',
  syringe: '<path d="m14.5 4.5 5 5M17 7l-9.5 9.5-3 .5.5-3L14.5 4.5M11 9l4 4M4.5 19.5l2-2"/>',
  pill: '<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="m9.3 8.2 5.4 7.6"/>',
  scissors: '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.6 8.4 19.5 17M8.6 15.6 19.5 7"/>',
  star: '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
  home: '<path d="M4 11 12 4.5l8 6.5v9H4z"/><path d="M10 20v-5h4v5"/>',
  leaf: '<path d="M5 19c0-8 5-13.5 14-14 0 9-5.5 14-14 14z"/><path d="M5 19 13 11"/>',
  flag: '<path d="M5.5 20.5v-16M5.5 5h11l-2 3.5 2 3.5h-11"/>',
  book: '<path d="M5 4.5h9.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h9.5"/>',
  lang: '<path d="M4 5.5h9M8.5 3.5v2M6 5.5c.5 3 2.6 5.6 5.5 7M11 5.5c-.6 3.4-3 6.4-6.5 8"/><path d="m12 20 3.5-8.5L19 20M13.2 17.2h4.6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6"/>',
  snow: '<path d="M12 3.5v17M4.6 7.8l14.8 8.4M4.6 16.2l14.8-8.4M9.5 4.8 12 7.3l2.5-2.5M9.5 19.2 12 16.7l2.5 2.5"/>',
  spark: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.8 2.8M15.2 15.2 18 18M6 18l2.8-2.8M15.2 8.8 18 6"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7"/>',
  expand: '<path d="M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5"/>',
  sound: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
};
// Нарисованный коричневый пудель (аватар по умолчанию).
const POODLE = '<g fill="#6e4329"><circle cx="27" cy="56" r="13"/><circle cx="24" cy="70" r="13"/><circle cx="27" cy="84" r="11.5"/><circle cx="33" cy="95" r="8"/><circle cx="93" cy="56" r="13"/><circle cx="96" cy="70" r="13"/><circle cx="93" cy="84" r="11.5"/><circle cx="87" cy="95" r="8"/></g><g fill="#86553a"><circle cx="60" cy="27" r="15"/><circle cx="45" cy="33" r="13"/><circle cx="75" cy="33" r="13"/><circle cx="51" cy="20" r="10"/><circle cx="69" cy="20" r="10"/><circle cx="38" cy="45" r="11"/><circle cx="82" cy="45" r="11"/></g><ellipse cx="60" cy="66" rx="25" ry="27" fill="#9a6544"/><ellipse cx="60" cy="81" rx="15.5" ry="12" fill="#b98159"/><ellipse cx="44" cy="77" rx="5" ry="3.2" fill="#e88f7a" opacity=".45"/><ellipse cx="76" cy="77" rx="5" ry="3.2" fill="#e88f7a" opacity=".45"/><ellipse cx="49.5" cy="63" rx="4" ry="4.6" fill="#24140c"/><ellipse cx="70.5" cy="63" rx="4" ry="4.6" fill="#24140c"/><circle cx="51" cy="61.3" r="1.4" fill="#fff"/><circle cx="72" cy="61.3" r="1.4" fill="#fff"/><path d="M54.5 74.5c0-2.4 2.5-3.6 5.5-3.6s5.5 1.2 5.5 3.6c0 2.2-2.6 4-5.5 4s-5.5-1.8-5.5-4z" fill="#24140c"/><path d="M60 78.5v3.2M60 81.7c-1.6 2.2-4.6 2.4-6.4.8M60 81.7c1.6 2.2 4.6 2.4 6.4.8" fill="none" stroke="#24140c" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="60" cy="88.5" rx="3" ry="2.4" fill="#e7787f"/>';
export function poodle() {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '-6 -4 132 132');
  el.setAttribute('class', 'poodle');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = POODLE;
  return el;
}

export function icon(name, cls) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('aria-hidden', 'true');
  if (cls) el.setAttribute('class', cls);
  el.innerHTML = ICONS[name] || '';
  return el;
}

// ---------- Общие компоненты ----------
export function sosPill() {
  return h('a.sos-pill', { href: '#/emergency', 'aria-label': 'Срочно к врачу' }, icon('sos'), 'SOS');
}

export function pageHead(title, { sub, back, sos = false } = {}) {
  return h('header.page-head', null,
    back || sos ? h('div.head-row', null,
      back ? h('button.back', { type: 'button', onclick: () => goBack(back) }, icon('back'), 'Назад') : h('span'),
      sos ? sosPill() : null,
    ) : null,
    h('h1', null, title),
    sub ? h('p.sub', null, rich(sub)) : null,
  );
}

// Строка меню: { href, title, desc, ico, tint ('sage' | 'rose' …), right }
export function menu(items) {
  return h('div.list.menu', null, items.filter(Boolean).map((it) => h('a', { href: it.href },
    h('span.ico.t-' + (it.tint || 'apricot'), null, icon(it.ico || 'paw')),
    h('div.grow', null, h('div.title', null, it.title), it.desc ? h('div.desc', null, rich(it.desc)) : null),
    it.right ?? null,
    h('span.chev', null, '›'),
  )));
}

let prevHash = null;
let curHash = location.hash;
window.addEventListener('hashchange', () => { prevHash = curHash; curHash = location.hash; });
// «Назад»: туда, откуда пришли (как в обычном приложении); если открыли страницу напрямую — в родительский раздел.
export function goBack(parent) {
  if (prevHash) history.back();
  else location.hash = parent;
}

// Заголовок раздела; link = ['Все', '#/health'] — ссылка справа.
export function section(title, link) {
  return h('h2.section', null, h('span', null, title), link ? h('a', { href: link[1] }, link[0] + ' ›') : null);
}

export function progress(done, total) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return h('div.progress' + (pct >= 100 ? '.full' : pct === 0 ? '.zero' : ''), { role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } }));
}

// Чек-пункт с сохранением в store. opts: { details, links: [[text, href]], onToggle }
export function checkItem(id, text, opts = {}) {
  const li = h('li.check');
  const box = h('button.box', { type: 'button', 'aria-label': 'Отметить: ' + text.replace(/\*\*/g, '') }, icon('check'));
  box.addEventListener('click', () => {
    const on = !store.isDone(id);
    store.setDone(id, on);
    if (on) {
      li.classList.remove('pop'); void li.offsetWidth; li.classList.add('pop');
      if (navigator.vibrate) navigator.vibrate(12);
    }
    opts.onToggle?.(on);
  });
  li.append(box, h('div.body', null,
    h('div.text', null, rich(text)),
    opts.details ? h('div.details', null, rich(opts.details)) : null,
    opts.links?.length ? h('div.links', null, opts.links.map(([t, href]) => h('a', { href }, t))) : null,
  ));
  return bind(li, (el) => {
    const on = store.isDone(id);
    el.classList.toggle('done', on);
    box.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

// Прогресс по списку id, обновляется сам.
export function liveProgress(ids, { label = true } = {}) {
  const wrap = h('div');
  return bind(wrap, (el) => {
    const done = ids.filter(store.isDone).length;
    el.replaceChildren(
      progress(done, ids.length),
      label ? h('div.tiny.muted', null, `Сделано ${done} из ${ids.length}`) : null,
    );
  });
}

export function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = h('div.toast', { role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2500);
}

// icoClass: 'red' | 'green' | 'yellow' или оттенок 't-lilac', 't-sky', 't-sage', 't-rose', 't-butter', 't-apricot'
export function listLink(href, { title, desc, ico, icoClass, right } = {}) {
  return h('a', { href },
    ico ? h('span.ico' + (icoClass ? '.' + icoClass : ''), null, typeof ico === 'string' ? icon(ico) : ico) : null,
    h('div.grow', null, h('div.title', null, rich(title)), desc ? h('div.desc', null, rich(desc)) : null),
    right ?? null,
    h('span.chev', null, '›'),
  );
}

// Активен ли сезонный блок (from/to в формате MM-DD, диапазон может переходить через Новый год)
export function seasonActive(item, dateStr) {
  const md = dateStr.slice(5);
  return item.from <= item.to ? md >= item.from && md <= item.to : md >= item.from || md <= item.to;
}
