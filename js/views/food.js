// Кормление: сколько граммов сегодня, еженедельная проверка и как порция меняется с возрастом.
import { h, p, rich, icon, bind, pageHead, toast } from '../ui.js';
import * as store from '../store.js';
import * as D from '../dates.js';
import { DOG, FEEDING } from '../data/dog.js';
import { ration, ADULT_CHOICES, DEFAULT_ADULT, ADULT_FOOD_MONTHS, BODY, nextAdj, expectedKg, adultGuess, monthsOld, spoons } from '../data/feeding.js';

const prof = () => store.get().profile || {};
const setProf = (patch) => store.update((s) => { s.profile = { ...(s.profile || {}), ...patch }; });
const kg = (v) => v.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const age = (t) => monthsOld(DOG.birth, t);
// replaceChildren печатает null как текст — убираем пустые
const set = (el, ...kids) => el.replaceChildren(...kids.filter((k) => k != null && k !== false));
const monthDate = (m) => { const d = D.parse(DOG.birth); d.setMonth(d.getMonth() + m); return D.iso(d); };
const pct = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}%`;

export const adultKg = () => Number(prof().adultKg) || DEFAULT_ADULT;
export const feedAdj = () => Number(prof().feedAdj) || 0;
export const rationOn = (t) => ration({ months: age(t), adultKg: adultKg(), adj: feedAdj() });
export const todayRation = () => rationOn(D.today());

// Ориентир веса на день взвешивания — для выбранного взрослого веса
export function weightRef(w) {
  const exp = expectedKg(adultKg(), age(w.date));
  const r = w.kg / exp;
  return { exp: Math.round(exp * 10) / 10, verdict: r > 1.1 ? 'heavy' : r < 0.9 ? 'light' : 'ok' };
}
const VERDICT = { ok: 'по ориентиру', heavy: 'тяжелее ориентира', light: 'легче ориентира' };

const feedRow = (ico, title, amount, text) => h('div.feed-row', null,
  h('span.ico.t-butter', null, icon(ico)),
  h('div.grow', null, h('div.feed-title', null, title), h('div.small.muted', null, rich(text))),
  h('div.feed-amount', null, amount),
);

function todayCard() {
  return bind(h('div.card'), (el) => {
    const r = todayRation(), adj = feedAdj();
    const m = String(Math.round(r.months * 10) / 10).replace('.', ',');
    set(el,
      h('h3', null, 'На сегодня'),
      feedRow('food', 'Сухой корм на весь день', `${r.dry} г`, 'Утром поставьте миску на кухонные весы, обнулите и досыпьте до этого веса. Ест когда хочет, днём **не досыпаем**.'),
      feedRow('food', 'Влажный: завтрак и ужин', `2 × ${r.wetMeal} г`, `За раз ≈${spoons(r.wetMeal)} ст. ложки. Иногда вместо него — столько же творога.`),
      feedRow('star', 'Лакомства и тренировки', `до ${r.treats} г`, 'Утром отсыпьте гранулы в баночку — это все награды на день. Дали палочку с уткой — взвесьте и уберите из баночки столько же.'),
      h('p.tiny.muted', { style: { margin: '12px 0 0' } },
        `Всего ≈${r.norm} г сухого в пересчёте, ${r.kcal} ккал. Таблица Royal Canin для ${m} мес и взрослого веса ${kg(adultKg())} кг`,
        adj ? `, поправка ${pct(adj)}.` : '.'),
      r.adultFood ? h('p.small', { style: { margin: '10px 0 0' } }, rich('**Пора на Royal Canin Mini Adult.** Переходите за 7–10 дней: каждый день чуть больше нового корма и меньше старого.')) : null,
    );
  });
}

function checkCard() {
  return bind(h('div.card'), (el) => {
    const s = store.get(), pr = prof(), t = D.today();
    const w = s.weights.at(-1);
    const ref = w ? weightRef(w) : null;
    const today = pr.feedCheck === t;
    const adj = feedAdj();
    const pick = (key) => {
      // Повторное нажатие в тот же день не копит поправку, а меняет сегодняшний ответ
      const base = today ? Number(pr.feedAdjPrev) || 0 : adj;
      const next = nextAdj(base, key);
      setProf({ feedAdjPrev: base, feedAdj: next, feedCheck: t, feedBody: key });
      toast(next < base ? `Норма меньше на ${base - next}%` : next > base ? `Норма больше на ${next - base}%` : 'Норма прежняя');
    };
    set(el,
      h('h3', null, 'Раз в неделю: вес и рёбра'),
      w ? h('div.feed-weight', null,
        h('div.grow', null,
          h('div', null, h('b', null, `${kg(w.kg)} кг`), ` · ${D.fmtShort(w.date)}`),
          h('div.tiny.muted', null, `Ориентир для взрослого ${kg(adultKg())} кг — ≈${kg(ref.exp)} кг`),
        ),
        h('span.badge.' + (ref.verdict === 'ok' ? 'ok' : 'warn'), null, VERDICT[ref.verdict]),
      ) : null,
      !w || D.diff(w.date, t) >= 7 ? h('a.small.feed-link', { href: '#/health/weight' }, 'Пора взвесить ›') : null,
      p('Проведите пальцами по бокам под шерстью: на глаз у пуделя не видно. Рёбра прощупываются…', 'small'),
      h('div.feed-body', null, Object.entries(BODY).map(([k, b]) => h('button' + (today && pr.feedBody === k ? '.on' : ''), { type: 'button', onclick: () => pick(k) },
        h('b', null, b.label), h('span', null, b.hint)))),
      h('p.tiny.muted', { style: { margin: '10px 0 0' } },
        pr.feedCheck && BODY[pr.feedBody] ? `Проверка ${D.fmtShort(pr.feedCheck)}: «${BODY[pr.feedBody].label.toLowerCase()}». ` : 'Ещё не проверяли. ',
        adj ? `Норма ${pct(adj)} к таблице. ` : 'Норма — как в таблице. ',
        'Полноват — на 10% меньше, худой — на 10% больше. Не больше чем на 20%: маленьким щенкам нельзя резко урезать еду.'),
      adj ? h('button.btn.ghost.small', { type: 'button', style: { marginTop: '8px' }, onclick: () => setProf({ feedAdj: 0, feedAdjPrev: 0 }) }, 'Вернуть как в таблице') : null,
    );
  });
}

function planCard() {
  return bind(h('div.card'), (el) => {
    const t = D.today(), now = age(t);
    const rows = [['Сейчас', t]];
    for (let m = Math.floor(now) + 1; m <= ADULT_FOOD_MONTHS; m++) rows.push([`${m} мес`, monthDate(m)]);
    set(el,
      h('h3', null, 'Как будет меняться'),
      h('table.feed-plan', null,
        h('thead', null, h('tr', null, h('th', null, 'Возраст'), h('th', null, 'Сухой'), h('th', null, 'Влажный'), h('th', null, 'Лакомства'))),
        h('tbody', null, rows.map(([label, date]) => {
          const r = rationOn(date);
          return h('tr' + (date === t ? '.now' : ''), null,
            h('td', null, label, h('div.tiny.muted', null, D.fmtShort(date))),
            h('td', null, `${r.dry} г`), h('td', null, `2 × ${r.wetMeal} г`), h('td', null, `${r.treats} г`));
        })),
      ),
      p('До 4–5 месяцев он растёт быстрее всего и ест больше всего, потом норма сухого снижается. Порция на сегодня пересчитывается сама. Около 10 месяцев — переход на Mini Adult.', 'tiny muted'),
    );
  });
}

function settingsCard() {
  const sel = h('select', { onchange: () => setProf({ adultKg: Number(sel.value) }) }, ADULT_CHOICES.map((v) => h('option', { value: v }, `${kg(v)} кг`)));
  bind(sel, (el) => { el.value = String(adultKg()); });
  const hint = bind(h('p.tiny.muted', { style: { margin: '-4px 4px 12px' } }), (el) => {
    const w = store.get().weights.at(-1);
    const g = w ? Math.round(adultGuess(w.kg, age(w.date)) * 2) / 2 : null;
    el.textContent = 'Спросите заводчицу, сколько весят его родители.' + (g ? ` По весу ${kg(w.kg)} кг на ${D.fmtShort(w.date)} выходит около ${kg(g)} кг.` : '');
  });
  const food = h('input', { type: 'text', placeholder: 'Название с пакета', maxlength: 100 });
  food.value = prof().food || DOG.food;
  food.addEventListener('input', () => store.update((s) => { s.profile = { ...(s.profile || {}), food: food.value }; }, { silent: true }));
  return h('div.card', null,
    h('label.field', null, h('span', null, 'Сколько будет весить взрослым'), sel),
    hint,
    h('label.field', { style: { margin: 0 } }, h('span', null, 'Сухой корм'), food),
  );
}

export function foodView() {
  const root = h('div');
  root.append(
    pageHead('Кормление', { back: '#/health', sub: 'Граммы по таблице Royal Canin, влажный корм и лакомства — в счёт нормы' }),
    todayCard(),
    checkCard(),
    planCard(),
    settingsCard(),
    h('details.acc', null,
      h('summary', null, icon('memo'), 'Правила кормления'),
      h('div.inner', null, h('ul.dots.small', null, FEEDING.points.map((t) => h('li', null, rich(t))))),
    ),
    h('div.card.warn', null, h('h3', null, 'Важно для маленьких щенков'), p(FEEDING.warning, 'small')),
  );
  FEEDING.notes.forEach((n) => root.append(h('p.note', null, rich(n))));
  return root;
}
