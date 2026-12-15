// Ready-made ornaments: what they are, and what they do (shared by the 2D and 3D views; models live in ornmodels.js).
// Positions are in model units (see ornmodels.js); Tank.ornPos() turns them into tank positions.
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// cards = how many drawing challenges earn it. h = model height, dep = depth, back = room fish need behind it.
export const ORNAMENTS = [
  { id: 'diver', name: 'Scuba Diver', cards: 0, h: 248, dep: 120, place: { x: -.1, z: .42 }, blurb: 'Rocks back and forth. Tap for a wave and a big burp of bubbles.' },
  { id: 'filter', name: 'Bubble Filter', cards: 1, h: 190, dep: 120, place: { x: -.42, z: .62 }, blurb: 'A steady column of bubbles for fish to ride. Tap for turbo.' },
  { id: 'castle', name: 'Castle', cards: 2, h: 393, dep: 200, back: 90, place: { x: .16, z: .72 }, blurb: 'Fish swim through the archway. Tap to light the windows.' },
  { id: 'chest', name: 'Treasure Chest', cards: 3, h: 136, dep: 130, place: { x: .03, z: .22 }, blurb: 'Creaks open for a puff of bubbles and a glint of gold.' },
  { id: 'clam', name: 'Giant Clam', cards: 4, h: 122, dep: 150, place: { x: -.3, z: .3 }, blurb: 'Opens slowly, then snaps shut when a fish gets too close.' },
  { id: 'ship', name: 'Sunken Ship', cards: 5, h: 220, dep: 190, place: { x: -.2, z: .84 }, blurb: 'Shy fish hide inside and peek out of the hole.' },
  { id: 'volcano', name: 'Volcano', cards: 6, h: 210, dep: 340, place: { x: .38, z: .76 }, blurb: 'Rumbles, then erupts in bubbles. Tap to set it off.' },
];
export const ORN = Object.fromEntries(ORNAMENTS.map(o => [o.id, o]));

const puff = (t, d, x, y, z, n, r0 = 4, r1 = 12, spread = 14) => { for (let i = 0; i < n; i++) { const p = t.ornPos(d, x + rand(-spread, spread), y + rand(0, spread), z + rand(-spread, spread)); t.bubble(p.x, p.y, p.z, rand(r0, r1), rand(-25, 25)); } };
// nearest free fish goes to the ornament (through `pts`), then `done` runs
function send(t, d, pts, done, near = null) {
  const free = t.gamers().filter(f => !f.task && !f.action); if (!free.length) return false;
  const p = t.placeOf(d); free.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  const f = near || free[Math.min(free.length - 1, Math.random() * 2 | 0)];
  f.task = { type: 'orn', d, pts: pts(f, p), done, t: 0 }; return true;
}
const fit = (f, w, h) => Math.min(1, w / (f.L * .62), h / f.H);

const through = (t, d) => send(t, d,
  (f, p) => [...(f.z < p.z + 40 ? [{ x: p.x, y: d.h + f.H * .6 + 20, z: p.z }] : []), t.ornPos(d, 0, 78, -190)],
  f => { const p = t.placeOf(d), k = d.k; t.act(f, 'through', { d, dur: 2.8, x0: f.x, y0: f.y, z0: f.z, x1: p.x, y1: 78 * k, z1: Math.max(40, p.z - 230 * k), s: fit(f, 104 * k, 128 * k) }); });
const peek = (t, d) => send(t, d, () => [t.ornPos(d, 30, 220, 0)],
  f => { const h = t.ornPos(d, 30, 62, 6); t.act(f, 'peek', { d, dur: 8, x0: f.x, y0: f.y, z0: f.z, hx: h.x, hy: h.y, hz: h.z, s: fit(f, 92 * d.k, 84 * d.k) }); });
const ride = (t, d) => send(t, d, () => [t.ornPos(d, 0, 225, 0)], f => t.act(f, 'ride', { d, dur: 4, x0: f.x, y0: f.y, z0: f.z, x1: t.placeOf(d).x, z1: t.placeOf(d).z }));

