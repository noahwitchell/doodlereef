// The aquarium: flat drawings as billboards inside a real 3D box (perspective camera),
// with wavy slice-warped swimming, special moves, petting, food and a hoop.
import { ORN, ORN_ACTIONS, tickOrnament, tapOrnament } from './ornaments.js';
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const FOG = [14, 56, 80];
const fogCol = (rgb, f) => `rgb(${Math.round(lerp(rgb[0], FOG[0], f))},${Math.round(lerp(rgb[1], FOG[1], f))},${Math.round(lerp(rgb[2], FOG[2], f))})`;

// ---------- special moves ----------
// mods(f, p) returns offsets applied while drawing; lock = the move drives position itself.
const ACTIONS = {
  spin: { dur: 1.1, slow: .4, mods: (f, p) => ({ dyaw: ease(p) * TAU }) },
  flip: { dur: 1.2, slow: .3, mods: (f, p) => ({ rot: -ease(p) * TAU * f.face, dy: Math.sin(Math.PI * p) * f.L * .5 }) },
  twirl: { dur: 1.7, slow: .2, mods: (f, p) => { const a = ease(p) * TAU, R = f.L * .65; return { dx: Math.sin(a) * R * f.face, dy: (1 - Math.cos(a)) * R, rot: -a * f.face }; } },
  puff: { dur: 1.8, slow: 0, mods: (f, p) => { const k = p < .2 ? ease(p / .2) : p < .75 ? 1 : 1 - ease((p - .75) / .25); return { s: 1 + .55 * k, sy: 1 + .25 * k, amp: 1 - .85 * k }; },
    at: { .75: (t, f) => t.burst(f, 10) } },
  dash: { dur: 1.2, slow: 0, mods: (f, p) => ({ amp: 3, sx: 1 + .2 * Math.sin(Math.PI * p) }),
    update: (t, f, a, dt) => { f.x += f.face * Math.sin(Math.PI * a.p) * t.TW * .75 * dt; f.vx = f.face * f.speed; if (Math.random() < .5) t.bubble(f.x - f.face * f.L * .5, f.y, f.z, rand(3, 6)); } },
  wiggle: { dur: 1.5, slow: .1, mods: (f, p) => ({ amp: 4, rot: Math.sin(p * TAU * 4) * .28, dy: Math.abs(Math.sin(p * TAU * 2)) * f.L * .18 }) },
  boop: { dur: 2.1, slow: 0, mods: (f, p) => ({ dz: -(f.z - 12) * Math.sin(Math.PI * Math.min(1, p * 1.15)) }),
    at: { .5: (t, f) => t.ring(f) } },
  bubbles: { dur: 1.6, slow: .2, mods: (f, p) => ({ s: 1 + .06 * Math.sin(p * 50), amp: .5 }),
    update: (t, f, a) => { if (a.p < .65 && Math.random() < .7) t.bubble(f.x + f.face * f.L * .48, f.y + f.H * .05, f.z, rand(4, 11), f.face * rand(30, 90)); } },
  hearts: { dur: 1.8, slow: .2, mods: (f, p) => ({ dyaw: ease(p) * TAU * 2, s: 1 + .12 * Math.sin(Math.PI * p) }),
    update: (t, f, a) => { if (Math.random() < .18) t.heartAt(f); } },
  gulp: { dur: .35, slow: .5, mods: (f, p) => ({ s: 1 + .14 * Math.sin(Math.PI * p) }) },
  content: { dur: 1.0, slow: .1, mods: (f, p) => ({ amp: 3, rot: Math.sin(p * TAU * 3) * .15 * (1 - p) }) },
  // leaps: position is driven by the arc
  leap: { lock: true, mods: (f, p, a) => ({ rot: -Math.atan2(a.peakY - a.y0 === 0 ? 0 : (a.peakY - a.y0) * 4 * (1 - 2 * p), Math.abs(a.x1 - a.x0) || 1) * f.face, amp: 1.5 }),
    update: (t, f, a) => {
      f.x = lerp(a.x0, a.x1, a.p);
      f.y = a.y0 + (a.peakY - a.y0) * 4 * a.p * (1 - a.p);
      if (a.z1 != null) f.z = lerp(a.zs, a.z1, Math.min(1, a.p * 3));
    } },
  ...ORN_ACTIONS,
  drop: { lock: true, dur: 1.1, mods: (f, p) => ({ rot: Math.sin(p * 9) * .2 * (1 - p), amp: 2 }),
    update: (t, f, a) => { f.y = lerp(a.y0, a.y1, ease(a.p)); } },
};

// How each kind of creature moves. games = joins hoop / ball / pearl race.
const SPECIES = {
  fish: { speed: 1, yaw: true, pitch: 1, games: true },
  turtle: { speed: .55, yaw: true, pitch: .6, games: true },
  seahorse: { speed: .32, yaw: true, pitch: .15, games: true, tall: true },
  jelly: { speed: .3, yaw: false, pitch: 0, games: false, tall: true },
  crab: { speed: .5, yaw: false, pitch: 0, games: false, tall: true, floor: true },
  octopus: { speed: .4, yaw: false, pitch: 0, games: false, tall: true },
};
const spOf = f => SPECIES[f.item.species] || SPECIES.fish;
export { ACTIONS, SPECIES, spOf, clamp, lerp, rand, TAU, heart, star };
export class Tank {
  constructor(canvas, hooks = {}) {
    this.c = canvas; this.hooks = hooks;
    this.initGfx();
    this.TH = 900; this.TD = 760; this.cd = 1500; this.camY = 520; this.camX = 0; this.top = 260;
    this.fish = []; this.decor = []; this.food = []; this.bubbles = []; this.drops = []; this.fx = [];
    this.hoop = { on: false, x: 0, y: 0, z: 0, R: 70, cd: 4, tricks: 0 };
    this.toys = { ball: false, wand: false, pearl: false };
    this.ball = null; this.ballCd = 2; this.playB = []; this.popped = 0;
    this.chest = { open: 0, want: 0, pearl: null, closeT: 0, wins: 0 };
    this.embers = []; this.night = 0; this.nightOn = false;       // volcano sparks; night 0..1
    this.laser = { x: 0, y: 0, z: 0, on: false, heat: 0 };          // the dot fish chase
    this.flow = 0; this.lean = 0;                                  // current: sideways push, and how far plants lean
    this.decorate = false; this.sel = null; this.t = 0; this.aer = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.bindPointer();
    this.last = performance.now();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  initGfx() {
    this.ctx = this.c.getContext('2d');
    this.scr = document.createElement('canvas'); this.sctx = this.scr.getContext('2d');
    this.scr2 = document.createElement('canvas'); this.sctx2 = this.scr2.getContext('2d');
  }

  // ---------- camera / projection ----------
  resize() {
    const dpr = this.dpr = Math.min(2, devicePixelRatio || 1);
    const W = this.W = this.c.clientWidth, H = this.H = this.c.clientHeight;
    this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr);
    this.surf = Math.max(90, H * .2);              // screen y of the front water line
    this.s0 = (H - this.surf) / this.TH;            // front-glass scale
    this.TW = Math.max(520, W / this.s0);           // tank width in world units (fills the screen)
    this.TD = clamp(this.TW * .6, 380, 760);       // shallower tank on narrow screens
    this.camX = clamp(this.camX, -this.TW * .12, this.TW * .12);
    this.F = this.s0 * this.cd;
    this.vy = H - this.camY * this.s0;
    this.cx = W / 2;
    this.L = clamp(this.TW * .15, 110, 200);        // base fish length
    const hf = this.hoopFrac || { x: .18, z: .3 };
    this.hoop.x = this.TW * hf.x; this.hoop.z = this.TD * hf.z; this.hoop.y = this.TH + this.hoop.R + 30;
    if (!this.env || Math.abs(this.env.TW - this.TW) > 1) this.buildEnv();
    for (const f of this.fish) this.sizeFish(f);
  }
  P(x, y, z) { const s = this.F / (z + this.cd); return [this.cx + (x - this.camX) * s, this.vy - (y - this.camY) * s, s]; }
  floorAt(sx, sy) { // screen -> floor (y=0) point
    let s = (sy - this.vy) / this.camY;
    const smin = this.F / (this.TD - 20 + this.cd), smax = this.F / (20 + this.cd);
    s = clamp(s, smin, smax);
    return { x: clamp(this.camX + (sx - this.cx) / s, -this.TW / 2 + 40, this.TW / 2 - 40), z: this.F / s - this.cd };
  }
  setHoopPos(fx, fz) { this.hoopFrac = { x: fx, z: fz }; this.hoop.x = this.TW * fx; this.hoop.z = this.TD * fz; }
  planeAt(sx, sy, Y) { // screen -> point on the horizontal plane at height Y
    let s = (this.vy - sy) / Math.max(1, Y - this.camY);
    const smin = this.F / (this.TD - 60 + this.cd), smax = this.F / (60 + this.cd);
    s = clamp(s, smin, smax);
    return { x: clamp(this.camX + (sx - this.cx) / s, -this.TW / 2 + 90, this.TW / 2 - 90), z: this.F / s - this.cd };
  }
  fog(z) { return clamp(z / this.TD, 0, 1) * .55; }

