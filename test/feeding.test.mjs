import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableGrams, ration, expectedKg, adultGuess, nextAdj, monthsOld, spoons } from '../js/data/feeding.js';

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('таблица Royal Canin: точки и промежутки', () => {
  assert.equal(tableGrams(5, 3), 105);
  assert.equal(tableGrams(4, 2), 78);
  near(tableGrams(4.5, 3), 96.5);
  near(tableGrams(5, 2.5), 99);
  assert.equal(tableGrams(5, 1), 93);   // младше 2 месяцев — как в 2
  assert.equal(tableGrams(5, 12), 78);  // старше 10 — как в 10
});

test('возраст в месяцах по календарю', () => {
  assert.equal(monthsOld('2026-09-18', '2026-12-18'), 3);
  assert.equal(monthsOld('2026-09-18', '2027-03-18'), 6);
  const m = monthsOld('2026-09-18', '2026-12-07');
  assert.ok(m > 2.6 && m < 2.67, String(m));
});

test('порция на сегодня: 7 декабря, взрослым 5 кг', () => {
  const r = ration({ months: monthsOld('2026-09-18', '2026-12-07'), adultKg: 5 });
  assert.equal(r.wetMeal, 25);
  assert.equal(r.wet, 50);
  assert.equal(r.treats, 10);
  assert.equal(r.dry, 80);           // ≈100 г нормы − 12,5 г за влажный − 10 г лакомств
  assert.equal(r.norm, 101);
  assert.equal(r.adultFood, false);
});

test('поправка по упитанности уменьшает сухой, влажный не трогает', () => {
  const r = ration({ months: monthsOld('2026-09-18', '2026-12-07'), adultKg: 5, adj: -10 });
  assert.equal(r.wetMeal, 25);
  assert.equal(r.treats, 9);
  assert.equal(r.dry, 70);
});

test('прогрессия: влажного больше с возрастом, сухого меньше к 10 месяцам', () => {
  assert.equal(ration({ months: 4.2 }).wetMeal, 30);
  assert.equal(ration({ months: 6 }).wetMeal, 35);
  assert.ok(ration({ months: 9 }).dry < ration({ months: 4 }).dry);
  assert.equal(ration({ months: 10 }).adultFood, true);
  assert.equal(ration({ months: 9.9 }).adultFood, false);
});

test('ориентир веса и будущий вес', () => {
  const m = monthsOld('2026-09-18', '2026-12-07');
  near(expectedKg(5, m), 1.82, 0.02);
  near(adultGuess(1.8, m), 4.95, 0.05);
  near(expectedKg(5, 4), 2.5);
});

test('поправка: шаг 10%, пределы ±20%', () => {
  assert.equal(nextAdj(0, 'heavy'), -10);
  assert.equal(nextAdj(-20, 'heavy'), -20);
  assert.equal(nextAdj(-10, 'ok'), -10);
  assert.equal(nextAdj(15, 'thin'), 20);
  assert.equal(nextAdj(undefined, 'thin'), 10);
});

test('ложки', () => {
  assert.equal(spoons(25), '1,5');
  assert.equal(spoons(30), '2');
});
