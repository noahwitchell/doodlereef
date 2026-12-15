// Water + glass for the 3D tank.
//  sim    : GPU ripple heightfield (wave equation, ping-pong targets). Splashes, taps and the ball push on it.
//  field  : total surface = ripples + gentle ambient waves, stored as (height, dh/dx, dh/dz)
//  caustic: a grid of light refracted through that surface; brightness = how much each cell got squeezed
//  mirror : half-size view of the tank from above, for the underside of the surface (total internal reflection)
import * as THREE from './vendor/three.module.js';

const SIM_W = 256, SIM_H = 128;
const FS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// ambient waves: returns height and slope at world x, z (z runs 0..-TD)
const AMBIENT = `
vec3 wv(vec2 p, vec2 d, float k, float a, float w, float t){ float f = dot(p, d) * k + t * w; return vec3(a * sin(f), a * k * cos(f) * d); }
vec3 ambient(vec2 p, float t){
  return wv(p, vec2(.94,.34), .0150, 2.6, 1.10, t) + wv(p, vec2(-.57,.82), .0231, 1.5, 1.45, t) + wv(p, vec2(.26,-.97), .0337, .85, 1.85, t)
       + wv(p, vec2(-.98,-.17), .0412, .55, 2.05, t) + wv(p, vec2(.71,.70), .0580, .28, 2.5, t) + wv(p, vec2(.45,-.89), .0790, .14, 2.9, t);
}`;

// tank space shared by every shader that needs it
const TANK = 'uniform vec3 uTank; uniform sampler2D uField; vec2 tankUv(vec2 p){ return vec2(p.x / uTank.x + .5, -p.y / uTank.z); }';

