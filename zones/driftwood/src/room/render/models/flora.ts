// Procedural low-poly flora and scatter props. Every function returns a BufferGeometry
// standing on y = 0, roughly one unit tall unless noted, built from vertex-coloured facets.
// Colours above 1.0 glow (see toon.ts).

import * as THREE from 'three';
import { rng } from '../../world/noise.ts';
import { TILE } from '../tiles.ts';
import { Builder, T, mixc } from '../geo.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Glow colour: vertex colours above 1 are emissive in the toon shader. */
export function glowc(hex: number, k = 1): THREE.Color {
  const c = new THREE.Color(hex);
  return new THREE.Color(1 + c.r * k, 1 + c.g * k, 1 + c.b * k);
}

/** A leaf blade: a V-folded strip along a curve. */
function frond(b: Builder, pts: THREE.Vector3[], w0: number, w1: number, side: THREE.Vector3, col: (t: number) => THREE.Color | number, fold = 0.25): void {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const t0 = i / (n - 1), t1 = (i + 1) / (n - 1);
    const wa = w0 + (w1 - w0) * t0, wb = w0 + (w1 - w0) * t1;
    const a = pts[i], c = pts[i + 1];
    const up = V(0, 1, 0);
    const al = a.clone().addScaledVector(side, wa).addScaledVector(up, wa * fold), ar = a.clone().addScaledVector(side, -wa).addScaledVector(up, wa * fold);
    const cl = c.clone().addScaledVector(side, wb).addScaledVector(up, wb * fold), cr = c.clone().addScaledVector(side, -wb).addScaledVector(up, wb * fold);
    const cc = col((t0 + t1) / 2);
    b.quad(a, c, cl, al, cc, true);
    b.quad(a, ar, cr, c, cc, true);
  }
}

export function palm(seed: number, height = 7, lean = 0.9): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const dirA = r() * Math.PI * 2;
  const lx = Math.cos(dirA) * lean, lz = Math.sin(dirA) * lean;
  // curved trunk
  const pts: THREE.Vector3[] = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(V(lx * height * 0.32 * t * t, height * t, lz * height * 0.32 * t * t));
  }
  b.tube(pts, 0.3, 0.15, 5, (p) => mixc(0x8a6a4a, 0xc9a877, p.y / height + (r() - 0.5) * 0.15), { jitter: 0.1 });
  // root flare
  b.cone(0.46, 0.7, 5, 0x7d5f43, T(0, 0, 0));
  const top = pts[N];
  // fronds
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.5;
    const L = height * (0.36 + r() * 0.1);
    const rise = 0.5 + r() * 0.5, droop = 1.1 + r() * 0.7;
    const d = V(Math.cos(a), 0, Math.sin(a));
    const side = V(-d.z, 0, d.x);
    const fp: THREE.Vector3[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      fp.push(top.clone().addScaledVector(d, L * t).add(V(0, L * (rise * t * 0.6 - droop * t * t * 0.55), 0)));
    }
    frond(b, fp, 0.42, 0.05, side, (t) => mixc(0x2f9e4a, 0x9bdc55, t * 0.8 + r() * 0.2), 0.3);
  }
  // crown bud + coconuts
  b.ico(0.3, 0, 0x6b8f3a, T(top.x, top.y + 0.05, top.z));
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28;
    b.ico(0.17, 0, 0x6b4a2f, T(top.x + Math.cos(a) * 0.28, top.y - 0.22, top.z + Math.sin(a) * 0.28));
  }
  return b.build();
}

/** Round-canopy tree. kind 0 = island broadleaf, 1 = jungle giant, 2 = wind-bent cypress. */
export function tree(seed: number, kind = 0): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const h = kind === 1 ? 9 : kind === 2 ? 5.5 : 5;
  const bend = kind === 2 ? 1.6 : 0.4;
  const pts = [V(0, 0, 0), V(bend * 0.15, h * 0.35, 0.1), V(bend * 0.5, h * 0.68, -0.1), V(bend, h, 0)];
  b.tube(pts, kind === 1 ? 0.55 : 0.32, 0.14, 5, (p) => mixc(0x6b4a35, 0x9a7650, p.y / h), { jitter: 0.1 });
  b.cone(kind === 1 ? 0.95 : 0.55, 0.9, 5, 0x5e4130);
  const greens = kind === 1 ? [0x1f8f52, 0x2fae5a, 0x57c95a] : kind === 2 ? [0x2c7a55, 0x3c9a5e, 0x62b860] : [0x3fae4f, 0x6fcf52, 0xa2e05a];
  const blobs = kind === 1 ? 6 : kind === 2 ? 3 : 4;
  for (let i = 0; i < blobs; i++) {
    const a = r() * 6.28, d = i === 0 ? 0 : (kind === 1 ? 2.2 : 1.3) * (0.5 + r() * 0.6);
    const rad = (kind === 1 ? 2.4 : kind === 2 ? 1.3 : 1.7) * (i === 0 ? 1 : 0.6 + r() * 0.3);
    const cx = bend + Math.cos(a) * d + (kind === 2 ? i * 0.7 : 0), cz = Math.sin(a) * d, cy = h + (i === 0 ? 0.3 : (r() - 0.6) * 1.4);
    b.ico(rad, 1, (p) => mixc(greens[0], greens[2], THREE.MathUtils.clamp((p.y - cy) / rad * 0.5 + 0.55, 0, 1)), T(cx, cy, cz, r() * 3, r() * 3, 0, 1, kind === 2 ? 0.6 : 0.78, 1), { wobble: rad * 0.28, jitter: 0.07 });
  }
  return b.build();
}

