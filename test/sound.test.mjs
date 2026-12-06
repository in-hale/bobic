// Автотесты датчика звуков на синтезированных звуках. Запуск: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SoundEvents, encodeWav, resample, RATE, SENSITIVITY } from '../js/sound.js';

// ---------- Генераторы звуков ----------
// Детерминированный шум, чтобы тесты не «мигали»
function rng(seed = 1) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const amp = (db) => 10 ** (db / 20);
const sec = (s) => Math.round(s * RATE);

function noise(seconds, db, seed = 1) {
  const r = rng(seed), out = new Float32Array(sec(seconds));
  const a = amp(db) * Math.sqrt(3); // равномерный шум с нужным RMS
  for (let i = 0; i < out.length; i++) out[i] = (r() * 2 - 1) * a;
  return out;
}
// «Скулёж»: тон, плавающий между f1 и f2, с обертоном
function whine(seconds, db, f1 = 700, f2 = 1400) {
  const out = new Float32Array(sec(seconds));
  const a = amp(db) * Math.SQRT2 / 1.12;
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const x = i / out.length;
    const f = f1 + (f2 - f1) * Math.sin(Math.PI * x);
    ph += (2 * Math.PI * f) / RATE;
    out[i] = a * (Math.sin(ph) + 0.5 * Math.sin(2 * ph));
  }
  return out;
}
const mix = (a, b) => { const out = Float32Array.from(a); for (let i = 0; i < Math.min(a.length, b.length); i++) out[i] += b[i]; return out; };
const cat = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
// Плавное изменение громкости шума: от db1 до db2
function ramp(seconds, db1, db2, seed = 3) {
  const out = noise(seconds, 0, seed);
  for (let i = 0; i < out.length; i++) out[i] *= amp(db1 + (db2 - db1) * (i / out.length));
  return out;
}

