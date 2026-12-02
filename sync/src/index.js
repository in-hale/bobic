// Синхронизация Бобица между телефонами семьи.
// Одна «семья» = один Durable Object (SQLite). Данные — набор записей key → { v, t },
// где t — время изменения на телефоне. Побеждает более позднее изменение (по каждой записи отдельно).
import { DurableObject } from 'cloudflare:workers';

const ALLOWED_ORIGINS = ['https://in-hale.github.io', 'http://localhost:8642', 'http://127.0.0.1:8642'];
const MAX_BODY = 2_000_000;          // 2 МБ на запрос
const MAX_VALUE = 400_000;           // одна запись (фото — самая большая)
const FAMILY_RE = /^[A-Za-z0-9]{20,64}$/;

export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS units (k TEXT PRIMARY KEY, v TEXT, t INTEGER NOT NULL, rev INTEGER NOT NULL)');
      this.sql.exec('CREATE INDEX IF NOT EXISTS units_rev ON units(rev)');
    });
  }

  currentRev() {
    const row = this.sql.exec('SELECT COALESCE(MAX(rev), 0) AS r FROM units').one();
    return row.r;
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
    return { rev, units: out };
  }
}

function cors(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

    const m = url.pathname.match(/^\/f\/([^/]+)\/sync$/);
    if (!m || request.method !== 'POST') return json({ error: 'not found' }, 404, headers);
    if (!FAMILY_RE.test(m[1])) return json({ error: 'bad family code' }, 400, headers);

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

    const stub = env.FAMILY.get(env.FAMILY.idFromName(m[1]));
    const result = await stub.sync(body.since || 0, body.units || {});
    return json(result, 200, headers);
  },
};
