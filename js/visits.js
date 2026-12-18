// Fish visits: send a fish to a friend's tank with a 6-letter code. Server = server/worker.js (Cloudflare Worker + D1).
// My fish: item.visit = { code, key, state: 'waiting'|'away', until, host, pickupBy }. Away = not in my tank.
// Guests: items with item.visitor = { code, from, until }; kept out of the collection, counts and backups.
export const API = 'https://doodlereef-visits.noahschmoah.workers.dev';
export const MAX_GUESTS = 3;
const DAY = 864e5;

async function call(path, body) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, ...j };
}

export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const prettyCode = c => c.slice(0, 3) + ' ' + c.slice(3);
export const shareLink = c => `https://noahwitchell.github.io/doodlereef/?visit=${c}`;
export const day = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function sendFish(it, from) {
  return call('/send', { from, fish: { name: it.name, img: it.img, glow: it.glow || null, night: it.night || null, move: it.move, species: it.species, size: it.size } });
}
export const claim = (code, token, host) => call('/claim/' + code, { token, host });
export const status = (code, cred) => call('/status/' + code, cred);
export const goHome = (code, cred) => call('/home/' + code, cred);

// Ask the server about every visit, mine and my guests'. Works out the obvious cases on the clock when offline.
// Returns what changed: { left: [item], back: [item], unclaimed: [item], gone: [guest] }.
export async function checkAll(items, guests, token) {
  const ch = { left: [], back: [], unclaimed: [], gone: [] }, now = Date.now();
  await Promise.all([
    ...items.filter(i => i.visit).map(async it => {
      const v = it.visit;
      let s = null; try { s = await status(v.code, { key: v.key }); } catch {}
      const st = s && (s.ok || s.status === 404) ? s.state : null; // null = offline
      if (v.state === 'waiting') {
        if (st === 'visiting') { Object.assign(v, { state: 'away', until: s.until, host: s.host || '' }); ch.left.push(it); }
        else if (st === 'home') { it.visit = null; ch.back.push(it); }
        else if (st === 'gone' || (!st && now > v.pickupBy)) { it.visit = null; ch.unclaimed.push(it); }
      } else if (st === 'home' || st === 'gone' || now > v.until) { ch.back.push(Object.assign(it, { visit: null, _host: v.host })); }
    }),
    ...guests.map(async g => {
      const v = g.visitor;
      let s = null; try { s = await status(v.code, { token }); } catch {}
      if ((s && (s.state === 'home' || s.state === 'gone' || s.status === 403)) || now > v.until) ch.gone.push(g);
    }),
  ]);
  return ch;
}

export function guestFrom(code, r) {
  const f = r.fish;
  return { id: 'visit_' + code, kind: 'fish', inTank: true, created: Date.now(), name: f.name, img: f.img, glow: f.glow, night: f.night,
    move: f.move, species: f.species, size: f.size, visitor: { code, from: r.from || '', until: r.until } };
}
export const daysLeft = t => Math.max(1, Math.ceil((t - Date.now()) / DAY));
