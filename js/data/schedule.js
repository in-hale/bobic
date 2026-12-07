// Режим дня: строится от вашего подъёма и отбоя и возраста Бобица.
// Это ориентир, а не расписание по минутам: главное — ритм «проснулся → туалет → игра/еда → туалет → сон».

export const DEFAULT_SCHEDULE = { wake: '10:30', bed: '02:00' };

export const toMin = (s) => {
  const [h, m] = String(s).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const fmtTime = (min) => {
  const m = ((Math.round(min / 5) * 5) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

// Сколько щенок бодрствует и спит за один цикл — по возрасту.
export function rhythm(weeks) {
  if (weeks < 12) return { awake: 50, nap: 110, night: '1–2 раза за ночь' };
  if (weeks < 16) return { awake: 60, nap: 100, night: 'обычно 1 раз за ночь' };
  if (weeks < 20) return { awake: 75, nap: 90, night: '0–1 раз за ночь' };
  if (weeks < 26) return { awake: 90, nap: 90, night: 'обычно уже не нужно' };
  return { awake: 120, nap: 80, night: 'не нужно' };
}

/**
 * @param {object} o
 * @param {number} o.weeks   возраст в неделях
 * @param {string} o.wake    'HH:MM'
 * @param {string} o.bed     'HH:MM' (может быть после полуночи)
 * @param {boolean} o.outside  туалет уже на улице (ветеринар разрешил прогулки)
 * @param {boolean} o.fireworks  ещё идёт подготовка к фейерверкам
 * @param {{dry:number, wetMeal:number}} [o.food]  порции на сегодня из «Кормления»
 * @returns {{ items: {t:number,type:string,title:string,text?:string}[], wake:number, bed:number, rhythm:object }}
 */
export function buildSchedule({ weeks, wake, bed, outside = false, fireworks = false, food = null }) {
  const r = rhythm(weeks);
  const W = toMin(wake);
  let B = toMin(bed);
  if (B <= W) B += 1440;
  const day = B - W;
  const potty = outside ? 'Вынести на улицу' : 'На пелёнку';
  const pottyShort = outside ? 'улица' : 'пелёнка';

  // Сколько полных циклов «бодрствование + сон» помещается до последнего вечернего бодрствования.
  const C = r.awake + r.nap;
  const n = Math.max(1, Math.round((day - r.awake) / C));
  const k = (day - r.awake) / n / C;         // растягиваем/сжимаем циклы под ваш день
  const A = r.awake * k, N = r.nap * k;

  const items = [];
  const add = (t, type, title, text) => items.push({ t, type, title, text });
  const firework = fireworks ? ' Фоном — тихая запись салюта.' : '';

  // Где второй влажный корм, занятия и уход
  const target = (frac) => {
    let best = 0, diff = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(W + i * (A + N) - (W + day * frac));
      if (d < diff) { diff = d; best = i; }
    }
    return best;
  };
  const meal2 = Math.max(1, target(0.55));
  const groom = target(0.72) === meal2 ? Math.min(n - 1, meal2 + 1) : target(0.72);

  for (let i = 0; i <= n; i++) {
    const s = W + i * (A + N);
    const last = i === n;
    if (i === 0) add(s, 'potty', `Подъём → ${potty.toLowerCase()}`, 'Сразу, пока не успел сделать лужу. Похвала и лакомство в ту же секунду.');
    else add(s, 'potty', `Проснулся → ${pottyShort}`, 'Сразу после сна, хвалите.');

    let c = s + 5;
    if (i === 0) {
      add(c, 'food', 'Завтрак: влажный корм в манеже', (food ? `${food.wetMeal} г влажного. Сухой — досыпать в миску до ${food.dry} г на весь день.` : 'Сухой корм — на весь день в миске.') + firework);
      c += 15;
      add(c, 'potty', `${pottyShort[0].toUpperCase() + pottyShort.slice(1)} после еды`);
      c += 5;
    } else if (i === meal2) {
      add(c, 'food', 'Ужин: влажный корм в манеже', (food ? `${food.wetMeal} г, второй и последний раз за день.` : 'Второй и последний раз за день.') + firework);
      c += 15;
      add(c, 'potty', `${pottyShort[0].toUpperCase() + pottyShort.slice(1)} после еды`);
      c += 5;
    }

    if (last) {
      // Вечер перед сном
      if (B - 40 - c > 15) add(c, 'play', 'Игра и общение', 'Короткая игра, потом всё спокойнее.');
      add(B - 40, 'calm', 'Спокойное время', 'Грызалка или нюхательный коврик. Никаких активных игр и беготни.');
      add(B - 10, 'potty', `Последний раз: ${pottyShort}`, 'Даже если «не хочет» — подождите пару минут.');
      add(B, 'night', 'Отбой: переноска у кровати', `Ночью ${r.night}: молча на пелёнку и обратно, без света и игр. Проснулся раньше вас — так же.`);
      break;
    }

    if (i === groom) add(c, 'groom', 'Уход: глаза и шерсть', 'Глаза — частой расчёской, 1–2 минуты пуходёрки, потрогать лапы и уши. С лакомством.'), c += 10;
    if (i % 2 === 1) add(c, 'train', 'Занятие на 3–5 минут', 'Имя, касания, «Сидеть», манеж с закрытой дверцей. Закончить, пока ему интересно.');
    else if (!outside && weeks < 16) add(c, 'social', 'Игра и знакомства', 'Новые звуки, вещи и люди. Можно вынести на руках к подъезду или окну.');
    else add(c, 'play', outside ? 'Прогулка и игра' : 'Игра', outside ? 'Нюхать, знакомиться с городом, коротко.' : 'Игрушки, перетягивание мягко, поиск корма.');

    const end = s + A;
    add(end - 5, 'potty', `${pottyShort[0].toUpperCase() + pottyShort.slice(1)} перед сном`);
    const hours = Math.round((N / 60) * 2) / 2;
    add(end, 'sleep', 'Сон в манеже', `Около ${String(hours).replace('.', ',')} ч. Дверца закрыта, вы рядом — работайте спокойно.`);
  }

  items.sort((a, b) => a.t - b.t);
  return { items, wake: W, bed: B, rhythm: r, awake: A, nap: N };
}

// Какой пункт идёт сейчас: индекс последнего начавшегося, или -1 ночью.
export function currentIndex(items, wake, bed, now = new Date()) {
  let m = now.getHours() * 60 + now.getMinutes();
  if (m < wake && m + 1440 <= bed + 0) m += 1440;
  if (m < wake || m >= bed + 0) return -1;
  let idx = 0;
  items.forEach((it, i) => { if (it.t <= m) idx = i; });
  return idx;
}
