// Сервер Бобица: синхронизация между телефонами семьи и «знакомство» устройств для камеры.
// Одна «семья» = один Durable Object (SQLite). Данные — набор записей key → { v, t },
// где t — время изменения на телефоне. Побеждает более позднее изменение (по каждой записи отдельно).
// Камера: устройства семьи подключаются по WebSocket, сервер только пересылает их служебные сообщения
// (WebRTC offer/answer/ICE). Само видео идёт напрямую между устройствами и через сервер не проходит.
// В этом файле нет обратных кавычек и подстановок — так его удобно деплоить через API.
import { DurableObject } from 'cloudflare:workers';

const ALLOWED_ORIGINS = ['https://in-hale.github.io', 'http://localhost:8642', 'http://127.0.0.1:8642'];
const MAX_BODY = 2_000_000;          // 2 МБ на запрос
const MAX_VALUE = 400_000;           // одна запись (фото — самая большая)
const MAX_SIGNAL = 64_000;           // одно служебное сообщение камеры
const FAMILY_RE = /^[A-Za-z0-9]{20,64}$/;
const PEER_RE = /^[A-Za-z0-9]{8,32}$/;
const TURN_TTL = 6 * 3600;           // пароль к ретранслятору живёт 6 часов
const MAX_AUDIO = 1_000_000;         // одна запись звука (15 с WAV ≈ 0,5 МБ)
const SOUNDS_PER_DAY = 500;          // больше записей в сутки не храним (только время и длительность)
const KEEP_DAYS = 30;                // неразмеченные записи удаляются через 30 дней
const LABELS = ['whine', 'bark', 'howl', 'play', 'other'];
const DAY = 86_400_000;