export class Water {
  constructor(renderer) {
    this.r = renderer;
    const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.a = rt(SIM_W, SIM_H); this.b = rt(SIM_W, SIM_H); this.field = rt(SIM_W, SIM_H); this.caus = rt(1024, 512);
    this.mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    this.u = { // shared uniforms
      uTank: { value: new THREE.Vector3(1, 1, 1) }, uTime: { value: 0 }, uField: { value: this.field.texture }, uCaus: { value: this.caus.texture },
      uMirror: { value: this.mirror.texture }, uMirrorM: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3(.2, -1, -.2) },
      uRoom: { value: new THREE.TextureLoader().load('img/room.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true; }) },
      uRoomBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uRoomZ: { value: -2000 }, uMirrorPass: { value: 0 },
    };
    this.drops = []; this.acc = 0; this.fresh = true;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const pass = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FS, fragmentShader: f, depthTest: false, depthWrite: false });
    this.uPrev = { value: null };
    this.dropU = { uPrev: this.uPrev, uTank: this.u.uTank, uN: { value: 0 }, uD: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } };
    this.mDrop = pass(this.dropU, `varying vec2 vUv; uniform sampler2D uPrev; uniform vec3 uTank; uniform int uN; uniform vec4 uD[8];
      void main(){ vec4 c = texture2D(uPrev, vUv); vec2 p = vec2((vUv.x - .5) * uTank.x, vUv.y * uTank.z);
        for (int i = 0; i < 8; i++) { if (i >= uN) break; float q = length(p - uD[i].xy) / uD[i].z; c.r -= uD[i].w * (1. - q * q) * exp(-q * q); }
        gl_FragColor = c; }`);
    this.mStep = pass({ uPrev: this.uPrev, uPx: { value: new THREE.Vector2(1 / SIM_W, 1 / SIM_H) } }, `varying vec2 vUv; uniform sampler2D uPrev; uniform vec2 uPx;
      void main(){ vec4 c = texture2D(uPrev, vUv);
        float m = (texture2D(uPrev, vUv + vec2(uPx.x, 0.)).r + texture2D(uPrev, vUv - vec2(uPx.x, 0.)).r + texture2D(uPrev, vUv + vec2(0., uPx.y)).r + texture2D(uPrev, vUv - vec2(0., uPx.y)).r) * .25;
        c.g = (c.g + (m - c.r) * .62) * .991; c.r = clamp((c.r + c.g) * .9985, -40., 40.); gl_FragColor = c; }`);
    this.mField = pass({ uPrev: this.uPrev, uTank: this.u.uTank, uTime: this.u.uTime, uPx: { value: new THREE.Vector2(1 / SIM_W, 1 / SIM_H) } }, `varying vec2 vUv; uniform sampler2D uPrev; uniform vec3 uTank; uniform float uTime; uniform vec2 uPx; ${AMBIENT}
      float h(vec2 u){ return texture2D(uPrev, u).r; }
      void main(){ vec3 a = ambient(vec2((vUv.x - .5) * uTank.x, -vUv.y * uTank.z), uTime);
        float dx = (h(vUv + vec2(uPx.x, 0.)) - h(vUv - vec2(uPx.x, 0.))) / (2. * uPx.x * uTank.x);
        float dz = -(h(vUv + vec2(0., uPx.y)) - h(vUv - vec2(0., uPx.y))) / (2. * uPx.y * uTank.z);
        gl_FragColor = vec4(a.x + h(vUv), a.y + dx, a.z + dz, 1.); }`);
    // caustics: overscanned grid so light entering near the walls still fills the edges
    this.mCaus = new THREE.ShaderMaterial({
      uniforms: { uTank: this.u.uTank, uField: this.u.uField, uSun: this.u.uSun }, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `${TANK} uniform vec3 uSun; varying vec2 vOld, vNew;
        void main(){ vec2 u = uv * 1.2 - .1, o = vec2((u.x - .5) * uTank.x, -u.y * uTank.z); vec3 f = texture2D(uField, abs(1. - abs(1. - u))).rgb;
          vec3 r = refract(normalize(uSun), normalize(vec3(-f.y, 1., -f.z)), .75), r0 = refract(normalize(uSun), vec3(0., 1., 0.), .75);
          vOld = o; vNew = o + (r.xz / -r.y - r0.xz / -r0.y) * uTank.y * 1.9;
          gl_Position = vec4(tankUv(vNew) * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 vOld, vNew; void main(){ float a = abs(dFdx(vOld.x) * dFdy(vOld.y) - dFdx(vOld.y) * dFdy(vOld.x)), b = abs(dFdx(vNew.x) * dFdy(vNew.y) - dFdx(vNew.y) * dFdy(vNew.x));
        gl_FragColor = vec4(vec3(min(a / max(b, 1e-5), 7.)), 1.); }`,
    });
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 220, 110), this.mCaus); this.grid.frustumCulled = false;
    this.cs = new THREE.Scene(); this.cs.add(this.grid);
    this.vcam = new THREE.PerspectiveCamera();
  }

  setTank(TW, TH, TD) { this.u.uTank.value.set(TW, TH, TD); this.fresh = true; }
  // x, depth, radius (world units), push (height, + = down)
  drop(x, z, rad, push) { if (this.drops.length < 40) this.drops.push([x, z, rad, push]); }

  run(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.cam); }
  swap(mat) { this.uPrev.value = this.a.texture; this.run(mat, this.b); [this.a, this.b] = [this.b, this.a]; }

  update(t, dt) {
    const R = this.r, old = R.getRenderTarget(), auto = R.autoClear, cc = R.getClearColor(new THREE.Color()).clone(), ca = R.getClearAlpha();
    R.setClearColor(0, 0); R.autoClear = true;
    if (this.fresh) { for (const x of [this.a, this.b]) { R.setRenderTarget(x); R.clear(); } this.fresh = false; }
    this.u.uTime.value = t;
    if (this.drops.length) {
      const d = this.drops.splice(0, 8); this.dropU.uN.value = d.length;
      d.forEach((q, i) => this.dropU.uD.value[i].set(...q)); this.swap(this.mDrop);
    }
    this.acc = Math.min(this.acc + dt, .05);
    while (this.acc >= 1 / 60) { this.swap(this.mStep); this.acc -= 1 / 60; }
    this.uPrev.value = this.a.texture; this.run(this.mField, this.field);
    R.setRenderTarget(this.caus); R.render(this.cs, this.cam);
    R.setRenderTarget(old); R.setClearColor(cc, ca); R.autoClear = auto;
  }

  // render the tank from its mirror image above the surface
  renderMirror(scene, cam, TH) {
    const v = this.vcam, y = 2 * TH - cam.position.y;
    v.position.set(cam.position.x, y, cam.position.z); v.up.set(0, -1, 0); v.lookAt(cam.position.x, y, cam.position.z - 100);
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld(true);
    this.u.uMirrorM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.u.uMirrorPass.value = 1; // the mirror only ever sees underwater glass
    this.r.setRenderTarget(this.mirror); this.r.clear(); this.r.render(scene, v); this.r.setRenderTarget(null);
    this.u.uMirrorPass.value = 0;
  }

  // ---------- materials for the visible scene ----------
  surface() {
    return new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `${TANK} varying vec3 vW; varying vec2 vT;
        void main(){ vT = vec2(uv.x, uv.y); vec4 w = modelMatrix * vec4(position, 1.); vT = tankUv(w.xz); w.y += texture2D(uField, vT).r; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${TANK} uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform sampler2D uRoom; uniform vec3 uSun; varying vec3 vW; varying vec2 vT;
        void main(){ vec3 f = texture2D(uField, vT).rgb; vec3 N = normalize(vec3(f.y, -1., f.z)), d = normalize(vW - cameraPosition);
          vec4 q = uMirrorM * vec4(vW.x, uTank.y, vW.z, 1.); vec2 m = q.xy / q.w; m += vec2(-f.y, -f.z * 1.6) * .42;
          vec3 refl = texture2D(uMirror, clamp(m, .002, .998)).rgb;
          // Snell's window: where a wave tips far enough, the bright room above shows through
          float c = clamp(dot(-d, N), 0., 1.), k = 1. - 1.769 * (1. - c * c); float open = smoothstep(-.5, .35, k);
          vec3 sky = texture2D(uRoom, vec2(.5 + d.x * .35 + f.y * 1.5, .78 + f.z)).rgb * .9 + vec3(.2, .42, .48);
          vec3 o = reflect(d, N); float spark = pow(max(dot(refract(d, N, 1.2), -normalize(uSun)), 0.), 40.);
          float crest = clamp(length(f.yz) * 5. - .25, 0., 1.);
          vec3 col = mix(refl * vec3(.86, .98, 1.) + vec3(.008, .03, .038), sky, open * .75) + vec3(.55, .85, .9) * (crest * crest * .3 + spark * .5);
          gl_FragColor = vec4(col, mix(.9, .7, open));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }
  // bright bead of water where the surface meets the front glass
  lip() {
    return new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `${TANK} varying float vV; void main(){ vV = uv.y; vec4 w = modelMatrix * vec4(position, 1.); w.y += texture2D(uField, vec2(w.x / uTank.x + .5, .004)).r; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vV; void main(){ float a = smoothstep(0., .6, vV) * smoothstep(1., .8, vV); gl_FragColor = vec4(vec3(.72, .95, 1.), a * .75);
        #include <colorspace_fragment>
      }`,
    });
  }
  // back + side panes: light from the room bends through glass and water; steep views of the side panes mirror the tank
  glass() {
    return new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${TANK} uniform sampler2D uRoom; uniform vec4 uRoomBox; uniform float uRoomZ, uMirrorPass; varying vec3 vW, vN;
        vec3 room(vec3 p, vec3 d){ float t = d.z < -.02 ? min((uRoomZ - p.z) / d.z, 6000.) : 6000.; vec2 h = p.xy + d.xy * t; return texture2D(uRoom, (h - uRoomBox.xy) / uRoomBox.zw + .5).rgb; }
        vec3 body(float y){ float k = clamp(y / uTank.y, 0., 1.); return mix(mix(vec3(.006, .07, .12), vec3(.013, .16, .27), smoothstep(0., .55, k)), vec3(.045, .4, .56), smoothstep(.5, 1., k)); }
        // slightly uneven glass
        vec2 wob(vec2 p){ return vec2(sin(p.x * .011 + 1.7 * sin(p.y * .006)) + .5 * sin(p.y * .019 + p.x * .007), cos(p.y * .010 + 1.3 * sin(p.x * .008)) + .5 * sin(p.x * .021)) * .012; }
        void main(){
          vec3 d = normalize(vW - cameraPosition), N = normalize(vN), col; vec3 p = vW;
          bool back = N.z > .5; vec2 w = back ? wob(p.xy) : wob(p.zy); N = normalize(N + (back ? vec3(w, 0.) : vec3(0., w.y, w.x)));
          float line = uTank.y + texture2D(uField, clamp(tankUv(p.xz), .004, .996)).r;
          if (uMirrorPass > .5) line = 1e6;
          float path = length(p - cameraPosition) * clamp(-p.z / (cameraPosition.z - p.z), 0., 1.);
          float fres = pow(1. - clamp(dot(-d, N), 0., 1.), 5.);
          if (p.y < line) {
            vec3 r = refract(d, N, 1.33); float y = p.y;
            if (dot(r, r) < .01) { // total internal reflection: carry on to the back pane
              vec3 q = reflect(d, N); float t = q.z < -.01 ? (-uTank.z - p.z) / q.z : 0.; p += q * t; path += t; y = clamp(p.y, 0., uTank.y);
              r = refract(q, vec3(0., 0., 1.), 1.33); if (dot(r, r) < .01) r = q; fres = .35;
            }
            vec3 T = exp(-path * vec3(.00125, .00055, .00045));
            col = room(p, r) * T * 1.25 * (1. - fres) + body(y) * (1. - T.g * .62);
          } else {
            vec3 r = normalize(d + vec3(w * 1.6, 0.));
            col = room(p, r) * vec3(.8, .9, .88) * (1. - fres * .6) + vec3(.02, .035, .04) * (1. + fres * 3.);
          }
          col += vec3(.35, .6, .65) * (1. - smoothstep(0., 5., abs(vW.y - line))) * .6; // waterline bead
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }
  // sunlight on anything solid ripples with the caustics (only where the sun reaches, so shadows stay shadows)
  lightUp(mat) {
    const u = this.u;
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uTank: u.uTank, uCaus: u.uCaus, uSun: u.uSun });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 cw = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\ncw = instanceMatrix * cw;\n#endif\nvCW = (modelMatrix * cw).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW; uniform vec3 uTank, uSun; uniform sampler2D uCaus;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          if (vCW.y < uTank.y) { vec3 cr = refract(normalize(uSun), vec3(0., 1., 0.), .75); vec2 cp = vCW.xz - cr.xz / -cr.y * (uTank.y - vCW.y);
            vec2 cu = vec2(cp.x / uTank.x + .5, -cp.y / uTank.z); cu = abs(1. - abs(1. - cu)); float e = .0012;
            vec3 cc = vec3(texture2D(uCaus, cu + e).r, texture2D(uCaus, cu).r, texture2D(uCaus, cu - e).r);
            reflectedLight.directDiffuse *= mix(vec3(1.), .3 + .78 * cc, smoothstep(uTank.y, uTank.y - 60., vCW.y)); }`);
    };
    mat.customProgramCacheKey = () => 'caustics';
    return mat;
  }
}
