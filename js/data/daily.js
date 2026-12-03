// Ежедневные занятия по возрасту: короткие подходы, которые повторяются каждый день и обнуляются утром.
// Разовые дела этапа — в plan.js, здесь — то, что нужно делать каждый день, пока идёт окно возраста [fromWeek, toWeek).
// count — сколько подходов в день; skill — навык, из которого берётся текущий шаг;
// social — сколько знакомств подобрать: [до 12 недель, с 12 недель]; fromDay — с какого дня дома.
export const DAILY = [
  {
    id: 'name', title: 'Имя', text: '3 подхода по 1–2 минуты: имя один раз — посмотрел — «Да!» и кусочек',
    count: 3, skill: 'name', fromWeek: 10, toWeek: 12,
  },
  {
    id: 'pen', title: 'Манеж с закрытой дверцей', text: 'Когда жуёт игрушку или засыпает. Начните с минуты, вы рядом',
    count: 3, skill: 'safe-space', fromWeek: 10, toWeek: 14,
  },
  {
    id: 'care', title: 'Руки и уход', text: 'Лапы, уши, пасть, уголки глаз частой расчёской, минута пуходёрки — с лакомством',
    count: 1, skill: 'handling', fromWeek: 10, toWeek: 53,
  },
  {
    id: 'sounds', title: 'Звуки салюта во время еды', text: 'Запись фейерверков еле слышно, пока он ест. Громкость — по чуть-чуть',
    count: 1, skill: 'sounds', fromWeek: 10, toWeek: 16, fromDay: 4,
  },
  {
    id: 'social', title: 'Новые знакомства', text: 'Спокойно, с лакомством, на руках. Испугался — отойдите подальше',
    social: [2, 3], fromWeek: 10, toWeek: 16,
  },
  {
    id: 'sit', title: '«Сидеть»', text: '3 подхода по 5 повторов, перед едой и игрой',
    count: 3, skill: 'sit', fromWeek: 12, toWeek: 16,
  },
  {
    id: 'alone', title: 'Один дома', text: 'После игры и туалета, в манеже с грызалкой. Уходите и возвращайтесь буднично',
    count: 1, skill: 'alone', fromWeek: 12, toWeek: 39,
  },
  {
    id: 'come', title: '«Ко мне»', text: '3 подхода: зовите из другой комнаты, прибежал — праздник',
    count: 3, skill: 'come', fromWeek: 13, toWeek: 26,
  },
  {
    id: 'leave', title: '«Оставь»', text: '2 подхода с лакомством на полу',
    count: 2, skill: 'fe-leave', fromWeek: 14, toWeek: 20,
  },
  {
    id: 'walks', title: 'Прогулки', text: '3–4 раза по 10–15 минут. Туалет — сразу после выхода, потом гулять',
    count: 3, skill: 'potty-outside', fromWeek: 16, toWeek: 26,
  },
  {
    id: 'leash', title: 'Поводок без натяжения', text: '2 подхода по 3–5 минут, лучше в начале прогулки',
    count: 2, skill: 'harness-leash', fromWeek: 16, toWeek: 26,
  },
  {
    id: 'down', title: '«Лежать»', text: '2 подхода по 5 повторов',
    count: 2, skill: 'down', fromWeek: 18, toWeek: 22,
  },
  {
    id: 'wait', title: '«Ждать»', text: 'У двери, лифта и миски',
    count: 2, skill: 'wait', fromWeek: 20, toWeek: 26,
  },
  {
    id: 'teeth', title: 'Зубы', text: 'Щётка или палец с собачьей пастой — минута, потом похвала',
    count: 1, fromWeek: 20, toWeek: 53,
  },
];