// tick(t, d, dt, o): o = this ornament's own state. tap(t, d, o)
const DO = {
  diver: {
    tick(t, d, dt, o) {
      o.rock = Math.sin(t.t * 1.25 + d.ph) * .13; o.hold = Math.max(0, (o.hold || 0) - dt);
      o.wave = (o.wave || 0) + clamp((o.hold > 0 ? 1 : 0) - (o.wave || 0), -dt * 4, dt * 4);
      if ((o.cd -= dt) <= 0) { const x = -Math.sin(o.rock) * 220; puff(t, d, x + 8, 228, 10, 1, 3, 9, 5); o.n = (o.n || 0) + 1; o.cd = o.n % 5 ? rand(.12, .3) : rand(1.2, 2.4); }
    },
    tap(t, d, o) { o.hold = 2.4; puff(t, d, 0, 225, 20, 22, 6, 20, 22); },
  },
  filter: {
    tick(t, d, dt, o) {
      o.turbo = Math.max(0, (o.turbo || 0) - dt); o.acc = (o.acc || 0) + dt * (o.turbo ? 30 : 10);
      while (o.acc > 1) { o.acc--; puff(t, d, 0, 188, 0, 1, o.turbo ? 5 : 3, o.turbo ? 15 : 9, 12); }
      if ((o.cd -= dt) <= 0) { ride(t, d); o.cd = rand(9, 18); }
    },
    tap(t, d, o) { o.turbo = 3; if (ride(t, d)) o.cd = 10; },
  },
  castle: {
    tick(t, d, dt, o) { const w = d.item.lit ? 1 : Math.max(.12, t.night * .9); o.glow = (o.glow ?? .12) + (w - (o.glow ?? .12)) * Math.min(1, dt * 3); if ((o.cd -= dt) <= 0) { through(t, d); o.cd = rand(11, 22); } },
    tap(t, d, o) { d.item.lit = !d.item.lit; t.hooks.onDecorMoved && t.hooks.onDecorMoved(d.item); if (through(t, d)) o.cd = 14; },
  },
  chest: {
    tick(t, d, dt, o) {
      o.hold = Math.max(0, (o.hold || 0) - dt); const w = o.hold > 0 ? 1 : 0; o.open = (o.open || 0) + clamp(w - (o.open || 0), -dt * 2.2, dt * 1.1); o.glow = .1 + o.open * .5;
      if (o.open > .25 && !o.did) { o.did = true; puff(t, d, 0, 100, 10, 20, 4, 15, 40); }
      if (o.open > .7 && Math.random() < dt * 5) { const p = t.ornPos(d, rand(-55, 55), rand(95, 112), 30), [x, y] = t.P(p.x, p.y, p.z); t.sparkle(x, y, 2); }
      if (!o.open) o.did = false; if ((o.cd -= dt) <= 0) { o.hold = 3.2; o.cd = rand(22, 38); }
    },
    tap(t, d, o) { o.hold = o.hold > 0 ? 0 : 4; o.cd = 25; },
  },
  clam: {
    tick(t, d, dt, o) {
      o.rest = Math.max(0, (o.rest ?? 1) - dt); o.open ??= 0;
      if (o.snap) { o.open = Math.max(0, o.open - dt * 7); if (!o.open) { o.snap = false; o.rest = rand(3, 6); } }
      else if (!o.rest) o.open = Math.min(1, o.open + dt * .28);
      if (o.open > .75 && !o.snap) { const m = t.ornPos(d, 0, 90, 50); for (const f of t.fish) if (!(f.action && f.action.def.lock) && Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z) < f.L * .5 + 95 * d.k) { this.shut(t, d, o, f); break; } }
      if ((o.cd -= dt) <= 0) { if (o.open > .7) send(t, d, () => [t.ornPos(d, 0, 125, 60)], () => {}); o.cd = rand(6, 14); }
    },
    shut(t, d, o, f) { o.snap = true; puff(t, d, 0, 80, 70, 16, 4, 14, 40); if (f) { f.task = null; f.vy += 120; if (!f.action) t.act(f, 'dash'); } },
    tap(t, d, o) { if (o.open > .2) this.shut(t, d, o); else { o.rest = 0; o.snap = false; o.open = Math.max(o.open, .05); puff(t, d, 0, 60, 70, 5); } },
  },
  ship: {
    tick(t, d, dt, o) { o.glow = .1 + t.night * .8; if ((o.cd -= dt) <= 0) { peek(t, d); o.cd = rand(14, 24); } if (Math.random() < dt * .5) puff(t, d, rand(-60, 60), 110, 0, 1, 3, 8); },
    tap(t, d, o) { puff(t, d, 22, 80, 50, 14, 4, 13, 34); if (peek(t, d)) o.cd = 18; },
  },
  volcano: {
    tick(t, d, dt, o) {
      const W = (o.st || 0) ? 1 : 0; o.rumble = (o.rumble || 0) + (W - (o.rumble || 0)) * Math.min(1, dt * 4);
      const g = o.st === 2 ? 1.3 : o.st === 1 ? .9 : .42 + Math.sin(t.t * 1.7 + d.ph) * .1 + t.night * .25; o.glow = (o.glow ?? .4) + (g - (o.glow ?? .4)) * Math.min(1, dt * 5);
      if (o.st) {
        o.tm -= dt;
        if (o.st === 1) { if (Math.random() < dt * 12) puff(t, d, 0, 205, 0, 1, 3, 8, 22); if (o.tm <= 0) { o.st = 2; o.tm = 2.2; const p = t.placeOf(d); for (const f of t.fish) if (!f.action && !f.petting && Math.hypot(f.x - p.x, f.z - p.z) < 260) { f.task = null; f.vy += 90; t.act(f, 'dash'); } } }
        else { o.acc = (o.acc || 0) + dt * 46; while (o.acc > 1) { o.acc--; puff(t, d, 0, 205, 0, 1, 5, 18, 26); if (Math.random() < .5) { const p = t.ornPos(d, rand(-16, 16), 208, rand(-16, 16)); t.embers.push({ x: p.x, y: p.y, z: p.z, vx: rand(-130, 130), vy: rand(230, 440) * Math.sqrt(d.k), vz: rand(-90, 90), r: rand(5, 11) * d.k, life: rand(1.6, 2.8) }); } } if (o.tm <= 0) { o.st = 0; o.cd = rand(40, 65); } }
      } else { if (Math.random() < dt * 1.5) puff(t, d, 0, 205, 0, 1, 2, 6, 14); if ((o.cd -= dt) <= 0) { o.st = 1; o.tm = 1.6; } }
    },
    tap(t, d, o) { if (!o.st) { o.st = 1; o.tm = 1.1; } },
  },
};
export function tickOrnament(t, d, dt) { const o = d.o ||= { cd: rand(3, 9) }; o.t = t.t; DO[d.item.orn].tick(t, d, dt, o); }
export function tapOrnament(t, d) { DO[d.item.orn].tap(t, d, d.o ||= { cd: 5 }); }