export function bush(seed: number, flowering = false): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 3; i++) {
    const rad = 0.45 + r() * 0.25;
    const x = (r() - 0.5) * 0.8, z = (r() - 0.5) * 0.8;
    b.ico(rad, 1, (p) => mixc(0x2f9a4a, 0x8fd858, THREE.MathUtils.clamp(p.y / 0.9, 0, 1)), T(x, rad * 0.7, z, r() * 3, r() * 3, 0, 1, 0.8, 1), { wobble: 0.16 });
    if (flowering) for (let k = 0; k < 3; k++) {
      const a = r() * 6.28, e = r() * 1.1;
      b.octa(0.09, 0xffffff, T(x + Math.cos(a) * Math.sin(e) * rad, rad * 0.7 + Math.cos(e) * rad * 0.8, z + Math.sin(a) * Math.sin(e) * rad), { jitter: 0 });
    }
  }
  return b.build();
}

/** Tuft of grass blades (unit height ~0.5). White-ish base colour: tint with instanceColor. */
export function grassTuft(seed: number, blades = 6, tall = 0.55): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.28, d = r() * 0.2, h = tall * (0.6 + r() * 0.6), w = 0.07 + r() * 0.05;
    const ox = Math.cos(a) * d, oz = Math.sin(a) * d;
    const lean = 0.12 + r() * 0.25;
    const tip = V(ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean);
    const s = V(-Math.sin(a) * w, 0, Math.cos(a) * w);
    const base = V(ox, 0, oz);
    const g = new THREE.BufferGeometry();
    const p0 = base.clone().add(s), p1 = base.clone().sub(s);
    g.setAttribute('position', new THREE.Float32BufferAttribute([p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, tip.x, tip.y, tip.z, p1.x, p1.y, p1.z, p0.x, p0.y, p0.z, tip.x, tip.y, tip.z], 3));
    b.add(g, (p) => mixc(0x8ad250, 0xe6ffa8, p.y / tall), undefined, { jitter: 0.04, smooth: true });
  }
  return b.build();
}

/** Small flower: stem and a faceted bloom. White petals: tint with instanceColor. */
export function flower(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 3; i++) {
    const x = (r() - 0.5) * 0.35, z = (r() - 0.5) * 0.35, h = 0.28 + r() * 0.25;
    b.cyl(0.012, 0.018, h, 3, 0x7fc24a, T(x, 0, z));
    b.cone(0.1, 0.07, 5, 0xffffff, T(x, h + 0.06, z, Math.PI, 0, 0), { jitter: 0.02 });
    b.octa(0.035, 0xffd23a, T(x, h + 0.03, z), { jitter: 0 });
  }
  return b.build();
}

export function fern(seed: number, big = false): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const n = big ? 7 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r() * 0.4, L = (big ? 1.7 : 0.8) * (0.8 + r() * 0.4);
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 3; k++) { const t = k / 3; pts.push(V(0, 0.05, 0).addScaledVector(d, L * t).add(V(0, L * (0.75 * t - 0.6 * t * t), 0))); }
    frond(b, pts, big ? 0.3 : 0.16, 0.02, side, (t) => mixc(big ? 0x1f8f55 : 0x2f9e4a, big ? 0x6fd05a : 0x9bdc55, t), 0.2);
  }
  return b.build();
}

/** Banana / broad-leaf jungle plant, ~3 m. */
export function bananaPlant(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  b.cyl(0.12, 0.2, 1.5, 5, (p) => mixc(0x6f8a3a, 0xa5c95a, p.y / 1.5));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + r() * 0.6, L = 1.9 + r() * 0.7;
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 3; k++) { const t = k / 3; pts.push(V(0, 1.4, 0).addScaledVector(d, L * t * 0.75).add(V(0, L * (0.9 * t - 0.75 * t * t), 0))); }
    frond(b, pts, 0.48, 0.1, side, (t) => mixc(0x2a9a50, 0x8fe060, t), 0.12);
  }
  return b.build();
}

