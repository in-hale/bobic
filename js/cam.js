// Камера: одно устройство семьи (например, ноутбук с веб-камерой) снимает, телефоны смотрят.
// Видео идёт напрямую между устройствами (WebRTC) и зашифровано. Наш сервер только помогает им найти
// друг друга, а если прямой путь закрыт (мобильная сеть), подключается ретранслятор Cloudflare.
import { SYNC_URL, status as syncStatus } from './sync.js';
import { SoundEvents, encodeWav, resample, RATE, SENSITIVITY } from './sound.js';

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
// Обработчик звука в отдельном потоке: собирает отсчёты микрофона кусками и отдаёт их странице
const TAP = `class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(2048); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('bobic-tap', Tap);`;
const VIDEO_BITRATE = 700_000; // ≈ 5 МБ в минуту
const PREFS_KEY = 'bobic.cam';

const rid = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const family = () => syncStatus().family;

// Настройки камеры — только для этого устройства, не синхронизируются.
export function camPrefs() {
  const base = { device: null, on: false, sens: 'medium' };
  try { return { ...base, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return base; }
}
export function saveCamPrefs(patch) {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...camPrefs(), ...patch }));
}

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection);

export async function videoInputs() {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId);
  } catch {
    return [];
  }
}
// Внешнюю веб-камеру предпочитаем встроенной
const isBuiltIn = (d) => /facetime|built-?in|встроен|macbook|imac|integrated/i.test(d.label);

async function iceServers() {
  try {
    const r = await fetch(`${SYNC_URL}/f/${family()}/ice`, { cache: 'no-store' });
    if (r.ok) return (await r.json()).iceServers;
  } catch { /* без ретранслятора */ }
  return STUN;
}

// ---------- Связь с сервером: WebSocket с переподключением ----------
function connect(role, id, onMessage, onLink) {
  let ws = null, stopped = false, tries = 0, ping = null, retry = null;
  let chain = Promise.resolve(); // сообщения обрабатываем строго по очереди
  const open = () => {
    const sock = new WebSocket(`${SYNC_URL.replace(/^http/, 'ws')}/f/${family()}/cam?role=${role}&id=${id}`);
    ws = sock;
    sock.onopen = () => {
      if (ws !== sock) return;
      tries = 0;
      onLink(true);
      ping = setInterval(() => { if (sock.readyState === 1) sock.send('ping'); }, 25000);
    };
    sock.onmessage = (e) => {
      if (ws !== sock || e.data === 'pong') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      chain = chain.then(() => onMessage(m)).catch((err) => console.warn('camera:', err));
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      clearInterval(ping);
      onLink(false, e.code);
      if (stopped || e.code === 4000) return;
      retry = setTimeout(open, Math.min(15000, 1000 * 2 ** tries++));
    };
  };
  open();
  return {
    send: (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); },
    close: () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(ping);
      const s = ws;
      ws = null;
      s?.close();
    },
  };
}

// ---------- Это устройство снимает ----------
export class Camera {
  constructor() {
    this.onChange = () => {};
    this.state = 'off'; // off | starting | on | replaced | error
    this.error = null;
    this.stream = null;
    this.peers = new Map(); // id телефона → RTCPeerConnection
    this.link = false;
    this.wake = null;
    this.onVisible = () => { if (document.visibilityState === 'visible' && this.state === 'on') this.lock(); };
    // Звуки
    this.audio = null;     // AudioContext
    this.detector = null;
    this.sounds = 0;       // сколько звуков за этот запуск
    this.lastSound = null; // когда был последний
    this.uploads = [];     // записи, которые ещё не дошли до сервера
    this.uploading = false;
  }

  get level() { return this.detector ? this.detector.level : 0; }
  get rise() { return SENSITIVITY[camPrefs().sens] || SENSITIVITY.medium; }

  setSensitivity(sens) {
    saveCamPrefs({ sens });
    if (this.detector) this.detector.rise = this.rise;
    this.emit();
  }
  get listening() { return this.audio ? this.audio.state : 'none'; } // running | suspended | none

  emit() { this.onChange(this); }
  get watching() { return [...this.peers.values()].filter((pc) => pc.connectionState === 'connected').length; }

