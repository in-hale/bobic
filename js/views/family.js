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
            h('li', null, rich('На **этом** телефоне нажмите «Создать семью» — все отметки отсюда станут общими.')),
            h('li', null, rich('Отправьте ссылку-приглашение второму человеку (в мессенджере).')),
            h('li', null, rich('Он открывает ссылку **в Safari** и подтверждает. Его отметки объединятся с вашими.')),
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
        p('Если семья уже создана на другом телефоне — просто откройте здесь ссылку-приглашение.', 'note'),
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
        p('Отправьте эту ссылку. Её нужно открыть в **Safari** на втором телефоне, а потом поставить приложение на экран «Домой».', 'small'),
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
  root.append(p('Совет: после подключения поставьте приложение на экран «Домой» (Safari → «Поделиться» → «На экран „Домой“»).', 'note'));
  return root;
}
