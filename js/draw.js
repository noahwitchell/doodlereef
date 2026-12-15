// Drawing studio: smooth brushes (Apple Pencil pressure aware), Thin bristle brush, one-pass Glow,
// texture stamps, lasso (solid or tiled texture), fill, mirror, undo, and hold-still-to-straighten lines.
const W = 1200, H = 800;
const COLORS = ['#ffffff', '#1b1b24', '#ff5a5f', '#ff8a3c', '#ffc93c', '#fff27a', '#8ee05a', '#2ec4a6',
  '#5fd6e4', '#3a8dff', '#5b5bff', '#a26bff', '#ff6bd6', '#ffb3c7', '#c58a5a', '#7a8794'];
const HOLD_MS = 550;          // hold still this long mid-stroke and it snaps into a straight line
const LINE_TOOLS = new Set(['pen', 'fin', 'marker', 'glow', 'night', 'stamp', 'eraser', 'tentacle', 'jelly']);
const PATH_TOOLS = new Set(['glow', 'night', 'tentacle', 'jelly']);         // drawn as whole paths every move
const PRESSURE_TOOLS = new Set(['pen', 'fin', 'marker', 'air', 'stamp', 'eraser', 'tentacle', 'jelly']);
const SMOOTH = [{ label: 'Off', k: 1 }, { label: 'Low', k: .5 }, { label: 'Medium', k: .3 }, { label: 'High', k: .16 }];
const PKEY = 'doodlereef.brush';
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- textures (used by Stamp and Lasso). Each draws centered at 0,0 at size s ----------
export const TEXTURES = [
  { id: 'solid', label: 'Solid', rot: 'none', draw(g, s) { g.beginPath(); g.arc(0, 0, s * .45, 0, 7); g.fill(); } },
  { id: 'scales', label: 'Scales', rot: 'dir', draw(g, s) {
    g.lineWidth = Math.max(2, s * .13); g.lineCap = 'round';
    g.beginPath(); g.arc(0, 0, s * .5, Math.PI * .6, Math.PI * 1.4); g.stroke(); } },
  { id: 'dots', label: 'Dots', rot: 'none', draw(g, s) { g.beginPath(); g.arc(0, 0, s * .2, 0, 7); g.fill(); } },
  { id: 'bubbles', label: 'Bubbles', rot: 'none', draw(g, s) { g.lineWidth = Math.max(1.5, s * .08); g.beginPath(); g.arc(0, 0, s * .32, 0, 7); g.stroke(); } },
  { id: 'spots', label: 'Spots', rot: 'rand', draw(g, s) {
    g.beginPath(); const n = 9, r0 = s * rnd(.25, .42);
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = r0 * rnd(.75, 1.15); g.lineTo(Math.cos(a) * r, Math.sin(a) * r * .85); }
    g.fill(); } },
  { id: 'stripes', label: 'Stripes', rot: 'dir', draw(g, s) { g.fillRect(-s * .12, -s * .6, s * .24, s * 1.2); } },
  { id: 'zigzag', label: 'Zigzag', rot: 'dir', draw(g, s) {
    g.lineWidth = Math.max(2, s * .1); g.lineJoin = 'round'; g.beginPath();
    g.moveTo(-s * .25, -s * .55); g.lineTo(s * .2, -s * .2); g.lineTo(-s * .2, s * .2); g.lineTo(s * .25, s * .55); g.stroke(); } },
  { id: 'feathers', label: 'Feathers', rot: 'dir', draw(g, s) {
    g.lineWidth = Math.max(1.5, s * .07); g.lineCap = 'round';
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(s * .3, 0); g.quadraticCurveTo(0, k * s * .15, -s * .35, k * s * .5); g.stroke(); } } },
  { id: 'honey', label: 'Honeycomb', rot: 'none', draw(g, s) {
    g.lineWidth = Math.max(1.5, s * .08); g.beginPath();
    for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; g.lineTo(Math.cos(a) * s * .48, Math.sin(a) * s * .48); } g.stroke(); } },
  { id: 'hearts', label: 'Hearts', rot: 'rand', draw(g, s) {
    const k = s * .7; g.beginPath(); g.moveTo(0, k * .35);
    g.bezierCurveTo(-k * .65, -k * .05, -k * .35, -k * .6, 0, -k * .2); g.bezierCurveTo(k * .35, -k * .6, k * .65, -k * .05, 0, k * .35); g.fill(); } },
  { id: 'stars', label: 'Stars', rot: 'rand', draw(g, s) {
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? s * .2 : s * .48; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); } },
];
const TEX = Object.fromEntries(TEXTURES.map(t => [t.id, t]));