// Прогоняем звук через датчик кусками по 128 мс, как в браузере. Время начинается с 0.
function run(signal, opts = {}) {
  const events = [];
  const d = new SoundEvents({ onSound: (e) => events.push(e), ...opts });
  const block = 2048;
  for (let i = 0; i < signal.length; i += block) {
    const part = signal.subarray(i, Math.min(signal.length, i + block));
    d.push(part, ((i + part.length) / RATE) * 1000);
  }
  d.flush();
  return events;
}
const near = (actual, expected, tol, what) => assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual}, ожидалось ${expected} ± ${tol}`);
const clipMs = (e) => (e.samples.length / RATE) * 1000;

// ---------- Тесты ----------
test('тихая комната — ни одного звука', () => {
  assert.equal(run(noise(20, -60)).length, 0);
});

test('скулёж в тишине — один звук с правильным временем и записью', () => {
  const ev = run(cat(noise(5, -60), mix(whine(1, -25), noise(1, -60, 2)), noise(5, -60, 3)));
  assert.equal(ev.length, 1);
  near(ev[0].t, 5000, 150, 'начало');
  near(ev[0].dur, 1000, 200, 'длительность');
  assert.equal(ev[0].pre, 1000);
  near(clipMs(ev[0]), 1000 + 1000 + 500, 250, 'длина записи');
  assert.ok(ev[0].over > 25, 'громче фона: ' + ev[0].over);
});

test('два звука с паузой 3 с — два события, с паузой 0,8 с — одно', () => {
  const q = (s, seed) => noise(s, -60, seed);
  assert.equal(run(cat(q(3, 1), whine(1, -25), q(3, 2), whine(1, -25), q(4, 3))).length, 2);
  assert.equal(run(cat(q(3, 1), whine(1, -25), q(0.8, 2), whine(1, -25), q(4, 3))).length, 1);
});

test('короткий щелчок (50 мс) не считается', () => {
  assert.equal(run(cat(noise(3, -60), noise(0.05, -20, 5), noise(3, -60, 6))).length, 0);
});

test('долгий скулёж 20 с — одно событие на 20 с, в записи первые 15 с', () => {
  const ev = run(cat(noise(3, -60), mix(whine(20, -28), noise(20, -60, 7)), noise(3, -60, 8)));
  assert.equal(ev.length, 1);
  near(ev[0].dur, 20000, 300, 'длительность');
  near(clipMs(ev[0]), 1000 + 15000 + 500, 150, 'длина записи');
});

test('шум, который нарастает за минуту (включился холодильник), не считается', () => {
  assert.equal(run(cat(noise(5, -60), ramp(60, -60, -35), noise(10, -35, 9))).length, 0);
});

test('пылесос 7 минут: одно событие на 5 минут, потом это новый фон; после него датчик снова слышит', () => {
  const ev = run(cat(noise(3, -60), noise(420, -30, 10), noise(10, -60, 11), mix(whine(1, -25), noise(1, -60, 12)), noise(5, -60, 13)));
  assert.equal(ev.length, 2, 'событий: ' + ev.map((e) => e.dur).join(', '));
  near(ev[0].dur, 300000, 2000, 'первое событие');
  near(ev[1].t, 3000 + 420000 + 10000, 300, 'скулёж после пылесоса');
});

test('в шумной комнате: на 20 дБ громче фона — звук, на 5 дБ — нет', () => {
  const room = (s, seed) => noise(s, -40, seed);
  assert.equal(run(cat(room(5, 1), mix(whine(1, -20), room(1, 2)), room(5, 3))).length, 1);
  assert.equal(run(cat(room(5, 1), mix(whine(1, -35), room(1, 2)), room(5, 3))).length, 0);
});

test('чувствительность: тихий шорох (+12 дБ) слышит только «высокая»', () => {
  const rustle = cat(noise(5, -55, 1), mix(whine(0.6, -43, 300, 500), noise(0.6, -55, 2)), noise(5, -55, 3));
  assert.equal(run(rustle, { rise: SENSITIVITY.high }).length, 1);
  assert.equal(run(rustle, { rise: SENSITIVITY.medium }).length, 0);
  assert.equal(run(rustle, { rise: SENSITIVITY.low }).length, 0);
});

test('не больше 30 записей за 10 минут: остальные звуки считаются, но без записи', () => {
  const parts = [noise(3, -60)];
  for (let i = 0; i < 40; i++) parts.push(whine(0.5, -25), noise(3, -60, 20 + i));
  const ev = run(cat(...parts));
  assert.equal(ev.length, 40);
  assert.equal(ev.filter((e) => e.samples).length, 30);
});

test('пауза (говорят с телефона): громкий звук не записывается, после паузы — снова слышит', () => {
  const events = [];
  const d = new SoundEvents({ onSound: (e) => events.push(e) });
  const feed = (sig, t0) => { for (let i = 0; i < sig.length; i += 2048) { const part = sig.subarray(i, Math.min(sig.length, i + 2048)); d.push(part, t0 + ((i + part.length) / RATE) * 1000); } };
  feed(noise(3, -60, 1), 0);
  d.setPaused(true);
  feed(mix(whine(2, -20), noise(2, -60, 2)), 3000);
  d.setPaused(false);
  feed(noise(3, -60, 3), 5000);
  assert.equal(events.length, 0);
  feed(cat(mix(whine(1, -20), noise(1, -60, 4)), noise(3, -60, 5)), 8000);
  d.flush();
  assert.equal(events.length, 1);
  near(events[0].t, 8000, 150, 'звук после паузы');
});

test('WAV: правильный заголовок и длина', () => {
  const wav = encodeWav(new Float32Array(16000).fill(0.5));
  const v = new DataView(wav.buffer);
  const s = (o) => String.fromCharCode(...wav.slice(o, o + 4));
  assert.equal(s(0), 'RIFF');
  assert.equal(s(8), 'WAVE');
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint32(40, true), 32000);
  assert.equal(wav.length, 44 + 32000);
  assert.equal(v.getInt16(44, true), Math.trunc(0.5 * 0x7fff));
});

test('перевод 48 кГц → 16 кГц сохраняет длительность и тон', () => {
  const src = new Float32Array(48000);
  for (let i = 0; i < src.length; i++) src[i] = Math.sin((2 * Math.PI * 1000 * i) / 48000);
  const out = resample(src, 48000);
  assert.equal(out.length, 16000);
  // 1000 Гц на 16 кГц: 16 отсчётов на период → считаем переходы через ноль
  let zc = 0;
  for (let i = 1; i < out.length; i++) if ((out[i - 1] < 0) !== (out[i] < 0)) zc++;
  near(zc, 2000, 10, 'переходов через ноль');
});
