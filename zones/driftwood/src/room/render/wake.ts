// The wake of a hull, drawn as the painted seas have it: a curl of white off each bow, two arms of foam that open
// behind, solid at their front and torn to threads inside, and between them a road of pale churned water. It is one
// ribbon from the bow to the tail, a dozen metres to a hundred of it lying on the water, so it has no seams; its
// foam is the sea's own lace (seaSurface.ts seaTex), read in metres along the track, so it stays where the hull
// left it and only opens and thins as it ages.

import * as THREE from 'three';
import { U } from './toon.ts';
import { seaTex } from './seaSurface.ts';
import { noiseTex } from './noiseTex.ts';

interface Sample { x: number; z: number; rx: number; rz: number; born: number; k: number; s: number }

/** rows along the track, and points across: outer edge, crest of the arm, its inside, the middle, and back */
const N = 46, ACROSS = [-1, -0.84, -0.46, 0, 0.46, 0.84, 1], M = ACROSS.length;
/** the rows that ride with a hull that has its bow drawn: metres ahead of the stern as a share of `bow`, and how wide the foam lies there as a share of the beam */
const HULL: [number, number][] = [[1.02, 0.22], [0.88, 0.95], [0.62, 1.5], [0.3, 1.72]];

const VERT = /* glsl */ `
  attribute vec4 aW; attribute vec2 aH;
  varying vec4 vW; varying vec2 vH; varying vec3 vP;
  void main() { vW = aW; vH = aH; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
  // vW: metres across from the middle, half width here, metres along the track, how fresh (1 to 0); vH: speed (0 to 1), half beam to leave open (the hull's own water)
  varying vec4 vW; varying vec2 vH; varying vec3 vP;
  uniform sampler2D uSea, uNoise; uniform float uNight, uFogDensity; uniform vec3 uSunColor, uFogColor;
  void main() {
    float x = abs(vW.x), fresh = vW.w, age = 1.0 - fresh, k = vH.x;
    vec2 tr = vec2(vW.x, vW.z);
    vec2 n = texture2D(uNoise, tr * vec2(0.05, 0.035)).rg - 0.5;
    float n2 = texture2D(uNoise, vec2(vW.z * 0.017, 0.31 + 0.02 * vW.x)).r;
    // lace: 1 on a thread, falling to 0 in the middle of a hole; two sizes, the finer one near the hull
    vec2 q = tr + n * 0.9;
    float fine = 1.0 - texture2D(uSea, q * 0.19).a, broad = 1.0 - texture2D(uSea, q * 0.085 + 0.4).a;
    float lace = mix(broad, fine, smoothstep(0.25, 0.8, fresh)) + n.x * 0.24;
    float px = max(fwidth(lace) * 0.9, 0.03), ex = fwidth(x) + 0.03;
    // the arm: its front scalloped, a solid core behind the front, then threads, torn into lengths as it dies
    float front = vW.y * (0.93 + 0.09 * n.y) - 0.16 * smoothstep(0.35, 0.75, fine) * (0.4 + age), d = front - x;
    float torn = smoothstep(0.0, 0.16, fresh * 1.25 - 0.62 * n2 * age - 0.06);
    float core = (0.08 + 0.26 * k) * (0.3 + 0.8 * fresh), reach = (0.35 + 0.75 * k) * (0.7 + 1.3 * age);
    float thr = mix(0.4, 1.3, clamp((d - core) / reach, 0.0, 1.0)) + 0.36 * age;
    float arm = smoothstep(0.0, ex, d) * torn * max(1.0 - smoothstep(core, core + ex + 0.08, d), smoothstep(thr - px, thr + px, lace));
    // the churn behind the transom: white at the stern, all threads two lengths on, gone before the arms are
    float cw = max(0.0, 1.0 - x / (vW.y * 0.62)), ct = mix(1.3, 0.3, smoothstep(0.76, 1.0, fresh) * smoothstep(0.0, 0.7, cw)) + 0.25 * (1.0 - k);
    float churn = smoothstep(ct - px, ct + px, lace + 0.12 * cw);
    // where the hull itself is, the water is its own
    float open = max(step(vH.y, 0.02), smoothstep(vH.y - 0.05, vH.y + 0.1, x));
    float foam = max(arm, churn) * open * smoothstep(0.02, 0.2, k);
    // the road of beaten water: pale and clear, wide at the stern and closing
    float road = smoothstep(0.0, 0.5, 1.0 - x / (vW.y * (0.9 + 0.25 * n.y))) * smoothstep(0.25, 0.95, fresh) * smoothstep(0.1, 0.5, k) * 0.36 * open;
    float day = 1.0 - uNight * 0.6;
    vec3 white = mix(vec3(0.93, 0.98, 1.0), uSunColor, 0.25) * (0.42 + 0.6 * day);
    // (foam has a body: its far side from the front is a shade bluer)
    white *= mix(vec3(0.8, 0.92, 0.99), vec3(1.0), smoothstep(0.0, 0.3, lace - thr * 0.8 + 0.35 * (1.0 - smoothstep(core, core + 0.2, d))));
    vec3 col = mix(vec3(0.16, 0.74, 0.82) * day, white, foam);
    float a = max(foam * 0.96, road);
    if (a < 0.01) discard;
    float dist = length(cameraPosition - vP);
    col = mix(col, uFogColor, 1.0 - exp(-dist * uFogDensity * 0.7));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }`;