/** Rock. flat 0..1 squashes it. Unit ~1 m radius. */
export function rock(seed: number, flat = 0.3, detail = 1): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  b.ico(1, detail, 0xffffff, T(0, 0.45 * (1 - flat), 0, r() * 3, r() * 3, r() * 3, 1, 1 - flat * 0.6, 0.85 + r() * 0.3), { wobble: 0.42, jitter: 0.09, grad: [0.78, 1.08] });
  if (r() > 0.4) b.ico(0.55, 0, 0xffffff, T(0.75 + r() * 0.3, 0.2, (r() - 0.5) * 0.8, r() * 3, r() * 3, 0), { wobble: 0.3, jitter: 0.09, grad: [0.8, 1.05] });
  return b.build();
}

/** Tall sea stack / spire. Height ~1, radius ~0.22: scale it up. */
export function spire(seed: number, flatTop = false): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const prof: [number, number][] = [];
  const N = 7;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const rad = (0.3 - 0.12 * t + 0.07 * Math.sin(t * 9 + seed)) * (flatTop ? 1 : 1 - Math.pow(t, 3) * 0.75) * (0.85 + r() * 0.3);
    prof.push([Math.max(rad, 0.03), t]);
  }
  if (flatTop) prof.push([0.001, 1.0]); else prof.push([0.001, 1.04]);
  b.lathe(prof, 7, (p) => mixc(0xffffff, 0xd9d9d9, Math.sin(p.y * 31) * 0.5 + 0.5), undefined, { wobble: 0.045, jitter: 0.1, grad: [0.72, 1.06] });
  return b.build();
}

export function driftLog(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const L = 1.6 + r() * 1.4;
  const pts = [V(-L / 2, 0.16, 0), V(-L / 6, 0.2, 0.12), V(L / 5, 0.17, -0.08), V(L / 2, 0.22, 0.05)];
  b.tube(pts, 0.17, 0.1, 5, (p) => mixc(0xd9c7ae, 0xb49a80, r()), { jitter: 0.08 });
  b.cyl(0.035, 0.06, 0.45, 4, 0xcbb69a, T(-L / 6, 0.25, 0.1, 0.5, 0, 0.6));
  b.cyl(0.03, 0.05, 0.35, 4, 0xcbb69a, T(L / 5, 0.22, -0.05, -0.7, 0, -0.4));
  return b.build();
}

export function shell(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  b.cone(0.12, 0.26, 6, (p) => mixc(0xffffff, 0xf0d8c8, p.y * 3), T(0, 0.07, 0, 1.3, seed, 0), { jitter: 0.06 });
  return b.build();
}

export function starfish(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  for (let i = 0; i < 5; i++) b.cone(0.07, 0.24, 4, 0xffffff, T(0, 0.035, 0, Math.PI / 2, 0, 0, 1, 1, 0.4).premultiply(new THREE.Matrix4().makeRotationY((i / 5) * 6.283)), { jitter: 0.05 });
  return b.build();
}

// ---- under the sea ----------------------------------------------------------------

/** Branching coral, white: tint with instanceColor. ~1 m. */
export function coralBranch(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, rad: number, depth: number) => {
    const e = p.clone().addScaledVector(d, len);
    const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), V(1, 1, 1));
    b.cyl(rad * 0.7, rad, len, 4, (q) => mixc(0xd8d8d8, 0xffffff, THREE.MathUtils.clamp(q.y / 1.1, 0, 1)), m, { jitter: 0.06 });
    if (depth <= 0) { b.ico(rad * 1.1, 0, 0xffffff, T(e.x, e.y, e.z)); return; }
    const kids = 2 + (r() > 0.6 ? 1 : 0);
    for (let i = 0; i < kids; i++) {
      const nd = d.clone().add(V((r() - 0.5) * 1.5, 0.3 + r() * 0.4, (r() - 0.5) * 1.5)).normalize();
      grow(e, nd, len * 0.72, rad * 0.72, depth - 1);
    }
  };
  grow(V(0, 0, 0), V(0, 1, 0), 0.34, 0.085, 3);
  return b.build();
}

export function coralBrain(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  b.ico(0.6, 1, (p) => mixc(0xc8c8c8, 0xffffff, THREE.MathUtils.clamp(p.y / 0.7, 0, 1)), T(0, 0.28, 0, 0, seed, 0, 1, 0.7, 1), { wobble: 0.14, jitter: 0.12 });
  return b.build();
}

export function coralFan(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  b.cyl(0.04, 0.07, 0.3, 4, 0xdddddd);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a0 = -1.1 + (i / n) * 2.2, a1 = -1.1 + ((i + 1) / n) * 2.2;
    const r0 = 0.85 + r() * 0.25, r1 = 0.85 + r() * 0.25;
    const o = V(0, 0.25, 0);
    b.quad(o, V(Math.sin(a0) * r0, 0.25 + Math.cos(a0) * r0, (r() - 0.5) * 0.1), V(Math.sin((a0 + a1) / 2) * 1.1, 0.25 + Math.cos((a0 + a1) / 2) * 1.1, 0), V(Math.sin(a1) * r1, 0.25 + Math.cos(a1) * r1, (r() - 0.5) * 0.1), mixc(0xd0d0d0, 0xffffff, r()), true);
  }
  return b.build();
}