// moves the ornaments use (merged into ACTIONS in tank.js)
const ez = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, mix = (a, b, t) => a + (b - a) * t;
const turnTo = (f, y, k) => { const d = ((y - f.yaw) % 6.2832 + 9.4248) % 6.2832 - 3.1416; f.yaw += d * k; };
const outYaw = f => f.face > 0 ? -.95 : Math.PI + .95; // three-quarters toward the viewer, so the drawing still shows
const bump = (p, a, b) => clamp(Math.min(p / a, (1 - p) / b), 0, 1);
export const ORN_ACTIONS = {
  through: { lock: true, mods: (f, p, a) => ({ s: 1 - (1 - a.s) * ez(bump(p, .22, .25)), amp: 1.6 }),
    update(t, f, a, dt) { const p = a.p; f.x = mix(a.x0, a.x1, ez(Math.min(1, p * 4))); f.y = mix(a.y0, a.y1, ez(Math.min(1, p * 4))); f.z = mix(a.z0, a.z1, p); turnTo(f, outYaw(f), Math.min(1, dt * 5)); if (Math.random() < dt * 4) t.bubble(f.x, f.y, f.z, rand(3, 7)); } },
  peek: { lock: true, mods: (f, p, a) => ({ s: 1 - (1 - a.s) * ez(bump(p, .12, .1)), amp: .7 }),
    update(t, f, a, dt) {
      const p = a.p, K = [[0, 0], [.14, -.1], [.24, .42], [.36, .42], [.42, -.12], [.54, -.12], [.64, .6], [.78, .6], [1, 1.9]];
      let i = 1; while (i < K.length - 1 && K[i][0] < p) i++; const off = mix(K[i - 1][1], K[i][1], ez(clamp((p - K[i - 1][0]) / (K[i][0] - K[i - 1][0]), 0, 1))) * f.L * a.s, q = ez(Math.min(1, p / .14)), y = outYaw(f);
      f.x = mix(a.x0, a.hx + Math.cos(y) * off, q); f.y = mix(a.y0, a.hy + Math.sin(t.t * 2) * 3, q) + Math.max(0, p - .8) * 260; f.z = Math.max(30, mix(a.z0, a.hz + Math.sin(y) * off, q)); turnTo(f, y, Math.min(1, dt * 6));
    } },
  ride: { lock: true, mods: (f, p) => ({ rot: Math.sin(p * 14) * .28 * (1 - p), amp: 1.8, dyaw: ez(p) * 6.2832 }),
    update(t, f, a) { const q = ez(Math.min(1, a.p * 4)); f.x = mix(a.x0, a.x1, q) + Math.sin(a.p * 11) * 26 * Math.min(1, a.p * 5); f.z = mix(a.z0, a.z1, q); f.y = mix(a.y0, t.TH - f.H * .5 - 14, ez(a.p)); if (a.p > .92 && !a.hrt) { a.hrt = 1; t.heartAt(f); } } },
  tumble: { dur: 1.7, slow: .2, mods: (f, p, a) => ({ rot: -ez(p) * 6.2832 * a.dir, amp: .6 }) },
};
