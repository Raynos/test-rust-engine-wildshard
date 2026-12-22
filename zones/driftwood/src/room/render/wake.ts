// A foam wake laid flat on the water behind a moving hull: a V of two arms plus stern churn.
// Blocky dissolve keeps it reading as chunky toon foam rather than a smooth gradient.

import * as THREE from 'three';
import { lk } from './look.ts';

interface Sample { x: number; z: number; rx: number; rz: number; born: number; k: number }

const N = 44;

export class Wake {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private al: Float32Array;
  private samples: Sample[] = [];
  private lastX = 1e9; private lastZ = 1e9;
  private t = 0;
  private mat: THREE.ShaderMaterial;

  /** half: half-beam of the hull at the stern; life: seconds the foam lasts; spread: how fast the V opens (m/s) */
  private surface: (x: number, z: number) => number;
  private half = 0.6;
  private life = 3.4;
  private spread = 1.5;
  constructor(scene: THREE.Scene, surface: (x: number, z: number) => number, half = 0.6, life = 3.4, spread = 1.5) { this.surface = surface; this.half = half; this.life = life; this.spread = spread;
    const g = new THREE.BufferGeometry();
    // three strips (port arm, starboard arm, churn), each N samples x 2 verts
    this.pos = new Float32Array(N * 6 * 3); this.al = new Float32Array(N * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let s = 0; s < 3; s++) for (let i = 0; i < N - 1; i++) { const a = (s * N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uT: { value: 0 } },
      vertexShader: /* glsl */ `attribute float aA; varying float vA; varying vec2 vW;
        void main(){ vA = aA; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `varying float vA; varying vec2 vW; uniform float uT;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          ${lk(/* glsl */ `// lace: round holes open in the foam as it ages, like the sea's own (§6.7)
          vec2 q = vW * 1.6 + vec2(0.0, uT * 0.1);
          vec2 c = floor(q), f = fract(q) - 0.5;
          float n = h(c);
          if (length(f - (vec2(n, fract(n * 7.3)) - 0.5) * 0.5) < (1.0 - vA * 1.15) * (0.45 + 0.5 * n)) discard;
          gl_FragColor = vec4(0.95, 1.0, 1.0, min(0.92, 0.5 + vA * 0.6));`,
          /* glsl */ `// triangle cells, so the foam breaks up into facets like the rest of the sea
          vec2 q = vec2(vW.x + vW.y, vW.x - vW.y) * 1.9 + vec2(0.0, uT * 0.12);
          vec2 c = floor(q), f = fract(q);
          float n = h(c + (f.x + f.y > 1.0 ? 17.0 : 0.0));
          if (n > vA * 0.9) discard;
          gl_FragColor = vec4(0.93, 1.0, 1.0, min(0.7, 0.2 + vA * 0.5));`)}
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11;
    scene.add(this.mesh);
  }

  /** (x, z): stern position; yaw: heading (forward = sin, cos); k: 0..1 strength (speed) */
  update(dt: number, x: number, z: number, yaw: number, k: number, active: boolean): void {
    this.t += dt; this.mat.uniforms.uT.value = this.t;
    const S = this.samples;
    if (active && k > 0.05) {
      const d = Math.hypot(x - this.lastX, z - this.lastZ);
      if (d > 30) S.length = 0;
      if (d > 0.55 * (1 + k * 1.6)) { S.unshift({ x, z, rx: Math.cos(yaw), rz: -Math.sin(yaw), born: this.t, k }); this.lastX = x; this.lastZ = z; if (S.length > N - 1) S.length = N - 1; }
    }
    while (S.length && this.t - S[S.length - 1].born > this.life * (1 + 0.6 * S[S.length - 1].k ** 2)) S.pop();
    const P = this.pos, A = this.al;
    const live = active && k > 0.05 ? 1 : 0;
    // first row sits at the hull itself so the wake stays attached between samples
    // at speed the wake grows: the V opens faster and lasts longer, its arms broaden, and their outer edge
    // stands up in a curling lip that rolls outward and lies down as it ages
    const put = (row: number, sx: number, sz: number, rx: number, rz: number, age: number, kk: number) => {
      const fast = kk * kk, life = this.life * (1 + 0.6 * fast);
      const f = Math.max(0, 1 - age / life), w = this.half * (1 + 0.5 * fast) + age * this.spread * (1 + 0.9 * fast), bw = (0.2 + age * 0.26) * (1 + 1.2 * fast);
      const a = f * f * kk * Math.min(1, age * 5 + 0.25);
      const lip = fast * 0.32 * Math.sin(Math.PI * Math.min(1, age / 1.1)) * f, roll = fast * 0.45 * Math.min(1, age / 0.9);
      for (let s = 0; s < 3; s++) {
        const o = (s * N + row) * 2;
        let x0: number, x1: number;
        if (s === 2) { const cw = this.half * (0.75 + age * 0.5) * (1 + 0.4 * fast); x0 = -cw; x1 = cw; } else { const sg = s === 0 ? 1 : -1; x0 = sg * (w - bw); x1 = sg * (w + roll); }
        for (let e = 0; e < 2; e++) {
          const xo = e ? x1 : x0, px = sx + rx * xo, pz = sz + rz * xo, i = (o + e) * 3;
          P[i] = px; P[i + 1] = this.surface(px, pz) + 0.07 + (s < 2 && e ? lip : 0); P[i + 2] = pz;
          A[o + e] = s === 2 ? a * 0.36 * Math.max(0, 1 - age / (life * 0.35)) : a * (e ? 0.9 + 0.1 * fast : 0.45);
        }
      }
    };
    let row = 0;
    if (live) put(row++, x, z, Math.cos(yaw), -Math.sin(yaw), 0, k);
    for (let i = 0; i < S.length && row < N; i++) { const s = S[i]; put(row++, s.x, s.z, s.rx, s.rz, this.t - s.born, s.k); }
    // collapse the unused rows onto the last one
    const lastRow = Math.max(0, row - 1);
    for (; row < N; row++) for (let s = 0; s < 3; s++) for (let e = 0; e < 2; e++) {
      const o = (s * N + row) * 2 + e, src = (s * N + lastRow) * 2 + e;
      P[o * 3] = P[src * 3]; P[o * 3 + 1] = P[src * 3 + 1]; P[o * 3 + 2] = P[src * 3 + 2]; A[o] = 0;
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true;
    this.mesh.visible = S.length > 0 || live > 0;
  }
}
