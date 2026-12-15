// 3D models for the ready-made ornaments. Built from code, merged by material (vertex colors), so each one is only a
// few draw calls. Units = tank units, origin on the sand, +z faces the viewer.
// Your own paint is projected from the front (`art`), using each vertex's position in the rest pose.
import * as THREE from './vendor/three.module.js';

const V = (x, y) => new THREE.Vector2(x, y);
const C = c => new THREE.Color(c);
let seed = 1; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); }; // same model every time

// ---------- shapes ----------
function rbox(w, h, d, r = 4) { // box with bevelled edges
  const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.1, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * r) / 2); return g;
}
function plate(shape, d, bev = 3, seg = 14) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.1, d - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: seg });
  g.translate(0, 0, -(d - 2 * bev) / 2); return g;
}
// turned shape [[r, y], ...] bottom to top: smooth around, crisp at real corners
function turn(prof, seg = 28) {
  const n = prof.length - 1, nrm = [];
  for (let i = 0; i < n; i++) { const dx = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dx, dy) || 1; nrm.push([dy / l, -dx / l]); }
  const at = (i, j) => { const a = nrm[i], b = nrm[j]; if (!b || a[0] * b[0] + a[1] * b[1] < .8) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const P = [], N = [], U = [], I = [];
  for (let i = 0; i < n; i++) {
    const o = P.length / 3, n0 = at(i, i - 1), n1 = at(i, i + 1);
    for (let k = 0; k <= seg; k++) {
      const a = Math.PI + k / seg * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      for (const [q, m, v] of [[prof[i], n0, i / n], [prof[i + 1], n1, (i + 1) / n]]) { P.push(q[0] * s, q[1], q[0] * c); N.push(m[0] * s, m[1], m[0] * c); U.push(k / seg, v); }
    }
    for (let k = 0; k < seg; k++) { const a = o + k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return g;
}
const cyl = (r0, r1, h, seg = 20, b = 2) => turn([[0, 0], [r0 - b, 0], [r0, b], [r1, h - b], [r1 - b, h], [0, h]], seg);
const ball = (r, seg = 20) => new THREE.SphereGeometry(r, seg, Math.round(seg * .7));
const torus = (R, r, a = 8, b = 28) => new THREE.TorusGeometry(R, r, a, b);
const tube = (pts, r, seg = 20, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, rs);
function lumpy(g, amt, f = .03, s = 0) { // organic unevenness, smooth shaded
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + amt * (Math.sin(x * f + s) * Math.cos(z * f * 1.3 + s * 2) + .5 * Math.sin(y * f * 2.1 + x * f * 1.7 + s));
    p.setXYZ(i, x * n, y, z * n);
  }
  g.computeVertexNormals(); return g;
}
function grid(nu, nv, f) { // parametric sheet
  const P = [], U = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push(...f(i / nu, j / nv)); U.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// ---------- materials ----------
let rough;
function roughTex() {
  if (rough) return rough;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { const v = 140 + Math.random() * 115 | 0; g.fillStyle = `rgba(${v},${v},${v},.4)`; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 8, 0, 7); g.fill(); }
  rough = new THREE.CanvasTexture(c); rough.wrapS = rough.wrapT = THREE.RepeatWrapping; return rough;
}
const KINDS = {
  stone: { roughness: 1 }, cloth: { roughness: .9 }, paint: { roughness: .5 }, metal: { roughness: .38, metalness: .5 }, gloss: { roughness: .12 },
  glow: { roughness: .6 }, clear: { roughness: .08, transparent: true, opacity: .4, depthWrite: false },
};
let blank; const blankTex = () => blank ||= new THREE.DataTexture(new Uint8Array(4), 1, 1);
function material(kind, u) {
  const m = new THREE.MeshStandardMaterial({ ...KINDS[kind], vertexColors: true, roughnessMap: roughTex(), side: THREE.DoubleSide });
  blankTex().needsUpdate = true;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest; uniform vec4 uBox;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = vec3((rest.xy - uBox.xy) / uBox.zw, rest.z);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform sampler2D uArt, uArtGlow; uniform float uGlow, uNight, uDay;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 art = texture2D(uArt, vRest.xy); float face = smoothstep(.1, .3, vRest.z); diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a * face);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec4 ag = texture2D(uArtGlow, vRest.xy); totalEmissiveRadiance += ag.rgb * ag.a * face * (uDay + uNight * 1.4);${kind === 'glow' ? '\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;' : ''}`);
  };
  m.customProgramCacheKey = () => 'orn-' + (kind === 'glow');
  return m;
}

// ---------- kit: collects pieces, then merges them per part and material ----------
class Kit {
  constructor() { this.root = new THREE.Group(); this.parts = {}; this.part('body'); }
  part(name, x = 0, y = 0, z = 0, parent = null) {
    const g = new THREE.Group(); g.position.set(x, y, z); (parent ? this.parts[parent].g : this.root).add(g);
    this.parts[name] = { g, b: {} }; this.cur = name; return this;
  }
  add(geo, color, kind = 'stone', [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], s = 1) {
    geo = geo.index ? geo.toNonIndexed() : geo;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
    geo.applyMatrix4(m);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), fn = typeof color === 'function' ? color : null, base = fn ? null : C(color);
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), c = fn ? fn(X, Y, Z) : base;
      const n = kind === 'glow' ? 1 : .93 + .1 * Math.sin(X * .05 + Y * .03) * Math.cos(Y * .06 - Z * .04); // hand-painted unevenness
      col[i * 3] = c.r * n; col[i * 3 + 1] = c.g * n; col[i * 3 + 2] = c.b * n;
    }
    const b = this.parts[this.cur].b; (b[kind] ||= []).push([p.array, geo.attributes.normal.array, geo.attributes.uv.array, col]);
    return this;
  }
  finish(pose) {
    const u = this.u = { uArt: { value: blankTex() }, uArtGlow: { value: blankTex() }, uGlow: { value: 0 }, uNight: { value: 0 }, uDay: { value: .2 }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) } }, mats = {};
    const join = (l, k) => { let n = 0; for (const x of l) n += x[k].length; const o = new Float32Array(n); n = 0; for (const x of l) { o.set(x[k], n); n += x[k].length; } return o; };
    for (const q of Object.values(this.parts)) for (const [kind, l] of Object.entries(q.b)) {
      const g = new THREE.BufferGeometry();
      ['position', 'normal', 'uv', 'color'].forEach((a, k) => g.setAttribute(a, new THREE.BufferAttribute(join(l, k), k === 2 ? 2 : 3)));
      const m = new THREE.Mesh(g, mats[kind] ||= material(kind, u)); m.castShadow = kind !== 'clear'; m.receiveShadow = true; q.g.add(m);
    }
    pose(this.parts);
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    this.root.traverse(m => {
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, r = new Float32Array(p.count * 3); nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); box.expandByPoint(v); r[i * 3] = v.x; r[i * 3 + 1] = v.y; v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); r[i * 3 + 2] = Math.abs(v.z); }
      m.geometry.setAttribute('rest', new THREE.BufferAttribute(r, 3));
    });
    box.min.y = Math.max(0, box.min.y); // what's under the sand doesn't count
    u.uBox.value.set(box.min.x, box.min.y, box.max.x - box.min.x, box.max.y - box.min.y);
    return { group: this.root, parts: this.parts, u, box: u.uBox.value, depth: box.max.z - box.min.z, mats: Object.values(mats) };
  }
}

// ---------- the ornaments: build(kit) + pose(parts, state) ----------
const archShape = (w, h, r, aw, ah) => { const s = new THREE.Shape(), R = aw / 2; s.moveTo(-w / 2, 0); s.lineTo(-R, 0); s.lineTo(-R, ah - R); s.absarc(0, ah - R, R, Math.PI, 0, true); s.lineTo(R, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); return s; };
const winShape = (w, h) => { const s = new THREE.Shape(), R = w / 2; s.moveTo(-R, 0); s.lineTo(R, 0); s.lineTo(R, h - R); s.absarc(0, h - R, R, 0, Math.PI, false); s.closePath(); return s; };

const MODELS = {
  diver: {
    build(k) {
      const suit = '#e2a63f', dark = '#3f4656', red = '#c8463c', cop = '#d9854a', brass = '#e8bd5c';
      for (const s of [-1, 1]) {
        k.add(rbox(44, 15, 66, 4), dark, 'metal', [s * 27, 8, 8]); k.add(rbox(38, 26, 46, 8), red, 'cloth', [s * 27, 26, 2]);
        k.add(turn([[21, 34], [23, 46], [25, 60], [26, 78], [24, 92]], 20), suit, 'cloth', [s * 24, 0, 0]);
        k.add(torus(22, 4), dark, 'cloth', [s * 25, 40, 0], [Math.PI / 2, 0, 0]);
      }
      k.add(turn([[0, 78], [38, 80], [47, 92], [49, 108], [46, 126], [40, 142], [30, 152], [0, 154]], 28), suit, 'cloth', [], [], [1, 1, .84]);
      k.add(torus(47, 5), dark, 'cloth', [0, 94, 0], [Math.PI / 2, 0, 0], [1, .84, 1.4]); k.add(rbox(24, 20, 10, 3), brass, 'metal', [0, 94, 42]);
      for (const s of [-1, 1]) k.add(rbox(16, 24, 12, 3), dark, 'metal', [s * 29, 92, 36], [0, s * .6, 0]);
      k.add(turn([[0, 138], [44, 138], [46, 141], [42, 150], [32, 157], [0, 158]], 28), brass, 'metal', [], [], [1, 1, .9]);
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.add(ball(4, 10), cop, 'metal', [Math.sin(a) * 40, 148, Math.cos(a) * 36]); }
      k.add(ball(41, 30), cop, 'metal', [0, 190, 0]); k.add(torus(31, 5), brass, 'metal', [0, 160, 0], [Math.PI / 2, 0, 0]);
      k.add(cyl(25, 25, 12, 28), brass, 'metal', [0, 190, 32], [Math.PI / 2, 0, 0]); k.add(ball(20, 22), '#14313f', 'gloss', [0, 190, 38], [], [1, 1, .55]);
      for (const s of [-1, 1]) {
        k.add(ball(7.5, 14), '#ffffff', 'gloss', [s * 8.5, 191, 47], [], [1, 1.15, .5]); k.add(ball(4, 12), '#10202a', 'gloss', [s * 7.6, 190, 51], [], [1, 1.1, .4]);
        k.add(cyl(14, 14, 9, 20), brass, 'metal', [s * 35, 194, 4], [0, 0, -s * Math.PI / 2]); k.add(ball(10, 14), '#14313f', 'gloss', [s * 42, 194, 4], [], [.4, 1, 1]);
      }
      k.add(cyl(9, 7, 12, 16), brass, 'metal', [0, 226, 0]); k.add(torus(7, 2.4), dark, 'metal', [0, 239, 0]);
      for (const s of [-1, 1]) k.add(turn([[0, 0], [12, 2], [14, 8], [14, 56], [8, 64], [0, 66]], 18), '#5aa7b5', 'paint', [s * 15, 92, -44]);
      k.add(tube([[0, 160, -44], [0, 196, -62], [0, 214, -46], [0, 206, -34]], 5), dark, 'cloth');
      k.add(tube([[-42, 140, 0], [-66, 122, 4], [-70, 102, 14], [-52, 92, 24]], 14, 18, 14), suit, 'cloth'); k.add(ball(15, 16), red, 'cloth', [-48, 91, 27]);
      k.part('arm', 42, 138, 0); k.add(tube([[-4, 0, 0], [20, -14, 2], [30, -34, 10], [26, -50, 18]], 14, 18, 14), suit, 'cloth'); k.add(ball(16, 16), red, 'cloth', [25, -58, 21]); k.add(ball(7, 10), red, 'cloth', [13, -54, 28]);
    },
    pose(p, s) { const w = s.wave || 0; p.arm.g.rotation.z = w * (2.3 + Math.sin(s.t * 9) * .35); },
    root(g, s) { g.rotation.z = s.rock || 0; },
  },
  castle: {
    build(k) {
      const st = '#a79ab8', lt = '#cfc4dc', dk = '#7d7191', roof = '#e0616c', roof2 = '#4f86c6';
      k.add(lumpy(new THREE.SphereGeometry(1, 40, 14).scale(178, 24, 96), .07, .02, 2), '#c9ac7c', 'stone');
      k.add(plate(archShape(190, 196, 0, 124, 158), 92, 4, 18), st, 'stone');
      for (let i = 0; i < 9; i++) { const a = Math.PI * (i / 8), r = 72; k.add(rbox(24, 20, 14, 3), i % 2 ? lt : dk, 'stone', [Math.cos(a) * r, 96 + Math.sin(a) * r, 46], [0, 0, a]); }
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(rbox(20, 26, 14, 3), i % 2 ? dk : lt, 'stone', [s * 72, 24 + i * 28, 46]);
      k.add(rbox(196, 12, 100, 3), lt, 'stone', [0, 198, 0]); for (let i = 0; i < 5; i++) for (const z of [-38, 38]) k.add(rbox(24, 24, 20, 3), st, 'stone', [-72 + i * 36, 214, z]);
      const tower = (x, r, h, peak, rc) => {
        k.add(turn([[0, 0], [r + 9, 0], [r + 9, 12], [r + 5, 18], [r, 26], [r - 3, h - 34], [r + 2, h - 26], [r + 9, h - 14], [r + 9, h - 2], [r + 7, h], [0, h]], 32), st, 'stone', [x, 0, 6]);
        k.add(torus(r + 1, 4), lt, 'stone', [x, h * .5, 6], [Math.PI / 2, 0, 0]);
        for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .39; k.add(rbox(17, 20, 12, 3), lt, 'stone', [x + Math.sin(a) * (r + 2), h + 8, 6 + Math.cos(a) * (r + 2)], [0, a, 0]); }
        k.add(turn([[0, h], [r - 8, h], [r - 8, h + 14], [r + 4, h + 16], [r * .55, h + 16 + peak * .42], [3, h + 16 + peak], [0, h + 16 + peak]], 28), rc, 'paint', [x, 0, 6]);
        for (let i = 0; i < 11; i++) { const a = rnd(-1.1, 1.1), y = rnd(40, h - 50); k.add(rbox(20, 11, 8, 3), rnd() < .5 ? lt : dk, 'stone', [x + Math.sin(a) * (r - 2), y, 6 + Math.cos(a) * (r - 2)], [0, a, 0]); }
      };
      tower(-124, 42, 206, 74, roof2); tower(124, 46, 244, 84, roof);
      const win = (x, y, z, w, h) => { k.add(plate(winShape(w + 12, h + 10), 8, 2, 10), dk, 'stone', [x, y - 5, z]); k.add(plate(winShape(w, h), 6, 1, 10), '#ffc765', 'glow', [x, y, z + 4]); k.add(rbox(3, h, 4, 1), dk, 'stone', [x, y + h / 2, z + 7]); };
      win(-124, 128, 47, 22, 40); win(-124, 62, 48, 18, 32); win(124, 150, 51, 24, 44); win(124, 78, 52, 18, 34);
      k.add(cyl(3, 2.5, 46, 10, .5), '#e8bd5c', 'metal', [124, 340, 6]); k.add(ball(5, 12), '#e8bd5c', 'metal', [124, 388, 6]);
      k.part('flag', 124, 366, 6); k.add(grid(14, 5, (u, v) => [-2 - u * 66, (v - .5) * 36 * (1 - u * .18), Math.sin(u * 5.5) * 5 * u]), '#fff2df', 'cloth');
    },
    pose(p, s) { p.flag.g.rotation.y = Math.sin(s.t * 1.3) * .3; },
  },
  filter: {
    build(k) {
      const bl = '#3f9ad0', dk = '#2c3a4c', lt = '#e9f3f5';
      k.add(turn([[0, 0], [54, 0], [56, 4], [54, 15], [44, 22], [0, 22]], 32), dk, 'paint');
      const pr = [[0, 20], [34, 20]]; for (let i = 0; i < 8; i++) { const y = 24 + i * 10.5; pr.push([42, y], [42, y + 6], [36, y + 7.5], [36, y + 9]); } pr.push([34, 110], [0, 110]);
      k.add(turn(pr, 30), bl, 'stone');
      k.add(turn([[0, 108], [32, 108], [35, 111], [33, 120], [18, 126], [0, 126]], 28), dk, 'paint');
      k.add(turn([[17, 122], [17, 176]], 24), '#bfeaf5', 'clear'); for (const y of [126, 172]) k.add(torus(17.5, 3.5), lt, 'paint', [0, y, 0], [Math.PI / 2, 0, 0]);
      k.add(turn([[14, 168], [20, 170], [27, 186], [29, 190], [25, 190], [12, 172]], 28), '#ff9a5c', 'paint');
      k.add(tube([[20, 116, -6], [52, 112, -14], [66, 70, -16], [62, 22, -4], [78, 6, 18], [100, 5, 8]], 4.5, 34), lt, 'paint');
      for (const s of [-1, 1]) { k.add(ball(8.5, 16), '#ffffff', 'gloss', [s * 13, 72, 39], [], [1, 1.15, .6]); k.add(ball(4.4, 12), '#14202a', 'gloss', [s * 12, 71, 44], [], [1, 1.1, .5]); }
      k.add(tube([[-9, 54, 41], [0, 49, 43], [9, 54, 41]], 2, 10, 6), '#14202a', 'paint');
    }, pose() {},
  },
  chest: {
    build(k) {
      const w1 = '#2f8f8c', w2 = '#277a7a', gold = '#f0bd4a';
      for (let i = 0; i < 4; i++) k.add(rbox(176, 19, 112, 3), i % 2 ? w1 : w2, 'paint', [0, 12 + i * 19, 0]);
      for (const x of [-64, 0, 64]) k.add(rbox(16, 80, 118, 3), gold, 'metal', [x, 41, 0]);
      for (const s of [-1, 1]) { k.add(rbox(184, 10, 118, 3), gold, 'metal', [0, s > 0 ? 80 : 6, 0]); k.add(torus(13, 3.5), gold, 'metal', [s * 93, 46, 0], [0, Math.PI / 2, 0]); }
      k.add(lumpy(new THREE.SphereGeometry(1, 30, 12, 0, 6.283, 0, 1.57).scale(74, 22, 44), .1, .06, 4), '#e2a935', 'glow', [0, 82, 0]);
      for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), r = Math.sqrt(rnd()); k.add(cyl(8, 8, 3, 14, .8), rnd() < .3 ? '#ffd978' : gold, 'metal', [Math.cos(a) * r * 68, 84 + 21 * (1 - r * r), Math.sin(a) * r * 40], [rnd(-.5, .5), 0, rnd(-.5, .5)]); }
      for (const [x, z, c] of [[-34, 22, '#ff5d7a'], [26, 26, '#5fd6ff'], [4, 10, '#9be36a']]) k.add(new THREE.OctahedronGeometry(10), c, 'gloss', [x, 102 - Math.abs(x) * .2, z], [.4, .5, 0]);
      k.part('lid', 0, 86, -56);
      const half = (r, w, r0) => { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI, false); s.lineTo(-r0, 0); s.absarc(0, 0, r0, Math.PI, 0, true); s.closePath(); return plate(s, w, 2, 20); };
      k.add(half(56, 176, 46), w1, 'paint', [0, 2, 56], [0, Math.PI / 2, 0], [1, .82, 1]);
      for (const x of [-64, 0, 64]) k.add(half(60, 16, 50), gold, 'metal', [x, 2, 56], [0, Math.PI / 2, 0], [1, .82, 1]);
      for (const s of [-1, 1]) { const q = new THREE.Shape(); q.absarc(0, 0, 50, 0, Math.PI, false); q.closePath(); k.add(plate(q, 8, 2, 18), w2, 'paint', [s * 84, 2, 56], [0, Math.PI / 2, 0], [1, .82, 1]); }
      k.add(rbox(30, 32, 12, 4), gold, 'metal', [0, -4, 116]); k.add(ball(5, 10), '#3a2a18', 'gloss', [0, -2, 122], [], [1, 1, .4]);
    },
    pose(p, s) { p.lid.g.rotation.x = -(s.open || 0) * 1.5; },
  },
  clam: {
    build(k) {
      const valve = (up, inner) => grid(54, 14, (u, v) => {
        const th = (u - .5) * 2.7, r = .04 + v * .96, e = 1 - Math.pow(Math.abs(th) / 1.5, 2) * .35, rib = Math.cos(th * 15);
        const R = 148 * r * e * (1 + .035 * rib * r), dome = (46 * Math.sin(Math.min(1, r) * 2.6) * (1 - th * th * .16) + 5 * rib * r) - (inner ? 8 * (1 - v * .7) : 0);
        return [Math.sin(th) * R * .82, up * dome + 9 * Math.cos(th * 6.5) * r * r, Math.cos(th) * R];
      });
      const shell = (x, y, z) => { const d = Math.hypot(x, z), b = Math.sin(d * .16) * .5 + .5; return C('#f1dcc6').lerp(C('#c58fb4'), b * .55 + d / 400); };
      k.part('low', 0, 40, -72); k.add(valve(-1, false), shell, 'stone'); k.add(valve(-1, true), '#ffd5e0', 'gloss');
      k.add(grid(48, 8, (u, v) => { const th = (u - .5) * 2.5, r = .12 + v * .74; return [Math.sin(th) * 116 * r, -30 * Math.sin(r * 2.6) * (1 - th * th * .16) + 4 + 7 * Math.cos(th * 11 + v * 3) * v, Math.cos(th) * 136 * r]; }), (x, y, z) => C('#8a4fc0').lerp(C('#3fb7c8'), Math.max(0, Math.sin(x * .16 + z * .1)) * .6), 'gloss');
      k.add(ball(19, 24), '#fff4fa', 'gloss', [0, -2, 76]);
      k.part('top', 0, 40, -72); k.add(valve(1, false), shell, 'stone'); k.add(valve(1, true), '#ffd5e0', 'gloss');
    },
    pose(p, s) { p.top.g.rotation.x = -(.04 + (s.open || 0) * .8); },
    rest: { open: .3 },
  },
  ship: {
    build(k) {
      const hull = (u, v, off = 0) => {
        const b = 84 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, u - .3) / .72, 2.4)), .8) * (u < .3 ? .78 + u * .73 : 1), q = Math.pow(Math.sin(v * 1.5708), .72);
        return [-205 + u * 385 + v * v * 42 * u * u - v * 16 * (1 - u), 134 * Math.pow(v, 1.25) + 46 * Math.pow(Math.abs(u - .45) * 1.8, 2.6) * v, Math.max(1.5, b * q) + off];
      };
      const wood = ['#7c5236', '#8b5e3d', '#6d472f', '#95694a'], pl = (u0, u1, v0, v1, s) => {
        const n = Math.max(3, Math.round((u1 - u0) * 26)), outer = grid(n, 1, (a, b) => { const p = hull(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b, 4); return [p[0], p[1], p[2] * s]; });
        const rim = grid(n, 4, (a, b) => { const o = [[0, 4], [0, -3], [1, -3], [1, 4], [1, 4]][Math.round(b * 4)], p = hull(u0 + (u1 - u0) * a, v0 + (v1 - v0) * o[0], o[1]); return [p[0], p[1], p[2] * s]; });
        const c = wood[rnd(0, 4) | 0]; k.add(outer, c, 'stone'); k.add(rim, '#3d2819', 'stone');
        for (const u of [u0, u1]) k.add(grid(1, 1, (a, b) => { const p = hull(u, v0 + (v1 - v0) * b, a ? 4 : -3); return [p[0], p[1], p[2] * s]; }), '#5a3a26', 'stone');
      };
      k.part('hull', 0, -12, 0);
      const rows = 8;
      for (let r = 0; r < rows; r++) for (const s of [1, -1]) {
        const v0 = .06 + r / rows * .94 + .006, v1 = .06 + (r + 1) / rows * .94 - .006, j = .18 + rnd(0, .12);
        if (s > 0 && r >= 1 && r <= 6) { const m = Math.sqrt(1 - Math.pow((r - 3.6) / 3.3, 2)); pl(0, j, v0, v1, s); pl(j + .004, .59 - .19 * m + rnd(-.022, .022), v0, v1, s); pl(.61 + .19 * m + rnd(-.022, .022), 1, v0, v1, s); }
        else { pl(0, j, v0, v1, s); pl(j + .004, j + .42, v0, v1, s); pl(j + .424, 1, v0, v1, s); }
      }
      for (let i = 0; i < 9; i++) { const u = .08 + i * .105, pts = []; for (let a = -6; a <= (u > .38 && u < .82 ? 0 : 6); a++) { const p = hull(u, Math.max(.04, Math.abs(a) / 6), -7); pts.push([p[0], p[1], p[2] * Math.sign(a || 1) * (a ? 1 : 0)]); } k.add(tube(pts, 4.5, 24, 6), '#5d3d28', 'stone'); }
      k.add(tube([.0, .2, .4, .6, .8, 1].map(u => [hull(u, .02)[0], 0, 0]), 7, 20, 6), '#4d3222', 'stone');
      for (const s of [1, -1]) k.add(tube(Array.from({ length: 12 }, (_, i) => { const p = hull(i / 11, 1, 2); return [p[0], p[1] + 3, p[2] * s]; }), 5.5, 40, 8), '#a97a50', 'stone');
      k.add(grid(1, 12, (a, b) => { const p = hull(0, .06 + b * .94); return [p[0], p[1], p[2] * (a * 2 - 1)]; }), '#7c5236', 'stone'); // stern wall
      for (let i = 0; i < 9; i++) { const u0 = .01, z = -56 + i * 14, hb = hull(.16, .84)[2]; if (Math.abs(z) < hb) k.add(rbox(112 + rnd(-14, 18), 5, 13, 1.2), wood[i % 4], 'stone', [-142 + rnd(-3, 3), 112, z], [0, 0, rnd(-.02, .02)]); }
      for (let i = 0; i < 6; i++) k.add(rbox(58 - i * 7, 5, 13, 1.2), wood[(i + 1) % 4], 'stone', [138, 116, -32 + i * 13]);
      k.add(rbox(82, 52, 98, 4), '#8b5e3d', 'stone', [-156, 138, 0]); k.add(rbox(94, 8, 110, 3), '#b04a44', 'paint', [-156, 168, 0]);
      for (const x of [-174, -138]) { k.add(plate(winShape(24, 28), 6, 2, 10), '#4d3222', 'stone', [x, 124, 50]); k.add(plate(winShape(17, 22), 5, 1, 10), '#ffc765', 'glow', [x, 127, 52.5]); }
      for (const u of [.3, .86]) { const p = hull(u, .74); k.add(torus(12, 4), '#e0b050', 'metal', [p[0], p[1], p[2] + 4]); k.add(ball(10, 14), '#16303c', 'gloss', [p[0], p[1], p[2] + 3], [], [1, 1, .3]); }
      k.add(cyl(9, 6.5, 214, 14), '#8b5e3d', 'stone', [-34, 18, -8], [0, 0, -.1]); k.add(cyl(4.5, 4.5, 138, 10), '#7c5236', 'stone', [-76, 196, -2], [0, 0, -Math.PI / 2 - .12]);
      k.add(turn([[0, 0], [17, 0], [23, 22], [20, 22], [15, 4], [0, 4]], 20), '#95694a', 'stone', [-19, 158, -8], [0, 0, -.1]);
      k.add(grid(26, 14, (u, v) => { const tear = v > .8 ? Math.sin(u * 23) * 7 + Math.sin(u * 51) * 4 : 0; return [-70 + u * 122 + v * 5, 192 - u * 15 - v * (78 - 24 * u) - tear, 6 + Math.sin(v * 2.6) * 20 * (1 - .2 * u)]; }), (x, y) => C('#f3e6cd').lerp(C('#8fb0a0'), Math.max(0, 1 - (y - 100) / 70) * .5), 'cloth');
      k.add(cyl(6, 3, 96, 12), '#8b5e3d', 'stone', [186, 158, 0], [0, 0, -1.1]);
      k.add(tube([[262, 198, 0], [120, 196, -2], [2, 232, -8]], 1.6, 24, 5), '#d9c7a0', 'cloth');
      for (const [u, v, c, r] of [[.1, .3, '#ff8fa3', 9], [.14, .42, '#ffb37a', 6], [.9, .4, '#7fd0a8', 8], [.82, .24, '#ff8fa3', 7], [.34, .2, '#ffd27a', 7], [.22, .16, '#7fd0a8', 10], [.94, .62, '#ffb37a', 5]]) { const p = hull(u, v); for (let i = 0; i < 3; i++) k.add(lumpy(new THREE.SphereGeometry(r * rnd(.6, 1), 12, 8), .12, .4, i), c, 'stone', [p[0] + rnd(-9, 9), p[1] + rnd(-7, 7), p[2] + 5]); }
    },
    pose(p) { p.hull.g.rotation.set(.1, 0, -.07); },
  },
  volcano: {
    build(k) {
      const prof = [[168, -6], [150, 14], [128, 44], [106, 84], [88, 122], [72, 160], [60, 190], [54, 204], [46, 210], [38, 205], [33, 190], [30, 176]].map(q => V(...q));
      const bands = (x, y, z) => C('#6b5560').lerp(C('#3f343f'), .5 + .5 * Math.sin(y * .13 + x * .03)).lerp(C('#a8553f'), Math.pow(Math.max(0, y / 212), 4) * .8);
      k.add(lumpy(new THREE.LatheGeometry(prof, 56, Math.PI), .075, .028, 5), bands, 'stone');
      k.add(new THREE.CircleGeometry(40, 28), '#ff5a12', 'glow', [0, 188, 0], [-Math.PI / 2, 0, 0]);
      const surf = (a, y) => { let i = 1; while (i < prof.length - 1 && prof[i].y < y) i++; const p = prof[i - 1], q = prof[i], t = (y - p.y) / (q.y - p.y || 1), r = p.x + (q.x - p.x) * t, x = Math.sin(a) * r, z = Math.cos(a) * r; const n = 1 + .075 * (Math.sin(x * .028 + 5) * Math.cos(z * .0364 + 10) + .5 * Math.sin(y * .0588 + x * .0476 + 5)); return [x * n, y, z * n]; };
      for (const [a, y, w] of [[.25, 70, 9], [-.5, 112, 7], [.95, 128, 6], [-1.2, 84, 8], [2.6, 90, 8]]) { const pts = []; for (let t = 0; t <= 8; t++) pts.push(surf(a + Math.sin(t * .9) * .1, 206 - (206 - y) * t / 8)); k.add(tube(pts, w, 26, 8), '#ff4a0c', 'glow'); k.add(ball(w * 1.35, 12), '#ff6a14', 'glow', pts[8]); }
      for (let i = 0; i < 9; i++) { const a = rnd(0, 6.28), r = rnd(138, 160); k.add(lumpy(new THREE.SphereGeometry(rnd(10, 22), 14, 10), .14, .09, i), i % 2 ? '#5b4a56' : '#75606a', 'stone', [Math.sin(a) * r, 6, Math.cos(a) * r * .85], [], [1, .7, 1]); }
      for (const [x, z, h] of [[-96, 108, 30], [-112, 96, 20], [104, 104, 26]]) for (let i = 0; i < 3; i++) k.add(tube([[x + i * 9, 0, z], [x + i * 11 - 3, h * .5, z + 3], [x + i * 13 - 6, h + i * 6, z]], 3.6, 10, 6), '#57b894', 'paint');
    }, pose() {},
    root(g, s) { const q = s.rumble || 0; g.rotation.z = q * Math.sin(s.t * 47) * .012; g.position.x += q * Math.sin(s.t * 61) * 2.5; },
  },
};

export function buildOrnament(id) {
  seed = 7; for (const c of id) seed = seed * 31 % 99991 + c.charCodeAt(0);
  const M = MODELS[id], kit = new Kit(), rest = { t: 0, ...M.rest };
  M.build(kit);
  const o = kit.finish(parts => M.pose(parts, rest));
  o.pose = s => { M.pose(o.parts, s); o.group.rotation.set(0, 0, 0); M.root && M.root(o.group, s); };
  o.setArt = (art, glow) => {
    for (const [k, im] of [['uArt', art], ['uArtGlow', glow]]) {
      if (o.u[k].value !== blank) o.u[k].value.dispose();
      if (im) { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; o.u[k].value = t; } else o.u[k].value = blankTex();
    }
  };
  o.dispose = () => { o.setArt(null, null); o.group.traverse(m => { m.geometry && m.geometry.dispose(); }); o.mats.forEach(m => m.dispose()); };
  return o;
}

// front picture of an ornament: collection card, 2D view, and the page you paint on (so it has to be a flat front view)
let R;
export function pictureOf(id, art = null, glow = null, size = 760) {
  R ||= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.05; R.setClearColor(0, 0);
  const o = buildOrnament(id), b = o.box, k = size / Math.max(b.z, b.w), S = new THREE.Scene();
  o.setArt(art, glow); o.u.uGlow.value = .5; S.add(o.group, new THREE.HemisphereLight(0xe6f7ff, 0xa08c70, 1.7));
  const l = new THREE.DirectionalLight(0xfff1dc, 2.6); l.position.set(-300, 500, 600); S.add(l);
  const cam = new THREE.OrthographicCamera(b.x, b.x + b.z, b.y + b.w, b.y, 1, 4000); cam.position.z = 2000;
  R.setPixelRatio(1); R.setSize(Math.round(b.z * k), Math.round(b.w * k)); R.render(S, cam);
  const url = R.domElement.toDataURL('image/png'); o.dispose(); return url;
}