export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS units (k TEXT PRIMARY KEY, v TEXT, t INTEGER NOT NULL, rev INTEGER NOT NULL)');
      this.sql.exec('CREATE INDEX IF NOT EXISTS units_rev ON units(rev)');
      // Дневник камеры: сеансы (пока камера включена) и звуки
      this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, start INTEGER NOT NULL, last INTEGER NOT NULL, ended INTEGER)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS sounds (id TEXT PRIMARY KEY, t INTEGER NOT NULL, dur INTEGER NOT NULL, pre INTEGER, peak REAL, over REAL, label TEXT, audio BLOB)');
      this.sql.exec('CREATE INDEX IF NOT EXISTS sounds_t ON sounds(t)');
    });
    // Пинг от устройств отвечается без пробуждения объекта
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  currentRev() {
    const row = this.sql.exec('SELECT COALESCE(MAX(rev), 0) AS r FROM units').one();
    return row.r;
  }

  exists() {
    return this.sql.exec('SELECT COUNT(*) AS n FROM units').one().n > 0;
  }

  // units: { key: { v, t } } — изменения с телефона; since — последняя ревизия, которую телефон уже видел
  sync(since, units) {
    let rev = this.currentRev();
    for (const [k, u] of Object.entries(units || {})) {
      if (typeof k !== 'string' || k.length > 200 || !u || typeof u.t !== 'number') continue;
      const v = u.v === undefined ? null : JSON.stringify(u.v);
      if (v && v.length > MAX_VALUE) continue;
      const cur = this.sql.exec('SELECT t FROM units WHERE k = ?', k).toArray()[0];
      if (cur && cur.t >= u.t) continue;
      rev += 1;
      this.sql.exec(
        'INSERT INTO units (k, v, t, rev) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t, rev = excluded.rev',
        k, v, u.t, rev,
      );
    }
    const out = {};
    for (const row of this.sql.exec('SELECT k, v, t FROM units WHERE rev > ?', Number(since) || 0)) {
      out[row.k] = { v: row.v === null ? null : JSON.parse(row.v), t: row.t };
    }
    // Камера: включена ли сейчас, с какого времени и сколько звуков за этот сеанс — для главного экрана
    return { rev, units: out, ...this.camInfo() };
  }

  camInfo() {
    const on = this.ctx.getWebSockets('camera').length > 0;
    const open = on ? this.sql.exec('SELECT start FROM sessions WHERE ended IS NULL ORDER BY start DESC LIMIT 1').toArray()[0] : null;
    const sounds = open ? this.sql.exec('SELECT COUNT(*) AS n FROM sounds WHERE t >= ?', open.start).one().n : 0;
    return { camera: on, camStart: open ? open.start : null, camSounds: sounds };
  }

  // ---------- Дневник камеры ----------
  // Сеанс начинается, когда камера подключилась. Если она переподключилась в течение 5 минут — это тот же сеанс.
  // last — когда камера последний раз была на связи: если сеанс оборвался без закрытия, конец — это last.
  sessionStart() {
    const now = Date.now();
    const prev = this.sql.exec('SELECT id, last, ended FROM sessions ORDER BY start DESC LIMIT 1').toArray()[0];
    const prevEnd = prev ? (prev.ended === null ? prev.last : prev.ended) : 0;
    if (prev && now - prevEnd < 5 * 60_000) {
      this.sql.exec('UPDATE sessions SET ended = NULL, last = ? WHERE id = ?', now, prev.id);
      return;
    }
    if (prev && prev.ended === null) this.sql.exec('UPDATE sessions SET ended = last WHERE id = ?', prev.id);
    this.sql.exec('INSERT INTO sessions (id, start, last, ended) VALUES (?, ?, ?, NULL)', newId(), now, now);
  }

  sessionAlive() {
    this.sql.exec('UPDATE sessions SET last = ? WHERE ended IS NULL', Date.now());
  }

  sessionEnd() {
    const now = Date.now();
    this.sql.exec('UPDATE sessions SET ended = ?, last = ? WHERE ended IS NULL', now, now);
  }

  addSound(meta, audio) {
    const now = Date.now();
    const t = Number(meta.t), dur = Number(meta.dur);
    if (!(t > now - DAY && t < now + 60_000) || !(dur >= 0 && dur <= 10 * 60_000)) return { error: 'bad sound' };
    const today = this.sql.exec('SELECT COUNT(*) AS n FROM sounds WHERE t > ? AND audio IS NOT NULL', now - DAY).one().n;
    const keepAudio = audio && audio.byteLength > 44 && audio.byteLength <= MAX_AUDIO && today < SOUNDS_PER_DAY;
    const id = newId();
    this.sql.exec(
      'INSERT INTO sounds (id, t, dur, pre, peak, over, label, audio) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)',
      id, t, dur, num(meta.pre), num(meta.peak), num(meta.over), keepAudio ? audio : null,
    );
    // Уборка: неразмеченные записи старше 30 дней, сеансы старше 90 дней
    this.sql.exec('DELETE FROM sounds WHERE label IS NULL AND t < ?', now - KEEP_DAYS * DAY);
    this.sql.exec('DELETE FROM sessions WHERE start < ?', now - 90 * DAY);
    return { id, audio: Boolean(keepAudio) };
  }

  diary(days) {
    const since = Date.now() - Math.min(Math.max(Number(days) || 14, 1), 90) * DAY;
    const sessions = this.sql.exec('SELECT id, start, last, ended FROM sessions WHERE start >= ? OR ended IS NULL OR ended >= ? ORDER BY start DESC', since, since).toArray();
    const sounds = this.sql.exec('SELECT id, t, dur, pre, peak, over, label, audio IS NOT NULL AS hasAudio FROM sounds WHERE t >= ? ORDER BY t DESC', since).toArray()
      .map((r) => ({ ...r, hasAudio: Boolean(r.hasAudio) }));
    const labels = this.sql.exec('SELECT label, COUNT(*) AS n FROM sounds WHERE label IS NOT NULL GROUP BY label').toArray();
    return { sessions, sounds, labels, ...this.camInfo() };
  }

  soundAudio(id) {
    const row = this.sql.exec('SELECT audio FROM sounds WHERE id = ?', id).toArray()[0];
    return row && row.audio ? row.audio : null;
  }

  setLabel(id, label) {
    if (label !== null && !LABELS.includes(label)) return false;
    return this.sql.exec('UPDATE sounds SET label = ? WHERE id = ?', label, id).rowsWritten > 0;
  }

  deleteSound(id) {
    return this.sql.exec('DELETE FROM sounds WHERE id = ?', id).rowsWritten > 0;
  }

  // ---------- Камера: WebSocket ----------
  // role=camera — устройство, которое снимает (одно на семью); role=viewer — телефоны, которые смотрят.
  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const id = url.searchParams.get('id') || '';
    if ((role !== 'camera' && role !== 'viewer') || !PEER_RE.test(id)) return new Response('bad request', { status: 400 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });

    // То же устройство переподключилось — старое соединение закрываем
    for (const old of this.ctx.getWebSockets('id:' + id)) closeQuietly(old, 4001, 'reconnected');
    // Камера одна: новая заменяет старую
    if (role === 'camera') for (const old of this.ctx.getWebSockets('camera')) closeQuietly(old, 4000, 'replaced');

    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.ctx.acceptWebSocket(server, [role, 'id:' + id]);
    server.serializeAttachment({ role, id });

    if (role === 'camera') {
      this.sessionStart();
      const viewers = this.peers('viewer').map((p) => p.id);
      send(server, { type: 'hello', viewers });
      for (const v of this.ctx.getWebSockets('viewer')) send(v, { type: 'camera', online: true });
    } else {
      const cams = this.peers('camera');
      send(server, { type: 'camera', online: cams.length > 0 });
      for (const c of this.ctx.getWebSockets('camera')) send(c, { type: 'viewer', id });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  peers(tag) {
    return this.ctx.getWebSockets(tag).map((ws) => ws.deserializeAttachment()).filter(Boolean);
  }

  // Пересылаем сообщение адресату: { to, type, ... } → { from, type, ... }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > MAX_SIGNAL) return;
    let data;
    try { data = JSON.parse(msg); } catch { return; }
    const me = ws.deserializeAttachment();
    if (me && me.role === 'camera' && data && data.type === 'alive') { this.sessionAlive(); return; }
    if (!me || !data || typeof data.to !== 'string' || !PEER_RE.test(data.to)) return;
    data.from = me.id;
    for (const target of this.ctx.getWebSockets('id:' + data.to)) send(target, data);
  }

  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }

  left(ws) {
    const me = ws.deserializeAttachment();
    if (!me) return;
    if (me.role === 'camera') {
      const others = this.ctx.getWebSockets('camera').filter((s) => s !== ws);
      if (!others.length) {
        this.sessionEnd();
        for (const v of this.ctx.getWebSockets('viewer')) send(v, { type: 'camera', online: false });
      }
    } else {
      for (const c of this.ctx.getWebSockets('camera')) send(c, { type: 'bye', id: me.id });
    }
  }
}