export function coralTube(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 6; i++) {
    const a = r() * 6.28, d = r() * 0.3, h = 0.35 + r() * 0.6, rad = 0.07 + r() * 0.06;
    b.cyl(rad * 1.25, rad, h, 5, (p) => mixc(0xbfbfbf, 0xffffff, p.y / h), T(Math.cos(a) * d, 0, Math.sin(a) * d, (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3), { jitter: 0.05 });
    b.cyl(rad * 0.9, rad * 0.9, 0.02, 5, 0x555555, T(Math.cos(a) * d, h * 0.985, Math.sin(a) * d));
  }
  return b.build();
}

export function coralTable(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  b.cyl(0.12, 0.2, 0.45, 5, 0xcfcfcf);
  b.cyl(0.95, 0.5, 0.16, 8, (p) => mixc(0xd8d8d8, 0xffffff, p.y > 0.55 ? 1 : 0.2), T(0, 0.42, 0), { wobble: 0.1, jitter: 0.08 });
  return b.build();
}

/** Anemone: a soft dome and a ring of waving tentacles. */
export function anemone(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  b.cyl(0.22, 0.28, 0.2, 7, 0xd0d0d0);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28, d = 0.08 + r() * 0.12;
    b.cone(0.045, 0.3 + r() * 0.18, 4, (p) => mixc(0xffffff, 0xfff2b0, p.y), T(Math.cos(a) * d, 0.18, Math.sin(a) * d, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5), { jitter: 0.04 });
  }
  return b.build();
}

/** Kelp stalk, 1 unit tall: scale y for height. Sways (material). */
export function kelp(seed: number, blades = 9): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 6; i++) pts.push(V(Math.sin(i * 1.3 + seed) * 0.03, i / 6, Math.cos(i * 0.9 + seed) * 0.03));
  b.tube(pts, 0.014, 0.008, 3, 0x6a7a2a, { jitter: 0.05 });
  for (let i = 0; i < blades; i++) {
    const t = 0.12 + (i / blades) * 0.86, a = r() * 6.28, L = 0.11 + r() * 0.07;
    const d = V(Math.cos(a), 0, Math.sin(a));
    const o = V(0, t, 0);
    const tip = o.clone().addScaledVector(d, L).add(V(0, L * 0.9, 0));
    const side = V(-d.z, 0, d.x).multiplyScalar(0.035);
    const mid = o.clone().lerp(tip, 0.45);
    b.quad(o, mid.clone().add(side), tip, mid.clone().sub(side), mixc(0x7a8f2a, 0xc9c54a, r() * 0.6 + t * 0.4), true);
  }
  // float bulb
  b.ico(0.02, 0, 0xd6c95a, T(0, 1, 0));
  return b.build();
}

export function seagrass(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.28, d = r() * 0.3, h = 0.6 + r() * 0.7, w = 0.035;
    const ox = Math.cos(a) * d, oz = Math.sin(a) * d;
    const side = V(-Math.sin(a) * w, 0, Math.cos(a) * w);
    const o = V(ox, 0, oz), tip = V(ox + (r() - 0.5) * 0.3, h, oz + (r() - 0.5) * 0.3), mid = o.clone().lerp(tip, 0.5);
    b.quad(o.clone().add(side), mid.clone().add(side), tip, mid.clone().sub(side), mixc(0x2f9a6a, 0x8fe08a, r()), true);
  }
  return b.build();
}

export function clam(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  b.ico(0.4, 1, (p) => mixc(0xb9a7c9, 0xf2e6ff, THREE.MathUtils.clamp(p.y * 3, 0, 1)), T(0, 0.08, 0, 0, 0, 0, 1, 0.32, 0.8), { jitter: 0.08 });
  b.ico(0.4, 1, (p) => mixc(0xb9a7c9, 0xf2e6ff, THREE.MathUtils.clamp(p.y * 2, 0, 1)), T(0, 0.26, -0.18, -0.75, 0, 0, 1, 0.3, 0.8), { jitter: 0.08 });
  b.ico(0.1, 1, glowc(0xfff2fa, 0.9), T(0, 0.18, 0.02), { jitter: 0 });
  return b.build();
}

// ---- the Dry Deep -----------------------------------------------------------------

/** Glow mushroom ~1 m. Pale stem, luminous cap. White glow: tint with instanceColor. */
export function glowShroom(seed: number, tall = false): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const n = tall ? 1 : 3;
  for (let i = 0; i < n; i++) {
    const h = (tall ? 1 : 0.35 + r() * 0.5), x = tall ? 0 : (r() - 0.5) * 0.5, z = tall ? 0 : (r() - 0.5) * 0.5;
    const cr = h * (tall ? 0.5 : 0.42);
    const pts = [V(x, 0, z), V(x + 0.03, h * 0.5, z), V(x + (tall ? 0.08 : 0), h, z)];
    b.tube(pts, h * 0.09, h * 0.05, 5, (p) => mixc(0x8f8fc0, 0xe0e0ff, p.y / h), { jitter: 0.05 });
    b.lathe([[cr * 0.2, h * 0.86], [cr, h * 0.9], [cr * 0.82, h * 1.04], [cr * 0.4, h * 1.14], [0.001, h * 1.17]], 7, (p) => (p.y > h * 0.95 ? glowc(0xffffff, 0.75) : 0xd8d8ff), T(x + (tall ? 0.08 : 0), 0, z), { jitter: 0.07 });
    // gills glow underneath
    b.cone(cr * 0.9, h * 0.1, 7, glowc(0xffffff, 1.3), T(x + (tall ? 0.08 : 0), h * 0.8, z), { jitter: 0.04 });
  }
  return b.build();
}

