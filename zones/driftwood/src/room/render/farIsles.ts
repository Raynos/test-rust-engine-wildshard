// The rest of the world, on the horizon (V3 plan 5.1 item 5). These were grey seven-sided cones: from every beach,
// traffic cones in the sky. Each is now an island with a shape you could name: a table mountain in steps, a leaning
// fin, a twin peak with a saddle, a long low back with stacks off its point. Land is a height over a round of
// spokes and rings, cut to flat planes, painted by its slope (rock where it is steep, green where it is not, a
// line of surf at its foot); the air (look.ts FAR_BODY) does the rest. One mesh, one draw, no shadow.

import * as THREE from 'three';
import { fbm, rng } from '../world/noise.ts';

type Shape = (u: number, v: number) => number;
const bump = (u: number, v: number, cx: number, cz: number, rx: number, rz: number, p = 2): number => { const d = Math.hypot((u - cx) / rx, (v - cz) / rz); return d >= 1 ? 0 : Math.pow(1 - Math.pow(d, p), 1.2); };
const step = (h: number, at: number, soft = 0.05): number => THREE.MathUtils.smoothstep(h, at - soft, at + soft);

/** heights 0..1 over the unit disc; x is the way that shows its best side */
const SHAPES: Shape[] = [
  // a table mountain: three steps, the top one off centre
  (u, v) => { const d = bump(u, v, 0, 0, 1, 0.9, 1.6), e = bump(u, v, 0.18, 0, 0.62, 0.6, 2.4); return 0.1 * step(d, 0.12) + 0.26 * step(d, 0.42) + 0.64 * step(e, 0.32, 0.07) + 0.05 * e; },
  // a fin leaning to one side, with a long tail
  (u, v) => { const t = THREE.MathUtils.clamp((u + 0.92) / 1.3, 0, 1), ridge = u < 0.38 ? Math.pow(t, 1.7) : Math.pow(Math.max(0, 1 - (u - 0.38) / 0.26), 0.8); return ridge * Math.max(0, 1 - Math.pow(Math.abs(v) / (0.5 - 0.22 * t), 1.3)) + 0.1 * step(bump(u, v, 0, 0, 1, 0.8), 0.2); },
  // two peaks and the saddle between them
  (u, v) => Math.max(Math.pow(bump(u, v, -0.34, 0, 0.62, 0.66, 1.1), 1.15), 0.68 * Math.pow(bump(u, v, 0.46, 0.05, 0.5, 0.55, 1.15), 1.1)) + 0.12 * step(bump(u, v, 0, 0, 1, 0.8), 0.18),
  // a long low back, wooded, and stacks off its point
  (u, v) => 0.34 * bump(u, v, -0.24, 0, 0.74, 0.6, 1.8) + 0.12 * bump(u, v, -0.5, 0, 0.3, 0.3) + 0.44 * step(bump(u, v, 0.7, 0, 0.1, 0.2), 0.3, 0.2) + 0.28 * step(bump(u, v, 0.92, 0.04, 0.06, 0.14), 0.3, 0.2),
  // a volcano's cut cone
  (u, v) => { const d = Math.hypot(u, v); return Math.min(Math.pow(Math.max(0, 1 - d), 1.5) * 1.5, 0.74 + 0.1 * u); },
];

const GREEN = new THREE.Color(0x5cae58), GREEN2 = new THREE.Color(0x3c8f56), ROCK = new THREE.Color(0xb09a8c), ROCK2 = new THREE.Color(0x7c7084), SURF = new THREE.Color(0xf6faf6), SAND = new THREE.Color(0xf0dcb0);

export function farIslesGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], r = rng(55);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  const N = 11;
  for (let i = 0; i < N; i++) {
    const ang = (i / N) * Math.PI * 2 + r() * 0.4, dist = 900 + r() * 1500, cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist;
    // (its width goes with its distance: what is far is as wide on the horizon as what is near)
    const kind = i % SHAPES.length, w = (95 + r() * 85) * (0.7 + dist / 2200), h = w * [0.5, 0.95, 0.8, 0.55, 0.62][kind] * (0.85 + r() * 0.35);
    const flip = r() < 0.5 ? -1 : 1, seed = 600 + i * 7;
    // x of the shape runs across the view from the middle of the world
    const tx = -Math.sin(ang) * flip, tz = Math.cos(ang) * flip, ix = -Math.cos(ang), iz = -Math.sin(ang);
    const spokes = 26, rings = [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.95, 1.03];
    const P: THREE.Vector3[][] = rings.map((q, ri) => Array.from({ length: spokes }, (_, k) => {
      const t = ((k + (ri % 2) * 0.5) / spokes) * Math.PI * 2, wob = 1 + 0.16 * fbm(Math.cos(t) * 1.3 + seed, Math.sin(t) * 1.3, 2, seed);
      const u = Math.cos(t) * q, v = Math.sin(t) * q;
      const y = q > 1 ? -4 : SHAPES[kind](u, v) * h * (1 + 0.22 * fbm(u * 3 + seed, v * 3, 2, seed + 1)) + (q < 0.96 ? 3 : 0);
      const X = u * w * wob, Z = v * w * 0.62 * wob;
      return new THREE.Vector3(cx + tx * X + ix * Z, y, cz + tz * X + iz * Z);
    }));
    const tri = (p: THREE.Vector3, q: THREE.Vector3, s: THREE.Vector3): void => {
      n.crossVectors(a.subVectors(q, p), b.subVectors(s, p)).normalize();
      if (n.y < 0) { const t = q; q = s; s = t; n.negate(); }
      const y = (p.y + q.y + s.y) / 3, low = Math.min(p.y, q.y, s.y), f = fbm(p.x / 40, p.z / 40, 2, seed + 2);
      if (low < -1) c.copy(SURF); else if (y < 5 && n.y > 0.6) c.copy(SAND);
      else if (n.y > 0.62 + f * 0.12) c.copy(GREEN).lerp(GREEN2, THREE.MathUtils.clamp(0.5 + f * 1.6, 0, 1));
      else c.copy(ROCK).lerp(ROCK2, THREE.MathUtils.clamp(0.45 + f + 0.2 * Math.sin(y * 0.35), 0, 1));
      for (const o of [p, q, s]) { pos.push(o.x, o.y, o.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    };
    for (let ri = 0; ri < rings.length - 1; ri++) for (let k = 0; k < spokes; k++) {
      const k1 = (k + 1) % spokes, A = P[ri][k], B = P[ri][k1], C = P[ri + 1][k], D = P[ri + 1][k1];
      if (ri === 0) { tri(A, C, D); continue; }
      if (ri % 2 === 0) { tri(A, C, B); tri(B, C, D); } else { tri(A, C, D); tri(A, D, B); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
