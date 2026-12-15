// Water surface + glass look for the 3D tank. No simulation: gentle waves are a few sines in the shader.
//  mirror : small render of the tank from above, for the reflections on the underside of the surface
import * as THREE from './vendor/three.module.js';

// height and slope (h, dh/dx, dh/dz) of the waves at world x, z
const WAVES = `uniform vec3 uTank; uniform float uTime;
vec3 wv(vec2 p, vec2 d, float k, float a, float w){ float f = dot(p, d) * k + uTime * w; return vec3(a * sin(f), a * k * cos(f) * d); }
vec3 waves(vec2 p){
  return wv(p, vec2(.94,.34), .0150, 2.6, .90) + wv(p, vec2(-.57,.82), .0231, 1.5, 1.20) + wv(p, vec2(.26,-.97), .0337, .85, 1.50)
       + wv(p, vec2(-.98,-.17), .0412, .55, 1.70) + wv(p, vec2(.71,.70), .0580, .28, 2.0);
}`;

export class Water {
  constructor(renderer) {
    this.r = renderer;
    this.mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    this.u = { // shared uniforms
      uTank: { value: new THREE.Vector3(1, 1, 1) }, uTime: { value: 0 }, uMirror: { value: this.mirror.texture }, uMirrorM: { value: new THREE.Matrix4() },
      uRoom: { value: new THREE.TextureLoader().load('img/room.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true; }) },
      uRoomBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uRoomZ: { value: -2000 }, uMirrorPass: { value: 0 }, uNight: { value: 0 },
    };
    this.vcam = new THREE.PerspectiveCamera();
  }
  setTank(TW, TH, TD) { this.u.uTank.value.set(TW, TH, TD); }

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

  surface() {
    return new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `${WAVES} varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); w.y += waves(w.xz).x; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${WAVES} uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uNight; varying vec3 vW;
        void main(){ vec3 f = waves(vW.xz);
          vec4 q = uMirrorM * vec4(vW.x, uTank.y, vW.z, 1.); vec2 m = q.xy / q.w + vec2(-f.y, -f.z * 1.6) * .42;
          vec3 col = texture2D(uMirror, clamp(m, .002, .998)).rgb * vec3(.9, 1., 1.02);
          float crest = clamp(f.z * 4. + .35, 0., 1.); // the room's light catching the near side of each wave
          col += (vec3(.05, .16, .2) * crest + vec3(.25, .45, .5) * pow(crest, 5.) * .35) * mix(vec3(1.), vec3(.16, .2, .34), uNight);
          gl_FragColor = vec4(col, .88);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }
  // bright bead of water where the surface meets the front glass
  lip() {
    return new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `${WAVES} varying float vV; void main(){ vV = uv.y; vec4 w = modelMatrix * vec4(position, 1.); w.y += waves(vec2(w.x, 0.)).x; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vV; uniform float uNight; void main(){ float a = smoothstep(0., .6, vV) * (1. - smoothstep(.8, 1., vV)); gl_FragColor = vec4(vec3(.72, .95, 1.), a * .75 * (1. - .6 * uNight));
        #include <colorspace_fragment>
      }`,
    });
  }
  // back + side panes: mostly solid blue tank wall, with the bent, out-of-focus room as a faint reflection in it
  glass() {
    return new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec3 vW, vN; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${WAVES} uniform sampler2D uRoom; uniform vec4 uRoomBox; uniform float uRoomZ, uMirrorPass, uNight; varying vec3 vW, vN; varying vec2 vUv;
        vec3 room(vec3 p, vec3 d){ float t = d.z < -.02 ? min((uRoomZ - p.z) / d.z, 6000.) : 6000.; vec2 h = p.xy + d.xy * t; return texture2D(uRoom, (h - uRoomBox.xy) / uRoomBox.zw + .5).rgb; }
        vec3 wall(float y){ float k = clamp(y / uTank.y, 0., 1.); return mix(mix(vec3(.0075, .072, .125), vec3(.0137, .153, .262), smoothstep(0., .55, k)), vec3(.042, .361, .539), smoothstep(.5, 1., k)); }
        void main(){
          bool back = vN.z > .5; vec3 d = normalize(vW - cameraPosition), N = normalize(vN), p = vW, col;
          N = normalize(N + (back ? vec3(sin(p.x * .011 + 1.7 * sin(p.y * .006)), cos(p.y * .010 + 1.3 * sin(p.x * .008)), 0.) : vec3(0., cos(p.y * .01), sin(p.z * .011))) * .012);
          float line = uMirrorPass > .5 ? 1e6 : uTank.y + waves(p.xz).x;
          float side = back ? 1. : .6;
          if (p.y < line) {
            vec3 r = refract(d, N, 1.33);
            if (dot(r, r) < .01) { vec3 q = reflect(d, N); p += q * (q.z < -.01 ? (-uTank.z - p.z) / q.z : 0.); r = refract(q, vec3(0., 0., 1.), 1.33); if (dot(r, r) < .01) r = q; }
            col = wall(vW.y) * side + room(p, r) * vec3(.2, .3, .32) * (back ? .62 : .4);
          } else col = vec3(.008, .021, .03) * (1. + side) + room(p, d) * vec3(.3, .33, .34) * side;
          // edges: a soft shadow into each corner and a bright seam where the panes meet
          float w = back ? uTank.x : uTank.z, e = (.5 - abs(vUv.x - .5)) * w;
          float near = back ? 1. : step(.5, vN.x > 0. ? vUv.x : 1. - vUv.x); // sides: only the far corner
          e = mix(1e4, e, near);
          col *= .62 + .38 * smoothstep(0., 90., e);
          col += (p.y < line ? vec3(.10, .32, .38) : vec3(.10, .17, .19)) * (1. - smoothstep(2., 6., e));
          col += vec3(.35, .6, .65) * (1. - smoothstep(0., 5., abs(vW.y - line))) * .6; // waterline bead
          col *= mix(vec3(1.), vec3(.13, .16, .3), uNight); // moonlight
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }
}