/** Crystal cluster ~1 m. Tint with instanceColor. */
export function crystal(seed: number, glow = 1): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 5; i++) {
    const h = i === 0 ? 1 : 0.35 + r() * 0.5, rad = h * 0.16;
    const m = T((r() - 0.5) * 0.5 * (i ? 1 : 0), 0, (r() - 0.5) * 0.5 * (i ? 1 : 0), (r() - 0.5) * (i ? 0.9 : 0.2), r() * 6, (r() - 0.5) * (i ? 0.9 : 0.2));
    b.cyl(rad, rad * 0.9, h * 0.75, 5, (p) => glowc(0xffffff, (0.25 + 0.5 * THREE.MathUtils.clamp(p.y / h, 0, 1)) * glow), m, { jitter: 0.12 });
    b.cone(rad, h * 0.3, 5, glowc(0xffffff, 0.9 * glow), m.clone().multiply(T(0, h * 0.75, 0)), { jitter: 0.1 });
  }
  return b.build();
}

/** Lantern flower: a drooping stalk with a glowing bulb. */
export function lanternFlower(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const h = 0.9 + r() * 0.5;
  const pts = [V(0, 0, 0), V(0.05, h * 0.6, 0), V(0.2, h, 0), V(0.38, h * 0.88, 0)];
  b.tube(pts, 0.03, 0.015, 4, 0x4a6a8a);
  b.ico(0.13, 1, glowc(0xffffff, 1.4), T(0.4, h * 0.8, 0, 0, 0, 0, 1, 1.25, 1), { jitter: 0.03 });
  for (let i = 0; i < 3; i++) { const a = i * 2.1; b.quad(V(0, 0, 0), V(Math.cos(a) * 0.3, 0.12, Math.sin(a) * 0.3), V(Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5), V(Math.cos(a + 0.5) * 0.3, 0.1, Math.sin(a + 0.5) * 0.3), 0x3a6a7a, true); }
  return b.build();
}

/** Giant standing kelp tree of the Dry Deep: unit height 1 -> scale to 20-30 m. */
export function kelpTree(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(V(Math.sin(t * 5 + seed) * 0.03, t, Math.cos(t * 4 + seed) * 0.03)); }
  b.tube(pts, 0.022, 0.009, 5, (p) => mixc(0x2a5a5a, 0x4a9a80, p.y), { jitter: 0.08 });
  for (let i = 0; i < 12; i++) {
    const t = 0.18 + (i / 12) * 0.8, a = r() * 6.28, L = 0.1 + r() * 0.08;
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x).multiplyScalar(0.03);
    const o = V(0, t, 0), tip = o.clone().addScaledVector(d, L).add(V(0, -L * 0.25, 0)), mid = o.clone().lerp(tip, 0.5).add(V(0, L * 0.25, 0));
    b.quad(o, mid.clone().add(side), tip, mid.clone().sub(side), mixc(0x2f8a7a, 0x7fe0b0, r()), true);
    if (r() > 0.5) b.ico(0.012, 0, glowc(0x9fffe0, 1.2), T(tip.x, tip.y, tip.z));
  }
  return b.build();
}

/**
 * The cel look's kelp tree, unit height: a pale stem that brightens as it climbs, a lit bud at the tip of every other leaf,
 * and a crown of long leaves arching from its head, so a grove is stems and crowns and not a haze of dots.
 */
export function kelpTreeCel(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(V(Math.sin(t * 5 + seed) * 0.03, t, Math.cos(t * 4 + seed) * 0.03)); }
  const at = (t: number) => V(Math.sin(t * 5 + seed) * 0.03, t, Math.cos(t * 4 + seed) * 0.03);
  b.tube(pts, 0.022, 0.01, 5, (p) => mixc(0x2f6f6a, 0x9ff0c0, p.y * p.y), { jitter: 0.08 });
  const leaf = (o: THREE.Vector3, a: number, L: number, lift: number, w: number, bud: number) => {
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x).multiplyScalar(w);
    const tip = o.clone().addScaledVector(d, L).add(V(0, L * (lift - 0.5), 0)), mid = o.clone().lerp(tip, 0.5).add(V(0, L * 0.3, 0));
    b.quad(o, mid.clone().add(side), tip, mid.clone().sub(side), mixc(0x2f9a7a, 0x8ff0b8, r()), true);
    if (bud > 0) b.octa(bud, glowc(0x9fffe0, 1.3), T(tip.x, tip.y, tip.z));
  };
  for (let i = 0; i < 14; i++) { const t = 0.16 + (i / 14) * 0.74; leaf(at(t), r() * 6.28, 0.08 + r() * 0.07, 0.25, 0.028, i % 2 ? 0.012 : 0); }
  for (let i = 0; i < 6; i++) leaf(at(1), (i / 6) * 6.28 + r() * 0.6, 0.15 + r() * 0.07, 0.75 + r() * 0.3, 0.04, 0.014);
  b.octa(0.02, glowc(0xbfffe8, 1.4), T(at(1).x, 1.012, at(1).z));
  return b.build();
}

