// Drawing studio: smooth brushes (Apple Pencil pressure aware), fill, stamps, mirror, undo.
const W = 1200, H = 800;
const COLORS = ['#ffffff', '#1b1b24', '#ff5a5f', '#ff8a3c', '#ffc93c', '#fff27a', '#8ee05a', '#2ec4a6',
  '#5fd6e4', '#3a8dff', '#5b5bff', '#a26bff', '#ff6bd6', '#ffb3c7', '#c58a5a', '#7a8794'];

export function createDrawer({ onDone, onCancel }) {
  const $ = s => document.querySelector(s);
  const paint = $('#paint'), live = $('#live'), guide = $('#guide'), stack = $('#stack'), paper = $('#paper');
  for (const c of [paint, live, guide]) { c.width = W; c.height = H; }
  const ctx = paint.getContext('2d', { willReadFrequently: true });
  const lctx = live.getContext('2d');
  const gctx = guide.getContext('2d');

  const st = { tool: 'pen', color: '#ff8a3c', size: 18, mirror: false, kind: 'fish', undo: [], redo: [], editing: null, bg: 0 };
  const BGS = ['bg-water', 'bg-dark', 'bg-light'];

  // ---- layout: keep 3:2 canvas fitted inside the paper area ----
  function fit() {
    const r = paper.getBoundingClientRect();
    const pw = r.width - 16, ph = r.height - 12;
    let w = pw, h = pw * H / W;
    if (h > ph) { h = ph; w = ph * W / H; }
    stack.style.width = w + 'px'; stack.style.height = h + 'px';
  }
  addEventListener('resize', () => { if (!$('#drawScreen').classList.contains('hidden')) fit(); });

  // ---- guide overlay ----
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

  // ---- undo ----
  function snap() {
    st.undo.push(ctx.getImageData(0, 0, W, H));
    if (st.undo.length > 25) st.undo.shift();
    st.redo.length = 0; syncUndo();
  }
  function syncUndo() { $('#undoBtn').disabled = !st.undo.length; $('#redoBtn').disabled = !st.redo.length; }
  $('#undoBtn').onclick = () => { if (!st.undo.length) return; st.redo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(st.undo.pop(), 0, 0); syncUndo(); };
  $('#redoBtn').onclick = () => { if (!st.redo.length) return; st.undo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(st.redo.pop(), 0, 0); syncUndo(); };
  $('#clearBtn').onclick = () => { snap(); ctx.clearRect(0, 0, W, H); };

  // ---- toolbar ----
  $('#tools').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    st.tool = b.dataset.tool;
    for (const x of $('#tools').children) x.classList.toggle('on', x === b);
  };
  $('#mirrorBtn').onclick = () => { st.mirror = !st.mirror; $('#mirrorBtn').classList.toggle('on', st.mirror); };
  $('#bgBtn').onclick = () => { paper.classList.remove(BGS[st.bg]); st.bg = (st.bg + 1) % BGS.length; paper.classList.add(BGS[st.bg]); drawGuide(); };
  $('#kindSeg').onclick = e => { const b = e.target.closest('button'); if (b) setKind(b.dataset.kind); };
  function setKind(k) {
    st.kind = k;
    for (const x of $('#kindSeg').children) x.classList.toggle('on', x.dataset.kind === k);
    drawGuide();
  }
  const sizeIn = $('#sizeIn'), dot = $('#sizeDot');
  function syncDot() { dot.style.setProperty('--d', Math.max(4, st.size * 40 / 90 + 3) + 'px'); dot.style.setProperty('--c', st.color); }
  sizeIn.oninput = () => { st.size = +sizeIn.value; syncDot(); };

  const sw = $('#swatches');
  COLORS.forEach(c => {
    const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.dataset.c = c;
    b.onclick = () => pick(c, b); sw.appendChild(b);
  });
  const custom = document.createElement('label'); custom.className = 'sw custom';
  const ci = document.createElement('input'); ci.type = 'color'; ci.value = '#ff8a3c';
  ci.oninput = () => pick(ci.value, custom); custom.appendChild(ci); sw.appendChild(custom);
  function pick(c, el) { st.color = c; for (const x of sw.children) x.classList.toggle('on', x === el); syncDot(); }
  pick(st.color, sw.children[3]);

  // ---- painting ----
  let stroke = null;
  function pos(e) {
    const r = paint.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height,
      p: e.pointerType === 'pen' ? Math.max(.08, e.pressure || .5) : .55 };
  }
  const mir = p => ({ x: p.x, y: H - p.y, p: p.p });

  paint.addEventListener('pointerdown', e => {
    e.preventDefault();
    paint.setPointerCapture(e.pointerId);
    const p = pos(e);
    snap();
    if (st.tool === 'fill') { flood(p.x | 0, p.y | 0); if (st.mirror) flood(p.x | 0, (H - p.y) | 0); return; }
    stroke = { pts: [p], acc: 0, id: e.pointerId };
    dab(p, p, p);
    if (st.mirror) dab(mir(p), mir(p), mir(p));
  });
  paint.addEventListener('pointermove', e => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const p = pos(ev), pts = stroke.pts, last = pts[pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5) continue;
      pts.push(p);
      const a = pts[pts.length - 3] || last, b = last;
      segment(a, b, p);
      if (st.mirror) segment(mir(a), mir(b), mir(p));
    }
  });
  const end = () => {
    if (!stroke) return;
    if (st.tool === 'marker') { ctx.save(); ctx.globalAlpha = .5; ctx.drawImage(live, 0, 0); ctx.restore(); lctx.clearRect(0, 0, W, H); }
    stroke = null;
  };
  paint.addEventListener('pointerup', end);
  paint.addEventListener('pointercancel', end);

  // one smoothed segment, from mid(a,b) through b to mid(b,c)
  function segment(a, b, c) {
    const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, m2 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    const t = st.tool, s = st.size;
    if (t === 'pen' || t === 'eraser' || t === 'marker' || t === 'glow') {
      const g = t === 'marker' ? lctx : ctx;
      g.save();
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (t === 'eraser') { g.globalCompositeOperation = 'destination-out'; g.lineWidth = s * 1.4; g.strokeStyle = '#000'; }
      else if (t === 'pen') { g.lineWidth = s * (0.35 + c.p * 1.2); g.strokeStyle = st.color; }
      else if (t === 'marker') { g.lineWidth = s * 1.6; g.strokeStyle = st.color; }
      else { // glow: colored halo + bright core
        g.lineWidth = s * .9; g.strokeStyle = st.color; g.shadowColor = st.color; g.shadowBlur = s * 1.4;
        g.beginPath(); g.moveTo(m1.x, m1.y); g.quadraticCurveTo(b.x, b.y, m2.x, m2.y); g.stroke();
        g.shadowBlur = 0; g.lineWidth = s * .32; g.strokeStyle = 'rgba(255,255,255,.85)';
      }
      g.beginPath(); g.moveTo(m1.x, m1.y); g.quadraticCurveTo(b.x, b.y, m2.x, m2.y); g.stroke();
      g.restore();
      return;
    }
    // stamp tools: walk along the segment at a spacing
    const d = Math.hypot(m2.x - m1.x, m2.y - m1.y);
    stroke.acc += d;
    const gap = t === 'air' ? Math.max(2, s * .15) : t === 'scales' ? s * 1.1 : s * 1.3;
    while (stroke.acc >= gap) {
      stroke.acc -= gap;
      const k = d ? 1 - stroke.acc / d : 1;
      const px = m1.x + (m2.x - m1.x) * k, py = m1.y + (m2.y - m1.y) * k;
      stamp(px, py, c.p, Math.atan2(m2.y - m1.y, m2.x - m1.x));
    }
  }
  function dab(p) {
    const t = st.tool;
    if (t === 'pen' || t === 'eraser' || t === 'marker' || t === 'glow') segment(p, p, { x: p.x + .01, y: p.y, p: p.p });
    else stamp(p.x, p.y, p.p, 0);
  }
  function stamp(x, y, pr, ang) {
    const s = st.size, t = st.tool;
    ctx.save();
    if (t === 'air') {
      const r = s * 1.6;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hexA(st.color, .16 * (pr + .4))); g.addColorStop(1, hexA(st.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    } else if (t === 'scales') {
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.lineWidth = Math.max(2, s * .16); ctx.strokeStyle = st.color; ctx.lineCap = 'round';
      for (const oy of [-s * .55, s * .55]) { ctx.beginPath(); ctx.arc(0, oy, s * .6, Math.PI * .55, Math.PI * 1.45); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(s * .55, 0, s * .6, Math.PI * .55, Math.PI * 1.45); ctx.stroke();
    } else if (t === 'sparkle') {
      const r = s * (.35 + Math.random() * .7);
      const jx = x + (Math.random() - .5) * s * 1.4, jy = y + (Math.random() - .5) * s * 1.4;
      ctx.translate(jx, jy); ctx.rotate(Math.random() * .6);
      ctx.fillStyle = Math.random() < .5 ? '#ffffff' : st.color;
      ctx.shadowColor = st.color; ctx.shadowBlur = r * .8;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .22 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  // ---- flood fill (tolerant, then grows 1px under anti-aliased edges) ----
  function flood(x0, y0) {
    if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
    const img = ctx.getImageData(0, 0, W, H), d = img.data;
    const n = parseInt(st.color.slice(1), 16), fr = n >> 16 & 255, fg = n >> 8 & 255, fb = n & 255;
    const i0 = (y0 * W + x0) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], a0 = d[i0 + 3];
    const tol = 60;
    const match = i => {
      const a = d[i + 3];
      if (a0 < 30) return a < 90;
      return Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) + Math.abs(a - a0) < tol * 2;
    };
    const mask = new Uint8Array(W * H), stack = [x0, y0];
    while (stack.length) {
      const y = stack.pop(); let x = stack.pop();
      let i = y * W + x;
      while (x > 0 && !mask[i - 1] && match((i - 1) * 4)) { x--; i--; }
      let up = false, dn = false;
      for (; x < W && !mask[i] && match(i * 4); x++, i++) {
        mask[i] = 1;
        if (y > 0) { const u = !mask[i - W] && match((i - W) * 4); if (u && !up) stack.push(x, y - 1); up = u; }
        if (y < H - 1) { const v = !mask[i + W] && match((i + W) * 4); if (v && !dn) stack.push(x, y + 1); dn = v; }
      }
    }
    // fill + 1px border blended underneath
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      if (mask[i]) { d[p] = fr; d[p + 1] = fg; d[p + 2] = fb; d[p + 3] = 255; continue; }
      const x = i % W;
      if ((x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) || (i >= W && mask[i - W]) || (i < W * (H - 1) && mask[i + W])) {
        const a = d[p + 3] / 255; // existing over fill
        d[p] = d[p] * a + fr * (1 - a); d[p + 1] = d[p + 1] * a + fg * (1 - a); d[p + 2] = d[p + 2] * a + fb * (1 - a); d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---- export: crop to drawn pixels, cap size ----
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
    get kind() { return st.kind; },
  };
}
