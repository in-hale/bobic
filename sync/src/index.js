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

export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS units (k TEXT PRIMARY KEY, v TEXT, t INTEGER NOT NULL, rev INTEGER NOT NULL)');
      this.sql.exec('CREATE INDEX IF NOT EXISTS units_rev ON units(rev)');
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
    // camera — включена ли сейчас камера семьи: телефоны поднимают её наверх главного экрана
    return { rev, units: out, camera: this.ctx.getWebSockets('camera').length > 0 };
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
      if (!others.length) for (const v of this.ctx.getWebSockets('viewer')) send(v, { type: 'camera', online: false });
    } else {
      for (const c of this.ctx.getWebSockets('camera')) send(c, { type: 'bye', id: me.id });
    }
  }
}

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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

    const m = url.pathname.match(/^\/f\/([^/]+)\/(sync|cam|ice)$/);
    if (!m) return json({ error: 'not found' }, 404, headers);
    if (!FAMILY_RE.test(m[1])) return json({ error: 'bad family code' }, 400, headers);
    const stub = env.FAMILY.get(env.FAMILY.idFromName(m[1]));
    const action = m[2];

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