export class Wake {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * M * 3); private w = new Float32Array(N * M * 4); private h = new Float32Array(N * M * 2);
  private samples: Sample[] = [];
  private lastX = 1e9; private lastZ = 1e9; private s = 0;
  private t = 0;

  /**
   * half: half-beam of the hull at the stern; life: seconds the foam lasts; spread: how fast the V opens (m/s);
   * bow: how far ahead of the stern the stem is (the foam then starts there and runs down both sides), 0 for none
   */
  private surface: (x: number, z: number) => number;
  private half = 0.6;
  private life = 3.4;
  private spread = 1.5;
  private bow = 0;
  constructor(scene: THREE.Scene, surface: (x: number, z: number) => number, half = 0.6, life = 3.4, spread = 1.5, bow = 0) { this.surface = surface; this.half = half; this.life = life; this.spread = spread; this.bow = bow;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aW', new THREE.BufferAttribute(this.w, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aH', new THREE.BufferAttribute(this.h, 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) for (let e = 0; e < M - 1; e++) { const a = i * M + e, b = a + M; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uSea: { value: seaTex() }, uNoise: { value: noiseTex() }, uNight: U.uNight, uSunColor: U.uSunColor, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity },
      vertexShader: VERT, fragmentShader: FRAG,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11;
    scene.add(this.mesh);
  }

  /** one row across the track: `lift` raises the crest of each arm over the water, `gap` is the half-width left open */
  private row(i: number, x: number, z: number, rx: number, rz: number, wide: number, s: number, fresh: number, k: number, lift: number, gap: number): void {
    for (let e = 0; e < M; e++) {
      const u = ACROSS[e], xo = u * wide, px = x + rx * xo, pz = z + rz * xo, o = i * M + e, au = Math.abs(u);
      this.pos[o * 3] = px; this.pos[o * 3 + 1] = this.surface(px, pz) + 0.06 + (au === 0.84 ? lift : au === 0.46 ? lift * 0.25 : 0); this.pos[o * 3 + 2] = pz;
      this.w[o * 4] = xo; this.w[o * 4 + 1] = wide; this.w[o * 4 + 2] = s; this.w[o * 4 + 3] = fresh;
      this.h[o * 2] = k; this.h[o * 2 + 1] = gap;
    }
  }

  /** (x, z): stern position; yaw: heading (forward = sin, cos); k: 0..1 strength (speed) */
  update(dt: number, x: number, z: number, yaw: number, k: number, active: boolean): void {
    this.t += dt;
    const S = this.samples, live = active && k > 0.05;
    const step = Math.hypot(x - this.lastX, z - this.lastZ);
    if (live) {
      if (step > 30) { S.length = 0; this.s = 0; }
      if (step > 0.6 * (1 + k * 1.4)) {
        this.s += step > 30 ? 0 : step;
        S.unshift({ x, z, rx: Math.cos(yaw), rz: -Math.sin(yaw), born: this.t, k, s: this.s });
        this.lastX = x; this.lastZ = z;
      }
    }
    const lifeOf = (kk: number): number => this.life * (1 + 0.7 * kk * kk);
    if (S.length > N - 6) S.length = N - 6;
    while (S.length && this.t - S[S.length - 1].born > lifeOf(S[S.length - 1].k)) S.pop();
    let i = 0;
    if (live) {
      const rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw), s = this.s + (step > 30 ? 0 : Math.hypot(x - this.lastX, z - this.lastZ)), beam = this.half * 1.45;
      // down the hull: the curl stands up at the shoulders of the bow and lies down by the stern
      if (this.bow > 0) for (const [at, wide] of HULL) {
        const a = at * this.bow;
        this.row(i++, x + fx * a, z + fz * a, rx, rz, beam * wide * (0.8 + 0.35 * k), s + a, 1, k, at < 1 ? 0.34 * k * at : 0.05, at < 1 ? beam * Math.min(1, wide) * 0.8 : 0);
      }
      this.row(i++, x, z, rx, rz, beam * (this.bow > 0 ? 1.75 : 1.2) * (0.8 + 0.35 * k), s, 1, k, 0.08 * k, 0);
    }
    for (let q = 0; q < S.length && i < N; q++) {
      const p = S[q], age = this.t - p.born, f = Math.max(0, 1 - age / lifeOf(p.k)), fast = p.k * p.k;
      const wide = this.half * 1.45 * (this.bow > 0 ? 1.75 : 1.2) * (0.8 + 0.35 * p.k) + age * this.spread * (0.75 + 0.75 * fast);
      this.row(i++, p.x, p.z, p.rx, p.rz, wide, p.s, f, p.k, 0.16 * fast * Math.sin(Math.PI * Math.min(1, age / 1.2)) * f, 0);
    }
    // the rows not used lie folded on the last one
    const from = Math.max(0, i - 1) * M;
    for (; i < N; i++) for (let e = 0; e < M; e++) {
      const o = i * M + e, a = from + e;
      for (let c = 0; c < 3; c++) this.pos[o * 3 + c] = this.pos[a * 3 + c];
      for (let c = 0; c < 4; c++) this.w[o * 4 + c] = this.w[a * 4 + c];
      this.w[o * 4 + 3] = 0; this.h[o * 2] = this.h[a * 2]; this.h[o * 2 + 1] = 0;
    }
    const at = this.mesh.geometry.attributes;
    at.position.needsUpdate = at.aW.needsUpdate = at.aH.needsUpdate = true;
    this.mesh.visible = S.length > 0 || live;
  }
}
