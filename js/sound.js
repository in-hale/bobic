// Датчик звуков: замечает звуки громче фона и вырезает их в короткие записи.
// Ничего не распознаёт — только «был звук, такой длины, такой громкости».
// Что это было (скулит, лает…), отмечают люди в дневнике; из этой разметки потом можно учить распознавание.
// Модуль без браузерных API — его проверяют автотесты: node --test test/

export const RATE = 16000;   // частота записи, Гц (для голоса собаки хватает)
const FRAME = 1600;          // кадр анализа — 100 мс
const MS = 100;              // длительность кадра
const PRE = 10;              // в запись попадает секунда до начала звука
const TAIL = 15;             // звук закончился, если 1,5 с тихо
const KEEP_TAIL = 5;         // после звука оставляем 0,5 с
const CLIP = 150;            // записываем первые 15 с звука
const LONG = 3000;           // звук дольше 5 минут — уже не событие, а новый фон
const MIN = 2;               // короче 200 мс — щелчок, не считаем
// Чувствительность: на сколько дБ громче фона должен быть звук, чтобы его записать
export const SENSITIVITY = { high: 10, medium: 15, low: 20 };
export const RISE = SENSITIVITY.medium;
const KEEP = 6;              // звук продолжается: громче фона хотя бы на 6 дБ
const ABS = -62;             // в полной тишине совсем слабые звуки не считаем

export function dbfs(frame) {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return 10 * Math.log10(s / frame.length + 1e-12);
}

export class SoundEvents {
  // onSound({ t, dur, pre, peak, over, samples }) — t: начало звука (мс), dur: длительность звука,
  // pre: сколько мс тишины в начале записи, peak: пик (дБFS), over: насколько громче фона, samples: запись или null
  constructor({ onSound, maxPer10min = 30, rise = RISE } = {}) {
    this.onSound = onSound || (() => {});
    this.rise = rise;        // можно менять на ходу
    this.maxPer10min = maxPer10min;
    this.floor = null;     // уровень фона, дБFS
    this.level = 0;        // насколько последний кадр громче фона — для индикатора
    this.ring = [];        // последние кадры до звука
    this.cur = null;       // звук, который идёт сейчас
    this.recent = [];      // начала недавних записей — чтобы не записывать без конца
    this.buf = new Float32Array(FRAME);
    this.fill = 0;
  }

  // samples — Float32Array с частотой RATE; time — время (мс) конца этого куска
  push(samples, time) {
    const total = this.fill + samples.length;
    const restMs = (total % FRAME) / RATE * 1000;
    let ft = time - restMs - Math.floor(total / FRAME) * MS; // начало первого кадра, который здесь закончится
    for (let i = 0; i < samples.length; i++) {
      this.buf[this.fill++] = samples[i];
      if (this.fill === FRAME) {
        this.frame(this.buf, ft);
        ft += MS;
        this.buf = new Float32Array(FRAME);
        this.fill = 0;
      }
    }
  }

  // Пока с телефона говорят через динамики ноутбука, не слушаем: свой голос в дневник не пишем
  setPaused(on) {
    if (on && !this.paused) {
      if (this.cur) this.finish();
      this.ring = [];
    }
    this.paused = on;
  }

  frame(f, t) {
    if (this.paused) { this.level = 0; return; }
    const db = dbfs(f);
    if (this.floor === null) this.floor = db;
    const over = db - this.floor;
    this.level = over;
    const c = this.cur;
    if (!c) {
      if (over > this.rise && db > ABS) {
        this.cur = { t, frames: [...this.ring, f], pre: this.ring.length, n: 1, loud: 1, quiet: 0, peak: db, floor: this.floor, levels: [db] };
        this.ring = [];
        return;
      }
      // Фон быстро опускается и медленно поднимается: так он следует за тишиной, а не за звуками
      this.floor += (db < this.floor ? 0.3 : 0.02) * (db - this.floor);
      this.ring.push(f);
      if (this.ring.length > PRE) this.ring.shift();
      return;
    }
    c.n++;
    if (c.frames.length < c.pre + CLIP + KEEP_TAIL) c.frames.push(f);
    if (c.levels.length < LONG) c.levels.push(db);
    c.peak = Math.max(c.peak, db);
    if (db - c.floor > KEEP) { c.loud++; c.quiet = 0; } else c.quiet++;
    if (c.quiet >= TAIL) this.finish();
    else if (c.n >= LONG) {
      // Пять минут без перерыва — это новый фон (телевизор, пылесос): дальше считаем от него
      const sorted = [...c.levels].sort((a, b) => a - b);
      this.finish();
      this.floor = sorted[Math.floor(sorted.length / 2)];
    }
  }

  // Камеру выключили посреди звука — сохраняем то, что есть
  flush() {
    if (this.cur) this.finish();
  }

  finish() {
    const c = this.cur;
    this.cur = null;
    if (c.loud < MIN) return;
    const soundFrames = c.n - c.quiet;
    // Лишнюю тишину в конце записи отрезаем
    const keep = Math.min(c.frames.length, c.pre + soundFrames + KEEP_TAIL);
    const frames = c.frames.slice(0, keep);
    this.recent = this.recent.filter((x) => x > c.t - 600_000);
    const withAudio = this.recent.length < this.maxPer10min;
    if (withAudio) this.recent.push(c.t);
    let samples = null;
    if (withAudio) {
      samples = new Float32Array(frames.length * FRAME);
      frames.forEach((fr, i) => samples.set(fr, i * FRAME));
    }
    this.onSound({
      t: Math.round(c.t),
      dur: soundFrames * MS,
      pre: c.pre * MS,
      peak: Math.round(c.peak * 10) / 10,
      over: Math.round((c.peak - c.floor) * 10) / 10,
      samples,
    });
  }
}

// Запись в WAV (16 бит, моно) — его играют все браузеры, и его легко разбирать при обучении.
export function encodeWav(samples, rate = RATE) {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  out.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);          // PCM
  out.setUint16(22, 1, true);          // моно
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  str(36, 'data');
  out.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    out.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(out.buffer);
}

// Перевод в 16 кГц, если браузер не дал такой частоты сразу
export function resample(input, from, to = RATE) {
  if (from === to) return input;
  const ratio = from / to;
  const n = Math.floor(input.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // среднее по окну — простой фильтр от «звона» при понижении частоты
    const a = Math.floor(i * ratio), b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += input[j];
    out[i] = b > a ? s / (b - a) : input[a] || 0;
  }
  return out;
}
