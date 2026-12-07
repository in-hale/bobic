// Программа кормления: сколько граммов в день — по возрасту и будущему весу Бобица.
// Основа — таблица Royal Canin Mini Puppy «только сухой корм» (royalcanin.com, г в день).
// Влажный корм и лакомства идут в счёт той же нормы: пересчитываем их в граммы сухого по калориям.

export const KCAL = {
  dry: 4.072, // Royal Canin Mini Puppy: 4072 ккал/кг
  wet: 1.02,  // Dolina Noteci Premium Junior: 102 ккал на 100 г
};

const MONTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
// Вес взрослой собаки, кг → граммы сухого корма в день в 2…10 месяцев
const TABLE = [
  [2, [49, 54, 56, 55, 48, 40, 40, 39, 39]],
  [2.5, [56, 63, 65, 65, 57, 48, 47, 47, 46]],
  [3, [64, 72, 75, 75, 68, 61, 54, 54, 53]],
  [3.5, [71, 80, 84, 84, 76, 68, 60, 60, 59]],
  [4, [78, 88, 92, 93, 84, 76, 67, 66, 66]],
  [5, [93, 105, 110, 110, 100, 90, 79, 79, 78]],
  [6, [103, 119, 125, 126, 125, 113, 101, 90, 89]],
  [7, [113, 133, 141, 142, 141, 127, 114, 102, 100]],
  [8, [124, 146, 155, 157, 156, 141, 126, 112, 111]],
];

export const ADULT_CHOICES = [3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8];
export const DEFAULT_ADULT = 5;
export const TREATS_SHARE = 0.1;  // лакомства и тренировки — до 10% нормы
export const ADULT_FOOD_MONTHS = 10; // дальше — Royal Canin Mini Adult

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs.at(-1)) return ys.at(-1);
  let i = 0;
  while (x > xs[i + 1]) i++;
  return ys[i] + ((ys[i + 1] - ys[i]) * (x - xs[i])) / (xs[i + 1] - xs[i]);
}

// Возраст в месяцах по календарю, с дробной частью: 18.09 → 18.12 ровно 3
export function monthsOld(birth, date) {
  const P = (x) => { const [y, m, d] = x.split('-').map(Number); return new Date(y, m - 1, d); };
  const b = P(birth), t = P(date);
  let m = (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth();
  if (t.getDate() < b.getDate()) m--;
  const from = new Date(b.getFullYear(), b.getMonth() + m, b.getDate());
  const to = new Date(b.getFullYear(), b.getMonth() + m + 1, b.getDate());
  return m + (t - from) / (to - from);
}

// Граммы сухого в день по таблице: возраст — дробные месяцы, взрослый вес — между строками
export function tableGrams(adultKg, months) {
  const byAge = TABLE.map(([, g]) => interp(MONTHS, g, months));
  return interp(TABLE.map(([w]) => w), byAge, adultKg);
}

// Порция влажного на один раз: начинаем с совета заводчицы (~1,5 ст. ложки) и понемногу увеличиваем
export const wetMeal = (months) => (months < 4 ? 25 : months < 6 ? 30 : 35);
// Столовая ложка паштета — около 16 г
export const spoons = (g) => String(Math.round((g / 16) * 2) / 2).replace('.', ',');

/**
 * Дневная порция.
 * @param {object} o
 * @param {number} o.months   возраст в месяцах (monthsOld)
 * @param {number} o.adultKg  каким будет взрослым
 * @param {number} o.adj      поправка по упитанности, % (−20…+20)
 */
export function ration({ months, adultKg = DEFAULT_ADULT, adj = 0 }) {
  const norm = tableGrams(adultKg, months) * (1 + adj / 100);
  const meal = wetMeal(months);
  const wet = meal * 2;
  const treats = Math.round(norm * TREATS_SHARE);
  const dry = Math.max(0, Math.round((norm - (wet * KCAL.wet) / KCAL.dry - treats) / 5) * 5);
  return {
    months, dry, treats, wet, wetMeal: meal,
    norm: Math.round(norm),
    kcal: Math.round(norm * KCAL.dry),
    adultFood: months >= ADULT_FOOD_MONTHS,
  };
}

// Какую долю взрослого веса щенок весит в этом возрасте. 2–4 месяца — из той же модели роста (NRC),
// по которой посчитана таблица Royal Canin; дальше — обычная кривая мелких пород. Это ориентир, не норма.
const SHARE_M = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
const SHARE = [0.30, 0.40, 0.50, 0.62, 0.74, 0.84, 0.91, 0.96, 0.99, 1];
export const expectedKg = (adultKg, months) => adultKg * interp(SHARE_M, SHARE, months);
export const adultGuess = (kg, months) => kg / interp(SHARE_M, SHARE, months);

// Еженедельная проверка рёбер → поправка нормы на 10%, не больше ±20%
export const BODY = {
  heavy: { label: 'С трудом', hint: 'рёбра надо искать, талии сверху не видно', step: -10 },
  ok: { label: 'Легко, но не видны', hint: 'как косточки на тыльной стороне ладони', step: 0 },
  thin: { label: 'Видны, торчат', hint: 'как костяшки сжатого кулака', step: 10 },
};
export const nextAdj = (adj, body) => Math.max(-20, Math.min(20, (adj || 0) + BODY[body].step));