  async start(deviceId = camPrefs().device) {
    this.stop(true);
    this.state = 'starting';
    this.error = null;
    this.emit();
    try {
      this.stream = await this.capture(deviceId);
    } catch (e) {
      this.state = 'error';
      this.error = e;
      this.emit();
      return;
    }
    saveCamPrefs({ on: true, device: this.stream.getVideoTracks()[0].getSettings().deviceId || deviceId });
    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (this.state !== 'on') return;
      this.stop(true);
      this.state = 'error';
      this.error = { name: 'Ended' };
      this.emit();
    });
    this.state = 'on';
    this.id = rid();
    this.sig = connect('camera', this.id, (m) => this.onSignal(m), (up, code) => {
      this.link = up;
      if (code === 4000) { this.stop(true); this.state = 'replaced'; saveCamPrefs({ on: false }); }
      this.emit();
    });
    this.lock();
    document.addEventListener('visibilitychange', this.onVisible);
    this.alive = setInterval(() => this.sig?.send({ type: 'alive' }), 60_000);
    this.listen().catch((e) => console.warn('звуки:', e));
    this.emit();
  }

  // ---------- Звуки: слушаем микрофон, каждый заметный звук — короткая запись в дневник ----------
  async listen() {
    const track = this.stream?.getAudioTracks()[0];
    if (!track) return;
    // Просим сразу 16 кГц; если браузер не умеет подключать к такому микрофон — берём обычную частоту и пересчитываем
    let ctx, src;
    try {
      ctx = new AudioContext({ sampleRate: RATE });
      src = ctx.createMediaStreamSource(new MediaStream([track]));
    } catch {
      ctx?.close().catch(() => {});
      ctx = new AudioContext();
      src = ctx.createMediaStreamSource(new MediaStream([track]));
    }
    this.audio = ctx;
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    if (this.audio !== ctx) { ctx.close().catch(() => {}); return; } // камеру успели выключить
    const tap = new AudioWorkletNode(ctx, 'bobic-tap');
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(tap).connect(mute).connect(ctx.destination);
    this.detector = new SoundEvents({ onSound: (e) => this.saveSound(e), rise: SENSITIVITY[camPrefs().sens] || SENSITIVITY.medium });
    tap.port.onmessage = (e) => this.detector?.push(resample(e.data, ctx.sampleRate), Date.now());
    ctx.onstatechange = () => this.emit();
    // Браузер может не дать звуку стартовать без нажатия (после перезагрузки) — запустим при первом касании
    if (ctx.state !== 'running') {
      await ctx.resume().catch(() => {});
      if (ctx.state !== 'running') document.addEventListener('pointerdown', () => ctx.resume().catch(() => {}), { once: true });
    }
    this.emit();
  }

  saveSound(e) {
    this.sounds++;
    this.lastSound = e.t;
    const q = new URLSearchParams({ t: e.t, dur: e.dur, pre: e.pre, peak: e.peak, over: e.over });
    this.uploads.push({ q: q.toString(), body: e.samples ? encodeWav(e.samples) : null });
    if (this.uploads.length > 40) this.uploads.shift(); // долго нет сети — старые записи не копим
    this.emit();
    this.flushUploads();
  }

  async flushUploads() {
    if (this.uploading) return;
    this.uploading = true;
    let fails = 0;
    while (this.uploads.length && fails < 20) {
      const u = this.uploads[0];
      try {
        const r = await fetch(`${SYNC_URL}/f/${family()}/sound?${u.q}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: u.body });
        if (!r.ok && r.status >= 500) throw new Error(String(r.status));
        this.uploads.shift(); // 4xx — запись не примут никогда, не повторяем
        fails = 0;
      } catch {
        fails++;
        await new Promise((res) => setTimeout(res, 10_000));
      }
    }
    this.uploading = false;
  }

  async capture(deviceId) {
    const video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 15, max: 20 } };
    let vs;
    try {
      vs = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { ...video, deviceId: { exact: deviceId } } : video });
    } catch (e) {
      if (!deviceId || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e;
      vs = await navigator.mediaDevices.getUserMedia({ video }); // сохранённой камеры больше нет
    }
    let track = vs.getVideoTracks()[0];
    const devices = await navigator.mediaDevices.enumerateDevices();
    // Первый запуск: браузер обычно берёт встроенную камеру — переключаемся на внешнюю, если она есть
    if (!deviceId) {
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const cur = cams.find((d) => d.deviceId === track.getSettings().deviceId);
      const ext = cams.find((d) => d.deviceId && !isBuiltIn(d));
      if (cur && ext && isBuiltIn(cur)) {
        track.stop();
        vs = await navigator.mediaDevices.getUserMedia({ video: { ...video, deviceId: { exact: ext.deviceId } } });
        track = vs.getVideoTracks()[0];
      }
    }
    // Микрофон — из той же камеры, если он в ней есть
    const vdev = devices.find((d) => d.kind === 'videoinput' && d.deviceId === track.getSettings().deviceId);
    const mic = vdev && devices.find((d) => d.kind === 'audioinput' && d.groupId === vdev.groupId && d.deviceId !== 'default');
    // Без автоусиления: иначе фон «плавает», а громкость записей нельзя сравнивать между собой
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let as = null;
    try {
      as = await navigator.mediaDevices.getUserMedia({ audio: mic ? { ...audio, deviceId: { exact: mic.deviceId } } : audio });
    } catch { /* без звука */ }
    return new MediaStream([track, ...(as ? as.getAudioTracks() : [])]);
  }

  async lock() {
    try {
      if (navigator.wakeLock && !this.wake) {
        this.wake = await navigator.wakeLock.request('screen');
        this.wake.addEventListener('release', () => { this.wake = null; });
      }
    } catch { /* не поддерживается */ }
  }

  async onSignal(m) {
    if (this.state !== 'on') return;
    if (m.type === 'hello') {
      for (const v of m.viewers) if (this.peers.get(v)?.connectionState !== 'connected') await this.call(v);
    } else if (m.type === 'viewer' || m.type === 'retry') {
      await this.call(m.type === 'viewer' ? m.id : m.from);
    } else if (m.type === 'bye') {
      this.hangup(m.id);
    } else if (m.type === 'answer') {
      const pc = this.peers.get(m.from);
      if (!pc) return;
      await pc.setRemoteDescription(m.sdp);
      await this.limit(pc);
    } else if (m.type === 'ice') {
      const pc = this.peers.get(m.from);
      if (pc && m.candidate) await pc.addIceCandidate(m.candidate).catch(() => {});
    }
  }

  async call(vid) {
    this.hangup(vid);
    const pc = new RTCPeerConnection({ iceServers: await iceServers() });
    if (this.state !== 'on') { pc.close(); return; }
    this.peers.set(vid, pc);
    for (const track of this.stream.getTracks()) pc.addTrack(track, this.stream);
    pc.onicecandidate = (e) => { if (e.candidate) this.sig?.send({ to: vid, type: 'ice', candidate: e.candidate }); };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(vid) !== pc) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.hangup(vid);
      this.emit();
    };
    await pc.setLocalDescription(await pc.createOffer());
    this.sig?.send({ to: vid, type: 'offer', sdp: pc.localDescription });
  }

  // Ограничиваем поток, чтобы в мобильной сети уходило ≈ 5 МБ в минуту
  async limit(pc) {
    for (const s of pc.getSenders()) {
      if (s.track?.kind !== 'video') continue;
      const p = s.getParameters();
      if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      p.encodings[0].maxBitrate = VIDEO_BITRATE;
      await s.setParameters(p).catch(() => {});
    }
  }

  hangup(vid) {
    const pc = this.peers.get(vid);
    if (!pc) return;
    this.peers.delete(vid);
    pc.close();
    this.emit();
  }

  // keepPrefs — остановка не по кнопке (перезапуск, ошибка): не забывать, что камера должна работать
  stop(keepPrefs = false) {
    this.detector?.flush(); // звук, который шёл в момент выключения, тоже сохраняем
    this.detector = null;
    this.audio?.close().catch(() => {});
    this.audio = null;
    clearInterval(this.alive);
    this.sig?.close();
    this.sig = null;
    for (const vid of [...this.peers.keys()]) this.hangup(vid);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.wake?.release().catch(() => {});
    this.wake = null;
    this.link = false;
    document.removeEventListener('visibilitychange', this.onVisible);
    if (!keepPrefs) saveCamPrefs({ on: false });
    if (this.state !== 'off') { this.state = 'off'; this.emit(); }
  }
}

// ---------- Телефон смотрит ----------
export class Viewer {
  constructor() {
    this.onChange = () => {};
    this.link = false;
    this.camera = null; // null — пока не знаем, true/false — камера включена или нет
    this.pc = null;
    this.stream = null;
    this.retries = 0;
  }

  emit() { this.onChange(this); }

  // waiting | off | connecting | live | unstable | failed
  get phase() {
    if (!this.link) return 'waiting';
    if (this.camera === false) return 'off';
    const st = this.pc?.connectionState;
    if (st === 'connected' && this.stream) return 'live';
    if (st === 'disconnected') return 'unstable';
    if (st === 'failed') return 'failed';
    return 'connecting';
  }

  start() {
    if (this.sig) return;
    this.id = rid();
    this.sig = connect('viewer', this.id, (m) => this.onSignal(m), (up) => {
      this.link = up;
      if (!up) this.camera = null;
      this.emit();
    });
  }

  async onSignal(m) {
    if (m.type === 'camera') {
      this.camera = m.online;
      if (!m.online) this.drop();
      this.emit();
    } else if (m.type === 'offer') {
      this.drop();
      this.camId = m.from;
      const pc = new RTCPeerConnection({ iceServers: await iceServers() });
      if (!this.sig) { pc.close(); return; }
      this.pc = pc;
      pc.ontrack = (e) => {
        if (this.pc !== pc) return;
        this.stream = e.streams[0] || new MediaStream([e.track]);
        this.emit();
      };
      pc.onicecandidate = (e) => { if (e.candidate) this.sig?.send({ to: m.from, type: 'ice', candidate: e.candidate }); };
      pc.onconnectionstatechange = () => {
        if (this.pc !== pc) return;
        if (pc.connectionState === 'connected') this.retries = 0;
        if (pc.connectionState === 'failed' && this.retries++ < 5) {
          setTimeout(() => { if (this.pc === pc) this.sig?.send({ to: m.from, type: 'retry' }); }, 2000);
        }
        this.emit();
      };
      await pc.setRemoteDescription(m.sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      this.sig?.send({ to: m.from, type: 'answer', sdp: pc.localDescription });
      this.emit();
    } else if (m.type === 'ice') {
      if (this.pc && m.from === this.camId && m.candidate) await this.pc.addIceCandidate(m.candidate).catch(() => {});
    }
  }

  drop() {
    this.pc?.close();
    this.pc = null;
    this.stream = null;
  }

  stop() {
    this.sig?.close();
    this.sig = null;
    this.drop();
    this.link = false;
    this.camera = null;
    this.emit();
  }
}