  // ---------- environment ----------
  buildEnv() {
    const TW = this.TW, TD = this.TD, kelp = [], rocks = [], caus = [];
    const n = Math.round(TW / 170);
    for (let i = 0; i < n; i++) {
      const back = Math.random() < .75;
      kelp.push({ x: rand(-.48, .48) * TW, z: back ? rand(.62, .97) * TD : rand(.15, .5) * TD, h: rand(.35, .75) * this.TH,
        w: rand(14, 26), ph: rand(0, TAU), hue: rand(95, 150), n: 10 });
    }
    for (let i = 0; i < Math.round(TW / 260) + 2; i++) rocks.push({ x: rand(-.5, .5) * TW, z: rand(.45, .98) * TD, r: rand(40, 110), tone: rand(.7, 1.1), sq: rand(.45, .8) });
    for (let i = 0; i < 70; i++) caus.push({ x: rand(-.5, .5) * TW, z: rand(0, 1) * TD, r: rand(25, 70), ph: rand(0, TAU), sp: rand(.5, 1.3) });
    this.env = { TW, kelp, rocks, caus, rays: [0, 1, 2, 3, 4].map(i => ({ x: (i / 4 - .5) * TW * .9 + rand(-60, 60), z: rand(.2, .9) * TD, w: rand(60, 150), ph: rand(0, TAU) })) };
  }

  // ---------- creatures ----------
  setItems(items, images) {
    const keepF = new Map(this.fish.map(f => [f.item.id, f]));
    const keepD = new Map(this.decor.map(d => [d.item.id, d]));
    this.fish = []; this.decor = [];
    for (const it of items) {
      if (!it.inTank) continue;
      const img = images.get(it.id); if (!img) continue;
      if (it.kind === 'fish') {
        const old = keepF.get(it.id);
        if (old) { old.item = it; old.img = img; this.sizeFish(old); this.fish.push(old); }
        else this.fish.push(this.makeFish(it, img));
      } else this.decor.push(Object.assign(keepD.get(it.id) || { ph: rand(0, TAU) }, { item: it, img }));
    }
    for (const f of this.fish) { // ornament put away while a fish was busy with it
      if (f.task && f.task.d && !this.decor.includes(f.task.d)) f.task = null;
      if (f.action && f.action.d && !this.decor.includes(f.action.d)) { f.action = null; this.retarget(f); }
    }
  }
  makeFish(item, img, enter = false) {
    const f = { item, img, x: rand(-.35, .35) * this.TW, y: rand(.25, .7) * this.TH, z: rand(.15, .85) * this.TD,
      vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0, tt: 0, turn: 1, face: 1, ph: rand(0, TAU), action: null,
      petting: false, lean: 0, eatCd: 0, full: 0, task: null, sc: null, fed: 0 };
    this.sizeFish(f);
    const sp = spOf(f);
    f.speed = rand(.35, .6) * f.L * (1.25 - item.size * .2) * sp.speed;
    this.setFace(f, !sp.yaw || Math.random() < .5 ? 1 : -1);
    if (sp.floor) f.y = f.H * .5;
    this.retarget(f);
    if (enter) { f.y = this.TH + f.H; this.act(f, 'drop', { y0: this.TH + f.H, y1: sp.floor ? f.H * .5 : this.TH * .6, dur: sp.floor ? 1.8 : 1.1 }); }
    return f;
  }
  setFace(f, dir) { f.face = dir; f.turn = dir; f.yaw = dir > 0 ? 0 : Math.PI; }
  sizeFish(f) {
    const len = this.L * f.item.size, a = f.img.height / f.img.width;
    const k = Math.min(1, (spOf(f).tall ? 1.9 : 1.15) / a); // tall creatures: limit height
    f.L = len * k; f.H = f.L * a; f.thick = Math.min(f.L, f.H) * .065;
  }
  addFish(item, img) { const f = this.makeFish(item, img, true); this.fish.push(f); return f; }
  retarget(f) {
    const m = f.L * .6, sp = spOf(f);
    if (sp.floor) { // crabs: short scuttles along the sand, sometimes a pause
      const stay = Math.random() < .35;
      f.tx = stay ? f.x : clamp(f.x + rand(-.3, .3) * this.TW, -this.TW / 2 + m, this.TW / 2 - m);
      f.tz = stay ? f.z : rand(40, this.TD - 40); f.ty = f.H * .5; f.tt = rand(2, 5);
      if (stay && !f.action && Math.random() < .5) this.act(f, 'wiggle');
      return;
    }
    if (sp === SPECIES.jelly || sp === SPECIES.octopus) {
      f.tx = clamp(f.x + rand(-200, 200), -this.TW / 2 + m, this.TW / 2 - m);
      f.ty = rand(f.H * .6 + 30, this.TH - f.H * .6 - 40); f.tz = rand(40, this.TD - 40); f.tt = rand(6, 12);
      return;
    }
    f.tx = rand(-this.TW / 2 + m, this.TW / 2 - m); f.ty = rand(f.H * .6 + 30, this.TH - f.H * .6 - 40); f.tz = rand(40, this.TD - 40);
    f.tt = rand(5, 11);
  }
  act(f, type, extra = {}) {
    const def = ACTIONS[type];
    f.action = Object.assign({ type, def, t: 0, p: 0, dur: def.dur || 1, fired: {} }, extra);
  }
  doMove(f) {
    if (f.action && f.action.def.lock) return;
    const m = f.item.move || 'spin';
    if (m === 'jump') return this.leapFrom(f, f.face, null);
    this.act(f, m);
  }
  leapFrom(f, dir, hoop) {
    const D = Math.min(280, this.TW * .22);
    if (!hoop) {
      if (Math.abs(f.x + dir * D) > this.TW / 2 - f.L * .5) dir = -dir;
      this.setFace(f, dir);
      this.act(f, 'leap', { x0: f.x, x1: f.x + dir * D, y0: f.y, peakY: this.TH + f.H * 1.6, dur: 1 + (this.TH - f.y) / this.TH * .6, zs: f.z, z1: null });
    } else {
      this.setFace(f, dir);
      this.act(f, 'leap', { x0: f.x, x1: 2 * this.hoop.x - f.x, y0: f.y, peakY: this.hoop.y, dur: 1.5, zs: f.z, z1: this.hoop.z, hoop: true });
    }
    f.prevY = f.y;
  }

  // ---------- particles ----------
  bubble(x, y, z, r, vx = 0) { this.bubbles.push({ x, y, z, r, vx, vy: rand(70, 120), ph: rand(0, TAU) }); }
  burst(f, n) { for (let i = 0; i < n; i++) this.bubble(f.x + rand(-.4, .4) * f.L, f.y + rand(-.4, .4) * f.H, f.z, rand(4, 12), rand(-60, 60)); }
  splash(x, z, n = 16) {
    for (let i = 0; i < n; i++) this.drops.push({ x, y: this.TH, z, vx: rand(-120, 120), vy: rand(180, 420), vz: rand(-40, 40), r: rand(3, 7) });
    this.fx.push({ type: 'ripple', x, z, t: 0, life: 1.2 });
  }
  ring(f) { const [sx, sy, s] = this.P(f.x, f.y, Math.max(12, f.z - (f.z - 12))); this.fx.push({ type: 'ring', x: sx, y: sy, r: f.L * s * .4, t: 0, life: .7 }); }
  heartAt(f, sx, sy) {
    if (sx == null) { const p = f.sc || { x: this.W / 2, y: this.H / 2, r: 30 }; sx = p.x + rand(-.5, .5) * p.r; sy = p.y - p.r * .3; }
    this.fx.push({ type: 'heart', x: sx, y: sy, vx: rand(-15, 15), vy: rand(-70, -45), t: 0, life: 1.4, s: rand(12, 20) });
  }
  sparkle(sx, sy, n = 10) { for (let i = 0; i < n; i++) this.fx.push({ type: 'spark', x: sx, y: sy, vx: rand(-160, 160), vy: rand(-180, 60), t: 0, life: rand(.6, 1), s: rand(4, 9) }); }
  feedAt(sx) {
    const z = rand(.15, .65) * this.TD, s = this.F / (z + this.cd);
    const x = clamp(this.camX + (sx - this.cx) / s, -this.TW / 2 + 40, this.TW / 2 - 40);
    for (let i = 0; i < 9; i++) this.food.push({ x: x + rand(-40, 40), y: this.TH + rand(0, 40), z: z + rand(-40, 40), vy: -rand(30, 55), ph: rand(0, TAU), rot: rand(0, TAU), life: 14, hue: rand(10, 45) });
    this.fx.push({ type: 'ripple', x, z, t: 0, life: 1 });
  }
  feedRandom() { this.feedAt(rand(.15, .85) * this.W); }

