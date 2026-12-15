// 3D tank: same swimming / moves / food / hoop logic as the 2D Tank (inherited), rendered with Three.js.
// Every drawing becomes a bevelled cut-out solid that bends as it swims and catches real light.
import * as THREE from './vendor/three.module.js';
import { Tank, ACTIONS, SPECIES, spOf, clamp, rand, TAU, heart, star } from './tank.js';
import { buildGeometry, bledTexture, glowTextures } from './extrude.js';
import { buildOrnament } from './ornmodels.js';
import { ORN } from './ornaments.js';
import { Water } from './water.js';

const FOG = 0x0e3850;
const THICK = .065;   // body thickness as a fraction of the drawing's shorter side

function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Tank3D extends Tank {
  initGfx() {
    const R = this.renderer = new THREE.WebGLRenderer({ canvas: this.c, antialias: true });
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.05;
    R.setClearColor(0x0a131a);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG, 1500, 3000);
    this.camera = new THREE.PerspectiveCamera(40, 1, 20, 9000);
    // 2D overlay for hearts, sparkles, ripples and the decorate selection box
    const ov = this.ov = document.createElement('canvas');
    ov.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;background:radial-gradient(ellipse at 50% 55%, transparent 45%, rgba(0,8,14,.4) 100%)';
    this.c.after(ov);
    this.ctx = ov.getContext('2d');
    this.objs = new Map();       // fish/decor entity -> { group, mesh, base, nrm }
    this.geoCache = new Map();   // item.id + img -> { geo, aspect, tex }
    this.water = new Water(R); R.shadowMap.autoUpdate = false;
    this.makeShared();
  }

  makeShared() {
    const S = this.scene;
    // soft roughness breakup, shared by sand, rocks and creatures (roughness is never uniform)
    this.roughTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { const v = 150 + Math.random() * 105 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 14, 0, 7); g.fill(); }
    }, { repeat: true, srgb: false });
    this.sandTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#e0c89a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { const l = 60 + Math.random() * 30; g.fillStyle = `hsla(${36 + Math.random() * 10},${30 + Math.random() * 30}%,${l}%,.5)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    }, { repeat: true });
    // caustics: bright voronoi edges, tileable
    this.causTex = canvasTex(256, 256, (g, w, h) => {
      const pts = Array.from({ length: 22 }, () => [Math.random() * w, Math.random() * h]);
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let d1 = 1e9, d2 = 1e9;
        for (const [px, py] of pts) for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
          const d = Math.hypot(x - px - ox, y - py - oy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        const e = Math.max(0, 1 - (d2 - d1) / 7), v = Math.pow(e, 2.2) * 255;
        const i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, { repeat: true, srgb: false });
    this.rayTex = canvasTex(64, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const sx = g.createLinearGradient(0, 0, w, 0); sx.addColorStop(0, 'rgba(0,0,0,0)'); sx.addColorStop(.5, 'rgba(0,0,0,1)'); sx.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sx; g.fillRect(0, 0, w, h);
    }, { srgb: false });

    // lights: soft sky from the surface, a warm key from above-front casting shadows, a cool rim from behind
    this.hemi = new THREE.HemisphereLight(0xb8f0ff, 0xc8ae84, 1.25); S.add(this.hemi);
    const key = this.key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004; key.shadow.normalBias = 1.5; key.shadow.radius = 3;
    S.add(key, key.target);
    const rim = this.rim = new THREE.DirectionalLight(0x8fdcff, 1.1); S.add(rim, rim.target);

    // instanced particles
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; S.add(m); return m; };
    this.bubbleMesh = inst(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe8fbff, transparent: true, opacity: .38, roughness: .08, emissive: 0x4aa0c0, emissiveIntensity: .25, depthWrite: false }), 400);
    this.foodMesh = inst(new THREE.BoxGeometry(14, 4, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 }), 300);
    this.foodMesh.castShadow = true;
    this.dropMesh = inst(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd8f6ff, transparent: true, opacity: .85, roughness: .1 }), 300);

    // volcano sparks
    this.emberMesh = inst(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false }), 90);

    // hoop: striped torus on a string
    const stripe = canvasTex(256, 8, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ff5d73' : '#fff3e8'; g.fillRect(i * w / 16, 0, w / 16, h); } });
    this.hoopGroup = new THREE.Group();
    this.hoopRing = new THREE.Mesh(new THREE.TorusGeometry(1, .09, 14, 64), new THREE.MeshStandardMaterial({ map: stripe, roughness: .45, roughnessMap: this.roughTex }));
    this.hoopRing.castShadow = true;
    this.hoopString = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1, 6), new THREE.MeshStandardMaterial({ color: 0xdde6ea, roughness: .9 }));
    this.hoopGroup.add(this.hoopRing, this.hoopString); S.add(this.hoopGroup);

    // wand bubbles: bigger, shinier, a little pink
    this.playMesh = inst(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .28, roughness: .02, iridescence: 1, iridescenceIOR: 1.6, emissive: 0xbfeaff, emissiveIntensity: .35, depthWrite: false }), 48);

    // beach ball: six gores around the sphere
    const gores = canvasTex(384, 64, (g, w, h) => { const c = ['#ff5d73', '#fff3e8', '#3a8dff', '#fff3e8', '#ffc93c', '#fff3e8']; for (let i = 0; i < 6; i++) { g.fillStyle = c[i]; g.fillRect(i * w / 6, 0, w / 6 + 1, h); } });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), new THREE.MeshStandardMaterial({ map: gores, roughness: .32, roughnessMap: this.roughTex }));
    this.ballMesh.castShadow = true; this.ballMesh.visible = false; S.add(this.ballMesh);

    // treasure chest with a hinged lid and a pearl
    const wood = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#7a4a22'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#6a3e1b' : '#8a5a2b'; g.fillRect(0, i * h / 9, w, h / 9 - 2); } });
    const woodM = new THREE.MeshStandardMaterial({ map: wood, roughness: .85, roughnessMap: this.roughTex });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: .35, metalness: .85, roughnessMap: this.roughTex });
    const C = this.chestGroup = new THREE.Group();
    const bev = (w, h, d) => new THREE.BoxGeometry(w, h, d, 1, 1, 1);
    const base = new THREE.Mesh(bev(1, .62, .66), woodM); base.position.y = .31;
    const bands = [-.36, .36].map(x => { const b = new THREE.Mesh(bev(.07, .64, .68), gold); b.position.set(x, .31, 0); return b; });
    const rimB = new THREE.Mesh(bev(1.02, .06, .68), gold); rimB.position.y = .6;
    this.chestLid = new THREE.Group(); this.chestLid.position.set(0, .62, -.33);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(.33, .33, 1, 24, 1, false, 0, Math.PI), woodM);
    lid.rotation.z = Math.PI / 2; lid.position.z = .33;
    const lidBands = [-.36, .36].map(x => { const b = new THREE.Mesh(new THREE.CylinderGeometry(.345, .345, .07, 24, 1, false, 0, Math.PI), gold); b.rotation.z = Math.PI / 2; b.position.set(x, 0, .33); return b; });
    const lock = new THREE.Mesh(bev(.14, .16, .05), gold); lock.position.set(0, .52, .34);
    const under = new THREE.Mesh(bev(1, .03, .66), woodM); under.position.set(0, .015, .33);
    this.chestLid.add(lid, under, ...lidBands);
    C.add(base, ...bands, rimB, this.chestLid, lock);
    C.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.pearlMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), new THREE.MeshStandardMaterial({ color: 0xfff6fb, roughness: .12, metalness: .2, emissive: 0xffe0f0, emissiveIntensity: .35 }));
    this.pearlMesh.castShadow = true;
    C.visible = false; this.pearlMesh.visible = false; S.add(C, this.pearlMesh);
  }

  // ---------- environment (rebuilt when the tank's width changes) ----------
  buildEnv() {
    super.buildEnv();
    if (!this.scene) return;
    if (this.envGroup) { this.scene.remove(this.envGroup); this.envGroup.traverse(o => { o.geometry && o.geometry.dispose(); }); }
    const G = this.envGroup = new THREE.Group(); this.scene.add(G);
    const TW = this.TW, TD = this.TD, TH = this.TH, top = this.top, HH = TH + top;

    const sand = this.sandTex.clone(); sand.needsUpdate = true; sand.repeat.set(TW / 500, TD / 500);
    const rough = this.roughTex.clone(); rough.needsUpdate = true; rough.repeat.set(TW / 400, TD / 400);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(TW, TD, 40, 24), new THREE.MeshStandardMaterial({ map: sand, roughness: 1, roughnessMap: rough }));
    // gentle dunes so the floor isn't a perfect plane
    const fp = floor.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * .006) * 5 + Math.sin(fp.getY(i) * .011 + fp.getX(i) * .003) * 4);
    floor.geometry.computeVertexNormals();
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, -10, -TD / 2); floor.receiveShadow = true; G.add(floor);

    // glass panes with the out-of-focus room behind them
    this.water.setTank(TW, TH, TD);
    const glass = this.water.glass();
    const back = new THREE.Mesh(new THREE.PlaneGeometry(TW, HH + 40), glass); back.position.set(0, HH / 2 - 20, -TD); G.add(back);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(TD, HH + 40), glass);
      side.rotation.y = -sx * Math.PI / 2; side.position.set(sx * TW / 2, HH / 2 - 20, -TD / 2); G.add(side);
    }
    // polished top edges of the glass
    const rimM = this.rimM = new THREE.MeshStandardMaterial({ color: 0xa8dcd8, roughness: .18, roughnessMap: this.roughTex, emissive: 0x4c9090, emissiveIntensity: .6 });
    const edge = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 9, d), rimM); m.position.set(x, HH, z); G.add(m); };
    edge(TW + 18, 9, 0, -TD - 4); for (const sx of [-1, 1]) edge(9, TD, sx * (TW / 2 + 4), -TD / 2);
    // the room itself, seen directly over the top of the tank
    this.roomMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x46505a, fog: false }));
    this.roomMesh.material.map = this.water.u.uRoom.value; G.add(this.roomMesh);
    // the water surface: gentle waves, mirrored tank underneath
    this.surfMesh = new THREE.Mesh(new THREE.PlaneGeometry(TW, TD, 64, 32), this.water.surface());
    this.surfMesh.rotation.x = -Math.PI / 2; this.surfMesh.position.set(0, TH, -TD / 2); this.surfMesh.frustumCulled = false; this.surfMesh.renderOrder = 1; G.add(this.surfMesh);
    this.lipMesh = new THREE.Mesh(new THREE.PlaneGeometry(TW * 1.1, 9, 100, 1), this.water.lip());
    this.lipMesh.position.set(0, TH, 1); this.lipMesh.frustumCulled = false; this.lipMesh.renderOrder = 2; G.add(this.lipMesh);
    // caustics dancing on the sand: two layers drifting apart
    this.caus = [0, 1].map(i => {
      const t = this.causTex.clone(); t.needsUpdate = true; t.repeat.set(TW / (420 + i * 130), TD / (420 + i * 130));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(TW, TD), new THREE.MeshBasicMaterial({ map: t, color: 0x6fb9c8, transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, 1 + i, -TD / 2); G.add(m); return m;
    });
    // light rays from the surface
    this.rays = this.env.rays.map(r => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w * 1.6, TH * 1.1), new THREE.MeshBasicMaterial({ map: this.rayTex, color: 0xc8f4ff, transparent: true, opacity: .08, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.position.set(r.x - 90, TH * .45, -r.z); m.rotation.z = -.22; G.add(m); return { m, r };
    });
    // kelp ribbons
    this.kelp = this.env.kelp.map(k => {
      const geo = new THREE.PlaneGeometry(k.w * 2, k.h, 1, 14); geo.translate(0, k.h / 2, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) { const u = pos.getY(i) / k.h; pos.setX(i, pos.getX(i) * (1 - u * .75)); }
      const base = Float32Array.from(pos.array);
      const col = new THREE.Color().setHSL(k.hue / 360, .55, .34);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: .7, roughnessMap: this.roughTex, side: THREE.DoubleSide }));
      m.position.set(k.x, 0, -k.z); m.rotation.y = rand(-.6, .6); m.castShadow = true; m.receiveShadow = true; G.add(m);
      return { m, k, base };
    });
    // rocks: lumpy, smooth-shaded stones half-sunk into the sand
    this.rocks = []; this.groundKey = this.nightWas = null;
    for (const r of this.env.rocks) {
      const geo = new THREE.SphereGeometry(1, 32, 20), pos = geo.attributes.position, seed = rand(0, 100);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const n = 1 + .12 * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed) + .06 * Math.sin(z * 5.3 + seed * 2);
        pos.setXYZ(i, x * n, y * n, z * n);
      }
      geo.computeVertexNormals();
      const g = 105 * r.tone | 0;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color(`rgb(${g},${g + 6},${g + 8})`), roughness: .92, roughnessMap: this.roughTex }));
      m.scale.set(r.r, r.r * r.sq, r.r * .85); m.position.set(r.x, r.r * r.sq * .35, -r.z); m.rotation.y = rand(0, 6);
      m.castShadow = true; m.receiveShadow = true; G.add(m); this.rocks.push({ m, r });
    }
    // lights follow the tank size
    this.key.position.set(-TW * .25, TH * 2.2, 700); this.key.target.position.set(0, 0, -TD / 2);
    this.placeRoom();
    const sc = this.key.shadow.camera, ext = Math.max(TW, TD) * .75;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 100; sc.far = 6000; sc.updateProjectionMatrix();
    this.rim.position.set(TW * .2, TH * 1.2, -TD * 2.5); this.rim.target.position.set(0, TH * .4, -TD / 2);
    this.scene.fog.near = this.cd; this.scene.fog.far = this.cd + TD * 1.9;
  }

  resize() {
    super.resize();
    if (!this.renderer) return;
    this.dpr = Math.min(this.dpr, this.maxDpr ||= 1.5); // sharp enough on a tablet, about half the pixels of 2x
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.ov.width = Math.round(this.W * this.dpr); this.ov.height = Math.round(this.H * this.dpr);
    // same projection as the 2D tank: F = focal length in px, horizon (camera height) at screen y = vy
    this.camera.fov = 2 * Math.atan(this.H / 2 / this.F) * 180 / Math.PI;
    this.camera.aspect = this.W / this.H;
    this.camera.setViewOffset(this.W, this.H, 0, this.H / 2 - this.vy, this.W, this.H);
    this.camera.updateProjectionMatrix();
    this.water.mirror.setSize(Math.max(2, Math.round(this.W * .6)), Math.max(2, Math.round(this.H * .6)));
    this.placeRoom();
  }
  // size the room backdrop so it always covers the view, whatever the screen shape
  placeRoom() {
    if (!this.roomMesh || !this.F) return;
    const D = 900, z = -this.TD - D, k = (this.cd + this.TD + D) / this.F, vw = this.W * k * 1.16, vh = this.H * k * 1.06;
    const h = Math.max(vh, vw / 1.6), w = h * 1.6, cy = this.camY + (this.vy - this.H / 2) * k;
    this.roomMesh.position.set(0, cy, z); this.roomMesh.scale.set(w, h, 1);
    this.water.u.uRoomZ.value = z; this.water.u.uRoomBox.value.set(0, cy, w, h);
  }

  // ---------- creatures ----------
  shapeFor(item, img, kind) {
    const key = item.id + ':' + img.src.length + ':' + img.src.slice(-24) + ':' + (img.glowKey || '');
    let c = this.geoCache.get(item.id);
    if (c && c.key === key) return c;
    if (c) { c.geo.dispose(); c.tex.dispose(); if (c.glow) { c.glow.map.dispose(); c.glow.halo.dispose(); } }
    const { geo, aspect } = buildGeometry(img, { thick: THICK * Math.min(1, img.height / img.width), anchor: kind === 'fish' ? 'center' : 'bottom' });
    c = { key, geo, aspect, tex: bledTexture(img), glow: img.glow ? glowTextures(img, img.glow) : null, day: img.dark ? 0 : .12 };
    this.geoCache.set(item.id, c);
    return c;
  }
  objFor(ent, kind) {
    let o = this.objs.get(ent);
    const shape = this.shapeFor(ent.item, ent.img, kind);
    if (o && o.shape === shape) return o;
    if (o) this.scene.remove(o.group);
    const geo = shape.geo.clone();
    const mat = new THREE.MeshStandardMaterial({ map: shape.tex, roughness: .58, roughnessMap: this.roughTex, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const group = new THREE.Group(); group.rotation.order = 'YZX'; group.add(mesh); this.scene.add(group);
    let halo = null;
    if (shape.glow) {
      const q = shape.glow; mat.emissive.set(0xffffff); mat.emissiveMap = q.map; mat.emissiveIntensity = shape.day;
      halo = new THREE.Mesh(new THREE.PlaneGeometry(q.hw, q.hh), new THREE.MeshBasicMaterial({ map: q.halo, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      if (kind !== 'fish') halo.position.y = shape.aspect / 2; halo.position.z = .002; halo.renderOrder = 3; group.add(halo);
    }
    o = { halo, group, mesh, shape, base: Float32Array.from(geo.attributes.position.array), nrm: Float32Array.from(geo.attributes.normal.array) };
    this.objs.set(ent, o);
    return o;
  }
  ornFor(d) {
    let o = this.objs.get(d); const im = d.img, key = (im.art ? im.art.src.length + im.art.src.slice(-20) : '') + (im.glowKey || '');
    if (!o) { o = buildOrnament(d.item.orn); this.scene.add(o.group); this.objs.set(d, o); o.key = ''; }
    if (o.key !== key) { o.key = key; o.setArt(im.art, im.glow); o.u.uDay.value = im.dark ? 0 : .2; }
    return o;
  }
  // swim bend: mostly side-to-side (through the body's thickness, like a real fish) plus a little up-down
  bendFish(o, ph, amp, aspect) {
    const pos = o.mesh.geometry.attributes.position, nor = o.mesh.geometry.attributes.normal;
    const P = pos.array, N = nor.array, B = o.base, BN = o.nrm; o.rest = false;
    const az = amp * .75, ay = amp * aspect * .45;
    for (let i = 0; i < P.length; i += 3) {
      const u = B[i] + .5, tail = Math.pow(Math.max(0, 1 - u), 1.6), w = .1 + tail;
      const s = Math.sin(ph - u * 4.2), c = Math.cos(ph - u * 4.2);
      P[i] = B[i]; P[i + 1] = B[i + 1] + s * ay * w; P[i + 2] = B[i + 2] + s * az * w;
      const slope = -c * 4.2 * az * w, a = -Math.atan(slope), ca = Math.cos(a), sa = Math.sin(a);
      const nx = BN[i], nz = BN[i + 2];
      N[i] = nx * ca + nz * sa; N[i + 1] = BN[i + 1]; N[i + 2] = -nx * sa + nz * ca;
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
  }
  // jellyfish: the bell stays put, everything below it trails and waves
  waveJelly(o, ph) {
    const pos = o.mesh.geometry.attributes.position, P = pos.array, B = o.base, a = o.shape.aspect; o.rest = false;
    for (let i = 0; i < P.length; i += 3) {
      const v = clamp(.5 - B[i + 1] / a, 0, 1), k = v * v; // 0 at the top, 1 at the bottom
      P[i] = B[i] + Math.sin(ph * 1.3 - v * 5 + B[i] * 3) * .05 * k; P[i + 1] = B[i + 1]; P[i + 2] = B[i + 2] + Math.cos(ph - v * 4) * .03 * k;
    }
    pos.needsUpdate = true;
  }
  restMesh(o) { if (o.rest) return; const g = o.mesh.geometry; g.attributes.position.array.set(o.base); g.attributes.normal.array.set(o.nrm); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; o.rest = true; }
  swayDecor(o, t, ph, on) {
    const pos = o.mesh.geometry.attributes.position, P = pos.array, B = o.base, a = o.shape.aspect;
    if (!on) { if (!o.still) { P.set(B); pos.needsUpdate = true; o.still = true; } return; }
    o.still = false;
    for (let i = 0; i < P.length; i += 3) { const v = B[i + 1] / a; P[i] = B[i] + (Math.sin(t * 1.1 + ph + v * 1.5) * .05 + this.lean * .0016) * v * v; }
    pos.needsUpdate = true;
  }

  syncCreatures() {
    const live = new Set();
    for (const f of this.fish) {
      live.add(f);
      const o = this.objFor(f, 'fish'), a = f.action, m = a ? a.def.mods(f, a.p, a) : {};
      const x = f.x + (m.dx || 0), y = f.y + (m.dy || 0), z = Math.max(8, f.z + (m.dz || 0));
      const sc = m.s || 1;
      const speed = Math.hypot(f.vx, f.vy) / f.speed;
      const sp = spOf(f), stiff = sp === SPECIES.turtle ? .35 : sp === SPECIES.seahorse ? .3 : 1;
      const amp = (.05 + .07 * clamp(speed, 0, 1.4) + (f.petting ? .05 : 0)) * (m.amp != null ? m.amp : 1) * stiff;
      let px = 1, py = 1, by = 0, rz = -(m.rot || 0) * f.face;
      if (sp === SPECIES.jelly || sp === SPECIES.octopus) { this.waveJelly(o, f.ph); const pu = Math.sin(f.ph); px = 1 - pu * .07; py = 1 + pu * .06; by = Math.max(0, pu) * 6; }
      else if (sp === SPECIES.crab) { this.restMesh(o); rz += Math.sin(f.ph * 3) * .05 * Math.min(1, Math.hypot(f.vx, f.vz) / 15); }
      else this.bendFish(o, f.ph, amp, o.shape.aspect);
      if ((!a || !a.def.lock) && sp.pitch) rz += clamp(f.vy / (Math.hypot(f.vx, f.vz) + f.speed * .5), -.6, .6) * .5 * sp.pitch - f.lean * f.face;
      if (sp === SPECIES.seahorse) by = Math.sin(f.ph * .5) * 5;
      o.group.position.set(x, y + by, -z);
      o.group.rotation.set(0, f.yaw + (m.dyaw || 0), rz);
      o.group.scale.set(f.L * sc * (m.sx != null ? m.sx : 1) * px, f.L * sc * (m.sy || 1) * py, f.L * sc);
      const [sx, sy, s] = this.P(x, y, z);
      f.sc = { x: sx, y: sy, r: Math.max(f.L, f.H) * s * .5, w: f.L * s * sc * Math.max(.35, Math.abs(Math.cos(f.yaw))), h: f.H * s * sc };
    }
    for (const d of this.decor) {
      live.add(d);
      if (d.item.orn) {
        const o = this.ornFor(d), p = this.placeOf(d), k = d.h / o.box.w, st = d.o || { t: 0 };
        o.group.position.set(p.x, 0, -p.z); o.pose(st);
        o.group.scale.set(d.item.place.flip ? -k : k, k, k); if (d.item.place.flip) o.group.rotation.z *= -1;
        o.u.uGlow.value = st.glow ?? .3; o.u.uNight.value = this.night;
        const [sx, sy, s] = this.P(p.x, 0, p.z); d.sc = { x: sx, y: sy - d.h * s / 2, w: d.w * s, h: d.h * s };
        continue;
      }
      const o = this.objFor(d, 'decor'), p = this.placeOf(d);
      this.swayDecor(o, this.t, d.ph, !!d.item.sway);
      o.group.position.set(p.x, 0, -p.z);
      o.group.rotation.set(0, d.item.place.flip ? Math.PI : 0, 0);
      o.group.scale.setScalar(d.w);
      const [sx, sy, s] = this.P(p.x, 0, p.z);
      d.sc = { x: sx, y: sy - d.h * s / 2, w: d.w * s, h: d.h * s };
    }
    for (const [ent, o] of this.objs) if (!live.has(ent)) { this.scene.remove(o.group); if (o.dispose) o.dispose(); else { o.mesh.geometry.dispose(); o.mesh.material.dispose(); if (o.halo) { o.halo.geometry.dispose(); o.halo.material.dispose(); } } this.objs.delete(ent); }
      else if (o.halo) { o.mesh.material.emissiveIntensity = o.shape.day + this.night * 1.25; o.halo.material.opacity = this.night * .8; o.halo.visible = this.night > .02; }
  }

  syncParticles() {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const bm = this.bubbleMesh; let n = 0;
    for (const b of this.bubbles) { if (n >= 400) break; M.compose(v.set(b.x, b.y, -b.z), q.identity(), s.setScalar(b.r)); bm.setMatrixAt(n++, M); }
    bm.count = n; bm.instanceMatrix.needsUpdate = true;
    const fm = this.foodMesh; n = 0;
    for (const k of this.food) {
      if (n >= 300) break;
      q.setFromEuler(e.set(k.rot, k.rot * .7, k.ph * .3));
      M.compose(v.set(k.x, k.y, -k.z), q, s.setScalar(Math.min(1, k.life / 2) * .9 + .1));
      fm.setMatrixAt(n, M); fm.setColorAt(n, col.setHSL(k.hue / 360, .8, .58)); n++;
    }
    fm.count = n; fm.instanceMatrix.needsUpdate = true; if (fm.instanceColor) fm.instanceColor.needsUpdate = true;
    const dm = this.dropMesh; n = 0;
    for (const d of this.drops) { if (n >= 300) break; M.compose(v.set(d.x, d.y, -d.z), q.identity(), s.setScalar(d.r)); dm.setMatrixAt(n++, M); }
    dm.count = n; dm.instanceMatrix.needsUpdate = true;
    const em = this.emberMesh; n = 0;
    for (const b of this.embers) { if (n >= 90) break; M.compose(v.set(b.x, b.y, -b.z), q.identity(), s.setScalar(b.r * Math.min(1, b.life))); em.setMatrixAt(n++, M); }
    em.count = n; em.instanceMatrix.needsUpdate = true;
    const pm = this.playMesh; n = 0;
    for (const b of this.playB) { if (n >= 48) break; M.compose(v.set(b.x, b.y, -b.z), q.identity(), s.setScalar(b.r)); pm.setMatrixAt(n++, M); }
    pm.count = n; pm.instanceMatrix.needsUpdate = true;
    const ball = this.ball;
    this.ballMesh.visible = !!ball;
    if (ball) { this.ballMesh.position.set(ball.x, ball.y, -ball.z); this.ballMesh.scale.setScalar(ball.r); this.ballMesh.rotation.set(.4, 0, -ball.rot); }
    const ch = this.chest, cp = this.chestPos();
    this.chestGroup.visible = !!this.toys.pearl;
    if (this.toys.pearl) {
      this.chestGroup.position.set(cp.x, 0, -cp.z); this.chestGroup.scale.set(cp.w, cp.h / .95, cp.w * .7); this.chestGroup.rotation.y = -.35;
      this.chestLid.rotation.x = -ch.open * 1.85;
    }
    this.pearlMesh.visible = !!ch.pearl;
    if (ch.pearl) { this.pearlMesh.position.set(ch.pearl.x, ch.pearl.y, -ch.pearl.z); this.pearlMesh.scale.setScalar(15 + Math.sin(this.t * 4) * 1.2); }
    // hoop
    const h = this.hoop;
    this.hoopGroup.visible = h.on;
    if (h.on) {
      this.hoopRing.position.set(h.x, h.y, -h.z); this.hoopRing.scale.setScalar(h.R);
      this.hoopRing.rotation.set(0, Math.PI / 2 - .6, 0);
      const top = this.TH + this.top, len = top - (h.y + h.R);
      this.hoopString.position.set(h.x, h.y + h.R + len / 2, -h.z); this.hoopString.scale.set(h.R, len, h.R);
    }
  }

  draw() {
    const t = this.t;
    this.camera.position.set(this.camX, this.camY, this.cd);
    this.camera.lookAt(this.camX, this.camY, 0);
    if (this.kelp) for (const { m, k, base } of this.kelp) {
      const P = m.geometry.attributes.position.array;
      for (let i = 0; i < P.length; i += 3) { const u = Math.max(0, base[i + 1] / k.h); P[i] = base[i] + Math.sin(t * .9 + k.ph + u * 2.2) * 30 * Math.pow(u, 1.3) + this.lean * u * u; P[i + 2] = Math.cos(t * .7 + k.ph + u * 1.7) * 12 * u; }
      m.geometry.attributes.position.needsUpdate = true; if (this.odd) m.geometry.computeVertexNormals();
    }
    if (this.caus) {
      this.caus[0].material.map.offset.set(t * .012, t * .007);
      this.caus[1].material.map.offset.set(-t * .009, t * .011);
    }
    if (this.rays) for (const { m, r } of this.rays) m.material.opacity = ((Math.sin(t * .4 + r.ph) * .5 + .5) * .07 + .025) * (1 - this.night * .65);
    this.setNight(); this.clearGround();
    this.syncCreatures();
    this.syncParticles();
    this.water.u.uTime.value = t;
    this.watchSpeed();
    // shadows and reflections take turns, each refreshed every other frame
    this.odd = !this.odd; this.renderer.shadowMap.needsUpdate = this.odd;
    if (!this.odd) {
      this.camera.updateMatrixWorld();
      const hide = [this.surfMesh, this.lipMesh, this.roomMesh, this.hoopGroup, this.ballMesh, this.dropMesh, ...this.rays.map(r => r.m)];
      for (const f of this.fish) if (f.y > this.TH - f.H * .3) { const o = this.objs.get(f); if (o) hide.push(o.group); }
      const was = hide.map(o => o.visible); hide.forEach(o => o.visible = false);
      this.water.renderMirror(this.scene, this.camera, this.TH);
      hide.forEach((o, i) => o.visible = was[i]);
    }
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
  }

  // day <-> night: lights, fog and water all follow this.night
  setNight() {
    const n = this.night; if (n === this.nightWas) return; this.nightWas = n;
    const mix = (c, a, b) => c.set(a).lerp(new THREE.Color(b), n);
    this.hemi.intensity = 1.25 - n * .6; mix(this.hemi.color, 0xb8f0ff, 0x5f86ff); mix(this.hemi.groundColor, 0xc8ae84, 0x2a3560);
    this.key.intensity = 2.4 - n * 1.6; mix(this.key.color, 0xfff1dc, 0x88a8ff);
    this.rim.intensity = 1.1 + n * .3; mix(this.scene.fog.color, FOG, 0x060e26);
    mix(this.roomMesh.material.color, 0x46505a, 0x1c2030); mix(this.rimM.emissive, 0x4c9090, 0x1c3a58);
    this.bubbleMesh.material.emissiveIntensity = .25 - n * .15;
    for (const c of this.caus) c.material.opacity = .32 * (1 - n * .78);
    this.water.u.uNight.value = n;
  }
  // plants and rocks step aside where an ornament stands
  clearGround() {
    const os = this.decor.filter(d => d.item.orn), key = os.map(d => [d.item.orn, d.w, d.item.place.x, d.item.place.z].join()).join(';') + this.TW; if (key === this.groundKey) return; this.groundKey = key;
    const hit = (x, z, r) => os.some(d => { const p = this.placeOf(d); return Math.abs(x - p.x) < d.w * .5 + r && Math.abs(z - p.z) < ORN[d.item.orn].dep * d.k * .5 + r; });
    for (const { m, k } of this.kelp) m.visible = !hit(k.x, k.z, 22);
    for (const { m, r } of this.rocks) m.visible = !hit(r.x, r.z, r.r * .8);
  }

  // running slow for a couple of seconds? drop the resolution one notch
  watchSpeed() {
    const now = performance.now(), d = now - (this.lastN ?? now); this.lastN = now;
    if (d <= 0 || d > 120 || document.hidden) return; // paused or in the background: not a real frame time
    this.ms = (this.ms ?? 16) * .98 + d * .02; this.slow = this.ms > 22 ? (this.slow || 0) + 1 : 0;
    if (this.slow > 100 && this.maxDpr > 1) { this.maxDpr -= .25; this.slow = 0; this.ms = 16; this.resize(); }
  }

  drawOverlay() {
    const g = this.ctx, busy = this.fx.length > 0 || this.laser.heat > 0 || (this.decorate && this.sel);
    if (!busy && !this.ovDirty) return; // nothing to draw or erase
    this.ovDirty = busy;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    for (const e of this.fx) {
      const p = e.t / e.life;
      if (e.type === 'ripple') {
        const [sx, sy, s] = this.P(e.x, this.TH, e.z);
        g.beginPath(); g.ellipse(sx, sy, (20 + p * 120) * s, (5 + p * 26) * s, 0, 0, TAU);
        g.strokeStyle = `rgba(230,250,255,${.5 * (1 - p)})`; g.lineWidth = 2; g.stroke();
      } else if (e.type === 'heart') { g.globalAlpha = 1 - p * p; heart(g, e.x, e.y, e.s * (.7 + p * .5)); g.fillStyle = '#ff6b9a'; g.fill(); g.globalAlpha = 1; }
      else if (e.type === 'ring') { g.beginPath(); g.arc(e.x, e.y, e.r * (1 + p * 2), 0, TAU); g.strokeStyle = `rgba(255,255,255,${.8 * (1 - p)})`; g.lineWidth = 4 * (1 - p) + 1; g.stroke(); }
      else if (e.type === 'spark') { g.globalAlpha = 1 - p; star(g, e.x, e.y, e.s); g.fillStyle = '#fff6b0'; g.fill(); g.globalAlpha = 1; }
    }
    this.drawLaser(g);
    if (this.decorate && this.sel && this.sel.sc) {
      const c = this.sel.sc;
      g.save(); g.setLineDash([8, 6]); g.strokeStyle = '#5fd6e4'; g.lineWidth = 2;
      g.strokeRect(c.x - c.w / 2 - 6, c.y - c.h / 2 - 6, c.w + 12, c.h + 12); g.restore();
    }
  }
}