function newId() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % 32]).join('');
}
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);

function send(ws, data) {
  try { ws.send(JSON.stringify(data)); } catch { /* соединение уже закрыто */ }
}
function closeQuietly(ws, code, reason) {
  try { ws.close(code, reason); } catch { /* уже закрыто */ }
}

// Пароли к ретранслятору Cloudflare (TURN) — нужен, когда телефон в мобильной сети и прямое соединение не выходит.
async function iceServers(env) {
  const stun = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return stun;
  const res = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: TURN_TTL }),
  });
  if (!res.ok) return stun;
  const data = await res.json();
  // Порт 53 браузеры блокируют — убираем, чтобы не ждать таймаута
  return (data.iceServers || []).map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }));
}

function cors(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (data, status, headers) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return json({ ok: true, app: 'bobic-sync' }, 200, headers);

    // /f/<семья>/sync | cam | ice | diary | sound | sound/<id>.wav | sound/<id>/label | sound/<id>
    const m = url.pathname.match(/^\/f\/([^/]+)\/(sync|cam|ice|diary|sound)(?:\/([a-z0-9]{12})(\.wav|\/label)?)?$/);
    if (!m) return json({ error: 'not found' }, 404, headers);
    if (!FAMILY_RE.test(m[1])) return json({ error: 'bad family code' }, 400, headers);
    const stub = env.FAMILY.get(env.FAMILY.idFromName(m[1]));
    const action = m[2], soundId = m[3], sub = m[4];
    if (soundId && action !== 'sound') return json({ error: 'not found' }, 404, headers);

    if (action === 'diary' && request.method === 'GET') {
      return json(await stub.diary(url.searchParams.get('days')), 200, { ...headers, 'Cache-Control': 'no-store' });
    }

    if (action === 'sound') {
      if (!soundId && request.method === 'POST') {
        if (!(await stub.exists())) return json({ error: 'no such family' }, 404, headers);
        if (Number(request.headers.get('Content-Length') || 0) > MAX_AUDIO) return json({ error: 'too large' }, 413, headers);
        const audio = await request.arrayBuffer();
        if (audio.byteLength > MAX_AUDIO) return json({ error: 'too large' }, 413, headers);
        const meta = Object.fromEntries(url.searchParams);
        const res = await stub.addSound(meta, audio.byteLength ? audio : null);
        return json(res, res.error ? 400 : 200, headers);
      }
      if (soundId && sub === '.wav' && request.method === 'GET') {
        const audio = await stub.soundAudio(soundId);
        if (!audio) return json({ error: 'not found' }, 404, headers);
        return new Response(audio, { headers: { ...headers, 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=86400' } });
      }
      if (soundId && sub === '/label' && request.method === 'POST') {
        let body;
        try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400, headers); }
        const ok = await stub.setLabel(soundId, body.label === undefined ? null : body.label);
        return json({ ok }, ok ? 200 : 400, headers);
      }
      if (soundId && !sub && request.method === 'DELETE') {
        return json({ ok: await stub.deleteSound(soundId) }, 200, headers);
      }
      return json({ error: 'not found' }, 404, headers);
    }

    if (action === 'cam') {
      if (origin && !ALLOWED_ORIGINS.includes(origin)) return new Response('forbidden', { status: 403 });
      return stub.fetch(request);
    }

    if (action === 'ice') {
      if (request.method !== 'GET') return json({ error: 'not found' }, 404, headers);
      if (!(await stub.exists())) return json({ error: 'no such family' }, 404, headers);
      return json({ iceServers: await iceServers(env) }, 200, { ...headers, 'Cache-Control': 'no-store' });
    }

    if (request.method !== 'POST') return json({ error: 'not found' }, 404, headers);
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) return json({ error: 'too large' }, 413, headers);
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return json({ error: 'too large' }, 413, headers);
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400, headers);
    }
    const result = await stub.sync(body.since || 0, body.units || {});
    return json(result, 200, headers);
  },
};