  // ---------- update ----------
  frame(now) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    if (this.c.clientWidth) { this.update(dt); this.draw(); } // resting while the drawing screen is up
    requestAnimationFrame(this.frame);
  }
  update(dt) {
    const TH = this.TH;
    // hoop: send a fish through now and then
    if (this.hoop.on && this.fish.length) {
      this.hoop.cd -= dt;
      if (this.hoop.cd <= 0) {
        const free = this.fish.filter(f => !f.action && !f.task && !f.petting && spOf(f).games);
        if (free.length) this.sendToHoop(free[Math.random() * free.length | 0]);
        this.hoop.cd = rand(7, 13);
      }
    }
    for (const f of this.fish) this.updFish(f, dt);
    this.updToys(dt);
    this.updExtras(dt);
    // food sinks with a little flutter
    for (const k of this.food) {
      k.y += k.vy * dt; k.ph += dt * 3; k.x += Math.sin(k.ph) * 12 * dt; k.rot += dt;
      if (k.y < TH) k.vy = Math.max(k.vy, -38);
      if (k.y <= 6) { k.y = 6; k.vy = 0; k.life -= dt; }
    }
    this.food = this.food.filter(k => k.life > 0 && !k.eaten);
    // bubbles
    this.aer -= dt;
    if (this.aer <= 0 && !this.decor.some(d => d.item.orn === 'filter')) { // loose bubbles until there's a real filter
      this.aer = rand(.08, .22); this.bubble(this.TW * .36 + rand(-6, 6), 10, this.TD * .82, rand(3, 8)); }
    for (const b of this.bubbles) { b.y += b.vy * dt; b.ph += dt * 4; b.x += (Math.sin(b.ph) * 18 + b.vx) * dt; b.vx *= .96; }
    this.bubbles = this.bubbles.filter(b => b.y < TH - 4);
    for (const d of this.drops) { d.vy -= 1100 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; }
    this.drops = this.drops.filter(d => d.y > TH - 10);
    for (const e of this.fx) { e.t += dt; if (e.vx != null) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.type === 'spark') e.vy += 300 * dt; } }
    this.fx = this.fx.filter(e => e.t < e.life);
  }
  sendToHoop(f) { f.task = { type: 'hoop', dir: f.x < this.hoop.x ? 1 : -1, t: 0 }; }

  updFish(f, dt) {
    const a = f.action;
    let slow = 1;
    if (a) {
      a.t += dt; a.p = Math.min(1, a.t / a.dur);
      if (a.def.update) a.def.update(this, f, a, dt);
      if (a.def.at) for (const k in a.def.at) if (a.p >= +k && !a.fired[k]) { a.fired[k] = 1; a.def.at[k](this, f); }
      if (a.type === 'leap' || a.type === 'drop') { // splash when crossing the surface
        const above = f.y > this.TH, was = f.prevY > this.TH;
        if (above !== was) this.splash(f.x, f.z, above ? 12 : 20);
        f.prevY = f.y;
      }
      if (a.p >= 1) {
        f.action = null;
        if (a.hoop) { this.hoop.tricks++; const [sx, sy] = this.P(this.hoop.x, this.hoop.y, this.hoop.z); this.sparkle(sx, sy, 16); f.task = null; this.hooks.onTrick && this.hooks.onTrick(this.hoop.tricks); }
        if (a.type === 'leap' || a.type === 'drop') { f.vx = f.face * f.speed * .6; f.vy = -40; this.retarget(f); }
        else if (a.def.lock) { f.vx = f.face * f.speed * .6; f.vy = 0; f.vz = -f.speed * .3; this.retarget(f); if (a.type === 'ride') this.act(f, 'content'); }
      }
      f.ph += dt * (a.def.lock ? 9 : 6);
      if (a.def.lock) return;
      slow = a.def.slow;
    }
    if (f.petting) {
      f.vx *= .85; f.vy *= .85; f.vz *= .85; f.ph += dt * 3;
      return;
    }
    f.eatCd -= dt; f.full -= dt; f.tt -= dt;
    let tx = f.tx, ty = f.ty, tz = f.tz, sp = f.speed;
    // tasks
    if (this.laser.heat > 0) {
      const q = this.laser, d = Math.hypot(f.x - q.x, f.y - q.y, f.z - q.z);
      f.task = null; tx = q.x - f.face * f.L * .35 + Math.sin(f.item.created || 0) * 50; ty = q.y + Math.cos(f.item.created || 0) * 40; tz = q.z + Math.sin(f.ph * .2) * 30; sp *= f.item.species === 'jelly' ? 1.6 : 2.4; f.tt = .5;
      if (d < f.L * .6 && !f.action && Math.random() < dt * .5) this.act(f, Math.random() < .5 ? 'wiggle' : 'gulp');
    } else if (f.task && f.task.type === 'orn') {
      const k = f.task, q = k.pts[0]; tx = q.x; ty = q.y; tz = q.z; sp *= 1.8; k.t += dt;
      if (Math.hypot(f.x - tx, f.y - clamp(ty, f.H * .5 + 12, this.TH - f.H * .5 - 8), f.z - clamp(tz, 30, this.TD - 30)) < Math.max(30, f.L * .3)) { k.pts.shift(); if (!k.pts.length) { f.task = null; k.done(f); return; } }
      if (k.t > 16) f.task = null;
    } else if (f.task && f.task.type === 'hoop' && this.hoop.on) {
      const D = Math.min(280, this.TW * .22), dir = f.task.dir;
      tx = this.hoop.x - dir * D; ty = this.TH - f.H * .9 - 20; tz = this.hoop.z; sp *= 1.6;
      f.task.t += dt;
      const d = Math.hypot(f.x - tx, f.y - ty, f.z - tz);
      if (d < f.L * .45 && Math.abs(f.turn - dir) < .3) { this.leapFrom(f, dir, true); return; }
      if (d < f.L * .45) tx += dir * 30; // nose around to face the hoop
      if (f.task.t > 14) f.task = null;
    } else if (f.task && f.task.type === 'ball' && this.ball) {
      const b = this.ball;
      tx = b.x - f.face * b.r * .2; ty = Math.min(this.TH - f.H * .5 - 8, Math.min(b.y, this.TH) - b.r - f.H * .25); tz = b.z; sp *= 1.9;
      f.task.t += dt;
      if (Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z) < b.r + f.L * .45 && !b.held && b.y < this.TH + b.r * .4 && b.vy < 150) this.bumpBall(f);
      if (f.task && f.task.t > 10) f.task = null;
    } else if (f.task && f.task.type === 'pearl' && this.chest.pearl) {
      const q = this.chest.pearl;
      tx = q.x - f.face * f.L * .35; ty = q.y; tz = q.z; sp *= 2.1;
      if (q.ready && Math.hypot(f.x - q.x, f.y - q.y, f.z - q.z) < f.L * .5) { this.winPearl(f); return; }
    } else {
      if (f.task) f.task = null;
      const spc = spOf(f);
      let best = null, bd = 1e9;
      if (this.food.length && f.eatCd <= 0 && f.full <= 0) {
        for (const k of this.food) { if (spc.floor && k.y > f.H * 1.2) continue; const d = Math.hypot(k.x - f.x, k.y - f.y, k.z - f.z); if (d < bd) { bd = d; best = k; } }
      }
      // bubble-wand bubbles: chase and pop them
      if (!best && this.playB.length && !spc.floor) {
        let pb = null, pd = this.TW * .7;
        for (const q of this.playB) { const d = Math.hypot(q.x - f.x, q.y - f.y, q.z - f.z); if (d < pd) { pd = d; pb = q; } }
        if (pb) {
          tx = pb.x - f.face * f.L * .3; ty = pb.y; tz = pb.z; sp *= 1.5; f.tt = 1;
          if (pd < f.L * .45 + pb.r) this.popPlay(pb, f);
        }
      }
      if (best) {
        tx = best.x - f.face * f.L * .3; ty = best.y; tz = best.z; sp *= 1.8;
        if (bd < f.L * .45) {
          best.eaten = true; f.eatCd = rand(.3, 1.2); f.fed++;
          if (!f.action) this.act(f, 'gulp');
          if (f.fed % 3 === 0) this.heartAt(f);
          if (f.fed % 6 === 0) f.full = rand(15, 30);
        }
      } else if (f.tt <= 0 || Math.hypot(f.x - tx, f.y - ty, f.z - tz) < f.L * .5) { this.retarget(f); }
    }
    // steering
    const dx = tx - f.x, dy = ty - f.y, dz = tz - f.z, d = Math.hypot(dx, dy, dz) || 1;
    const want = sp * Math.min(1, d / (f.L * 1.2)) * slow;
    const k = Math.min(1, dt * 1.4);
    f.vx += (dx / d * want - f.vx) * k; f.vy += (dy / d * want * .6 - f.vy) * k; f.vz += (dz / d * want * .7 - f.vz) * k;
    f.x += (f.vx + this.flow * .55) * dt; f.y += f.vy * dt; f.z += f.vz * dt;
    this.steerClear(f, dt);
    const mx = this.TW / 2 - f.L * .55;
    if (Math.abs(f.x) > mx) { f.x = Math.sign(f.x) * mx; f.vx = 0; }
    f.y = clamp(f.y, f.H * .5 + 12, this.TH - f.H * .5 - 8); f.z = clamp(f.z, 30, this.TD - 30);
    // heading in the x/z plane (squashed toward side-on so we mostly see the drawing)
    if (Math.hypot(f.vx, f.vz) > 8) {
      const target = Math.atan2(f.vz * .55, f.vx);
      const diff = ((target - f.yaw) % TAU + TAU * 1.5) % TAU - Math.PI;
      f.yaw += clamp(diff, -dt * 2.6, dt * 2.6);
      f.yaw = ((f.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
    }
    const spc = spOf(f);
    if (!spc.yaw) f.yaw = 0;
    if (spc.floor) { f.y = f.H * .5 + Math.abs(Math.sin(f.ph * 1.5)) * 3 * Math.min(1, Math.hypot(f.vx, f.vz) / 20); f.vy = 0; }
    f.turn = Math.cos(f.yaw); if (Math.abs(f.turn) > .25) f.face = Math.sign(f.turn);
    f.ph += dt * (spc === SPECIES.jelly || spc === SPECIES.octopus ? 1.8 : spc.floor ? 2 + Math.hypot(f.vx, f.vz) / f.L * 8 : 3 + Math.hypot(f.vx, f.vy) / f.L * 4);
  }

  // swim around ornaments instead of through them
  steerClear(f, dt) {
    const fl = spOf(f).floor;
    for (const d of this.decor) {
      if (!d.item.orn || (f.task && f.task.d === d)) continue;
      const p = this.placeOf(d), dep = ORN[d.item.orn].dep * d.k;
      const dx = (f.x - p.x) / (d.w * .5 + f.L * .3), dy = fl ? 0 : (f.y - d.h * .4) / (d.h * .6 + f.H * .4), dz = (f.z - p.z) / (dep * .5 + 35), e = Math.hypot(dx, dy, dz);
      if (e >= 1) continue;
      const push = (1 - e) * 420 * dt;
      if (!fl) f.y += push; f.x += Math.sign(dx || 1) * push * (fl ? 1 : .5); f.z += Math.sign(dz || 1) * push * .5;
      if (e < .7) f.tt = Math.min(f.tt, .2);
    }
  }
  // ---------- ornaments ----------
  ornPos(d, x, y, z) { const p = this.placeOf(d), k = d.k; return { x: p.x + (d.item.place.flip ? -x : x) * k, y: y * k, z: p.z - z * k }; }
  // a swipe with the Current toy: pushes everything sideways
  push(v) {
    this.flow = lerp(this.flow, clamp(v, -950, 950), .35);
    if (Math.abs(this.flow) > 380) for (const f of this.fish) if (!f.action && !f.petting && Math.random() < .12) { f.task = null; this.act(f, 'tumble', { dir: Math.sign(this.flow), dur: rand(1.3, 2.1) }); }
  }
  updExtras(dt) {
    for (const d of this.decor) if (d.item.orn) tickOrnament(this, d, dt);
    this.night += clamp((this.nightOn ? 1 : 0) - this.night, -dt * .7, dt * .7);
    if (!this.laser.on) this.laser.heat = Math.max(0, this.laser.heat - dt);
    const w = this.flow; this.flow *= Math.max(0, 1 - 1.1 * dt); if (Math.abs(this.flow) < 2) this.flow = 0;
    this.lean += (w * .22 - this.lean) * Math.min(1, dt * 2.5);
    if (Math.abs(w) > 150) {
      for (const k of this.food) k.x = clamp(k.x + w * .6 * dt, -this.TW / 2 + 10, this.TW / 2 - 10);
      for (const q of this.playB) q.x += w * .7 * dt;
      if (this.ball && !this.ball.held) this.ball.vx += w * .9 * dt;
      if (Math.random() < Math.abs(w) / 900 * dt * 40) this.bubbles.push({ x: -Math.sign(w) * this.TW * .5 + rand(0, .7) * this.TW * Math.sign(w), y: rand(.1, .95) * this.TH, z: rand(.05, .9) * this.TD, r: rand(2, 6), vx: w, vy: rand(20, 60), ph: rand(0, TAU) });
    }
    for (const e of this.embers) { e.vy -= 190 * dt; e.vx *= 1 - .8 * dt; e.vz *= 1 - .8 * dt; e.x += (e.vx + w * .5) * dt; e.y += e.vy * dt; e.z = clamp(e.z + e.vz * dt, 10, this.TD - 10); e.life -= dt; if (e.y < 6) { e.y = 6; e.vy = 0; } }
    this.embers = this.embers.filter(e => e.life > 0 && e.y < this.TH);
  }
  laserAt(sx, sy) {
    const L = this.laser; let z = this.TD * .4, fy = this.P(0, 0, z)[1];
    if (sy > fy) { const q = this.floorAt(sx, sy); L.x = q.x; L.y = 8; L.z = q.z; }
    else { const s = this.F / (z + this.cd); L.x = clamp(this.camX + (sx - this.cx) / s, -this.TW / 2 + 30, this.TW / 2 - 30); L.y = clamp(this.camY + (this.vy - sy) / s, 8, this.TH - 40); L.z = z; }
    L.heat = .9;
  }
  drawLaser(g) {
    const L = this.laser; if (L.heat <= 0) return;
    const [x, y, s] = this.P(L.x, L.y, L.z), r = (13 + Math.sin(this.t * 30) * 1.5) * s, a = Math.min(1, L.heat * 2), gr = g.createRadialGradient(x, y, 0, x, y, r * 3.2);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(.16, `rgba(255,90,90,${a})`); gr.addColorStop(.4, `rgba(255,30,50,${a * .45})`); gr.addColorStop(1, 'rgba(255,0,40,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3.2, 0, TAU); g.fill();
  }

  // ---------- toys ----------
  setToy(id, on) {
    if (id === 'hoop') { this.hoop.on = on; this.hoop.cd = 1.5; return; }
    this.toys[id] = on;
    if (id === 'night') { this.nightOn = on; return; }
    if (id === 'laser' && !on) { this.laser.on = false; this.laser.heat = 0; }
    if (id === 'ball') this.ball = on ? { x: 0, y: this.TH - 20, z: this.TD * .3, vx: 0, vy: 0, vz: 0, r: 46, rot: 0, rally: 0, calm: 0 } : null;
    if (id === 'wand' && !on) this.playB.length = 0;
    if (id === 'pearl' && !on) { this.chest.pearl = null; this.chest.want = 0; this.chest.open = 0; }
    if (!on) for (const f of this.fish) if (f.task && f.task.type === id) f.task = null;
  }
  chestPos() { return { x: this.TW * .27, z: this.TD * .3, w: 150, h: 95 }; }
  gamers() { return this.fish.filter(f => spOf(f).games && !f.petting && !(f.action && f.action.def.lock)); }
  updToys(dt) {
    const TH = this.TH, b = this.ball;
    if (b) {
      const yf = TH - b.r * .35;
      if (b.held) { b.vx *= 1 - 6 * dt; b.vy *= 1 - 6 * dt; } // in your hand: a pause before letting go means no throw
      else if (b.y > TH) { b.vy -= 950 * dt; b.vx *= 1 - .2 * dt; b.vz *= 1 - .2 * dt; }
      else { b.vy += (Math.min(1400, (yf - b.y) * 9) - b.vy * 3) * dt; b.vx *= 1 - 1.4 * dt; b.vz *= 1 - 1.4 * dt; }
      const wasAir = b.y > TH;
      if (!b.held) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rot += b.vx * dt / b.r; }
      if (wasAir && b.y <= TH && b.vy < -200) this.splash(b.x, b.z, 18);
      const mx = this.TW / 2 - b.r; if (Math.abs(b.x) > mx) { b.x = Math.sign(b.x) * mx; b.vx *= -.6; }
      if (b.z < b.r) { b.z = b.r; b.vz *= -.6; } if (b.z > this.TD - b.r) { b.z = this.TD - b.r; b.vz *= -.6; }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
      // rally ends once the ball has settled back on the water
      if (b.y < TH && Math.abs(b.vy) < 25 && Math.abs(b.y - yf) < 8) { b.calm += dt; if (b.calm > 1.2) b.rally = 0; } else b.calm = 0;
      this.ballCd -= dt;
      if (this.ballCd <= 0 && !this.fish.some(f => f.task && f.task.type === 'ball')) {
        const free = this.gamers().filter(f => !f.task && !f.action);
        if (free.length) {
          free.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z));
          free[0].task = { type: 'ball', t: 0 };
        }
        this.ballCd = rand(2.5, 5);
      }
    }
    for (const q of this.playB) { q.y += q.vy * dt; q.ph += dt * 3; q.x += Math.sin(q.ph) * 22 * dt; }
    this.playB = this.playB.filter(q => { if (q.y > TH - q.r) { this.fx.push({ type: 'ripple', x: q.x, z: q.z, t: 0, life: .6 }); return false; } return !q.popped; });
    const c = this.chest;
    if (this.toys.pearl) {
      c.open += clamp(c.want - c.open, -dt * 2.5, dt * 2.5);
      if (c.closeT > 0) { c.closeT -= dt; if (c.closeT <= 0) c.want = 0; }
      const q = c.pearl;
      if (q) {
        if (q.y < TH * .42) q.y += 80 * dt; else q.ready = true;
        if (q.y > this.chestPos().h + 40) q.ready = true;
        q.x += Math.sin(this.t * 1.5) * 8 * dt;
        if (q.ready && !q.called) { q.called = true; for (const f of this.gamers()) if (!f.task) f.task = { type: 'pearl', t: 0 }; }
      }
    }
  }
  bumpBall(f) {
    const b = this.ball;
    b.vy = rand(560, 700); b.vx = clamp((b.x - f.x) * 2.2, -220, 220) + rand(-70, 70); b.vz = rand(-40, 40);
    b.rally++; f.task = null; if (!f.action) this.act(f, 'gulp');
    if (b.rally >= 2) this.hooks.onRally && this.hooks.onRally(b.rally);
    this.ballCd = rand(.2, .7);
  }
  tossBall() { const b = this.ball; b.vy = 680; b.vx = rand(-160, 160); b.rally = 0; if (b.y < this.TH) this.splash(b.x, b.z, 10); this.ballCd = .3; }
  wandAt(sx, sy) {
    const z = this.TD * .22, s = this.F / (z + this.cd);
    const x = clamp(this.camX + (sx - this.cx) / s, -this.TW / 2 + 30, this.TW / 2 - 30);
    const y = clamp(this.camY + (this.vy - sy) / s, 30, this.TH - 60);
    this.playB.push({ x: x + rand(-8, 8), y, z: z + rand(-20, 20), r: rand(14, 26), vy: rand(28, 50), ph: rand(0, TAU) });
    if (this.playB.length > 40) this.playB.shift();
  }
  popPlay(q, f) {
    q.popped = true; this.popped++;
    const [sx, sy, s] = this.P(q.x, q.y, q.z);
    this.fx.push({ type: 'ring', x: sx, y: sy, r: q.r * s, t: 0, life: .4 });
    if (Math.random() < .35) this.heartAt(f);
    if (this.popped % 15 === 0) this.hooks.onPop && this.hooks.onPop(this.popped);
  }
  openChest() {
    const c = this.chest; if (c.pearl || c.open > .1) return;
    const p = this.chestPos();
    c.want = 1; c.pearl = { x: p.x, y: p.h * .7, z: p.z, ready: false, called: false };
  }
  winPearl(f) {
    const c = this.chest, q = c.pearl;
    c.pearl = null; c.closeT = 1.4; c.wins++;
    const [sx, sy] = this.P(q.x, q.y, q.z); this.sparkle(sx, sy, 20);
    for (const o of this.fish) if (o.task && o.task.type === 'pearl') o.task = null;
    this.doMove(f);
    this.hooks.onPearl && this.hooks.onPearl(f.item.name);
  }
  hitBall(x, y) { const b = this.ball; if (!b) return false; const [bx, by, s] = this.P(b.x, b.y, b.z); return Math.hypot(x - bx, y - by) < b.r * s * 1.3 + 8; }
  hitChest(x, y) {
    if (!this.toys.pearl) return false;
    const p = this.chestPos(), [cx, cy, s] = this.P(p.x, p.h / 2, p.z);
    return Math.abs(x - cx) < p.w * s * .6 + 8 && Math.abs(y - cy) < p.h * s * .7 + 8;
  }
  drawBall2D() {
    const g = this.ctx, b = this.ball, [sx, sy, s] = this.P(b.x, b.y, b.z), r = b.r * s;
    const cols = ['#ff5d73', '#fff3e8', '#3a8dff', '#fff3e8', '#ffc93c', '#fff3e8'];
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, r, b.rot + i * TAU / 6, b.rot + (i + 1) * TAU / 6); g.fillStyle = cols[i]; g.fill(); }
    g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke();
  }
  drawChest2D() {
    const g = this.ctx, p = this.chestPos(), [sx, sy, s] = this.P(p.x, 0, p.z), w = p.w * s, h = p.h * s;
    g.fillStyle = '#8a5a2b'; g.fillRect(sx - w / 2, sy - h * .7, w, h * .7);
    g.save(); g.translate(sx, sy - h * .7); g.rotate(-this.chest.open * .9); g.fillStyle = '#9b6a35'; g.fillRect(-w / 2, -h * .3, w, h * .3); g.restore();
    const q = this.chest.pearl;
    if (q) { const [px, py, ps] = this.P(q.x, q.y, q.z); g.beginPath(); g.arc(px, py, 14 * ps, 0, TAU); g.fillStyle = '#fff6fb'; g.fill(); }
  }

  // ---------- drawing ----------
  draw() {
    const g = this.ctx, W = this.W, H = this.H, TW = this.TW, TD = this.TD, TH = this.TH, top = TH + this.top, t = this.t;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // room behind/above the tank
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0a131a'); gr.addColorStop(1, '#06222f');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const L = -TW / 2, R = TW / 2;
    const quad = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => { const q = this.P(...p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.fillStyle = fill; g.fill(); };
    // glass box above water (air)
    quad([[L, TH, TD], [R, TH, TD], [R, top, TD], [L, top, TD]], '#13232e');
    quad([[L, TH, 0], [L, TH, TD], [L, top, TD], [L, top, 0]], '#0f1d26');
    quad([[R, TH, 0], [R, TH, TD], [R, top, TD], [R, top, 0]], '#0f1d26');
    // back wall (water)
    const [, byTop] = this.P(0, TH, TD), [, byBot] = this.P(0, 0, TD);
    gr = g.createLinearGradient(0, byTop, 0, byBot); gr.addColorStop(0, '#2d8fae'); gr.addColorStop(.5, '#1a6585'); gr.addColorStop(1, '#13465d');
    quad([[L, 0, TD], [R, 0, TD], [R, TH, TD], [L, TH, TD]], gr);
    // side walls
    const sideGrad = x => { const [ax] = this.P(x, 0, 0), [bx] = this.P(x, 0, TD); const s = g.createLinearGradient(ax, 0, bx, 0); s.addColorStop(0, '#1f6f8d'); s.addColorStop(1, '#155470'); return s; };
    quad([[L, 0, 0], [L, 0, TD], [L, TH, TD], [L, TH, 0]], sideGrad(L));
    quad([[R, 0, 0], [R, 0, TD], [R, TH, TD], [R, TH, 0]], sideGrad(R));
    // floor (sand)
    const [, fyFront] = this.P(0, 0, 0), [, fyBack] = this.P(0, 0, TD);
    gr = g.createLinearGradient(0, fyBack, 0, fyFront); gr.addColorStop(0, fogCol([196, 170, 128], .55)); gr.addColorStop(1, '#e3cc9e');
    quad([[L, 0, 0], [R, 0, 0], [R, 0, TD], [L, 0, TD]], gr);
    // sand ripples + caustics
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const c of this.env.caus) {
      const v = Math.sin(t * c.sp + c.ph) * .5 + Math.sin(t * c.sp * 1.7 + c.ph * 2) * .5;
      if (v < .1) continue;
      const [sx, sy, s] = this.P(c.x + Math.sin(t * .3 + c.ph) * 20, 0, c.z);
      g.globalAlpha = v * .13 * (1 - this.fog(c.z));
      g.beginPath(); g.ellipse(sx, sy, c.r * s, c.r * s * .3, 0, 0, TAU); g.fillStyle = '#e8fbff'; g.fill();
    }
    g.restore();
    // shadows on the floor
    for (const f of this.fish) {
      const [sx, sy, s] = this.P(f.x, 0, f.z), h = clamp(1 - f.y / TH, 0, 1);
      g.beginPath(); g.ellipse(sx, sy, f.L * .45 * s * (.6 + h * .4), f.L * .08 * s, 0, 0, TAU); g.fillStyle = `rgba(40,50,40,${.07 + h * .18})`; g.fill();
    }
    for (const d of this.decor) {
      const p = this.placeOf(d), [sx, sy, s] = this.P(p.x, 0, p.z);
      g.beginPath(); g.ellipse(sx, sy, d.w * .45 * s, d.w * .07 * s, 0, 0, TAU); g.fillStyle = 'rgba(40,50,40,.22)'; g.fill();
    }
    // surface underside
    gr = g.createLinearGradient(0, this.P(0, TH, 0)[1], 0, byTop); gr.addColorStop(0, 'rgba(150,230,245,.55)'); gr.addColorStop(1, 'rgba(90,190,215,.25)');
    quad([[L, TH, 0], [R, TH, 0], [R, TH, TD], [L, TH, TD]], gr);
    g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(220,250,255,.18)'; g.lineWidth = 2;
    for (let i = 1; i < 7; i++) {
      const z = TD * i / 7; g.beginPath();
      for (let j = 0; j <= 24; j++) { const x = L + TW * j / 24; const [sx, sy] = this.P(x, TH + Math.sin(x * .01 + t * 1.3 + i) * 6, z); j ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }
      g.stroke();
    }
    g.restore();

    // ---- sorted billboards (far to near) ----
    const list = [];
    for (const r of this.env.rocks) list.push({ z: r.z, f: () => this.drawRock(r) });
    for (const k of this.env.kelp) list.push({ z: k.z, f: () => this.drawKelp(k) });
    for (const d of this.decor) { const p = this.placeOf(d); list.push({ z: p.z, f: () => this.drawDecor(d, p) }); }
    for (const f of this.fish) list.push({ z: f.z + (f.action && f.action.type === 'boop' ? ACTIONS.boop.mods(f, f.action.p).dz : 0), f: () => this.drawFish(f) });
    for (const k of this.food) list.push({ z: k.z, f: () => this.drawFood(k) });
    for (const b of this.bubbles) list.push({ z: b.z, f: () => this.drawBubble(b) });
    for (const e of this.embers) list.push({ z: e.z, f: () => { const [x, y, s] = this.P(e.x, e.y, e.z); g.beginPath(); g.arc(x, y, e.r * s, 0, TAU); g.fillStyle = '#ff9a40'; g.fill(); } });
    for (const d of this.drops) list.push({ z: d.z, f: () => this.drawDrop(d) });
    for (const q of this.playB) list.push({ z: q.z, f: () => this.drawBubble(q) });
    if (this.ball) list.push({ z: this.ball.z, f: () => this.drawBall2D() });
    if (this.toys.pearl) list.push({ z: this.chestPos().z, f: () => this.drawChest2D() });
    if (this.hoop.on) { list.push({ z: this.hoop.z + 1, f: () => this.drawHoop(true) }); list.push({ z: this.hoop.z - 1, f: () => this.drawHoop(false) }); }
    list.sort((a, b) => b.z - a.z);
    for (const it of list) it.f();

    // light rays
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const r of this.env.rays) {
      const a = (Math.sin(t * .4 + r.ph) * .5 + .5) * .07 + .02;
      const [x1, y1, s1] = this.P(r.x, TH, r.z), [x2, y2, s2] = this.P(r.x - 260, 0, r.z);
      const lg = g.createLinearGradient(x1, y1, x2, y2); lg.addColorStop(0, `rgba(200,245,255,${a})`); lg.addColorStop(1, 'rgba(200,245,255,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(x1 - r.w * s1 * .5, y1); g.lineTo(x1 + r.w * s1 * .5, y1); g.lineTo(x2 + r.w * s2, y2); g.lineTo(x2 - r.w * s2, y2); g.fill();
    }
    g.restore();

    // night: dim everything, then add the Glow strokes back on top
    if (this.night > .01) {
      g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(22,34,84,${.82 * this.night})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = this.night;
      for (const e of [...this.fish, ...this.decor]) if (e.img.glow && e.sc) { const c = e.sc, fl = e.L ? Math.cos(e.yaw) < 0 : e.item.place.flip; g.save(); g.translate(c.x, c.y); if (fl) g.scale(-1, 1); g.drawImage(e.img.glow, -c.w / 2, -c.h / 2, c.w, c.h); g.restore(); }
      g.restore();
    }
    // ripples on the surface
    for (const e of this.fx) if (e.type === 'ripple') {
      const p = e.t / e.life, [sx, sy, s] = this.P(e.x, TH, e.z);
      g.beginPath(); g.ellipse(sx, sy, (20 + p * 120) * s, (5 + p * 26) * s, 0, 0, TAU);
      g.strokeStyle = `rgba(230,250,255,${.6 * (1 - p)})`; g.lineWidth = 2; g.stroke();
    }
    // front water line + glass
    const sy0 = this.P(0, TH, 0)[1];
    g.beginPath();
    for (let x = 0; x <= W; x += 12) g.lineTo(x, sy0 + Math.sin(x * .02 + t * 1.6) * 2.5);
    g.strokeStyle = 'rgba(210,248,255,.55)'; g.lineWidth = 2; g.stroke();
    g.save(); g.globalCompositeOperation = 'lighter';
    gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.42, 'rgba(255,255,255,0)'); gr.addColorStop(.47, 'rgba(255,255,255,.035)'); gr.addColorStop(.55, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H); g.restore();
    const vg = g.createRadialGradient(W / 2, H * .55, Math.min(W, H) * .4, W / 2, H * .55, Math.max(W, H) * .8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,8,14,.45)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);

    this.drawLaser(g);
    // screen-space fx
    for (const e of this.fx) {
      const p = e.t / e.life;
      if (e.type === 'heart') { g.globalAlpha = 1 - p * p; heart(g, e.x, e.y, e.s * (.7 + p * .5)); g.fillStyle = '#ff6b9a'; g.fill(); g.globalAlpha = 1; }
      else if (e.type === 'ring') { g.beginPath(); g.arc(e.x, e.y, e.r * (1 + p * 2), 0, TAU); g.strokeStyle = `rgba(255,255,255,${.8 * (1 - p)})`; g.lineWidth = 4 * (1 - p) + 1; g.stroke(); }
      else if (e.type === 'spark') { g.globalAlpha = 1 - p; star(g, e.x, e.y, e.s); g.fillStyle = '#fff6b0'; g.fill(); g.globalAlpha = 1; }
    }
  }

  drawKelp(k) {
    const g = this.ctx, t = this.t, pts = [];
    for (let i = 0; i <= k.n; i++) {
      const u = i / k.n, sway = Math.sin(t * .9 + k.ph + u * 2.2) * 30 * Math.pow(u, 1.3) + this.lean * u * u;
      pts.push([...this.P(k.x + sway, k.h * u, k.z), u]);
    }
    const f = this.fog(k.z);
    g.beginPath();
    pts.forEach(([x, y, s, u], i) => { const w = k.w * s * (1 - u * .75); i ? g.lineTo(x - w, y) : g.moveTo(x - w, y); });
    for (let i = pts.length - 1; i >= 0; i--) { const [x, y, s, u] = pts[i]; g.lineTo(x + k.w * s * (1 - u * .75), y); }
    g.closePath();
    const c = hsl(k.hue, .55, .32);
    const [, yb] = pts[0], [, yt] = pts[pts.length - 1];
    const gr = g.createLinearGradient(0, yb, 0, yt); gr.addColorStop(0, fogCol(c.map(v => v * .7), f)); gr.addColorStop(1, fogCol(hsl(k.hue - 15, .6, .5), f));
    g.fillStyle = gr; g.fill();
  }
  drawRock(r) {
    const g = this.ctx, [sx, sy, s] = this.P(r.x, 0, r.z), f = this.fog(r.z);
    const rw = r.r * s, rh = r.r * r.sq * s;
    const gr = g.createRadialGradient(sx - rw * .3, sy - rh * .9, rw * .1, sx, sy - rh * .4, rw * 1.1);
    gr.addColorStop(0, fogCol([150 * r.tone, 150 * r.tone, 140 * r.tone], f)); gr.addColorStop(1, fogCol([70 * r.tone, 78 * r.tone, 80 * r.tone], f));
    g.beginPath(); g.ellipse(sx, sy - rh * .35, rw, rh, 0, Math.PI, 0); g.lineTo(sx + rw, sy); g.ellipse(sx, sy, rw, rh * .2, 0, 0, Math.PI); g.closePath();
    g.fillStyle = gr; g.fill();
  }
  drawFood(k) {
    const g = this.ctx, [sx, sy, s] = this.P(k.x, k.y, k.z), f = this.fog(k.z);
    g.save(); g.translate(sx, sy); g.rotate(k.rot); g.globalAlpha = Math.min(1, k.life / 2);
    g.fillStyle = fogCol(hsl(k.hue, .8, .6), f * .6); g.fillRect(-7 * s, -4 * s, 14 * s, 8 * s); g.restore();
  }
  drawBubble(b) {
    const g = this.ctx, [sx, sy, s] = this.P(b.x, b.y, b.z), r = Math.max(1, b.r * s);
    g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.fillStyle = 'rgba(220,250,255,.12)'; g.fill();
    g.strokeStyle = 'rgba(230,252,255,.55)'; g.lineWidth = 1.2; g.stroke();
    g.beginPath(); g.arc(sx - r * .35, sy - r * .35, r * .25, 0, TAU); g.fillStyle = 'rgba(255,255,255,.7)'; g.fill();
  }
  drawDrop(d) {
    const g = this.ctx, [sx, sy, s] = this.P(d.x, d.y, d.z);
    g.beginPath(); g.arc(sx, sy, Math.max(1, d.r * s), 0, TAU); g.fillStyle = 'rgba(210,245,255,.8)'; g.fill();
  }
  drawHoop(back) {
    const g = this.ctx, h = this.hoop, yaw = .6, n = 36;
    const tx = Math.sin(yaw), tz = Math.cos(yaw);
    // string to the top
    if (back) {
      const [ax, ay] = this.P(h.x, h.y + h.R, h.z), [bx, by] = this.P(h.x, this.TH + this.top, h.z);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.strokeStyle = 'rgba(220,230,235,.5)'; g.lineWidth = 1.5; g.stroke();
    }
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2;
      const zz = Math.cos(am) * tz;
      if ((zz > 0) !== back) continue;
      const p0 = this.P(h.x + Math.cos(a0) * h.R * tx, h.y + Math.sin(a0) * h.R, h.z + Math.cos(a0) * h.R * tz);
      const p1 = this.P(h.x + Math.cos(a1) * h.R * tx, h.y + Math.sin(a1) * h.R, h.z + Math.cos(a1) * h.R * tz);
      g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]);
      g.strokeStyle = (i >> 1) % 2 ? '#ff5d73' : '#fff3e8'; g.lineWidth = 12 * p0[2]; g.stroke();
    }
    g.lineCap = 'butt';
  }

  placeOf(d) {
    const p = d.item.place || (d.item.place = { x: rand(-.4, .4), z: rand(.3, .9), s: 1, flip: false });
    const sz = (d.item.size || 1) * (p.s || 1), a = d.img.height / d.img.width;
    if (d.item.orn) {
      const D = ORN[d.item.orn], h = D.h * sz * clamp(this.TW / 1050, .52, 1), w = h / a; // narrow tank: everything shrinks together
      d.w = w; d.h = h; d.k = h / D.h;
      const hx = Math.max(0, this.TW / 2 - w / 2 - 8), dep = D.dep * d.k / 2, z0 = dep + 12;
      return { x: clamp(p.x * this.TW, -hx, hx), z: clamp(p.z * this.TD, z0, Math.max(z0, this.TD - dep - 10 - (D.back || 0) * d.k)) };
    }
    let h = this.TH * .3 * sz, w = h / a;
    if (w > this.TW * .32 * sz) { w = this.TW * .32 * sz; h = w * a; }
    d.w = w; d.h = h;
    return { x: p.x * this.TW, z: p.z * this.TD };
  }
  drawDecor(d, p) {
    const [sx, sy, s] = this.P(p.x, 0, p.z), w = d.w * s, h = d.h * s, f = this.fog(p.z);
    const sway = d.item.sway ? .05 : 0;
    this.warp(d.img, w, h, f, (sg, iw, ih, cw, ch, pad) => {
      const n = 18;
      for (let i = 0; i < n; i++) {
        const v0 = i / n, v = (i + .5) / n;
        const off = Math.sin(this.t * 1.1 + d.ph + v * 1.5) * sway * cw * Math.pow(1 - v, 2);
        const shh = Math.min(ih / n + .5, ih - v0 * ih);
        sg.drawImage(d.img, 0, v0 * ih, iw, shh, pad + off, v0 * ch, cw, ch / n + 1);
      }
    }, w * .15, 0);
    const g = this.ctx, T = Math.min(d.w, d.h) * .06;
    const far = this.P(p.x, d.h / 2, p.z + T), near = this.P(p.x, d.h / 2, p.z - T);
    this.slab(far, near, () => { if (d.o && d.o.rock) g.rotate(d.o.rock); if (d.item.place.flip) g.scale(-1, 1); });
    d.sc = { x: sx, y: sy - h / 2, w, h };
    if (this.decorate && this.sel === d) {
      g.save(); g.setLineDash([8, 6]); g.strokeStyle = '#5fd6e4'; g.lineWidth = 2;
      g.strokeRect(sx - w / 2 - 6, sy - h - 6, w + 12, h + 12); g.restore();
    }
  }

  // render a warped sprite into the scratch canvas (device px), fogged, then blit centered at origin
  warp(img, w, h, fog, slices, padX, padY) {
    const dpr = this.dpr, cw = Math.max(1, Math.ceil(w * dpr)), ch = Math.max(1, Math.ceil(h * dpr));
    const px = Math.ceil(padX * dpr), py = Math.ceil(padY * dpr);
    const tw = cw + px * 2, th = ch + py * 2;
    if (this.scr.width < tw || this.scr.height < th) { this.scr.width = Math.max(this.scr.width, tw, 256); this.scr.height = Math.max(this.scr.height, th, 256); }
    const sg = this.sctx;
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-over';
    sg.clearRect(0, 0, tw + 2, th + 2);
    sg.save(); sg.translate(0, py);
    slices(sg, img.width, img.height, cw, ch, px);
    sg.restore();
    if (fog > .01) { sg.globalCompositeOperation = 'source-atop'; sg.fillStyle = `rgba(${FOG},${fog})`; sg.fillRect(0, 0, tw, th); sg.globalCompositeOperation = 'source-over'; }
    this._tw = tw; this._th = th;
  }
  makeSide(dark) {
    const tw = this._tw, th = this._th;
    if (this.scr2.width < tw || this.scr2.height < th) { this.scr2.width = Math.max(this.scr2.width, this.scr.width); this.scr2.height = Math.max(this.scr2.height, this.scr.height); }
    const g = this.sctx2;
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, tw + 2, th + 2);
    g.drawImage(this.scr, 0, 0, tw, th, 0, 0, tw, th);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(6,16,24,${dark})`; g.fillRect(0, 0, tw, th);
    g.globalCompositeOperation = 'source-over';
  }
  blitSide() { const tw = this._tw, th = this._th, d = this.dpr; this.ctx.drawImage(this.scr2, 0, 0, tw, th, -tw / d / 2, -th / d / 2, tw / d, th / d); }
  // draws a thick slab: darker copies from the far face to the near face, then the drawing on top
  slab(far, near, place) {
    const g = this.ctx, n = Math.min(40, Math.ceil(Math.hypot(near[0] - far[0], near[1] - far[1]) / .8));
    if (n > 0) {
      this.makeSide(.32);
      for (let i = 0; i < n; i++) {
        const k = i / n; g.save(); g.translate(lerp(far[0], near[0], k), lerp(far[1], near[1], k)); place(); this.blitSide(); g.restore();
      }
    }
    g.save(); g.translate(near[0], near[1]); place(); this.blit(); g.restore();
  }
  blit() { const tw = this._tw, th = this._th, d = this.dpr; this.ctx.drawImage(this.scr, 0, 0, tw, th, -tw / d / 2, -th / d / 2, tw / d, th / d); }

  drawFish(f) {
    const g = this.ctx, a = f.action;
    const m = a ? a.def.mods(f, a.p, a) : {};
    let x = f.x + (m.dx || 0), y = f.y + (m.dy || 0), z = Math.max(8, f.z + (m.dz || 0));
    const [sx, sy, s] = this.P(x, y, z);
    const sc = (m.s || 1), w = f.L * s * sc, h = f.H * s * sc * (m.sy || 1);
    const fog = y > this.TH ? 0 : this.fog(z);
    const speed = Math.hypot(f.vx, f.vy) / f.speed;
    const amp = (.05 + .07 * clamp(speed, 0, 1.4) + (f.petting ? .05 : 0)) * (m.amp != null ? m.amp : 1);
    const ph = f.ph;
    this.warp(f.img, w, h, fog, (sg, iw, ih, cw, ch, pad) => {
      const n = clamp(Math.round(cw / 6), 10, 44);
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u = (i + .5) / n, tail = Math.pow(1 - u, 1.6);
        const off = Math.sin(ph - u * 4.2) * amp * ch * (.12 + tail);
        const sq = 1 + Math.sin(ph * .5 + u * 3) * .035;
        const sw = Math.min(iw / n + .5, iw - u0 * iw);
        sg.drawImage(f.img, u0 * iw, 0, sw, ih, u0 * cw, pad + off + ch * (1 - sq) / 2, cw / n + 1, ch * sq);
      }
    }, 0, h * .3);
    // the fish turns on a real yaw angle; its body is extruded along the side normal
    const yaw = f.yaw + (m.dyaw || 0);
    let cx = Math.cos(yaw); const cmin = Math.min(.25, 3 / Math.max(w, 1)); if (Math.abs(cx) < cmin) cx = cmin * Math.sign(cx || 1);
    const sideSign = Math.sign(Math.cos(f.yaw)) || 1;
    let rot = m.rot || 0;
    if (!a || !a.def.lock) rot += -clamp(f.vy / (Math.abs(f.vx) + f.speed * .5), -.6, .6) * .5 * sideSign + f.lean;
    else if (m.rot) rot = m.rot;
    const T = f.thick * sc * .5, nx = -Math.sin(yaw) * T, nz = Math.cos(yaw) * T;
    const A = this.P(x + nx, y, z + nz), B = this.P(x - nx, y, z - nz);
    const [near, far] = A[2] >= B[2] ? [A, B] : [B, A];
    this.slab(far, near, () => { g.rotate(rot); g.scale(cx * (m.sx != null ? m.sx : 1), 1); });
    f.sc = { x: sx, y: sy, r: Math.max(w, h) * .5, w, h };
  }

  // ---------- input ----------
  hitFish(x, y) {
    let best = null;
    for (const f of [...this.fish].sort((a, b) => a.z - b.z)) {
      const c = f.sc; if (!c) continue;
      if (Math.abs(x - c.x) < c.w * .55 + 10 && Math.abs(y - c.y) < c.h * .55 + 10) { best = f; break; }
    }
    return best;
  }
  hitDecor(x, y, orn = false) {
    const list = this.decor.filter(d => !orn || d.item.orn).sort((a, b) => this.placeOf(a).z - this.placeOf(b).z);
    for (const d of list) { const c = d.sc; if (c && Math.abs(x - c.x) < c.w / 2 + 8 && Math.abs(y - c.y) < c.h / 2 + 8) return d; }
    return null;
  }
  hitHoop(x, y) {
    if (!this.hoop.on) return false;
    const [hx, hy, s] = this.P(this.hoop.x, this.hoop.y, this.hoop.z);
    return Math.hypot(x - hx, y - hy) < this.hoop.R * s * 1.4;
  }
  bindPointer() {
    const c = this.c;
    let pr = null;
    const pt = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    // what dragging in open water does depends on the toy in hand
    const waterDrag = (id, p, now) => {
      if (this.toys.wand) { this.wandAt(p.x, p.y); return { mode: 'wand', id, last: now }; }
      if (this.toys.laser) { this.laser.on = true; this.laserAt(p.x, p.y); return { mode: 'laser', id }; }
      if (this.toys.current) return { mode: 'current', id, lx: p.x, last: now };
      return { mode: 'pan', id, x0: p.x, cam: this.camX };
    };
    c.addEventListener('pointerdown', e => {
      if (pr) return;
      try { c.setPointerCapture(e.pointerId); } catch {}
      const p = pt(e), now = performance.now();
      this.hooks.onTouch && this.hooks.onTouch();
      if (this.hitHoop(p.x, p.y) && this.hoop.on) { // drag to move it; a quick tap sends a fish through
        const [hx, hy] = this.P(this.hoop.x, this.hoop.y, this.hoop.z);
        pr = { mode: 'hoop', id: e.pointerId, x0: p.x, y0: p.y, hx, hy, moved: false };
        return;
      }
      if (this.decorate) {
        const d = this.hitDecor(p.x, p.y);
        this.sel = d; this.hooks.onSelect && this.hooks.onSelect(d);
        if (d) { const q = this.placeOf(d), [bx, by] = this.P(q.x, 0, q.z); pr = { mode: 'decor', d, id: e.pointerId, x0: p.x, y0: p.y, bx, by }; }
        else pr = { mode: 'pan', id: e.pointerId, x0: p.x, cam: this.camX };
        return;
      }
      if (this.hitBall(p.x, p.y)) { // drag to carry and throw it; a quick tap tosses it up
        const [bx, by] = this.P(this.ball.x, this.ball.y, this.ball.z);
        pr = { mode: 'ball', id: e.pointerId, x0: p.x, y0: p.y, bx, by, last: now, moved: false }; return;
      }
      if (this.hitChest(p.x, p.y)) { this.openChest(); return; }
      const sy0 = this.P(0, this.TH, 0)[1];
      const f = this.hitFish(p.x, p.y), o = this.hitDecor(p.x, p.y, true);
      if (o && (!f || f.z > this.placeOf(o).z)) { pr = { mode: 'orn', d: o, id: e.pointerId, x0: p.x, y0: p.y }; return; }
      if (f) { pr = { mode: 'fish', f, id: e.pointerId, x0: p.x, y0: p.y, t0: now, pet: false, acc: 0, lx: p.x, ly: p.y }; return; }
      if (p.y < sy0) { this.feedAt(p.x); return; }
      pr = waterDrag(e.pointerId, p, now);
    });
    c.addEventListener('pointermove', e => {
      if (!pr || e.pointerId !== pr.id) return;
      const p = pt(e);
      if (pr.mode === 'orn') { if (Math.hypot(p.x - pr.x0, p.y - pr.y0) > 10) pr = waterDrag(pr.id, p, performance.now()); return; }
      if (pr.mode === 'laser') { this.laserAt(p.x, p.y); return; }
      if (pr.mode === 'current') { const n = performance.now(), dt = (n - pr.last) / 1000; if (dt > .012) { this.push((p.x - pr.lx) / this.s0 / dt * .6); pr.lx = p.x; pr.last = n; } return; }
      if (pr.mode === 'wand') { const n = performance.now(); if (n - pr.last > 70) { pr.last = n; this.wandAt(p.x, p.y); } return; }
      if (pr.mode === 'ball') {
        const b = this.ball; if (!b) return;
        if (!pr.moved && Math.hypot(p.x - pr.x0, p.y - pr.y0) < 10) return;
        pr.moved = b.held = true;
        const s = this.F / (b.z + this.cd), n = performance.now(), dt = Math.max(.008, (n - pr.last) / 1000); pr.last = n;
        const x = clamp(this.camX + (pr.bx + p.x - pr.x0 - this.cx) / s, -this.TW / 2 + b.r, this.TW / 2 - b.r);
        const y = clamp(this.camY + (this.vy - (pr.by + p.y - pr.y0)) / s, b.r, this.TH + 260);
        b.vx = lerp(b.vx, clamp((x - b.x) / dt, -900, 900), .4); b.vy = lerp(b.vy, clamp((y - b.y) / dt, -900, 900), .4); b.vz = 0;
        if ((b.y > this.TH) !== (y > this.TH)) this.splash(x, b.z, 10);
        b.rot += (x - b.x) / b.r; b.x = x; b.y = y;
        return;
      }
      if (pr.mode === 'hoop') {
        if (!pr.moved && Math.hypot(p.x - pr.x0, p.y - pr.y0) < 10) return;
        pr.moved = true;
        const q = this.planeAt(pr.hx + p.x - pr.x0, pr.hy + p.y - pr.y0, this.hoop.y);
        this.setHoopPos(q.x / this.TW, q.z / this.TD);
        for (const f of this.fish) if (f.task && f.task.type === 'hoop') f.task.t = 0;
        return;
      }
      if (pr.mode === 'pan') { this.camX = clamp(pr.cam - (p.x - pr.x0) / this.s0 * .7, -this.TW * .12, this.TW * .12); return; }
      if (pr.mode === 'decor') {
        const q = this.floorAt(pr.bx + p.x - pr.x0, pr.by + p.y - pr.y0);
        pr.d.item.place.x = q.x / this.TW; pr.d.item.place.z = q.z / this.TD; pr.moved = true;
        return;
      }
      if (pr.mode === 'fish') {
        const f = pr.f, d = Math.hypot(p.x - pr.x0, p.y - pr.y0);
        if (!pr.pet && d > 12) { pr.pet = true; f.petting = true; }
        if (pr.pet) {
          pr.acc += Math.hypot(p.x - pr.lx, p.y - pr.ly);
          f.lean = clamp(f.lean + (p.x - pr.lx) * .002 * Math.sign(f.turn), -.3, .3);
          if (pr.acc > 45) { pr.acc = 0; this.heartAt(f, p.x, p.y - 10); }
          pr.lx = p.x; pr.ly = p.y;
        }
      }
    });
    const up = e => {
      if (!pr || e.pointerId !== pr.id) return;
      if (pr.mode === 'fish') {
        const f = pr.f;
        if (pr.pet) { f.petting = false; f.lean = 0; if (!f.action) this.act(f, 'content'); this.heartAt(f); }
        else if (performance.now() - pr.t0 < 500) { this.doMove(f); this.hooks.onFishTap && this.hooks.onFishTap(f.item); }
      }
      if (pr.mode === 'orn' && e.type === 'pointerup') tapOrnament(this, pr.d);
      if (pr.mode === 'laser') this.laser.on = false;
      if (pr.mode === 'ball' && this.ball) { this.ball.held = false; if (pr.moved) this.ball.rally = 0; else if (e.type === 'pointerup') this.tossBall(); }
      if (pr.mode === 'hoop') {
        if (pr.moved) this.hooks.onHoopMoved && this.hooks.onHoopMoved(this.hoopFrac.x, this.hoopFrac.z);
        else {
          const free = this.fish.filter(f => !(f.action && f.action.def.lock) && spOf(f).games);
          if (free.length) { free.sort((a, b) => Math.hypot(a.x - this.hoop.x, a.z - this.hoop.z) - Math.hypot(b.x - this.hoop.x, b.z - this.hoop.z)); this.sendToHoop(free[0]); }
        }
      }
      if (pr.mode === 'decor' && pr.moved) this.hooks.onDecorMoved && this.hooks.onDecorMoved(pr.d.item);
      pr = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }
}

function heart(g, x, y, s) {
  g.beginPath(); g.moveTo(x, y + s * .35);
  g.bezierCurveTo(x - s * .65, y - s * .05, x - s * .35, y - s * .6, x, y - s * .2);
  g.bezierCurveTo(x + s * .35, y - s * .6, x + s * .65, y - s * .05, x, y + s * .35); g.closePath();
}
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .3 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}
function hsl(h, s, l) {
  h /= 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
