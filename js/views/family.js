import { h, p, rich, icon, pageHead, section, bind, toast } from '../ui.js';
import * as D from '../dates.js';
import * as sync from '../sync.js';

function statusLine(st) {
  if (!st.family) return h('span', null, h('span.sync-dot.wait'), 'Синхронизация выключена');
  if (st.error) return h('span', null, h('span.sync-dot.err'), `Не получилось: ${st.error}. Попробую ещё раз сам.`);
  if (st.pending) return h('span', null, h('span.sync-dot.wait'), 'Отправляю изменения…');
  if (!st.last) return h('span', null, h('span.sync-dot.wait'), 'Подключаюсь…');
  const sec = Math.round((Date.now() - st.last) / 1000);
  const ago = sec < 60 ? 'только что' : sec < 3600 ? `${Math.round(sec / 60)} мин назад` : new Date(st.last).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return h('span', null, h('span.sync-dot'), `Синхронизировано ${ago}`);
}

async function share(link) {
  if (navigator.share) {
    try { await navigator.share({ title: 'Бобиц — подключить телефон', text: 'Открой эту ссылку на своём телефоне, чтобы видеть все отметки про Бобица:', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована'); } catch { prompt('Скопируйте ссылку:', link); }
}

// Подключение изнутри приложения: на iPhone приложение с экрана «Домой» не видит то, что открывали в Safari.
function joinForm(onDone) {
  const input = h('input', { type: 'text', placeholder: 'Вставьте ссылку-приглашение', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const btn = h('button.btn.block', { type: 'submit' }, 'Подключиться');
  return h('form.card', {
    onsubmit: async (e) => {
      e.preventDefault();
      const m = input.value.trim().match(/(?:join\/)?([A-Za-z0-9]{20,64})\s*$/);
      if (!m) { alert('Не похоже на ссылку-приглашение. Скопируйте её целиком из сообщения.'); return; }
      btn.disabled = true; btn.textContent = 'Подключаю…';
      try {
        await sync.joinFamily(m[1]);
        toast('Готово! Телефон в семье');
        onDone();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Подключиться';
        alert('Не получилось подключиться: ' + err.message);
      }
    },
  },
    p('Скопируйте ссылку из сообщения и вставьте сюда. Так подключается приложение, которое стоит на экране «Домой».', 'small muted'),
    h('label.field', null, input),
    btn,
  );
}

export function familyView() {
  const root = h('div');
  root.append(pageHead('Семья и синхронизация', { back: '#/ref', sub: 'Общие отметки, вес, уход и вопросы к врачу на всех ваших телефонах' }));
  const body = h('div');
  const render = () => {
    const st = sync.status();
    if (!st.family) {
      body.replaceChildren(
        h('div.card', null,
          h('h3', null, 'Как это работает'),
          h('ol.steps.small', null,
            h('li', null, rich('Сначала поставьте приложение на экран «Домой» на обоих телефонах и дальше открывайте его оттуда.')),
            h('li', null, rich('На **одном** телефоне нажмите «Создать семью» — все отметки отсюда станут общими.')),
            h('li', null, rich('Отправьте ссылку-приглашение второму человеку в мессенджере.')),
            h('li', null, rich('Он копирует ссылку, открывает приложение с экрана «Домой» → «Справочник» → «Семья и синхронизация» и вставляет её внизу.')),
          ),
          p('Данные хранятся на вашем сервере Cloudflare. Кто знает ссылку — тот видит данные, поэтому не публикуйте её.', 'small muted'),
        ),
        h('button.btn.block', {
          type: 'button',
          onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await sync.createFamily(); toast('Семья создана'); } catch (err) { alert('Не получилось: ' + err.message); }
            render();
          },
        }, icon('users'), 'Создать семью'),
        section('Семья уже есть на другом телефоне?'),
        joinForm(render),
      );
      return;
    }
    const line = h('div.small');
    bind(line, (el) => el.replaceChildren(statusLine(sync.status())));
    const off = sync.onStatus(() => { if (!line.isConnected) { off(); return; } line.replaceChildren(statusLine(sync.status())); });
    body.replaceChildren(
      h('div.card.sage', null, h('div.eyebrow', null, 'Синхронизация включена'), line),
      section('Пригласить второй телефон'),
      h('div.card', null,
        p('Отправьте ссылку в мессенджере. На втором телефоне: скопировать ссылку → открыть Бобица с экрана «Домой» → «Справочник» → «Семья и синхронизация» → вставить. Если приложение ещё не установлено, можно просто открыть ссылку в Safari.', 'small'),
        h('button.btn.block', { type: 'button', onclick: () => share(sync.inviteLink()) }, icon('users'), 'Отправить приглашение'),
        h('details', { style: { marginTop: '10px' } },
          h('summary.small.muted', { style: { cursor: 'pointer' } }, 'Показать ссылку'),
          h('p.tiny', { style: { wordBreak: 'break-all', marginTop: '6px', userSelect: 'all' } }, sync.inviteLink()),
        ),
      ),
      h('div.list', { style: { marginTop: '16px' } },
        h('button', { type: 'button', onclick: async () => { await sync.syncNow(); toast(sync.status().error ? 'Не получилось' : 'Готово'); } },
          h('span.ico.t-sky', null, icon('star')), h('div.grow', null, h('div.title', null, 'Синхронизировать сейчас')), h('span.chev', null, '›')),
        h('button', {
          type: 'button',
          onclick: () => {
            if (!confirm('Отключить этот телефон от семьи? Отметки останутся здесь, но перестанут обновляться.')) return;
            sync.leaveFamily(); render(); toast('Телефон отключён');
          },
        }, h('span.ico.t-rose', null, icon('trash')), h('div.grow', null, h('div.title', null, 'Отключить этот телефон')), h('span.chev', null, '›')),
      ),
    );
  };
  render();
  root.append(body);
  return root;
}

export function joinView(code) {
  const root = h('div');
  root.append(pageHead('Подключить телефон', { back: '#/today' }));
  const st = sync.status();
  if (st.family === code) {
    root.append(h('div.card.sage', null, h('h3', null, 'Этот телефон уже в семье'), p('Отметки синхронизируются автоматически.', 'small')));
    root.append(h('a.btn.block', { href: '#/today' }, 'На главную'));
    return root;
  }
  root.append(h('div.card', null,
    h('h3', null, 'Подключиться к семье Бобица?'),
    p('Этот телефон будет видеть и менять те же отметки, вес, уход и вопросы к врачу, что и остальные. Если здесь уже что-то отмечено — это объединится.', 'small'),
    st.family ? p('Сейчас телефон подключён к другой семье — он переключится на новую.', 'small muted') : null,
  ));
  const btn = h('button.btn.block', {
    type: 'button',
    onclick: async () => {
      btn.disabled = true; btn.textContent = 'Подключаю…';
      try {
        await sync.joinFamily(code);
        toast('Готово! Телефон в семье');
        location.hash = '#/today';
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Подключить';
        alert('Не получилось подключиться: ' + e.message + '. Проверьте интернет и попробуйте ещё раз.');
      }
    },
  }, 'Подключить');
  root.append(btn);
  root.append(p('Важно для iPhone: приложение на экране «Домой» хранит данные отдельно от Safari. Если пользуетесь им оттуда — откройте его и вставьте эту же ссылку в «Справочник» → «Семья и синхронизация».', 'note'));
  return root;
}