/** Stalagmite, unit height. */
export function stalagmite(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  // built up in collars, as dripping water builds it: each hangs a little over the one below and its edge is pale
  // (a bare six-sided cone read as a paper hat beside every path of the Deep)
  const collars = (h: number, rad: number, sides: number, m: THREE.Matrix4): void => {
    const n = 3, pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * (0.92 + r() * 0.12), k = 1 - t; pts.push([rad * k * (i ? 1.12 : 1), h * t], [rad * k * 0.74, h * (t + 0.22 + r() * 0.06)]); }
    pts.push([0.001, h]);
    b.lathe(pts, sides, (p) => { const u = (p.y / h) * n; return mixc(0xffffff, 0xb4b0c4, Math.min(1, (u - Math.floor(u)) * 1.6)); }, m, { wobble: 0.06, jitter: 0.1, grad: [0.8, 1.1] });
  };
  collars(1, 0.28, 6, T());
  if (r() > 0.3) collars(0.55, 0.16, 5, T(0.3, 0, 0.1, 0, 0, -0.15));
  const g = b.build(), tile = new Uint8Array(g.getAttribute('position').count).fill(1 + TILE.deepstone);
  g.setAttribute('aTile', new THREE.BufferAttribute(tile, 1));
  return g;
}

/** Curved rib bone, ~1 unit tall arc. */
export function ribBone(seed: number): THREE.BufferGeometry {
  const b = new Builder(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(V(Math.sin(t * 2.1) * 0.45, Math.sin(t * Math.PI * 0.62) * 1.0, 0)); }
  // (ringed and stained toward the root: plain white it was a peeled stick)
  b.tube(pts, 0.07, 0.025, 5, (p) => mixc(0x9a88a8, 0xf2ecf6, Math.min(1, 0.15 + p.y * 1.5)).multiplyScalar(Math.floor(p.y * 13) % 2 ? 1 : 0.86), { jitter: 0.06 });
  return b.build();
}

/** Hanging glow vine for island roots: hangs down from y = 0 to -1. */
export function hangVine(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 3; i++) {
    const x = (r() - 0.5) * 0.25, z = (r() - 0.5) * 0.25, L = 0.5 + r() * 0.5;
    b.cyl(0.006, 0.01, L, 3, 0x3a7a7a, T(x, -L, z));
    b.octa(0.035, glowc(0xffffff, 1.5), T(x, -L - 0.03, z, 0, 0, 0, 1, 1.6, 1), { jitter: 0 });
    b.octa(0.02, glowc(0xffffff, 1.0), T(x, -L * 0.55, z), { jitter: 0 });
  }
  return b.build();
}

/** Tube worms / spooky fronds of the Hollow. */
export function tubeWorm(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 5; i++) {
    const a = r() * 6.28, d = r() * 0.28, h = 0.5 + r() * 0.7;
    b.cyl(0.035, 0.05, h, 4, (p) => mixc(0x3a2a5a, 0x6a4a9a, p.y / h), T(Math.cos(a) * d, 0, Math.sin(a) * d, (r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25));
    b.cone(0.09, 0.14, 5, glowc(0xffffff, 1.3), T(Math.cos(a) * d, h, Math.sin(a) * d), { jitter: 0.04 });
  }
  return b.build();
}

/** Bare, wind-burnt tree. ~4 m. */
export function deadTree(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const pts = [V(0, 0, 0), V(0.15, 1.4, 0.05), V(-0.1, 2.8, -0.1), V(0.2, 4, 0)];
  b.tube(pts, 0.26, 0.07, 5, (p) => mixc(0x4a3a36, 0x8a7468, p.y / 4), { jitter: 0.1 });
  for (let i = 0; i < 4; i++) {
    const t = 0.4 + i * 0.14, a = r() * 6.28, L = 0.9 + r() * 0.8;
    const o = V(0.05, t * 4, 0);
    b.tube([o, o.clone().add(V(Math.cos(a) * L * 0.5, L * 0.3, Math.sin(a) * L * 0.5)), o.clone().add(V(Math.cos(a) * L, L * 0.75, Math.sin(a) * L))], 0.07, 0.02, 4, 0x6a564c, { jitter: 0.1 });
  }
  return b.build();
}