// ---------- guide outlines (dashed, on a 1200 x 800 page) ----------
const ell = (g, x, y, rx, ry, a0 = 0, a1 = Math.PI * 2) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, a0, a1); g.stroke(); };
const path = (g, f) => { g.beginPath(); f(g); g.stroke(); };
export const GUIDES = {
  fish: { label: 'Fish', note: 'face this way  →', draw(g) {
    ell(g, 640, 400, 340, 180);
    path(g, g => { g.moveTo(300, 400); g.lineTo(150, 270); g.lineTo(180, 400); g.lineTo(150, 530); g.closePath(); });
  } },
  jelly: { label: 'Jellyfish', note: 'bell on top, tentacles hanging down', draw(g) {
    path(g, g => { g.moveTo(370, 330); g.bezierCurveTo(370, 90, 830, 90, 830, 330); g.quadraticCurveTo(600, 300, 370, 330); });
    for (let i = 0; i < 7; i++) { const x = 410 + i * 63; path(g, g => { g.moveTo(x, 330); g.bezierCurveTo(x - 40, 470, x + 40, 580, x - 10, 740); }); }
  } },
  crab: { label: 'Crab', note: 'front view: claws up, legs out', draw(g) {
    ell(g, 600, 470, 230, 135);
    for (const k of [-1, 1]) {
      path(g, g => { g.moveTo(600 + k * 190, 400); g.quadraticCurveTo(600 + k * 300, 330, 600 + k * 330, 230); });
      ell(g, 600 + k * 360, 190, 80, 55);
      for (let j = 0; j < 3; j++) path(g, g => { g.moveTo(600 + k * 200, 500 + j * 35); g.lineTo(600 + k * (330 + j * 30), 560 + j * 55); g.lineTo(600 + k * (360 + j * 35), 680 + j * 30); });
      path(g, g => { g.moveTo(600 + k * 60, 345); g.lineTo(600 + k * 75, 260); });
      ell(g, 600 + k * 75, 245, 22, 22);
    }
  } },
  octopus: { label: 'Octopus', note: 'round head, eight wiggly arms', draw(g) {
    ell(g, 600, 260, 190, 180);
    for (let i = 0; i < 8; i++) {
      const x = 440 + i * 46, s = i < 4 ? -1 : 1, spread = (i - 3.5) * 55;
      path(g, g => { g.moveTo(x, 410); g.bezierCurveTo(x + spread * .4, 560, x + spread * 1.1, 600, x + spread * 1.3 + s * 40, 700); g.quadraticCurveTo(x + spread * 1.3 + s * 90, 760, x + spread * 1.3 + s * 60, 690); });
    }
  } },
  seahorse: { label: 'Seahorse', note: 'stand it up tall, snout to the right', draw(g) {
    ell(g, 600, 150, 85, 70);
    path(g, g => { g.moveTo(670, 140); g.lineTo(820, 120); g.lineTo(820, 175); g.lineTo(675, 180); });
    path(g, g => { g.moveTo(540, 200); g.bezierCurveTo(470, 300, 500, 450, 560, 520); g.bezierCurveTo(600, 590, 560, 690, 500, 700); g.bezierCurveTo(430, 710, 440, 620, 500, 630); });
    path(g, g => { g.moveTo(650, 210); g.bezierCurveTo(720, 330, 700, 470, 610, 540); });
    path(g, g => { g.moveTo(520, 300); g.lineTo(430, 330); g.lineTo(510, 380); });
  } },
  turtle: { label: 'Sea Turtle', note: 'face this way  →', draw(g) {
    ell(g, 560, 410, 290, 175);
    ell(g, 920, 390, 85, 65);
    path(g, g => { g.moveTo(700, 500); g.quadraticCurveTo(830, 640, 760, 700); g.quadraticCurveTo(680, 640, 640, 545); });
    path(g, g => { g.moveTo(700, 290); g.quadraticCurveTo(830, 170, 780, 110); g.quadraticCurveTo(690, 170, 640, 260); });
    path(g, g => { g.moveTo(340, 510); g.quadraticCurveTo(250, 610, 300, 640); g.quadraticCurveTo(370, 600, 400, 545); });
    path(g, g => { g.moveTo(280, 410); g.lineTo(200, 420); g.lineTo(275, 440); });
  } },
  none: { label: 'None', note: '', draw() {} },
};

