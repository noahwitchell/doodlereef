// Drawing (PNG with alpha) -> bevelled, extruded THREE geometry + a texture whose colors bleed past
// the outline, so the side walls take the color of the drawing's edge.
import * as THREE from './vendor/three.module.js';

const GRID = 150;      // tracing resolution (cells across the longer side)
const ISO = .45;       // alpha threshold for the outline

// ---------- texture with edge colors bled outward ----------
export function bledTexture(img) {
  const k = Math.min(1, 512 / Math.max(img.width, img.height));
  const w = Math.max(4, Math.round(img.width * k)), h = Math.max(4, Math.round(img.height * k));
  const pad = 16;
  const src = document.createElement('canvas'); src.width = w + pad * 2; src.height = h + pad * 2;
  const s = src.getContext('2d'); s.drawImage(img, pad, pad, w, h);
  // average opaque color as the far background (keeps small mip levels from going dark)
  const d = s.getImageData(0, 0, src.width, src.height).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  const out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
  const o = out.getContext('2d');
  o.fillStyle = n ? `rgb(${r / n | 0},${g / n | 0},${b / n | 0})` : '#888'; o.fillRect(0, 0, out.width, out.height);
  // smear the drawing outward ring by ring (furthest first), then the drawing itself on top
  for (let rad = pad; rad >= 1; rad -= 1.5) {
    for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; o.drawImage(src, Math.cos(t) * rad, Math.sin(t) * rad); }
  }
  o.drawImage(src, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // UV transform: geometry UVs are 0..1 over the original image; account for the padding ring
  tex.repeat.set(w / out.width, h / out.height);
  tex.offset.set(pad / out.width, pad / out.height);
  return tex;
}

// Glow strokes only: `map` lights them up in place (same layout as bledTexture), `halo` is a soft blur around them
export function glowTextures(img, glow) {
  const k = Math.min(1, 512 / Math.max(img.width, img.height)), w = Math.max(4, Math.round(img.width * k)), h = Math.max(4, Math.round(img.height * k)), pad = 16;
  const cv = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return [c, g]; };
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const [a, g] = cv(w + pad * 2, h + pad * 2); g.drawImage(glow, pad, pad, w, h);
  const map = tex(a); map.repeat.set(w / a.width, h / a.height); map.offset.set(pad / a.width, pad / a.height);
  // blur by stacking offset copies (Safari has no canvas blur filter); margin = a quarter of the drawing's width
  const s = 128 / img.width, hw = 128, hh = Math.max(2, img.height * s), m = 32, [b, q] = cv(hw + m * 2, Math.ceil(hh + m * 2));
  q.globalCompositeOperation = 'lighter';
  for (let r = 2; r <= 26; r += 4) for (let i = 0; i < 14; i++) { const t = i / 14 * 6.283 + r; q.globalAlpha = .07 * (1 - r / 30); q.drawImage(glow, m + Math.cos(t) * r, m + Math.sin(t) * r, hw, hh); }
  return { map, halo: tex(b), hw: b.width / hw, hh: b.height / hw };
}