/** Grass of the Dry Deep: dark blades with glowing tips. Tint with instanceColor. */
export function glowGrass(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  for (let i = 0; i < 6; i++) {
    const a = r() * 6.28, d = r() * 0.25, h = 0.3 + r() * 0.45, w = 0.045;
    const ox = Math.cos(a) * d, oz = Math.sin(a) * d;
    const tip = V(ox + Math.cos(a) * 0.15, h, oz + Math.sin(a) * 0.15);
    const s = V(-Math.sin(a) * w, 0, Math.cos(a) * w);
    const g = new THREE.BufferGeometry();
    const p0 = V(ox, 0, oz).add(s), p1 = V(ox, 0, oz).sub(s);
    g.setAttribute('position', new THREE.Float32BufferAttribute([p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, tip.x, tip.y, tip.z, p1.x, p1.y, p1.z, p0.x, p0.y, p0.z, tip.x, tip.y, tip.z], 3));
    b.add(g, (p) => (p.y > h * 0.6 ? glowc(0xffffff, 0.9) : new THREE.Color(0.35, 0.4, 0.6)), undefined, { jitter: 0.03, smooth: true });
  }
  return b.build();
}

/**
 * A great root or trunk wound of strands (Lanternroot's tap root; gap list r2): fluted along its whole length, the
 * flutes turning slowly round it as they climb, and at the foot each strand runs out over the ground as a buttress
 * root of its own length. `pts` is its spine from the ground up (near upright), `r0` and `r1` its radius at the
 * foot and the top; `gate` keeps a doorway clear: [its angle round the spine, its half width in radians, the radius the
 * skin keeps to there] for the first few metres up. Given `ground`, the strands run out over it as roots, each a fin
 * against the trunk and a ridge no higher than a step beyond, ending where `stop` says or at its own length. Returns the mesh in world space and the colour to give it (`Builder.add(geo, color, undefined,
 * { smooth: true })`): dark in the grooves, paler on the strands' crowns and up its height.
 */
