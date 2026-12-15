// Drawing studio: smooth brushes (Apple Pencil pressure aware), Thin bristle brush, one-pass Glow,
// texture stamps, lasso (solid or tiled texture), fill, mirror, undo, and hold-still-to-straighten lines.
const W = 1200, H = 800;
const COLORS = ['#ffffff', '#1b1b24', '#ff5a5f', '#ff8a3c', '#ffc93c', '#fff27a', '#8ee05a', '#2ec4a6',
  '#5fd6e4', '#3a8dff', '#5b5bff', '#a26bff', '#ff6bd6', '#ffb3c7', '#c58a5a', '#7a8794'];
const HOLD_MS = 550;          // hold still this long mid-stroke and it snaps into a straight line
const LINE_TOOLS = new Set(['pen', 'thin', 'marker', 'glow', 'stamp', 'eraser']);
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

export function createDrawer({ onDone, onCancel }) {
  const $ = s => document.querySelector(s);
  const paint = $('#paint'), live = $('#live'), guide = $('#guide'), stack = $('#stack'), paper = $('#paper');
  for (const c of [paint, live, guide]) { c.width = W; c.height = H; }
  const ctx = paint.getContext('2d', { willReadFrequently: true });
  const lctx = live.getContext('2d');
  const gctx = guide.getContext('2d');

  const st = { tool: 'pen', color: '#ff8a3c', size: 18, tex: 'scales', mirror: false, kind: 'fish', undo: [], redo: [], editing: null, bg: 0 };
  const BGS = ['bg-water', 'bg-dark', 'bg-light'];

  function fit() {
    const r = paper.getBoundingClientRect();
    const pw = r.width - 16, ph = r.height - 12;
    let w = pw, h = pw * H / W;
    if (h > ph) { h = ph; w = ph * W / H; }
    stack.style.width = w + 'px'; stack.style.height = h + 'px';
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
    if (st.kind === 'fish') {
      gctx.beginPath(); gctx.ellipse(640, 400, 340, 180, 0, 0, Math.PI * 2); gctx.stroke();
      gctx.beginPath(); gctx.moveTo(300, 400); gctx.lineTo(150, 270); gctx.lineTo(180, 400); gctx.lineTo(150, 530); gctx.closePath(); gctx.stroke();
      gctx.setLineDash([]);
      gctx.textAlign = 'right'; gctx.fillText('face this way  →', W - 40, 60);
      gctx.textAlign = 'left'; gctx.fillText('tail', 150, 600);
    } else {
      gctx.beginPath(); gctx.moveTo(40, H - 50); gctx.lineTo(W - 40, H - 50); gctx.stroke();
      gctx.setLineDash([]);
      gctx.textAlign = 'center'; gctx.fillText('sits on the floor of the tank', W / 2, H - 14);
    }
    gctx.restore();
  }

  // ---------- undo ----------
  function snap() {
    st.undo.push(ctx.getImageData(0, 0, W, H));
    if (st.undo.length > 25) st.undo.shift();
    st.redo.length = 0; syncUndo();
  }
  function syncUndo() { $('#undoBtn').disabled = !st.undo.length; $('#redoBtn').disabled = !st.redo.length; }
  $('#undoBtn').onclick = () => { if (!st.undo.length) return; st.redo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(st.undo.pop(), 0, 0); syncUndo(); };
  $('#redoBtn').onclick = () => { if (!st.redo.length) return; st.undo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(st.redo.pop(), 0, 0); syncUndo(); };
  $('#clearBtn').onclick = () => { snap(); ctx.clearRect(0, 0, W, H); };

  // ---------- toolbar ----------
  $('#tools').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    st.tool = b.dataset.tool;
    for (const x of $('#tools').children) x.classList.toggle('on', x === b);
    syncTex();
  };
  $('#mirrorBtn').onclick = () => { st.mirror = !st.mirror; $('#mirrorBtn').classList.toggle('on', st.mirror); };
  $('#bgBtn').onclick = () => { paper.classList.remove(BGS[st.bg]); st.bg = (st.bg + 1) % BGS.length; paper.classList.add(BGS[st.bg]); drawGuide(); };
  $('#kindSeg').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) setKind(b.dataset.kind); };
  function setKind(k) {
    st.kind = k;
    for (const x of $('#kindSeg').children) x.classList.toggle('on', x.dataset.kind === k);
    drawGuide();
  }
  const sizeIn = $('#sizeIn'), dot = $('#sizeDot');
  function syncDot() { dot.style.setProperty('--d', Math.max(4, st.size * 40 / 90 + 3) + 'px'); dot.style.setProperty('--c', st.color); }
  sizeIn.oninput = () => { st.size = +sizeIn.value; syncDot(); };

  // textures row: always shown (steady layout), only active for Stamp and Lasso
  const texRow = $('#texRow');
  TEXTURES.forEach(t => {
    const b = document.createElement('button'); b.className = 'tex'; b.dataset.tex = t.id; b.title = t.label;
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; b.appendChild(c);
    const l = document.createElement('span'); l.textContent = t.label; b.appendChild(l);
    b.onclick = () => { st.tex = t.id; syncTex(); };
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
  function pick(c, el) { st.color = c; for (const x of sw.children) x.classList.toggle('on', x === el); syncDot(); syncTex(); }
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
    p.p = S.ps;
    S.pts.push(p);
    const n = S.pts.length, c = p, b = S.pts[n - 2] || c, a = S.pts[n - 3] || b;
    const t = st.tool, s = st.size;
    if (t === 'pen' || t === 'eraser' || t === 'marker') {
      const g = t === 'marker' ? lctx : ctx;
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      if (t === 'eraser') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; }
      else g.strokeStyle = g.fillStyle = st.color;
      g.lineWidth = t === 'pen' ? s * (.3 + c.p * 1.2) : t === 'marker' ? s * 1.6 : s * 1.4;
      if (n === 1) { g.beginPath(); g.arc(c.x, c.y, g.lineWidth / 2, 0, 7); g.fill(); }
      else {
        g.beginPath(); g.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
        g.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2); g.stroke();
      }
      g.restore();
    } else if (t === 'thin') bristles(S, b, c);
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

  // Thin: a bundle of fine bristle streaks; pressure (or slow finger) = wide, light pressure tapers to a point
  function bristles(S, b, c) {
    if (!S.br) {
      const K = 14;
      S.br = Array.from({ length: K }, (_, i) => ({ o: (i / (K - 1)) * 2 - 1 + rnd(-.06, .06), w: rnd(.5, 1.3), a: rnd(.45, .95), col: shade(st.color, rnd(-.35, .3)), prev: null }));
    }
    const dx = c.x - b.x, dy = c.y - b.y, d = Math.hypot(dx, dy);
    if (d > .01) { S.dx += (dx / d - S.dx) * .3; S.dy += (dy / d - S.dy) * .3; const m = Math.hypot(S.dx, S.dy) || 1; S.dx /= m; S.dy /= m; }
    const px = -S.dy, py = S.dx;
    const amt = cur && cur.pen ? Math.min(1.2, c.p * 1.3) : Math.max(.25, Math.min(1, 1.15 - d / 45));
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
      g.addColorStop(0, rgba(st.color, .16 * (c.p + .4))); g.addColorStop(1, rgba(st.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fill();
    } else if (t === 'stamp') {
      const tx = TEX[st.tex];
      const sz = s * (cur && cur.pen ? .55 + c.p * .9 : 1);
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
  function lassoCommit() {
    lctx.clearRect(0, 0, W, H);
    const t = TEX[st.tex];
    for (const S of strokes) {
      if (S.pts.length < 3) continue;
      const p = lassoPath(S.pts);
      ctx.save();
      ctx.fillStyle = t.id === 'solid' ? st.color : ctx.createPattern(tile(t, st.size, st.color), 'repeat');
      ctx.fill(p); ctx.restore();
    }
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
    ctx.putImageData(st.undo[st.undo.length - 1], 0, 0);
    lctx.clearRect(0, 0, W, H);
    strokes = strokes.map(S => newStroke(S.map));
    const n = Math.max(2, Math.ceil(len / 3));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const p = st.tool === 'thin' ? a.p * (1 - .88 * Math.pow(k, 1.4)) : a.p; // thin tapers to a point
      for (const S of strokes) { S.ps = p; addPt(S, { x: a.x + dx * k, y: a.y + dy * k, p }); }
    }
    if (st.tool === 'glow') glowPreview();
  }

  // ---------- pointer ----------
  function pos(e) {
    const r = paint.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height,
      p: e.pointerType === 'pen' ? Math.max(.08, e.pressure || .5) : .55 };
  }
  paint.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (cur) return;
    try { paint.setPointerCapture(e.pointerId); } catch {}
    const p = pos(e);
    snap();
    if (st.tool === 'fill') { flood(p.x | 0, p.y | 0); if (st.mirror) flood(p.x | 0, (H - p.y) | 0); return; }
    cur = { id: e.pointerId, pen: e.pointerType === 'pen', last: p, anchor: p, firstP: p.p, line: null, timer: 0 };
    strokes = st.mirror ? [newStroke(ID), newStroke(MIR)] : [newStroke(ID)];
    if (st.tool === 'glow') { const blur = st.size * 1.4 * paint.getBoundingClientRect().width / W; live.style.filter = `drop-shadow(0 0 ${blur}px ${st.color}) drop-shadow(0 0 ${blur / 2}px ${st.color})`; }
    else live.style.filter = '';
    if (st.tool === 'lasso') { for (const S of strokes) S.pts.push(S.map(p)); return; }
    for (const S of strokes) addPt(S, p);
    if (st.tool === 'glow') glowPreview();
    cur.timer = setTimeout(toLine, HOLD_MS);
  });
  paint.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e])) {
      const p = pos(ev);
      if (Math.hypot(p.x - cur.last.x, p.y - cur.last.y) < 1.5) continue;
      cur.last = p;
      if (st.tool === 'lasso') { for (const S of strokes) S.pts.push(S.map(p)); continue; }
      if (cur.line) continue;
      for (const S of strokes) addPt(S, p);
    }
    if (st.tool === 'lasso') { lassoPreview(); return; }
    if (cur.line) { drawLine(cur.last); return; }
    if (st.tool === 'glow') glowPreview();
    // restart the hold timer whenever the pointer really moves
    if (Math.hypot(cur.last.x - cur.anchor.x, cur.last.y - cur.anchor.y) > 6) {
      cur.anchor = cur.last; clearTimeout(cur.timer); cur.timer = setTimeout(toLine, HOLD_MS);
    }
  });
  const end = e => {
    if (!cur || e.pointerId !== cur.id) return;
    clearTimeout(cur.timer);
    const t = st.tool;
    if (t === 'lasso') lassoCommit();
    else if (t === 'marker') { ctx.save(); ctx.globalAlpha = .5; ctx.drawImage(live, 0, 0); ctx.restore(); lctx.clearRect(0, 0, W, H); }
    else if (t === 'glow') { lctx.clearRect(0, 0, W, H); glowPaint(ctx, true); }
    live.style.filter = '';
    cur = null; strokes = null;
  };
  paint.addEventListener('pointerup', end);
  paint.addEventListener('pointercancel', end);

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
  function exportPNG() {
    const d = ctx.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, 640 / Math.max(cw, ch));
    const out = document.createElement('canvas'); out.width = Math.round(cw * k); out.height = Math.round(ch * k);
    const o = out.getContext('2d'); o.imageSmoothingQuality = 'high';
    o.drawImage(paint, x0, y0, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  $('#doneBtn').onclick = () => {
    const url = exportPNG();
    if (!url) return onDone(null);
    onDone({ img: url, kind: st.kind, editing: st.editing });
  };
  $('#dCancel').onclick = () => onCancel();
  syncTex();

  return {
    open(kind = 'fish', existing = null) {
      st.editing = existing; st.undo.length = 0; st.redo.length = 0; syncUndo();
      ctx.clearRect(0, 0, W, H); lctx.clearRect(0, 0, W, H);
      setKind(existing ? existing.kind : kind);
      for (const b of $('#kindSeg').children) b.disabled = !!existing;
      requestAnimationFrame(fit);
      if (existing) {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(W * .8 / im.width, H * .8 / im.height, 1.6);
          const w = im.width * k, h = im.height * k;
          const y = st.kind === 'decor' ? H - 50 - h : (H - h) / 2;
          ctx.drawImage(im, (W - w) / 2, y, w, h);
        };
        im.src = existing.img;
      }
    },
  };
}
