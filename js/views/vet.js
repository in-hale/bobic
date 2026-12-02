import { h, p, rich, icon, pageHead, section, bind, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { VET_QUESTIONS } from '../data/health.js';
import { upcoming } from './health.js';

export function vetList() {
  return store.get().vetq || VET_QUESTIONS.map((text, i) => ({ id: 'd' + i, text, answer: '', done: false }));
}

function mutate(fn, opts) {
  store.update((s) => {
    s.vetq = (s.vetq || VET_QUESTIONS.map((text, i) => ({ id: 'd' + i, text, answer: '', done: false }))).map((q) => ({ ...q }));
    fn(s.vetq);
  }, opts);
}

export const openVetCount = () => vetList().filter((q) => !q.done).length;

function qCard(q) {
  const answer = h('textarea', { placeholder: 'Что ответил врач…', rows: 2, value: q.answer || '' });
  answer.value = q.answer || '';
  answer.addEventListener('input', () => mutate((list) => { const it = list.find((x) => x.id === q.id); if (it) it.answer = answer.value; }, { silent: true }));
  return h('div.card', null,
    h('div.check' + (q.done ? '.done' : ''), { style: { padding: 0, border: 0 } },
      h('button.box', {
        type: 'button', 'aria-label': q.done ? 'Вернуть в список' : 'Отметить: спросили',
        onclick: () => mutate((list) => { const it = list.find((x) => x.id === q.id); if (it) it.done = !it.done; }),
      }, icon('check')),
      h('div.body', null,
        h('div.text', null, rich(q.text)),
        h('label.field', { style: { margin: '10px 0 0' } }, answer),
      ),
      h('button.btn.ghost.small', {
        type: 'button', 'aria-label': 'Удалить вопрос', style: { marginTop: '-6px' },
        onclick: () => { if (confirm('Удалить вопрос?')) mutate((list) => { const i = list.findIndex((x) => x.id === q.id); if (i >= 0) list.splice(i, 1); }); },
      }, icon('trash')),
    ),
  );
}

export function vetView() {
  const root = h('div');
  root.append(pageHead('Вопросы к ветеринару', { back: '#/health', sub: 'Записывайте вопросы и наблюдения до визита, а на приёме — ответы врача' }));

  const visit = upcoming().find((e) => ['vet', 'deworm', 'vaccine'].includes(e.type));
  if (visit) {
    root.append(h('div.card.accent', null,
      h('div.eyebrow', null, 'Ближайший визит'),
      h('h3', null, visit.title),
      p(`${D.fmt(visit.date)} — ${D.relative(visit.date)}. Возьмите ветпаспорт и этот список.`, 'small'),
    ));
  }

  const input = h('textarea', { placeholder: 'Например: часто чешет ухо', rows: 2, maxlength: 300 });
  root.append(h('form.card', {
    onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      mutate((list) => list.unshift({ id: 'q' + Date.now(), text, answer: '', done: false }));
      input.value = '';
      toast('Вопрос добавлен');
    },
  },
    h('label.field', null, h('span', null, 'Новый вопрос или наблюдение'), input),
    h('button.btn.block', { type: 'submit' }, icon('plus'), 'Добавить'),
  ));

  const out = h('div');
  bind(out, (el) => {
    const list = vetList();
    const open = list.filter((q) => !q.done), done = list.filter((q) => q.done);
    el.replaceChildren(
      section(`Спросить (${open.length})`),
      ...(open.length ? open.map(qCard) : [h('div.card.empty', null, 'Все вопросы заданы.')]),
      done.length ? section(`Уже спросили (${done.length})`) : '',
      ...done.map(qCard),
    );
  });
  root.append(out);
  root.append(p('Совет: показывайте врачу фото и видео — как он кашлял, хромал, как выглядел стул. Это помогает больше, чем описание.', 'note'));
  return root;
}
