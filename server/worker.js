// Doodle Reef fish visits (Cloudflare Worker + D1). A fish is sent with a 6-letter code; the first tank to open the code
// hosts it for 7 days. No accounts. A finished visit's fish is dropped at once; the row itself goes in the daily cleanup.
const DAY = 864e5, PICKUP = 2 * DAY, VISIT = 7 * DAY, MAX = 1.6e6, PER_DAY = 25;
const ORIGINS = ['https://noahwitchell.github.io', 'http://localhost:5198', 'http://127.0.0.1:5198'];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const PNG = s => typeof s === 'string' && s.startsWith('data:image/png;base64,');
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => ABC[x % ABC.length]).join('');

function stateOf(v, now = Date.now()) { // the clock decides, so nothing has to run when a visit ends
  if (v.state === 'waiting' && now > v.sent + PICKUP) return 'gone';
  if (v.state === 'visiting' && now > v.until) return 'home';
  return v.state;
}
const tidy = v => ({ state: stateOf(v), until: v.until, from: v.sender, host: v.host || '', sent: v.sent });

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return out({ ok: true, app: 'doodlereef-visits' });
    const [, act, raw] = new URL(req.url).pathname.split('/'), code = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const text = await req.text(); if (text.length > MAX) return out({ error: 'too big' }, 413);
    let q; try { q = JSON.parse(text || '{}'); } catch { return out({ error: 'bad request' }, 400); }
    const now = Date.now(), db = env.DB;

    if (act === 'send') {
      const f = q.fish || {};
      if (!PNG(f.img) || (f.glow != null && !PNG(f.glow)) || (f.night != null && !PNG(f.night))) return out({ error: 'bad picture' }, 400);
      const ip = req.headers.get('CF-Connecting-IP') || '?', day = new Date().toISOString().slice(0, 10);
      const r = await db.prepare('INSERT INTO sends (ip, day, n) VALUES (?1, ?2, 1) ON CONFLICT (ip, day) DO UPDATE SET n = n + 1 RETURNING n').bind(ip, day).first();
      if (r.n > PER_DAY) return out({ error: 'slow down' }, 429);
      const fish = JSON.stringify({ name: String(f.name || 'Fish').slice(0, 40), img: f.img, glow: f.glow || null, night: f.night || null,
        move: String(f.move || 'spin').slice(0, 20), species: String(f.species || 'fish').slice(0, 20), size: Math.min(2, Math.max(.4, +f.size || 1)) });
      const key = rand(24);
      for (let i = 0; i < 8; i++) {
        const c = rand(6);
        const ok = await db.prepare("INSERT OR IGNORE INTO visits (code, key, state, sent, sender, fish) VALUES (?1, ?2, 'waiting', ?3, ?4, ?5)")
          .bind(c, key, now, String(q.from || '').slice(0, 30), fish).run();
        if (ok.meta.changes) return out({ code: c, key, pickupBy: now + PICKUP });
      }
      return out({ error: 'try again' }, 503);
    }

    if (code.length !== 6) return out({ state: 'gone' }, 404);
    if (act === 'claim') { // a friend opens the code: only one tank can ever win it
      if (typeof q.token !== 'string' || q.token.length < 12) return out({ error: 'bad request' }, 400);
      await db.prepare("UPDATE visits SET state = 'visiting', token = ?2, until = ?3, host = ?5 WHERE code = ?1 AND state = 'waiting' AND sent > ?4")
        .bind(code, q.token, now + VISIT, now - PICKUP, String(q.host || '').slice(0, 30)).run();
      const v = await db.prepare('SELECT * FROM visits WHERE code = ?1').bind(code).first();
      if (!v) return out({ state: 'gone' }, 404);
      const s = stateOf(v);
      if (s !== 'visiting' || v.token !== q.token || !v.fish) return out({ state: s === 'visiting' ? 'taken' : s }, 409);
      return out({ ...tidy(v), fish: JSON.parse(v.fish) });
    }
    const v = await db.prepare('SELECT code, key, token, state, sent, until, sender, host FROM visits WHERE code = ?1').bind(code).first();
    if (!v) return out({ state: 'gone' }, 404);
    if (!(q.key && q.key === v.key) && !(q.token && q.token === v.token)) return out({ error: 'not yours' }, 403);
    if (act === 'status') return out(tidy(v));
    if (act === 'home') { // Call home (owner) or Send home (guest)
      await db.prepare("UPDATE visits SET state = 'home', until = MIN(COALESCE(until, ?2), ?2), fish = NULL WHERE code = ?1").bind(code, now).run();
      return out({ ...tidy(v), state: 'home', until: now });
    }
    return out({ error: 'not found' }, 404);
  },
  async scheduled(_, env) { // forget finished visits after a week, so both tanks have time to hear about it
    const now = Date.now(), wk = 7 * DAY;
    await env.DB.batch([
      env.DB.prepare("UPDATE visits SET fish = NULL WHERE fish IS NOT NULL AND ((state = 'waiting' AND sent < ?1) OR (until IS NOT NULL AND until < ?2))").bind(now - PICKUP, now),
      env.DB.prepare('DELETE FROM visits WHERE sent < ?1').bind(now - PICKUP - VISIT - wk),
      env.DB.prepare('DELETE FROM sends WHERE day < ?1').bind(new Date(now - 2 * DAY).toISOString().slice(0, 10)),
    ]);
  },
};