export function createDrawer({ onDone, onCancel }) {
  const $ = s => document.querySelector(s);
  const paint = $('#paint'), live = $('#live'), guide = $('#guide'), stack = $('#stack'), paper = $('#paper');
  for (const c of [paint, live, guide]) { c.width = W; c.height = H; }
  const ctx = paint.getContext('2d', { willReadFrequently: true });
  const lctx = live.getContext('2d');
  const glo = document.createElement('canvas'); glo.width = W; glo.height = H; // just the Glow strokes: they light up in Night Mode
  const xctx = glo.getContext('2d', { willReadFrequently: true });
  let gloShot = null; // shared between undo steps until the next Glow stroke (null = no glow yet)
  // Night glow strokes live on their own layer above the paint: they never touch the daytime drawing
  const nite = document.createElement('canvas'); nite.width = W; nite.height = H; nite.style.pointerEvents = 'none'; paint.after(nite);
  const nctx = nite.getContext('2d', { willReadFrequently: true });
  let nitShot = null, nitRub = false; // nitRub = the eraser is touching this layer right now
  const nitChanged = () => { nitShot = nctx.getImageData(0, 0, W, H); nitRub = false; };
  function putNight(n) { if (n === nitShot && !nitRub) return; nitShot = n; nitRub = false; if (n) nctx.putImageData(n, 0, 0); else nctx.clearRect(0, 0, W, H); }
  const shot = () => ({ p: ctx.getImageData(0, 0, W, H), g: gloShot, n: nitShot });
  function unshot(s) { ctx.putImageData(s.p, 0, 0); putNight(s.n); if (s.g !== gloShot) { gloShot = s.g; if (s.g) xctx.putImageData(s.g, 0, 0); else xctx.clearRect(0, 0, W, H); } }
  const gloChanged = () => { gloShot = xctx.getImageData(0, 0, W, H); };
  const gctx = guide.getContext('2d');

  const saved = JSON.parse(localStorage.getItem(PKEY) || '{}');
  const st = { tool: 'pen', color: '#ff8a3c', size: 18, tex: 'scales', mirror: false, kind: 'fish', undo: [], redo: [], editing: null, bg: 0,
    guide: 'fish', smooth: saved.smooth ?? 2, pressure: Object.assign({}, saved.pressure) };
  const saveBrush = () => localStorage.setItem(PKEY, JSON.stringify({ smooth: st.smooth, pressure: st.pressure }));
  const usePressure = () => st.pressure[st.tool] !== false; // on by default for every tool that supports it
  const tip = Object.assign(document.createElement('div'), { id: 'lassoTip', className: 'lasso-tip', textContent: 'Change texture, color or size · tap the page to place' });
  paper.appendChild(tip);
  function syncTip() {
    const night = st.tool === 'night'; tip.classList.toggle('show', !!held || night);
    if (held) tip.textContent = 'Change texture, color or size · tap the page to place'; else if (night) tip.textContent = 'Invisible by day · lights up in Night Mode';
  }
  let held = null; // a finished lasso that isn't placed yet: { paths, key, tile }, still follows texture / color / size
  const BGS = ['bg-water', 'bg-dark', 'bg-light'];

  function fit() {
    const r = paper.getBoundingClientRect();
    const pw = r.width - 16, ph = r.height - 12;
    let w = pw, h = pw * H / W;
    if (h > ph) { h = ph; w = ph * W / H; }
    stack.style.width = w + 'px'; stack.style.height = h + 'px';
    view.bw = w; view.bh = h; applyView();
  }

  // ---------- view: two-finger zoom / pan / rotate (CSS transform on the stack) ----------
  const view = { s: 1, r: 0, tx: 0, ty: 0, bw: 1, bh: 1 };
  function applyView() {
    stack.style.transform = `translate(${view.tx}px, ${view.ty}px) rotate(${view.r}rad) scale(${view.s})`;
    $('#viewReset').disabled = view.s === 1 && !view.r && !view.tx && !view.ty;
  }
  function resetView() { Object.assign(view, { s: 1, r: 0, tx: 0, ty: 0 }); applyView(); }
  $('#viewReset').onclick = resetView;
  const stackCenter = () => { const r = stack.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  // screen point -> drawing pixel, undoing the view transform
  function toCanvas(cx, cy) {
    const c = stackCenter(), dx = (cx - c.x) / view.s, dy = (cy - c.y) / view.s;
    const co = Math.cos(-view.r), si = Math.sin(-view.r);
    const lx = dx * co - dy * si, ly = dx * si + dy * co;
    const bw = stack.offsetWidth || view.bw, bh = stack.offsetHeight || view.bh;
    return { x: (lx + bw / 2) * W / bw, y: (ly + bh / 2) * H / bh };
  }
  let gest = null; const touches = new Map();
  function gestStart() {
    const [a, b] = [...touches.values()], c = stackCenter();
    const C = { x: c.x - view.tx, y: c.y - view.ty }; // untransformed centre
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // the drawing point under the fingers' midpoint, in stack-local units
    const dx = (m.x - C.x - view.tx) / view.s, dy = (m.y - C.y - view.ty) / view.s, co = Math.cos(-view.r), si = Math.sin(-view.r);
    gest = { C, d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), s0: view.s, r0: view.r, lx: dx * co - dy * si, ly: dx * si + dy * co };
  }
  function gestMove() {
    const [a, b] = [...touches.values()], g = gest;
    let s = Math.min(8, Math.max(.6, g.s0 * Math.hypot(b.x - a.x, b.y - a.y) / g.d0));
    let r = g.r0 + Math.atan2(b.y - a.y, b.x - a.x) - g.a0;
    const near = Math.round(r / (Math.PI / 2)) * Math.PI / 2; if (Math.abs(r - near) < .07) r = near; // snaps level
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, co = Math.cos(r), si = Math.sin(r);
    view.s = s; view.r = r;
    view.tx = m.x - g.C.x - (g.lx * co - g.ly * si) * s; view.ty = m.y - g.C.y - (g.lx * si + g.ly * co) * s;
    applyView();
  }
  addEventListener('resize', () => { if (!$('#drawScreen').classList.contains('hidden')) fit(); });

  // ---------- guide ----------
  function drawGuide() {
    gctx.clearRect(0, 0, W, H);
    gctx.save();
    gctx.setLineDash([14, 14]); gctx.lineWidth = 4;
    const light = BGS[st.bg] === 'bg-light';
    gctx.strokeStyle = light ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.2)';
    gctx.fillStyle = light ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.32)';
    gctx.font = '600 30px -apple-system, system-ui, sans-serif';
    if (st.prompt) { gctx.textAlign = 'left'; gctx.fillText(st.prompt, 40, st.orn ? 44 : H - 60, W - 80); }
    if (st.orn) { const r = st.orn.r; gctx.imageSmoothingQuality = 'high'; gctx.drawImage(st.orn.im, r.x, r.y, r.w, r.h); }
    else if (st.kind === 'fish') {
      const G = GUIDES[st.guide] || GUIDES.fish;
      gctx.lineJoin = gctx.lineCap = 'round';
      G.draw(gctx);
      gctx.setLineDash([]);
      gctx.textAlign = 'right'; gctx.fillText(G.note, W - 40, 60);
    } else {
      gctx.beginPath(); gctx.moveTo(40, H - 50); gctx.lineTo(W - 40, H - 50); gctx.stroke();
      gctx.setLineDash([]);
      gctx.textAlign = 'center'; gctx.fillText('sits on the floor of the tank', W / 2, H - 14);
    }
    gctx.restore();
  }

  // ---------- undo ----------
  function snap() {
    st.undo.push(shot());
    if (st.undo.length > 25) st.undo.shift();
    st.redo.length = 0; syncUndo();
  }
  function syncUndo() { $('#undoBtn').disabled = !st.undo.length && !held; $('#redoBtn').disabled = !st.redo.length; }
  $('#undoBtn').onclick = () => { heldCommit(); if (!st.undo.length) return; st.redo.push(shot()); unshot(st.undo.pop()); syncUndo(); };
  $('#redoBtn').onclick = () => { if (!st.redo.length) return; st.undo.push(shot()); unshot(st.redo.pop()); syncUndo(); };
  $('#clearBtn').onclick = () => { heldCommit(); snap(); ctx.clearRect(0, 0, W, H); xctx.clearRect(0, 0, W, H); gloShot = null; putNight(null); };

  // ---------- toolbar ----------
  $('#tools').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    heldCommit();
    st.tool = b.dataset.tool;
    for (const x of $('#tools').children) x.classList.toggle('on', x === b);
    syncTex(); syncBrushOpts();
  };
  function syncBrushOpts() {
    const pb = $('#pressBtn'), ok = PRESSURE_TOOLS.has(st.tool);
    pb.disabled = !ok; pb.classList.toggle('on', ok && usePressure());
    pb.textContent = 'Pressure ' + (ok && usePressure() ? 'on' : 'off');
    syncTip();
    $('#smoothBtn').textContent = 'Smooth: ' + SMOOTH[st.smooth].label;
  }
  $('#pressBtn').onclick = () => { st.pressure[st.tool] = !usePressure(); saveBrush(); syncBrushOpts(); };
  $('#smoothBtn').onclick = () => { st.smooth = (st.smooth + 1) % SMOOTH.length; saveBrush(); syncBrushOpts(); };
  // guide outline picker
  const gm = $('#guideMenu');
  for (const [id, G] of Object.entries(GUIDES)) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.g = id; b.textContent = G.label;
    b.onclick = () => { setGuide(id); gm.classList.add('hidden'); }; gm.appendChild(b);
  }
  $('#guideBtn').onclick = e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); gm.style.left = Math.max(8, Math.min(innerWidth - 268, r.left)) + 'px'; gm.style.top = r.bottom + 'px'; gm.classList.toggle('hidden'); };
  addEventListener('pointerdown', e => { if (!gm.contains(e.target) && e.target !== $('#guideBtn')) gm.classList.add('hidden'); });
  function setGuide(id) {
    st.guide = id; $('#guideBtn').textContent = 'Guide: ' + GUIDES[id].label;
    for (const b of gm.children) b.classList.toggle('on', b.dataset.g === id);
    drawGuide();
  }
  $('#mirrorBtn').onclick = () => { st.mirror = !st.mirror; $('#mirrorBtn').classList.toggle('on', st.mirror); };
  $('#bgBtn').onclick = () => { paper.classList.remove(BGS[st.bg]); st.bg = (st.bg + 1) % BGS.length; paper.classList.add(BGS[st.bg]); drawGuide(); };
  $('#kindSeg').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) setKind(b.dataset.kind); };
  function setKind(k) {
    st.kind = k;
    for (const x of $('#kindSeg').children) x.classList.toggle('on', x.dataset.kind === k);
    $('#guideBtn').disabled = k !== 'fish';
    drawGuide();
  }
  const sizeIn = $('#sizeIn'), dot = $('#sizeDot');
  function syncDot() { dot.style.setProperty('--d', Math.max(4, st.size * 40 / 90 + 3) + 'px'); dot.style.setProperty('--c', st.color); }
  sizeIn.oninput = () => { st.size = +sizeIn.value; syncDot(); heldPreview(); };

  // textures row: always shown (steady layout), only active for Stamp and Lasso
  const texRow = $('#texRow');
  TEXTURES.forEach(t => {
    const b = document.createElement('button'); b.className = 'tex'; b.dataset.tex = t.id; b.title = t.label;
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; b.appendChild(c);
    const l = document.createElement('span'); l.textContent = t.label; b.appendChild(l);
    b.onclick = () => { st.tex = t.id; syncTex(); heldPreview(); };
    texRow.appendChild(b);
  });
  function syncTex() {
    const active = st.tool === 'stamp' || st.tool === 'lasso';
    texRow.classList.toggle('inactive', !active);
    for (const b of texRow.children) {
      b.classList.toggle('on', b.dataset.tex === st.tex);
      const c = b.querySelector('canvas'), g = c.getContext('2d');
      g.clearRect(0, 0, 64, 64);
      g.fillStyle = g.strokeStyle = st.color;
      const t = TEX[b.dataset.tex];
      if (t.id === 'solid') { g.beginPath(); g.roundRect ? g.roundRect(10, 10, 44, 44, 10) : g.rect(10, 10, 44, 44); g.fill(); continue; }
      g.fillStyle = g.createPattern(tile(t, 22, st.color), 'repeat'); g.fillRect(0, 0, 64, 64);
    }
  }

  const sw = $('#swatches');
  COLORS.forEach(c => {
    const b = document.createElement('button'); b.className = 'sw'; b.style.background = c;
    b.onclick = () => pick(c, b); sw.appendChild(b);
  });
  const custom = document.createElement('label'); custom.className = 'sw custom';
  const ci = document.createElement('input'); ci.type = 'color'; ci.value = '#ff8a3c';
  ci.oninput = () => pick(ci.value, custom); custom.appendChild(ci); sw.appendChild(custom);
  function pick(c, el) { st.color = c; for (const x of sw.children) x.classList.toggle('on', x === el); syncDot(); syncTex(); heldPreview(); }
  pick(st.color, sw.children[3]);

  // ---------- helpers ----------
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
  const shade = (hex, k) => { // k -1..1: toward black / white
    const c = rgb(hex).map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k));
    return `rgb(${c})`;
  };
  // a tiling pattern cell: stamps on a staggered grid
  function tile(t, s, color) {
    const T = Math.max(6, Math.round(s * 1.15));
    const c = document.createElement('canvas'); c.width = T; c.height = T;
    const g = c.getContext('2d'); g.fillStyle = g.strokeStyle = color;
    for (const [x, y] of [[0, 0], [T, 0], [0, T], [T, T], [T / 2, T / 2]]) {
      g.save(); g.translate(x, y);
      if (t.rot === 'rand') g.rotate(rnd(-.5, .5));
      t.draw(g, s); g.restore();
    }
    return c;
  }

  // ---------- strokes ----------
  // A "stroke" renders one side; with Mirror on there are two (the second maps y -> H - y).
  const ID = p => p, MIR = p => ({ x: p.x, y: H - p.y, p: p.p });
  let strokes = null, cur = null; // cur = pointer session
  function newStroke(map) { return { map, pts: [], acc: 0, ps: null, br: null, dx: 1, dy: 0 }; }

  function addPt(S, raw) {
    const p = S.map(raw);
    S.ps = S.ps == null ? p.p : S.ps + (p.p - S.ps) * .35; // smooth pressure
    p.p = usePressure() ? S.ps : .55;
    S.pts.push(p);
    const n = S.pts.length, c = p, b = S.pts[n - 2] || c, a = S.pts[n - 3] || b;
    const t = st.tool, s = st.size;
    if (t === 'pen' || t === 'eraser' || t === 'marker') {
      if (t === 'eraser' && nitShot) nitRub = true;
      for (const g of t === 'marker' ? [lctx] : t === 'eraser' && nitShot ? [ctx, nctx] : [ctx]) {
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      if (t === 'eraser') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; }
      else g.strokeStyle = g.fillStyle = st.color;
      g.lineWidth = t === 'pen' ? s * (.3 + c.p * 1.2) : t === 'marker' ? s * 1.6 * (.45 + c.p) : s * 1.4 * (.45 + c.p);
      if (n === 1) { g.beginPath(); g.arc(c.x, c.y, g.lineWidth / 2, 0, 7); g.fill(); }
      else {
        g.beginPath(); g.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
        g.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2); g.stroke();
      }
      g.restore();
      }
    } else if (t === 'fin') bristles(S, b, c);
    else if (t === 'stamp' || t === 'sparkle' || t === 'air') {
      if (n === 1) { stamp(c, 0); return; }
      const d = Math.hypot(c.x - b.x, c.y - b.y); if (!d) return;
      const gap = t === 'air' ? Math.max(2, s * .15) : t === 'stamp' ? s * 1.1 : s * 1.3;
      S.acc += d; let start = S.acc - d;
      const ang = Math.atan2(c.y - b.y, c.x - b.x);
      while (S.acc >= gap) {
        const k = (gap - start) / d;
        stamp({ x: b.x + (c.x - b.x) * k, y: b.y + (c.y - b.y) * k, p: c.p }, ang);
        S.acc -= gap; start -= gap;
      }
    }
    // glow is drawn as whole paths (see glowPreview / glowCommit) so it never beads up
  }

  // Fin: a bundle of fine streaks like fin rays; pressure (or slow finger) = wide, light pressure tapers to a point
  function bristles(S, b, c) {
    if (!S.br) {
      const K = 14;
      S.br = Array.from({ length: K }, (_, i) => ({ o: (i / (K - 1)) * 2 - 1 + rnd(-.06, .06), w: rnd(.5, 1.3), a: rnd(.45, .95), col: shade(st.color, rnd(-.35, .3)), prev: null }));
    }
    const dx = c.x - b.x, dy = c.y - b.y, d = Math.hypot(dx, dy);
    if (d > .01) { S.dx += (dx / d - S.dx) * .3; S.dy += (dy / d - S.dy) * .3; const m = Math.hypot(S.dx, S.dy) || 1; S.dx /= m; S.dy /= m; }
    const px = -S.dy, py = S.dx;
    const amt = !usePressure() ? 1 : cur && cur.pen ? Math.min(1.2, c.p * 1.3) : Math.max(.25, Math.min(1, 1.15 - d / 45));
    const spread = st.size * amt;
    ctx.save(); ctx.lineCap = 'round';
    for (const br of S.br) {
      const x = c.x + px * br.o * spread / 2, y = c.y + py * br.o * spread / 2;
      if (br.prev) {
        ctx.strokeStyle = br.col;
        ctx.lineWidth = Math.max(.6, br.w * (1 + st.size * .035) * (.35 + amt * .8));
        ctx.beginPath(); ctx.moveTo(br.prev.x, br.prev.y); ctx.lineTo(x, y); ctx.stroke();
      }
      br.prev = { x, y };
    }
    ctx.restore();
  }

  function stamp(c, ang) {
    const t = st.tool, s = st.size;
    ctx.save();
    if (t === 'air') {
      const r = s * 1.6, g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      g.addColorStop(0, rgba(st.color, .16 * (usePressure() ? c.p + .4 : 1))); g.addColorStop(1, rgba(st.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fill();
    } else if (t === 'stamp') {
      const tx = TEX[st.tex];
      const sz = s * (cur && cur.pen && usePressure() ? .55 + c.p * .9 : 1);
      ctx.translate(c.x, c.y);
      ctx.rotate(tx.rot === 'dir' ? ang : tx.rot === 'rand' ? rnd(0, 6.3) : 0);
      ctx.fillStyle = ctx.strokeStyle = st.color;
      tx.draw(ctx, sz);
    } else if (t === 'sparkle') {
      const r = s * (.35 + Math.random() * .7);
      ctx.translate(c.x + rnd(-.7, .7) * s, c.y + rnd(-.7, .7) * s); ctx.rotate(Math.random() * .6);
      ctx.fillStyle = Math.random() < .5 ? '#ffffff' : st.color;
      ctx.shadowColor = st.color; ctx.shadowBlur = r * .8;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .22 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- glow: whole-path rendering ----------
  function pathOf(pts) {
    const p = new Path2D();
    if (pts.length === 1) { p.moveTo(pts[0].x, pts[0].y); p.lineTo(pts[0].x + .1, pts[0].y); return p; }
    p.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) p.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    const l = pts[pts.length - 1]; p.lineTo(l.x, l.y);
    return p;
  }
  function glowPaint(g, blur) {
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const S of strokes) {
      const path = pathOf(S.pts);
      g.strokeStyle = st.color; g.lineWidth = st.size * .9;
      if (blur) { g.shadowColor = st.color; g.shadowBlur = st.size * 1.8; g.stroke(path); g.shadowBlur = st.size * .8; }
      g.stroke(path);
      g.shadowBlur = 0; g.lineWidth = st.size * .32; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(path);
    }
    g.restore();
  }
  function glowPreview() { lctx.clearRect(0, 0, W, H); glowPaint(lctx, false); }

  // ---------- tentacle brushes: re-rendered as a whole path, so they taper from base to tip ----------
  // even spacing along the stroke, with a smoothed direction and per-point pressure
  function resample(pts, step) {
    const out = []; if (!pts.length) return out;
    let acc = 0, prev = pts[0]; out.push({ x: prev.x, y: prev.y, p: prev.p, d: 0 });
    for (let i = 1; i < pts.length; i++) {
      const q = pts[i], seg = Math.hypot(q.x - prev.x, q.y - prev.y); let t = step - acc;
      while (t <= seg) { const k = t / seg; out.push({ x: prev.x + (q.x - prev.x) * k, y: prev.y + (q.y - prev.y) * k, p: prev.p + (q.p - prev.p) * k }); t += step; }
      acc = (acc + seg) % step; if (seg >= step) acc = seg - (t - step); prev = q;
    }
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)];
      const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1; out[i].nx = -dy / m; out[i].ny = dx / m; out[i].tx = dx / m; out[i].ty = dy / m;
    }
    return out;
  }
  function tentaclePaint(g, S) {
    const pts = resample(S.pts, 2); if (!pts.length) return;
    const n = pts.length, base = st.size * .75;
    const R = i => { const k = i / Math.max(1, n - 1); return Math.max(.8, base * (usePressure() ? .45 + pts[i].p : 1) * (1 - .9 * Math.pow(k, 1.15))); };
    g.save();
    // body: dark rim, then the color, then a soft highlight down one side
    for (const [col, kr, off] of [[shade(st.color, -.38), 1, 0], [st.color, .8, -.12], [shade(st.color, .38), .26, -.42]]) {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) { const r = R(i), q = pts[i]; g.beginPath(); g.arc(q.x + q.nx * r * off, q.y + q.ny * r * off, r * kr, 0, 7); g.fill(); }
    }
    // suckers along the underside, getting smaller toward the tip
    const suck = shade(st.color, .55), ring = shade(st.color, -.25);
    for (let i = 0, next = 0; i < n; i++) {
      const r = R(i); if (i < next || r < 3) continue;
      const q = pts[i], x = q.x + q.nx * r * .55, y = q.y + q.ny * r * .55, sr = r * .34;
      g.fillStyle = ring; g.beginPath(); g.arc(x, y, sr, 0, 7); g.fill();
      g.fillStyle = suck; g.beginPath(); g.arc(x - q.nx * sr * .15, y - q.ny * sr * .15, sr * .68, 0, 7); g.fill();
      next = i + Math.max(4, Math.round(r * 1.05));
    }
    g.restore();
  }
  function jellyPaint(g, S) {
    const pts = resample(S.pts, 3); if (pts.length < 2) return;
    const n = pts.length, amp = st.size * .55, strands = S.jelly ||= Array.from({ length: 5 }, (_, i) => ({ o: (i - 2) / 2, ph: rnd(0, 6.3), f: rnd(.035, .06), a: rnd(.6, 1.2), w: rnd(.8, 1.4) }));
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const pass of [0, 1]) for (const sd of strands) {
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const q = pts[i], k = i / (n - 1), pr = usePressure() ? .5 + q.p : 1;
        const off = sd.o * st.size * .45 * (1 - k * .5) + Math.sin(i * 3 * sd.f + sd.ph) * amp * sd.a * (.25 + k) * pr * .6;
        const x = q.x + q.nx * off, y = q.y + q.ny * off;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.lineWidth = pass ? Math.max(1, st.size * .05 * sd.w) : Math.max(2, st.size * .16 * sd.w);
      g.strokeStyle = pass ? rgba('#ffffff', .55) : rgba(st.color, .72);
      g.stroke();
    }
    // frilly ruffle along the first stretch (the oral arms near the bell)
    const fr = Math.min(n, Math.round(n * .45));
    g.fillStyle = rgba(st.color, .35);
    for (let i = 0; i < fr; i += 2) { const q = pts[i], k = 1 - i / fr, r = st.size * .32 * k + 1; g.beginPath(); g.arc(q.x + q.nx * Math.sin(i * .5) * st.size * .3, q.y + q.ny * Math.sin(i * .5) * st.size * .3, r, 0, 7); g.fill(); }
    g.restore();
  }
  function pathPreview() { lctx.clearRect(0, 0, W, H); if (st.tool === 'glow' || st.tool === 'night') return glowPaint(lctx, false); for (const S of strokes) (st.tool === 'tentacle' ? tentaclePaint : jellyPaint)(lctx, S); }
  let pathDue = false;
  function pathSoon() { if (pathDue) return; pathDue = true; requestAnimationFrame(() => { pathDue = false; if (cur && strokes && PATH_TOOLS.has(st.tool)) pathPreview(); }); }
  function pathCommit() { lctx.clearRect(0, 0, W, H); if (st.tool === 'night') { glowPaint(nctx, true); nitChanged(); return; } if (st.tool === 'glow') { glowPaint(ctx, true); glowPaint(xctx, true); gloChanged(); return; } for (const S of strokes) (st.tool === 'tentacle' ? tentaclePaint : jellyPaint)(ctx, S); }

  // ---------- lasso ----------
  function lassoPath(pts) { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)); p.closePath(); return p; }
  function lassoPreview() {
    lctx.clearRect(0, 0, W, H);
    for (const S of strokes) {
      const p = lassoPath(S.pts);
      lctx.fillStyle = rgba(st.color, .35); lctx.fill(p);
      lctx.setLineDash([10, 8]); lctx.lineWidth = 3; lctx.strokeStyle = 'rgba(255,255,255,.85)'; lctx.stroke(p); lctx.setLineDash([]);
    }
  }
  // lifting keeps the shape live; it's placed by tapping the page, drawing again, switching tools, Undo or Done
  function lassoHold() {
    lctx.clearRect(0, 0, W, H);
    const xs = strokes[0].pts.map(q => q.x), ys = strokes[0].pts.map(q => q.y);
    if (xs.length < 3 || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 12) return; // just a tap
    held = { paths: strokes.map(S => lassoPath(S.pts)), key: '', tile: null };
    st.redo.length = 0; syncUndo(); heldPreview();
  }
  function heldFill(g) {
    const t = TEX[st.tex], key = [st.tex, st.size, st.color].join();
    if (held.key !== key) { held.key = key; held.tile = t.id === 'solid' ? null : tile(t, st.size, st.color); } // keep the tile: some are random
    g.save(); g.fillStyle = held.tile ? g.createPattern(held.tile, 'repeat') : st.color;
    for (const p of held.paths) g.fill(p);
    g.restore();
  }
  function heldPreview() {
    syncTip();
    if (!held) return;
    lctx.clearRect(0, 0, W, H); heldFill(lctx);
    lctx.save(); lctx.lineWidth = 3;
    for (const p of held.paths) {
      lctx.setLineDash([]); lctx.strokeStyle = 'rgba(0,0,0,.45)'; lctx.stroke(p);
      lctx.setLineDash([10, 8]); lctx.strokeStyle = 'rgba(255,255,255,.95)'; lctx.stroke(p);
    }
    lctx.restore();
  }
  function heldCommit() {
    if (!held) return null;
    const h = held;
    snap(); heldFill(ctx); lctx.clearRect(0, 0, W, H);
    held = null; syncUndo(); heldPreview();
    return h;
  }

  // ---------- straight line (hold still mid-stroke) ----------
  function toLine() {
    if (!cur || cur.line || !LINE_TOOLS.has(st.tool)) return;
    const a = strokes[0].pts[0], b = cur.last;
    if (!a || Math.hypot(b.x - a.x, b.y - a.y) < 25) return;
    cur.line = { a: { x: a.x, y: a.y, p: cur.firstP } };
    if (navigator.vibrate) navigator.vibrate(10);
    drawLine(b);
  }
  function drawLine(b) {
    const a = cur.line.a;
    let dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    let ang = Math.atan2(dy, dx); const step = Math.PI / 4, near = Math.round(ang / step) * step;
    if (Math.abs(ang - near) < .07) ang = near; // snap to flat / upright / 45°
    dx = Math.cos(ang) * len; dy = Math.sin(ang) * len;
    ctx.putImageData(st.undo[st.undo.length - 1].p, 0, 0); putNight(st.undo[st.undo.length - 1].n);
    lctx.clearRect(0, 0, W, H);
    strokes = strokes.map(S => newStroke(S.map));
    const n = Math.max(2, Math.ceil(len / 3));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const p = st.tool === 'fin' ? a.p * (1 - .88 * Math.pow(k, 1.4)) : a.p; // fin tapers to a point
      for (const S of strokes) { S.ps = p; addPt(S, { x: a.x + dx * k, y: a.y + dy * k, p }); }
    }
    if (PATH_TOOLS.has(st.tool)) pathSoon();
  }

  // ---------- pointer ----------
  // Pencil draws; two fingers zoom / pan / rotate the page. Once a Pencil has been used, one finger pans.
  let penSeen = false;
  function pos(e) {
    const q = toCanvas(e.clientX, e.clientY);
    q.p = e.pointerType === 'pen' ? Math.max(.08, e.pressure || .5) : .55;
    return q;
  }
  // stroke smoothing: the brush trails the finger like it's on a short string
  function smoothed(p) {
    const k = SMOOTH[st.smooth].k;
    if (!cur.sm || k >= 1) { cur.sm = { ...p }; return { ...p }; }
    cur.sm.x += (p.x - cur.sm.x) * k; cur.sm.y += (p.y - cur.sm.y) * k; cur.sm.p = p.p;
    return { ...cur.sm };
  }
  function abortStroke() {
    if (!cur) return;
    clearTimeout(cur.timer);
    if (st.tool !== 'lasso' && st.undo.length) unshot(st.undo.pop());
    lctx.clearRect(0, 0, W, H); live.style.filter = '';
    if (cur.prior) { unshot(st.undo.pop()); held = cur.prior; heldPreview(); } // it was a pinch, not a tap: lasso stays live
    syncUndo();
    cur = null; strokes = null;
  }
  function feed(p) {
    if (st.tool === 'lasso') { for (const S of strokes) S.pts.push(S.map(p)); return; }
    for (const S of strokes) addPt(S, p);
  }
  paint.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { paint.setPointerCapture(e.pointerId); } catch {}
      if (touches.size === 2) { if (cur && !cur.pen) abortStroke(); gestStart(); return; }
      if (touches.size > 2 || penSeen) { if (touches.size === 1) gest = { pan: true, x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }; return; }
    }
    if (cur) return;
    try { paint.setPointerCapture(e.pointerId); } catch {}
    const p = pos(e);
    const prior = heldCommit();
    if (st.tool !== 'lasso') snap(); // a lasso takes its undo step when it's placed
    if (st.tool === 'fill') { flood(p.x | 0, p.y | 0); if (st.mirror) flood(p.x | 0, (H - p.y) | 0); return; }
    cur = { id: e.pointerId, pen: e.pointerType === 'pen', last: p, raw: p, anchor: p, firstP: p.p, line: null, timer: 0, sm: null, prior };
    strokes = st.mirror ? [newStroke(ID), newStroke(MIR)] : [newStroke(ID)];
    if (st.tool === 'glow' || st.tool === 'night') { const blur = st.size * 1.4 * view.s * paint.getBoundingClientRect().width / W / Math.max(1, Math.abs(Math.cos(view.r)) + Math.abs(Math.sin(view.r))); live.style.filter = `drop-shadow(0 0 ${blur}px ${st.color}) drop-shadow(0 0 ${blur / 2}px ${st.color})`; }
    else live.style.filter = '';
    feed(smoothed(p));
    if (st.tool === 'lasso') return;
    if (PATH_TOOLS.has(st.tool)) pathSoon();
    cur.timer = setTimeout(toLine, HOLD_MS);
  });
  paint.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gest && gest.pan && touches.size === 1) { view.tx = gest.tx + e.clientX - gest.x; view.ty = gest.ty + e.clientY - gest.y; applyView(); return; }
      if (touches.size === 2 && gest && !gest.pan) { gestMove(); return; }
    }
    if (!cur || e.pointerId !== cur.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e])) {
      const p = pos(ev);
      if (Math.hypot(p.x - cur.raw.x, p.y - cur.raw.y) < 1.5) continue;
      cur.raw = p;
      const q = smoothed(p);
      cur.last = q;
      if (cur.line) continue;
      feed(q);
    }
    if (st.tool === 'lasso') { lassoPreview(); return; }
    if (cur.line) { drawLine(cur.raw); return; }
    if (PATH_TOOLS.has(st.tool)) pathSoon();
    // restart the hold timer whenever the pointer really moves
    if (Math.hypot(cur.raw.x - cur.anchor.x, cur.raw.y - cur.anchor.y) > 6) {
      cur.anchor = cur.raw; clearTimeout(cur.timer); cur.timer = setTimeout(toLine, HOLD_MS);
    }
  });
  const end = e => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.delete(e.pointerId);
      if (gest && gest.pan && held && Math.hypot(e.clientX - gest.x, e.clientY - gest.y) < 8) heldCommit(); // finger tap while using a Pencil
      if (gest) { if (!touches.size) gest = null; else if (touches.size === 1 && !gest.pan) gest = null; return; }
    }
    if (!cur || e.pointerId !== cur.id) return;
    clearTimeout(cur.timer);
    // let the smoothed brush catch up to where the finger lifted
    if (!cur.line && cur.sm && SMOOTH[st.smooth].k < 1) {
      const a = cur.sm, b = cur.raw, n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3);
      for (let i = 1; i <= n; i++) feed({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n, p: b.p });
    }
    const t = st.tool;
    if (t === 'lasso') lassoHold();
    else if (t === 'marker') { ctx.save(); ctx.globalAlpha = .5; ctx.drawImage(live, 0, 0); ctx.restore(); lctx.clearRect(0, 0, W, H); }
    else if (PATH_TOOLS.has(t)) pathCommit();
    else if (nitRub) nitChanged();
    live.style.filter = '';
    cur = null; strokes = null;
  };
  paint.addEventListener('pointerup', end);
  paint.addEventListener('pointercancel', end);
  // trackpad / mouse wheel zoom for the Mac
  paint.addEventListener('wheel', e => {
    e.preventDefault();
    const c = stackCenter(), k = Math.exp(-e.deltaY * .002), s = Math.min(8, Math.max(.6, view.s * k)), f = s / view.s;
    view.tx += (e.clientX - c.x) * (1 - f); view.ty += (e.clientY - c.y) * (1 - f); view.s = s; applyView();
  }, { passive: false });

  // ---------- flood fill (tolerant, then grows 1px under anti-aliased edges) ----------
  function flood(x0, y0) {
    if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
    const img = ctx.getImageData(0, 0, W, H), d = img.data;
    const [fr, fg, fb] = rgb(st.color);
    const i0 = (y0 * W + x0) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], a0 = d[i0 + 3];
    const tol = 60;
    const match = i => {
      const a = d[i + 3];
      if (a0 < 30) return a < 90;
      return Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) + Math.abs(a - a0) < tol * 2;
    };
    const mask = new Uint8Array(W * H), stk = [x0, y0];
    while (stk.length) {
      const y = stk.pop(); let x = stk.pop();
      let i = y * W + x;
      while (x > 0 && !mask[i - 1] && match((i - 1) * 4)) { x--; i--; }
      let up = false, dn = false;
      for (; x < W && !mask[i] && match(i * 4); x++, i++) {
        mask[i] = 1;
        if (y > 0) { const u = !mask[i - W] && match((i - W) * 4); if (u && !up) stk.push(x, y - 1); up = u; }
        if (y < H - 1) { const v = !mask[i + W] && match((i + W) * 4); if (v && !dn) stk.push(x, y + 1); dn = v; }
      }
    }
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      if (mask[i]) { d[p] = fr; d[p + 1] = fg; d[p + 2] = fb; d[p + 3] = 255; continue; }
      const x = i % W;
      if ((x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) || (i >= W && mask[i - W]) || (i < W * (H - 1) && mask[i + W])) {
        const a = d[p + 3] / 255;
        d[p] = d[p] * a + fr * (1 - a); d[p + 1] = d[p + 1] * a + fg * (1 - a); d[p + 2] = d[p + 2] * a + fb * (1 - a); d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- export: crop to drawn pixels, cap size ----------
  const cut = (src, x, y, w, h, k) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c; };
  // Glow strokes that are still showing: drops anything erased or painted over since
  function glowLeft(d) {
    if (!gloShot) return null;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = xctx.getImageData(0, 0, W, H), q = im.data; let n = 0;
    for (let i = 0; i < q.length; i += 4) {
      const a = q[i + 3]; if (!a) continue;
      const off = a > 150 ? Math.abs(q[i] - d[i]) + Math.abs(q[i + 1] - d[i + 1]) + Math.abs(q[i + 2] - d[i + 2]) : 0;
      q[i + 3] = off > 170 ? 0 : a * d[i + 3] / 255; if (q[i + 3] > 60) n++;
    }
    if (n < 30) return null;
    g.putImageData(im, 0, 0); return c;
  }
  // Night glow strokes, if any are left (c = the finished cut-out; strokes are trimmed to the drawing's shape)
  const hasNight = () => { if (!nitShot) return false; const q = nitShot.data; let n = 0; for (let i = 3; i < q.length; i += 4) if (q[i] > 60 && ++n > 30) return true; return false; };
  function exportArt() {
    const d = ctx.getImageData(0, 0, W, H).data, glow = glowLeft(d);
    if (st.orn) { // paint on an ornament: always the ornament's own rectangle, trimmed to its shape
      const r = st.orn.r, k = Math.min(1.2, 760 / Math.max(r.w, r.h));
      const trim = src => { const c = cut(src, r.x, r.y, r.w, r.h, k), g = c.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(st.orn.im, 0, 0, c.width, c.height); return c.toDataURL('image/png'); };
      let any = false; for (let i = 3; i < d.length; i += 4) if (d[i] > 10) { any = true; break; }
      return { img: any ? trim(paint) : null, glow: glow ? trim(glow) : null, night: hasNight() ? trim(nite) : null };
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, 640 / Math.max(cw, ch)), png = c => cut(c, x0, y0, cw, ch, k).toDataURL('image/png');
    let night = null;
    if (hasNight()) { const c = cut(nite, x0, y0, cw, ch, k), g = c.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(cut(paint, x0, y0, cw, ch, k), 0, 0); night = c.toDataURL('image/png'); }
    return { img: png(paint), glow: glow ? png(glow) : null, night };
  }

  $('#doneBtn').onclick = () => {
    heldCommit();
    const r = exportArt();
    if (!r) return onDone(null);
    onDone({ ...r, kind: st.kind, editing: st.editing, orn: !!st.orn });
  };
  $('#dCancel').onclick = () => onCancel();
  syncTex(); syncBrushOpts();

  return {
    // orn = { im } : paint on top of a ready-made ornament. prompt = the challenge text
    open(kind = 'fish', existing = null, guideId = null, { prompt = '', orn = null } = {}) {
      held = null; heldPreview();
      st.prompt = prompt; st.orn = null;
      if (orn) { const k = Math.min(W * .84 / orn.im.width, (H - 110) / orn.im.height), w = orn.im.width * k, h = orn.im.height * k; st.orn = { im: orn.im, r: { x: (W - w) / 2, y: H - 30 - h, w, h } }; }
      resetView(); setGuide(guideId || (existing && existing.species) || 'fish');
      st.editing = existing; st.undo.length = 0; st.redo.length = 0; syncUndo();
      ctx.clearRect(0, 0, W, H); lctx.clearRect(0, 0, W, H); xctx.clearRect(0, 0, W, H); gloShot = null; nctx.clearRect(0, 0, W, H); nitShot = null; nitRub = false;
      setKind(existing ? existing.kind : kind);
      for (const b of $('#kindSeg').children) b.disabled = !!existing;
      requestAnimationFrame(fit);
      if (!existing) return;
      const load = (src, then) => { if (!src) return; const im = new Image(); im.onload = () => { if (st.editing === existing) then(im); }; im.src = src; };
      const spot = im => {
        if (st.orn) return Object.values(st.orn.r);
        const k = Math.min(W * .8 / im.width, H * .8 / im.height, 1.6), w = im.width * k, h = im.height * k;
        return [(W - w) / 2, st.kind === 'decor' ? H - 50 - h : (H - h) / 2, w, h];
      };
      load(st.orn ? existing.art : existing.img, im => ctx.drawImage(im, ...spot(im)));
      load(existing.glow, im => { xctx.drawImage(im, ...spot(im)); gloChanged(); });
      load(existing.night, im => { nctx.drawImage(im, ...spot(im)); nitChanged(); });
    },
  };
}