// ---------- outline tracing (marching squares with interpolation) ----------
function field(img) {
  const k = GRID / Math.max(img.width, img.height);
  const w = Math.max(2, Math.round(img.width * k)), h = Math.max(2, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w + 2; c.height = h + 2; // 1-cell empty border
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  g.drawImage(img, 1, 1, w, h);
  const d = g.getImageData(0, 0, w + 2, h + 2).data;
  const f = new Float32Array((w + 2) * (h + 2));
  for (let i = 0; i < f.length; i++) f[i] = d[i * 4 + 3] / 255;
  return { f, W: w + 2, H: h + 2, w, h };
}

function trace({ f, W, H }) {
  const v = (x, y) => f[y * W + x];
  // edge points keyed by edge id; segments link two edge ids
  const pt = new Map(), adj = new Map();
  const ep = (x0, y0, x1, y1) => {
    const id = x0 === x1 ? `v${x0},${Math.min(y0, y1)}` : `h${Math.min(x0, x1)},${y0}`;
    if (!pt.has(id)) {
      const a = v(x0, y0), b = v(x1, y1), t = (ISO - a) / ((b - a) || 1e-6);
      pt.set(id, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
    return id;
  };
  const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const tl = v(x, y) > ISO, tr = v(x + 1, y) > ISO, br = v(x + 1, y + 1) > ISO, bl = v(x, y + 1) > ISO;
    const code = tl << 3 | tr << 2 | br << 1 | bl;
    if (code === 0 || code === 15) continue;
    const T = () => ep(x, y, x + 1, y), R = () => ep(x + 1, y, x + 1, y + 1), B = () => ep(x, y + 1, x + 1, y + 1), L = () => ep(x, y, x, y + 1);
    switch (code) {
      case 1: case 14: link(L(), B()); break;
      case 2: case 13: link(B(), R()); break;
      case 3: case 12: link(L(), R()); break;
      case 4: case 11: link(T(), R()); break;
      case 6: case 9: link(T(), B()); break;
      case 7: case 8: link(L(), T()); break;
      case 5: case 10: {
        const mid = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 > ISO;
        if ((code === 5) === mid) { link(L(), T()); link(B(), R()); } else { link(L(), B()); link(T(), R()); }
      }
    }
  }
  // chain into closed loops
  const loops = [], used = new Set();
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const loop = []; let prev = null, cur = start;
    while (cur && !used.has(cur)) {
      used.add(cur); loop.push(pt.get(cur));
      const nb = adj.get(cur); const next = nb.find(n => n !== prev && !used.has(n));
      prev = cur; cur = next;
    }
    if (loop.length > 4) loops.push(loop);
  }
  return loops;
}

function simplify(pts, eps) { // Ramer–Douglas–Peucker on a closed loop
  if (pts.length < 8) return pts;
  const rdp = (a, b) => {
    let dmax = 0, idx = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len; if (d > dmax) { dmax = d; idx = i; } }
    return dmax > eps ? [...rdp(a, idx).slice(0, -1), ...rdp(idx, b)] : [pts[a], pts[b]];
  };
  const half = pts.length >> 1;
  return [...rdp(0, half).slice(0, -1), ...rdp(half, pts.length - 1).slice(0, -1)];
}
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; s += x1 * y2 - x2 * y1; } return s / 2; };
function inside([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ---------- geometry ----------
// Returns geometry normalized so the image is 1 unit wide, centered on x; y centered (fish) or
// bottom at 0 (decor); thickness `thick` (in the same units) along z, centered.
export function buildGeometry(img, { thick = .06, anchor = 'center' } = {}) {
  const F = field(img);
  let loops = trace(F).map(l => simplify(l, .35)).filter(l => Math.abs(area(l)) > 4);
  if (!loops.length) loops = [[[1, 1], [F.w + 1, 1], [F.w + 1, F.h + 1], [1, F.h + 1]]];
  // nesting depth decides outer vs hole
  const info = loops.map(l => ({ l, a: Math.abs(area(l)), depth: 0, holes: [] }));
  for (const A of info) for (const B of info) if (A !== B && B.a > A.a && inside(A.l[0], B.l)) A.depth++;
  const outers = info.filter(i => i.depth % 2 === 0);
  for (const h of info.filter(i => i.depth % 2 === 1)) {
    const parent = outers.filter(o => o.a > h.a && inside(h.l[0], o.l)).sort((a, b) => a.a - b.a)[0];
    if (parent) parent.holes.push(h.l);
  }
  const sc = 1 / F.w, aspect = F.h / F.w;
  const P = ([x, y]) => new THREE.Vector2((x - 1) * sc - .5, (F.h - (y - 1)) * sc - (anchor === 'center' ? aspect / 2 : 0));
  const shapes = outers.map(o => {
    const s = new THREE.Shape(o.l.map(P));
    for (const h of o.holes) s.holes.push(new THREE.Path(h.map(P)));
    return s;
  });
  const bev = Math.min(thick * .3, .006);
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(.002, thick - bev * 2), steps: 1, curveSegments: 1,
    bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2,
  });
  geo.translate(0, 0, -thick / 2 + bev);
  // UVs straight from x/y: caps show the drawing, side walls pick up the edge color
  const pos = geo.attributes.position, uv = geo.attributes.uv, y0 = anchor === 'center' ? -aspect / 2 : 0;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + .5, (pos.getY(i) - y0) / aspect);
  uv.needsUpdate = true;
  geo.computeBoundingSphere();
  return { geo, aspect };
}