export function woundTrunk(pts: THREE.Vector3[], r0: number, r1: number, o: { strands?: number; turns?: number; flare?: number; reach?: number; dark?: number; light?: number; top?: number; seed?: number; gate?: [number, number, number]; ground?: (x: number, z: number) => number; stop?: (x: number, z: number) => boolean } = {}): { geo: THREE.BufferGeometry; color: (p: THREE.Vector3) => THREE.Color; roots: [number, number][] } {
  const strands = o.strands ?? 7, turns = o.turns ?? 0.55, flareH = o.flare ?? 8, reach = o.reach ?? 7;
  const r = rng(o.seed ?? 5);
  const y0 = pts[0].y, H = Math.max(1e-3, pts[pts.length - 1].y - y0);
  /** the spine at height share `t`: eased from point to point by height */
  const centre = (t: number): THREE.Vector3 => {
    const y = y0 + H * t;
    let k = 0;
    while (k < pts.length - 2 && pts[k + 1].y < y) k++;
    const a = pts[k], b = pts[k + 1], f = Math.min(1, Math.max(0, (y - a.y) / Math.max(1e-3, b.y - a.y))), e = f * f * (3 - 2 * f);
    return V(a.x + (b.x - a.x) * e, y, a.z + (b.z - a.z) * e);
  };
  // each strand its own strength: some roots run far, some stop short
  const amp = Array.from({ length: strands }, () => 0.45 + r() * 0.75), phase = r() * 6.283;
  /** how far out the skin is at angle `th` and height share `t`, and how much of a strand's crown it is (0 groove, 1 crown) */
  const skin = (th: number, t: number): [number, number] => {
    const u = ((th - phase - turns * 6.283 * t) / 6.283) * strands, k = ((Math.floor(u) % strands) + strands) % strands;
    const crown = Math.pow(0.5 + 0.5 * Math.cos((u - Math.floor(u) - 0.5) * 6.283), 0.7);
    const R = r0 + (r1 - r0) * t, foot = Math.pow(Math.max(0, 1 - (t * H) / flareH), 2.4);
    let rad = R * (0.7 + 0.42 * crown) + foot * (o.ground ? R * 0.08 + 0.35 * amp[k] * Math.pow(crown, 2.4) : R * 0.35 + reach * amp[k] * Math.pow(crown, 2.4));
    if (o.gate) {
      const d = Math.abs(Math.atan2(Math.sin(th - o.gate[0]), Math.cos(th - o.gate[0])));
      const g = (1 - THREE.MathUtils.smoothstep(d, o.gate[1], o.gate[1] * 1.8)) * (1 - THREE.MathUtils.smoothstep(t * H, 4, 6.5));
      rad += (Math.min(rad, o.gate[2]) - rad) * g;
    }
    return [rad, crown];
  };
  const RINGS = 28, SEG = strands * 6;
  // more rings near the foot, where the roots turn out
  const tAt = (i: number) => Math.pow(i / RINGS, 1.7);
  const P: THREE.Vector3[][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const t = tAt(i), c = centre(t), row: THREE.Vector3[] = [];
    for (let j = 0; j < SEG; j++) {
      const th = (j / SEG) * 6.283, [rad] = skin(th, t);
      // a root lies down as it runs out: the further out at the foot, the lower
      const out = Math.max(0, rad - (r0 + (r1 - r0) * t) * 1.3);
      row.push(V(c.x + Math.cos(th) * rad, c.y - Math.min(out * 0.22, Math.max(0, c.y - y0) + 0.6), c.z + Math.sin(th) * rad));
    }
    P.push(row);
  }
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) {
    const a = P[i][j], b = P[i][(j + 1) % SEG], c = P[i + 1][j], d = P[i + 1][(j + 1) % SEG];
    tri(a, c, b); tri(b, c, d);
  }
  // With the ground known, each strand runs out over it as a root: a tall fin against the trunk that drops within a
  // metre and a half to a low ridge (ROOT_LOW, under a step) and wanders on to a point. `roots` is where each fin stands,
  // for a collider.
  const roots: [number, number][] = [], gnd = o.ground, c0 = centre(Math.max(0, (gnd ? gnd(pts[0].x, pts[0].z) - y0 : 0) / H));
  const ROOT_LOW = 0.32, FIN = r0 + 1.6;
  if (gnd) for (let k = 0; k < strands; k++) {
    let a0 = phase + ((k + 0.5) / strands) * 6.283;
    if (o.gate) {
      const d = Math.atan2(Math.sin(a0 - o.gate[0]), Math.cos(a0 - o.gate[0]));
      if (Math.abs(d) < o.gate[1] * 1.7) a0 = o.gate[0] + (d < 0 ? -1 : 1) * o.gate[1] * 1.7;
    }
    const ph = r() * 6.283, curl = (turns >= 0 ? 1 : -1) * (0.012 + r() * 0.02), ca = Math.cos(a0), sa = Math.sin(a0);
    const at = (d: number): [number, number] => {
      const e = d - r0, side = Math.sin(e * 0.55 + ph) * 0.11 * e + curl * e * e;
      return [c0.x + ca * d - sa * side, c0.z + sa * d + ca * side];
    };
    let D = r0 + 3 + reach * amp[k] * 0.75;
    if (o.stop) for (let d = r0 + 1; d < D; d += 0.4) { const [x, z] = at(d); if (o.stop(x, z)) { D = d; break; } }
    if (D < FIN + 1) continue;
    const [fx, fz] = at(r0 + 0.6); roots.push([fx, fz]);
    const N = 22, W = 0.75 + amp[k] * 0.4, rows: THREE.Vector3[][] = [];
    for (let i = 0; i <= N; i++) {
      const d = r0 - 0.6 + (D - r0 + 0.6) * Math.pow(i / N, 1.25), u = Math.min(1, Math.max(0, (d - r0) / (D - r0)));
      const [x, z] = at(d), [x1, z1] = at(d + 0.2), tl = Math.hypot(x1 - x, z1 - z) || 1, nx = -(z1 - z) / tl, nz = (x1 - x) / tl;
      const h = (ROOT_LOW + 2.4 * Math.pow(Math.max(0, (FIN - d) / 1.6), 2.2)) * (1 - Math.pow(u, 3) * 0.85);
      const w = W * (1 - u * 0.86) * (1 + 0.5 * Math.max(0, (FIN - d) / 1.6));
      rows.push([[-1, -0.5], [-0.62, h * 0.72], [0, h], [0.62, h * 0.72], [1, -0.5]].map(([q, y]) => {
        const px = x + nx * w * q, pz = z + nz * w * q;
        return V(px, gnd(px, pz) + y, pz);
      }));
    }
    for (let i = 0; i < N; i++) for (let q = 0; q < 4; q++) {
      const a = rows[i][q], b = rows[i][q + 1], c = rows[i + 1][q], d = rows[i + 1][q + 1];
      tri(a, b, c); tri(b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const dark = new THREE.Color(o.dark ?? 0x1a1a44), light = new THREE.Color(o.light ?? 0x55549c), topC = new THREE.Color(o.top ?? 0x7466ac);
  const color = (p: THREE.Vector3): THREE.Color => {
    const t = Math.min(1, Math.max(0, (p.y - y0) / H)), c = centre(t);
    const [rad, crown] = skin(Math.atan2(p.z - c.z, p.x - c.x), t);
    // a root out on the ground: dark where it meets the soil, the strand's own colour along its back
    if (gnd && Math.hypot(p.x - c.x, p.z - c.z) > rad + 0.3) return dark.clone().lerp(light, THREE.MathUtils.smoothstep(p.y - gnd(p.x, p.z), 0.02, ROOT_LOW * 0.8));
    return dark.clone().lerp(light.clone().lerp(topC, t), THREE.MathUtils.smoothstep(crown, 0.25, 0.8));
  };
  return { geo, color, roots };
}
