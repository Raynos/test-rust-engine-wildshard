// Trees and rocks: Schrenk spruce in dark spires on the shady slopes, poplars
// along the water, boulders on the crags and the river bars. Instanced in
// chunks so the frustum and the shadow pass only pay for what is near.
//
// The trees themselves are built in Blender by script and drawn by src/world/trees.ts: this file says where each
// stands and which of its three levels is drawn. The generators below are what stands where the trees' files are
// not there (the tests, which build the world without them).

import * as THREE from 'three';
import { MeshBuilder, col, paintMaterial } from '../gfx/materials.ts';
import { fbm, hash2, lerp, makeRng, smoothstep } from '../core/math.ts';
import type { Engine } from '../../cuts/types.ts';
import { CELL, GRID_MIN, GRID_N, MARSH, SHALLOWS, WATER_Y, baseHeight, farForest, farGrove, getPoi, marshAt, nearCorner, nearLedgeTrack, nearPad, skyRideDist, newSurface } from './layout.ts';
import type { Zone } from './layout.ts';
import { G } from '../gfx/globals.ts';
import { MASK_N, maskData } from './terrain.ts';
import { ROCK_NAMES, outcrops, rockKit, rockMaterial } from './rocks.ts';
import { TREE_UNIFORMS, barkMaterial, leafMaterial, leafShadowMaterial, treeDetail, treeKit, treeLevel } from './trees.ts';
import type { Tree, TreeKit } from './trees.ts';

/** Height of the Wishing Elm, metres. */
const ELM_H = 16;

export interface Placed {
  x: number;
  y: number;
  z: number;
  /** Collision radius at ground level (metres). */
  r: number;
  /** Height in metres. */
  h: number;
  kind: 'spruce' | 'poplar' | 'rock' | 'elm';
}

// ---------------------------------------------------------------- geometry

/**
 * With detail the same tree is built to be stood under: every point of every skirt becomes a bough of its own, a
 * drooping blade with barbed edges round a dark heart, with a ring of lesser boughs between each pair of tiers and
 * dead stubs on the bare trunk. The tips are where the plain build's points are, so the two swap without a jump.
 */
function spruceGeo(tiers: number, sides: number, seed: number, detail = false): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const dr = makeRng(seed + 9173);
  const b = new MeshBuilder();
  /** One bough: from the trunk at height yr out to its tip, half-width w at the widest. */
  const bough = (a: number, len: number, w: number, yr: number, yt: number, cRoot: THREE.Color, cMid: THREE.Color, cTip: THREE.Color, sag = 0.55): void => {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const P = (u: number, v: number, c: THREE.Color): number => {
      const y = lerp(yr, yt, Math.pow(u, 1.7)) - Math.abs(v) * w * sag;
      return b.vert(ca * len * u - sa * w * v, y, sa * len * u + ca * w * v, ca * 0.8 - sa * v * 0.3, 0.5, sa * 0.8 + ca * v * 0.3, c, y * y);
    };
    const R = P(0.03, 0, cRoot);
    const T = P(1, 0, cTip);
    for (const sd of [1, -1]) {
      const p1 = P(0.34 + dr() * 0.08, (0.8 + dr() * 0.2) * sd, cTip);
      const n = P(0.5, 0.36 * sd, cMid);
      const p3 = P(0.74 + dr() * 0.08, (0.52 + dr() * 0.16) * sd, cTip);
      // upper side outward on both halves: the underside is what is seen from beneath, and is painted darker
      if (sd > 0) {
        b.tri(R, p1, n);
        b.tri(R, n, T);
        b.tri(n, p3, T);
      } else {
        b.tri(R, n, p1);
        b.tri(R, T, n);
        b.tri(n, T, p3);
      }
    }
  };
  const bark = col(0x4a3a34);
  const dark = col(0x12302a);
  const mid = col(0x1c4636);
  const tip = col(0x377650);
  // trunk
  const ts = detail ? 7 : Math.max(4, sides - 4);
  // (stood under, the trunk is seen running up into the crown)
  const th = detail ? 0.62 : 0.36;
  const tk = detail ? 0.42 : 0.7;
  for (let i = 0; i < ts; i++) {
    const a0 = (i / ts) * Math.PI * 2;
    const a1 = ((i + 1) / ts) * Math.PI * 2;
    const r = 0.018;
    const v0 = b.vert(Math.cos(a0) * r, -0.01, Math.sin(a0) * r, Math.cos(a0), 0, Math.sin(a0), bark);
    const v1 = b.vert(Math.cos(a1) * r, -0.01, Math.sin(a1) * r, Math.cos(a1), 0, Math.sin(a1), bark);
    const v2 = b.vert(Math.cos(a1) * r * tk, th, Math.sin(a1) * r * 0.7, Math.cos(a1), 0, Math.sin(a1), bark, 0.09);
    const v3 = b.vert(Math.cos(a0) * r * tk, th, Math.sin(a0) * r * 0.7, Math.cos(a0), 0, Math.sin(a0), bark, 0.09);
    b.quad(v0, v3, v2, v1);
  }
  // tiers of drooping boughs: each a skirt whose hem is cut into points
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    // the crown starts over a quarter of the way up: a grown spruce is stood under, not waded through, and its
    // shaft is seen bare against what lies behind it
    const y0 = lerp(0.28, 0.87, Math.pow(f, 0.9));
    const r = lerp(0.17, 0.03, Math.pow(f, 0.82)) * (0.88 + rng() * 0.24);
    const yTop = Math.min(0.99, y0 + lerp(0.2, 0.13, f));
    const twist = rng() * 6.28;
    const cTip = new THREE.Color().lerpColors(mid, tip, 0.3 + rng() * 0.6);
    const apex = b.vert((rng() - 0.5) * 0.012, yTop, (rng() - 0.5) * 0.012, 0, 1, 0, dark, yTop * yTop);
    const n2 = sides * 2;
    const ring: number[] = [];
    const tips: Array<[number, number, number]> = [];
    for (let s = 0; s < n2; s++) {
      const a = twist + (s / n2) * Math.PI * 2;
      const point = s % 2 === 0;
      // bough tips reach out and hang; the notches between them tuck in and up
      const rr = r * (point ? 0.86 + rng() * 0.5 : 0.5 + rng() * 0.16);
      // (the lowest tier's boughs spread more than they hang: the shaft stands bare under them)
      const y = y0 - (point ? rr * (0.3 + rng() * 0.45) * (t === 0 ? 0.1 : lerp(0.6, 1, Math.min(1, f * 3))) : -r * 0.12);
      const c = point ? cTip : mid;
      if (detail && point) {
        tips.push([a, rr, y]);
        ring.push(-1);
      } else ring.push(b.vert(Math.cos(a) * rr, y, Math.sin(a) * rr, Math.cos(a) * 0.88, point ? 0.42 : 0.6, Math.sin(a) * 0.88, detail ? dark : c, y * y));
    }
    if (!detail) {
      for (let s = 0; s < n2; s++) b.tri(apex, ring[(s + 1) % n2], ring[s]);
      continue;
    }
    // the dark heart of the tier, and a bough out to every point
    for (let s = 1; s < n2; s += 2) b.tri(apex, ring[(s + 2) % n2], ring[s]);
    const wK = Math.sin(Math.PI / sides) * 1.05;
    // (and they are narrow and leave the trunk low, so none of them is a flap hung down the front of it)
    for (const [a, rr, y] of tips) bough(a, rr, rr * wK * (t === 0 ? 0.6 : 1), lerp(y0, yTop, t === 0 ? 0.08 + dr() * 0.14 : 0.3 + dr() * 0.25), y, dark, mid, cTip, t === 0 ? 0.2 : 0.55);
    // lesser boughs between this tier and the next
    if (t < tiers - 1) {
      const fm = (t + 0.5) / (tiers - 1);
      const ym = lerp(0.28, 0.87, Math.pow(fm, 0.9));
      const rm = lerp(0.17, 0.03, Math.pow(fm, 0.82)) * 0.8;
      const nb = sides - 1;
      const tw = dr() * 6.28;
      for (let i = 0; i < nb; i++) {
        const len = rm * (0.78 + dr() * 0.34);
        const cT = new THREE.Color().lerpColors(mid, tip, 0.2 + dr() * 0.6);
        bough(tw + ((i + (dr() - 0.5) * 0.5) / nb) * Math.PI * 2, len, len * 0.42, ym + 0.035, ym - len * (0.25 + dr() * 0.4), dark, mid, cT);
      }
    }
  }
  if (detail) {
    // dead stubs on the bare trunk under the lowest boughs
    const grey = col(0x6f6258);
    for (let i = 0; i < 5; i++) {
      const a = dr() * 6.28;
      const y = 0.05 + dr() * 0.1;
      const len = 0.02 + dr() * 0.025;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const e = b.vert(ca * len, y - len * (0.1 + dr() * 0.5), sa * len, ca, 0.3, sa, grey, 0.01);
      const u = b.vert(ca * 0.012, y + 0.004, sa * 0.012, 0, 1, 0, bark);
      const l = b.vert(ca * 0.012 - sa * 0.004, y - 0.004, sa * 0.012 + ca * 0.004, -sa, 0, ca, bark);
      const r2 = b.vert(ca * 0.012 + sa * 0.004, y - 0.004, sa * 0.012 - ca * 0.004, sa, 0, -ca, bark);
      b.tri(u, l, e);
      b.tri(u, e, r2);
      b.tri(l, r2, e);
    }
  }
  // leader
  const top = b.vert(0, 1.03, 0, 0, 1, 0, tip, 1);
  const rr: number[] = [];
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2;
    rr.push(b.vert(Math.cos(a) * 0.018, 0.9, Math.sin(a) * 0.018, Math.cos(a), 0.3, Math.sin(a), mid, 0.8));
  }
  for (let s = 0; s < 4; s++) b.tri(top, rr[(s + 1) % 4], rr[s]);
  return b.build();
}

/**
 * A crown made of paint dabs: many small leaf-cluster kites laid on an
 * ellipsoid, all sharing the ellipsoid's soft normals, so the mass shades as
 * one form while the edge stays leafy.
 */
function dabCrown(
  b: MeshBuilder, rng: () => number, cx: number, cy: number, cz: number, rx: number, ry: number,
  count: number, size: number, dark: THREE.Color, light: THREE.Color, droop = 0.5, shag = 0,
): void {
  const n = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // points on the ellipsoid, fewer on the underside
    const u = rng() * Math.PI * 2;
    const v = Math.acos(1 - rng() * 1.75) ;
    let depth = 0.72 + rng() * 0.3; // some dabs sit inside for body
    // (a shaggy crown: some of its leaves stand out past its outline and some lie deep, so its edge is leaves)
    if (shag > 0) depth += (rng() - 0.35) * shag;
    n.set(Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u));
    p.set(cx + n.x * rx * depth, cy + n.y * ry * depth, cz + n.z * rx * depth);
    // shading normal: ellipsoid normal, lifted
    const sn = n.clone().multiply(new THREE.Vector3(1 / rx, 1 / ry, 1 / rx)).normalize().lerp(up, 0.2).normalize();
    t1.crossVectors(up, n);
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
    t1.normalize();
    t2.crossVectors(n, t1).normalize();
    const s = size * (0.7 + rng() * 0.7);
    const spin = (rng() - 0.5) * 1.2;
    const ax = t1.clone().multiplyScalar(Math.cos(spin)).addScaledVector(t2, Math.sin(spin));
    const ay = t2.clone().multiplyScalar(Math.cos(spin)).addScaledVector(t1, -Math.sin(spin));
    const k = (p.y - (cy - ry)) / (2 * ry);
    c.lerpColors(dark, light, Math.min(1, Math.max(0, k * 0.75 + (depth - 0.72) * 1.1 + (rng() - 0.5) * 0.35)));
    const sw = p.y * p.y;
    // a rounded leaf-cluster: five points around a raised centre
    const cd = c.clone().multiplyScalar(0.8);
    const ctr = b.vert(p.x + n.x * s * 0.12, p.y + n.y * s * 0.12, p.z + n.z * s * 0.12, sn.x, sn.y, sn.z, c, sw);
    const ringI: number[] = [];
    for (let k2 = 0; k2 < 5; k2++) {
      const a2 = (k2 / 5) * Math.PI * 2 + spin;
      const rr = s * (0.42 + rng() * 0.2);
      const ox = Math.cos(a2) * rr ;
      const oy = Math.sin(a2) * rr * 1.25 - (Math.sin(a2) < 0 ? s * droop * 0.3 : 0);
      ringI.push(b.vert(p.x + t1.x * ox + t2.x * oy, p.y + t1.y * ox + t2.y * oy, p.z + t1.z * ox + t2.z * oy, sn.x, sn.y, sn.z, Math.sin(a2) < 0 ? cd : c, sw));
    }
    for (let k2 = 0; k2 < 5; k2++) b.tri(ctr, ringI[k2], ringI[(k2 + 1) % 5]);
    void ax; void ay;
  }
}

function trunk(b: MeshBuilder, r: number, h: number, sides: number, bark: THREE.Color, lean = 0): void {
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const top = bark.clone().multiplyScalar(0.8);
    const v0 = b.vert(Math.cos(a0) * r, -0.01, Math.sin(a0) * r, Math.cos(a0), 0, Math.sin(a0), bark);
    const v1 = b.vert(Math.cos(a1) * r, -0.01, Math.sin(a1) * r, Math.cos(a1), 0, Math.sin(a1), bark);
    const v2 = b.vert(Math.cos(a1) * r * 0.55 + lean, h, Math.sin(a1) * r * 0.55, Math.cos(a1), 0, Math.sin(a1), top, h * h);
    const v3 = b.vert(Math.cos(a0) * r * 0.55 + lean, h, Math.sin(a0) * r * 0.55, Math.cos(a0), 0, Math.sin(a0), top, h * h);
    b.quad(v0, v3, v2, v1);
  }
}

/** A bole through several points, [x, y, z, radius], with a ring at each (the rings lie flat: a bole stands near upright). */
function bole(b: MeshBuilder, pts: Array<[number, number, number, number]>, sides: number, bark: THREE.Color, swell: number[] = []): void {
  // broad bark faces: each side of the bole is a flat face of its own tone from the root to the fork, so the
  // turn of the light down a trunk is an edge between two faces and a trunk in shade still has a side
  // (the edge between two faces wanders from ring to ring; and by `swell`, a part of a side's width for each ring,
  // one face in two widens where it is more than nought and narrows where it is less, the faces between them the
  // other way: so a broad face swells round a bend and is drawn in again toward the fork)
  const wide = (i: number): number => ((((i % sides) + sides) % sides) % 2 === 0 ? 1 : -1);
  const edge = (i: number, k: number): number => {
    const j = i % sides;
    const sw = (swell[k] ?? 0) * (wide(j - 1) - wide(j)) * 0.5;
    const jit = k > 0 ? (hash2(j, k * 13 + sides, 78) - 0.5) * (swell.length ? 0.2 : 0.6) : 0;
    return ((j + sw + jit) / sides) * Math.PI * 2 + (i >= sides ? Math.PI * 2 : 0);
  };
  for (let i = 0; i < sides; i++) {
    const am = ((i + 0.5) / sides) * Math.PI * 2;
    // (a face is never its neighbour's tone, so a trunk in shade still shows the faces it turns to the eye)
    const face = (i % 2 === 0 ? 0.8 : 1.02) + 0.16 * hash2(i, sides, 77);
    let p0 = -1;
    let p1 = -1;
    pts.forEach(([x, y, z, r], k) => {
      const a0 = edge(i, k);
      const a1 = edge(i + 1, k);
      const c = bark.clone().multiplyScalar(lerp(1, 0.8, k / (pts.length - 1)) * face);
      const sw = Math.max(0, y) * y;
      const v0 = b.vert(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, Math.cos(am), 0.15, Math.sin(am), c, sw);
      const v1 = b.vert(x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, Math.cos(am), 0.15, Math.sin(am), c, sw);
      if (k > 0) b.quad(p0, v0, v1, p1);
      p0 = v0;
      p1 = v1;
    });
  }
}

/**
 * A poplar: a bole with a flared foot, a jog and a fork, and a narrow crown of lobes of leaf, each on a bough of its
 * own: five or six set off round the bole, each overlapping the one under it, and a tall one at the top. Where two
 * lobes part, the sky and the bole show. The build's numbers are the tree's own, the same at every detail, so the near tree and the far
 * one are one shape (unit height).
 */
function poplarGeo(detail: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const rng = makeRng(seed);
  const lr = makeRng(seed * 131 + 17);
  const bark = col(0xb8a88c);
  const shade = bark.clone().multiplyScalar(0.78);
  const dark = col(0x3f6e24);
  const light = col(0xb4d455);
  const sides = detail > 1 ? 7 : detail > 0 ? 5 : 4;
  const jogA = lr() * 6.28;
  const jx = Math.cos(jogA) * 0.012;
  const jz = Math.sin(jogA) * 0.012;
  const forkY = 0.2 + lr() * 0.04;
  bole(b, [[0, -0.012, 0, 0.027], [0, 0.012, 0, 0.018], [0, 0.05, 0, 0.0148], [jx * 0.62, 0.096, jz * 0.62, 0.0137], [jx, 0.14, jz, 0.0128], [jx * 0.4, forkY, jz * 0.4, 0.0112]], sides, bark, [0, 0, 0.14, 0.36, 0.3, -0.26]);
  /** Where the bole's heart is at a height. */
  const heart = (y: number): [number, number] => {
    const k = y < 0.14 ? Math.max(0, (y - 0.05) / 0.09) : lerp(1, 0.4, Math.min(1, (y - 0.14) / (forkY - 0.14)));
    return [jx * k, jz * k];
  };
  const per = detail > 1 ? 230 : detail > 0 ? 60 : 12;
  const size = detail > 1 ? 0.0148 : detail > 0 ? 0.037 : 0.1;
  const n = 4 + Math.floor(lr() * 2);
  const a0 = lr() * 6.28;
  // (three low bunches hang close about the fork at unequal heights, each longer than it is wide and a small
  // opening between it and the wood; they come up under the first of the lobes that overlap up the leader, so the
  // crown is one taper from a wide base to a narrow head and no bunch stands out on a bare limb)
  const m = n - 2;
  const LOW_OUT = [0.056, 0.058, 0.05];
  const LOW_Y = [0.335, 0.3, 0.375];
  const LOW_R = [0.042, 0.047, 0.038];
  for (let i = 0; i <= n + 1; i++) {
    const top = i === n + 1;
    const low = i < 3;
    const g = m > 1 ? (i - 3) / (m - 1) : 0.5;
    const a = a0 + (low ? i * 2.2 + (i === 1 ? 0.9 : 0) : i * 2.4) + (lr() - 0.5) * 0.5;
    const out = top ? 0.008 : low ? LOW_OUT[i] * (0.92 + lr() * 0.16) : lerp(0.034, 0.02, g) * (0.8 + lr() * 0.4);
    const x = Math.cos(a) * out;
    const z = Math.sin(a) * out;
    const y = top ? 0.82 : low ? LOW_Y[i] + (lr() - 0.5) * 0.016 : lerp(0.45, 0.67, g) + (lr() - 0.5) * 0.02;
    const r = top ? 0.042 * (0.92 + lr() * 0.16) : low ? LOW_R[i] * (0.92 + lr() * 0.16) : lerp(0.062, 0.05, g) * (0.84 + lr() * 0.32);
    const ry = top ? 0.18 : low ? r * 1.65 : Math.max(r * 1.75, (0.22 / Math.max(1, m - 1)) * 0.62);
    // its bough leaves the bole under it and turns up into the leaf; the top lobe and the highest of the others
    // stand on the fork's two leaders
    // (the lowest lobe's bough is the fork's other arm, a limb of some weight, seen under the crown; the rest
    // leave the leader higher up, inside the leaf)
    const yb = top || low || i === n ? forkY : Math.max(forkY, y - ry * 1.25);
    const [hx, hz] = heart(yb);
    const w = top ? 0.0102 : i === 0 ? 0.0088 : i === 1 ? 0.0072 : i === 2 ? 0.006 : i === n ? 0.0074 : 0.0056;
    const mx = lerp(hx, x, 0.62);
    const mz = lerp(hz, z, 0.62);
    const my = lerp(yb, y, top ? 0.4 : 0.5);
    limb(b, hx, yb - 0.004, hz, mx, my, mz, w, w * 0.7, shade, detail > 1 ? 5 : 4);
    limb(b, mx, my, mz, x * 0.9, y + (top ? ry * 0.1 : -ry * 0.1), z * 0.9, w * 0.7, w * 0.25, shade, detail > 1 ? 5 : 4);
    // a bough's leaves are a bunch with a heart: a dark mass inside the dabs, so sky shows between two boughs and
    // not through one
    const core = new THREE.IcosahedronGeometry(1, detail > 1 ? 1 : 0);
    b.push().translate(x, y - ry * 0.04, z).scale(r * 0.56, ry * 0.64, r * 0.56).add(core, (lp, _ln, out, d) => {
      out.copy(dark).multiplyScalar(0.94);
      const wy = y - ry * 0.04 + lp.y * ry * 0.64;
      d[0] = wy * wy;
    }).pop();
    // (the top lobe's leaves are small and lie close: it is a point, not a hat of loose cards)
    dabCrown(b, rng, x, y, z, r, ry, Math.round(per * (top ? 2.0 : low ? 0.8 : 1)), size * (top ? 0.8 : 1), dark, light, 1.0, top ? 0.2 : 0.34);
  }
  return b.build();
}

/**
 * A clump of reeds: tall blades standing from one foot and leaning apart, a few gone to straw, and cattail
 * heads on their own stalks above them (unit height; a clump stands about 2 m).
 */
function reedGeo(detail: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const rng = makeRng(seed);
  const foot = col(0x3d5626);
  const green = col(0x7c9a3c);
  const pale = col(0xb9c468);
  const straw = col(0xcbb574);
  const head = col(0x5a3920);
  const blades = detail > 0 ? 20 : 8;
  for (let i = 0; i < blades; i++) {
    const a = rng() * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = Math.sqrt(rng()) * 0.13;
    const lean = 0.06 + rng() * 0.2;
    const hgt = 0.55 + rng() * 0.4;
    const w = (0.013 + rng() * 0.011) * (detail > 0 ? 1 : 1.9);
    const px = ca * r0;
    const pz = sa * r0;
    // the blade's width lies across its lean, so it shows its face as it bows
    const tx = -sa;
    const tz = ca;
    const dry = rng() < 0.24;
    const c1 = dry ? straw : green;
    const c2 = dry ? straw.clone().multiplyScalar(1.08) : pale;
    const nx = ca * 0.35;
    const nz = sa * 0.35;
    const ky = hgt * 0.56;
    const kx = px + ca * lean * 0.28;
    const kz = pz + sa * lean * 0.28;
    const ex = px + ca * lean * (0.8 + rng() * 0.7);
    const ez = pz + sa * lean * (0.8 + rng() * 0.7);
    const v0 = b.vert(px - tx * w, -0.02, pz - tz * w, nx, 0.93, nz, foot, 0);
    const v1 = b.vert(px + tx * w, -0.02, pz + tz * w, nx, 0.93, nz, foot, 0);
    const v4 = b.vert(ex, hgt, ez, nx, 0.93, nz, c2, hgt * hgt);
    if (detail > 0) {
      const v2 = b.vert(kx - tx * w * 0.85, ky, kz - tz * w * 0.85, nx, 0.93, nz, c1, ky * ky);
      const v3 = b.vert(kx + tx * w * 0.85, ky, kz + tz * w * 0.85, nx, 0.93, nz, c1, ky * ky);
      b.quad(v0, v1, v3, v2);
      b.tri(v2, v3, v4);
    } else b.tri(v0, v1, v4);
  }
  const heads = detail > 0 ? 2 : 1;
  for (let i = 0; i < heads; i++) {
    const a = rng() * Math.PI * 2;
    const r0 = 0.03 + rng() * 0.1;
    const px = Math.cos(a) * r0;
    const pz = Math.sin(a) * r0;
    const top = 0.84 + rng() * 0.16;
    const lx = Math.cos(a) * 0.05;
    const lz = Math.sin(a) * 0.05;
    // the stalk: a sliver, two ways so it shows from any side
    for (let k = 0; k < 2; k++) {
      const ox = k ? 0.004 : 0;
      const oz = k ? 0 : 0.004;
      const s0 = b.vert(px - ox, 0, pz - oz, 0, 1, 0, foot, 0);
      const s1 = b.vert(px + ox, 0, pz + oz, 0, 1, 0, foot, 0);
      const s2 = b.vert(px + lx, top, pz + lz, 0, 1, 0, green, top * top);
      b.tri(s0, s1, s2);
      if (detail === 0) break;
    }
    // the head: a brown spindle below the tip
    const y0 = top - 0.15;
    const y1 = top - 0.045;
    const f0 = (y0 / top);
    const f1 = (y1 / top);
    const hr = 0.0075;
    const sides = detail > 0 ? 4 : 3;
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2;
      const a1 = ((k + 1) / sides) * Math.PI * 2;
      const q0 = b.vert(px + lx * f0 + Math.cos(a0) * hr, y0, pz + lz * f0 + Math.sin(a0) * hr, Math.cos(a0), 0.3, Math.sin(a0), head, y0 * y0);
      const q1 = b.vert(px + lx * f0 + Math.cos(a1) * hr, y0, pz + lz * f0 + Math.sin(a1) * hr, Math.cos(a1), 0.3, Math.sin(a1), head, y0 * y0);
      const q2 = b.vert(px + lx * f1 + Math.cos(a1) * hr, y1, pz + lz * f1 + Math.sin(a1) * hr, Math.cos(a1), 0.3, Math.sin(a1), head, y1 * y1);
      const q3 = b.vert(px + lx * f1 + Math.cos(a0) * hr, y1, pz + lz * f1 + Math.sin(a0) * hr, Math.cos(a0), 0.3, Math.sin(a0), head, y1 * y1);
      b.quad(q0, q3, q2, q1);
    }
  }
  return b.build();
}

/** A tapering bough from one point to another. */
function limb(b: MeshBuilder, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r0: number, r1: number, bark: THREE.Color, sides = 5): void {
  const d = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize();
  const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(d, u);
  const top = bark.clone().multiplyScalar(0.82);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const n0 = u.clone().multiplyScalar(Math.cos(a0)).addScaledVector(v, Math.sin(a0));
    const n1 = u.clone().multiplyScalar(Math.cos(a1)).addScaledVector(v, Math.sin(a1));
    const v0 = b.vert(ax + n0.x * r0, ay + n0.y * r0, az + n0.z * r0, n0.x, n0.y, n0.z, bark, ay * ay);
    const v1 = b.vert(ax + n1.x * r0, ay + n1.y * r0, az + n1.z * r0, n1.x, n1.y, n1.z, bark, ay * ay);
    const v2 = b.vert(bx + n1.x * r1, by + n1.y * r1, bz + n1.z * r1, n1.x, n1.y, n1.z, top, by * by);
    const v3 = b.vert(bx + n0.x * r1, by + n0.y * r1, bz + n0.z * r1, n0.x, n0.y, n0.z, top, by * by);
    // (wound to face outward: a face seen from behind has its normal turned, and a limb wound the other way took
    // the light of its far side, pale against the sun and dark with it, beside a bole that did not. Its frame
    // turns the other way round its axis from a trunk's, so the same order of corners faced in)
    b.quad(v0, v1, v2, v3);
  }
}

/**
 * The Wishing Elm: one great old tree, as broad as it is tall. A short thick bole, heavy boughs reaching out
 * and up, and a wide domed crown built of many lumps of leaf (unit height; it stands 16 m).
 */
function elmGeo(seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const rng = makeRng(seed);
  const bark = col(0x6e5c48);
  trunk(b, 0.078, 0.08, 9, bark.clone().multiplyScalar(0.85)); // the root flare
  trunk(b, 0.05, 0.46, 9, bark);
  const dark = col(0x2f5a23);
  const light = col(0xa8c852);
  const shade = bark.clone().multiplyScalar(0.62); // boughs under the crown stand in its shadow
  // x, y, z, radius, half height: the dome, then the skirt of lower boughs that hides the forks
  const lumps: Array<[number, number, number, number, number]> = [
    [0, 0.8, 0, 0.27, 0.17],
    [0.3, 0.67, 0.05, 0.22, 0.15],
    [-0.26, 0.69, 0.16, 0.22, 0.15],
    [-0.08, 0.65, -0.31, 0.22, 0.15],
    [0.18, 0.63, 0.3, 0.2, 0.14],
    [-0.33, 0.59, -0.14, 0.19, 0.13],
    [0.28, 0.57, -0.26, 0.19, 0.13],
    [0.46, 0.47, 0.16, 0.15, 0.1],
    [-0.44, 0.45, 0.24, 0.15, 0.1],
    [0.06, 0.47, -0.47, 0.14, 0.1],
    [-0.3, 0.44, -0.36, 0.13, 0.09],
    [0.34, 0.43, 0.38, 0.13, 0.09],
    [0.12, 0.5, 0.14, 0.17, 0.09],
    [-0.14, 0.5, -0.06, 0.17, 0.09],
    [-0.1, 0.46, 0.4, 0.14, 0.09],
    [0.44, 0.43, -0.14, 0.13, 0.09],
  ];
  lumps.forEach(([x, y, z, r, ry], k) => {
    // a bough to each lump: it leaves the bole at its own height, reaches out, then turns up into the leaf
    const y0 = 0.2 + ((k * 7) % 10) * 0.024;
    const out = Math.hypot(x, z);
    const w = 0.008 + r * 0.045;
    const ax = (x / (out || 1)) * 0.03;
    const az = (z / (out || 1)) * 0.03;
    const m1x = x * 0.42 + (rng() - 0.5) * 0.07;
    const m1z = z * 0.42 + (rng() - 0.5) * 0.07;
    const m1y = y0 + (y - y0) * 0.3 + out * 0.06;
    const m2x = x * 0.8 + (rng() - 0.5) * 0.05;
    const m2z = z * 0.8 + (rng() - 0.5) * 0.05;
    const m2y = y0 + (y - y0) * 0.72;
    if (out > 0.08) {
      limb(b, ax, y0, az, m1x, m1y, m1z, w * 1.6, w, shade);
      limb(b, m1x, m1y, m1z, m2x, m2y, m2z, w, w * 0.6, shade);
      limb(b, m2x, m2y, m2z, x * 0.95, y - ry * 0.2, z * 0.95, w * 0.6, w * 0.2, shade);
    }
    dabCrown(b, rng, x, y, z, r, ry, Math.round(230 * (r / 0.22) * (r / 0.22)), 0.036, dark, light, 0.6);
  });
  return b.build();
}

/** A spruce for the far hills: three skirts overlapping from the ground up, a solid notched spire in fifteen triangles. */
function farSpruceGeo(seed: number): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const b = new MeshBuilder();
  const dark = col(0x12302a);
  const mid = col(0x1c4636);
  const tip = col(0x377650);
  const sides = 5;
  const tiers = [[0, 0.5, 0.2], [0.26, 0.78, 0.145], [0.52, 1.02, 0.09]];
  for (const [y0, y1, r] of tiers) {
    const twist = rng() * 6.28;
    const apex = b.vert(0, y1, 0, 0, 1, 0, y1 > 1 ? tip : mid, y1 * y1);
    const ring: number[] = [];
    for (let s = 0; s < sides; s++) {
      const a = twist + (s / sides) * Math.PI * 2;
      const rr = r * (0.85 + rng() * 0.3);
      ring.push(b.vert(Math.cos(a) * rr, y0, Math.sin(a) * rr, Math.cos(a) * 0.88, 0.45, Math.sin(a) * 0.88, s % 2 ? dark : mid, y0 * y0));
    }
    for (let s = 0; s < sides; s++) b.tri(apex, ring[(s + 1) % sides], ring[s]);
  }
  return b.build();
}

/** A poplar for the far plains: a tall leafy column standing on the ground, rounded at the shoulder. */
function farPoplarGeo(seed: number): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const b = new MeshBuilder();
  const dark = col(0x3f6e24);
  const mid = col(0x6f9a3a);
  const light = col(0xa8c852);
  const sides = 6;
  // foot, belly, shoulder: [height, radius, colour]
  const levels: Array<[number, number, THREE.Color]> = [[0.02, 0.028, dark], [0.2, 0.074, dark], [0.62, 0.066, mid]];
  const rings: number[][] = [];
  const tw = rng() * 6.28;
  for (const [y, r, c] of levels) {
    const ring: number[] = [];
    for (let s = 0; s < sides; s++) {
      const a = tw + (s / sides) * Math.PI * 2;
      const rr = r * (0.86 + rng() * 0.28);
      ring.push(b.vert(Math.cos(a) * rr, y + (rng() - 0.5) * 0.04, Math.sin(a) * rr, Math.cos(a), 0.2, Math.sin(a), s % 2 ? c : mid, y * y));
    }
    rings.push(ring);
  }
  const apex = b.vert(0, 1, 0, 0, 1, 0, light, 1);
  for (let s = 0; s < sides; s++) {
    const n = (s + 1) % sides;
    for (let l = 0; l < rings.length - 1; l++) b.quad(rings[l][s], rings[l + 1][s], rings[l + 1][n], rings[l][n]);
    b.tri(apex, rings[2][n], rings[2][s]);
  }
  return b.build();
}

function rockGeo(detail: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  const tmp = new THREE.Vector3();
  const seen = new Map<string, number>();
  const map: number[] = [];
  const base = col(0x5c5c70);
  const warm = col(0x989494);
  const moss = col(0x70803e);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    tmp.fromBufferAttribute(p, i);
    const key = `${tmp.x.toFixed(3)},${tmp.y.toFixed(3)},${tmp.z.toFixed(3)}`;
    let id = seen.get(key);
    if (id === undefined) {
      // chiselled: push vertices onto a few random planes
      let n = 0.72 + 0.5 * fbm(tmp.x * 1.3 + seed, tmp.y * 1.3 + tmp.z * 1.7, 2, seed);
      n *= 1 - 0.18 * Math.round(hash2(Math.round(tmp.x * 3), Math.round(tmp.z * 3), seed));
      const v = new THREE.Vector3(tmp.x * n, Math.max(-0.35, tmp.y * n * 0.78), tmp.z * n);
      const c = new THREE.Color().lerpColors(base, warm, smoothstep(-0.2, 0.8, tmp.y + (n - 0.9)));
      if (tmp.y > 0.55 && hash2(i, seed, 3) > 0.45) c.lerp(moss, 0.55);
      id = b.vert(v.x, v.y, v.z, tmp.x, tmp.y, tmp.z, c);
      pts.push(v);
      seen.set(key, id);
    }
    map.push(id);
  }
  for (let i = 0; i < map.length; i += 3) b.tri(map[i], map[i + 1], map[i + 2]);
  const geo = b.build();
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- scatter

interface Inst {
  x: number;
  y: number;
  z: number;
  rot: number;
  sx: number;
  sy: number;
  tilt: number;
}

/** At the foot of a face: level enough to stand on, with a wall within a few metres. */
function underCliff(zone: Zone, x: number, z: number): boolean {
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    if (zone.slopeAt(x + Math.cos(a) * 5, z + Math.sin(a) * 5) > 0.95) return true;
  }
  return false;
}

const CHUNKS = 8;
// The phone's grid. Its chunks hold a thing's far build only (the richer builds are pools of the nearest), and a
// far build is a few dozen triangles: what the fine grid saved in triangles out of view it paid for in draws, a
// chunk in view a kind (the corner on the phone: 100 draws for 75k triangles of far spruce and rocks). Measured
// on the zone's cameras at 2, 3, 4 and 8 across: 4 has the fewest triangles and 50 fewer draws than 8 at the
// corner; 2 has 35 fewer draws again and 35k to 55k more triangles, which the rim and the lake have no room for.
// 3 since 2026-12-13 (the load lane): at 4 the river camp drew 212 a frame on the phone, over its 200
// 2 since (the load lane, the phone's draw check): see DECISIONS
const CHUNKS_PHONE = 2;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** One instanced mesh holding every tree or rock in `list`. */
function instanced(list: Inst[], geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, i) => {
    _e.set(it.tilt * Math.cos(it.rot * 3), it.rot, it.tilt * Math.sin(it.rot * 3), 'YXZ');
    _q.setFromEuler(_e);
    _p.set(it.x, it.y, it.z);
    _s.set(it.sx, it.sy, it.sx);
    _m.compose(_p, _q, _s);
    im.setMatrixAt(i, _m);
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.matrixAutoUpdate = false;
  return im;
}

/** One draw of a level: a geometry, its material, and what it throws on the shadow map (null: nothing; none given: the plain depth). */
interface Part {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  shadow?: THREE.Material | null;
}
/** A level of a thing: one geometry in the scatter's own material, or several draws (a tree's wood and its leaves). */
type Level = THREE.BufferGeometry | Part[];

class Scatter {
  readonly group = new THREE.Group();
  // (a level's draws share one set of instance matrices: the first mesh of each list owns it)
  private chunks: Array<{ hi: THREE.InstancedMesh[]; lo: THREE.InstancedMesh[]; cx: number; cz: number; r: number }> = [];
  private lodDist: number;
  // the nearest to the camera drawn from a richer build: they leave their chunk (scaled to nothing there) and
  // stand in a small mesh of their own. A scatter may have several such pools, the nearest's first: the few a
  // rider stands under from the near build, and on the phone the next few dozen from the middle one
  private pools: Array<{ meshes: THREE.InstancedMesh[]; in: number; out: number; ids: number[] }> = [];
  private taken = new Set<number>();
  private nearTick = 0;
  private all: Array<{ x: number; z: number; chunk: number; idx: number }> = [];
  private readonly m4 = new THREE.Matrix4();
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private origin: Float32Array[] = [];
  private readonly mat: THREE.Material;
  private readonly engine: Engine | null;

  private parts(level: Level): Part[] {
    return Array.isArray(level) ? level : [{ geo: level, mat: this.mat }];
  }

  /**
   * Draw up to `max` of the instances within `dist` of the camera from `level` instead. Called again with a wider
   * reach, it adds a second pool: the nearest go to the pool of the shorter reach, the next nearest to the other.
   */
  detail(level: Level, mat: THREE.Material, dist: number, max: number, engine: Engine | null): void {
    let first: THREE.InstancedMesh | null = null;
    const meshes = (Array.isArray(level) ? level : [{ geo: level, mat }]).map((p) => {
      const im = new THREE.InstancedMesh(p.geo, p.mat, max);
      if (first) im.instanceMatrix = first.instanceMatrix;
      else first = im;
      im.count = 0;
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      this.group.add(im);
      if (p.shadow !== null) engine?.castShadow(im, p.shadow);
      engine?.culled?.add(im);
      return im;
    });
    const reach = dist * (engine?.quality.lod ?? 1);
    this.pools.push({ meshes, in: reach, out: reach + 4, ids: [] });
    this.pools.sort((a, b) => a.in - b.in);
  }

  /**
   * `hi` within lodDist and `lo` past it. With no `lo`, `hi` is drawn at every distance; with no `hi` yet (a level
   * still being fetched), `lo` is, until setHi brings it. `grid` is how many chunks across the zone is cut into.
   */
  constructor(insts: Inst[], hi: Level | null, lo: Level | null, mat: THREE.Material, lodDist: number, engine: Engine | null, grid = CHUNKS) {
    this.mat = mat;
    this.engine = engine;
    this.lodDist = lodDist * (engine?.quality.lod ?? 1);
    const size = (-GRID_MIN * 2) / grid;
    const buckets: Inst[][] = [];
    for (let i = 0; i < grid * grid; i++) buckets.push([]);
    for (const it of insts) {
      const cx = Math.min(grid - 1, Math.max(0, Math.floor((it.x - GRID_MIN) / size)));
      const cz = Math.min(grid - 1, Math.max(0, Math.floor((it.z - GRID_MIN) / size)));
      buckets[cz * grid + cx].push(it);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    buckets.forEach((list, bi) => {
      if (!list.length) return;
      const mk = (level: Level, cast: boolean): THREE.InstancedMesh[] => {
        let first: THREE.InstancedMesh | null = null;
        return this.parts(level).map((part) => {
          const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
          if (first) im.instanceMatrix = first.instanceMatrix;
          else {
            list.forEach((it, i) => {
              e.set(it.tilt * Math.cos(it.rot * 3), it.rot, it.tilt * Math.sin(it.rot * 3), 'YXZ');
              q.setFromEuler(e);
              p.set(it.x, it.y, it.z);
              s.set(it.sx, it.sy, it.sx);
              m.compose(p, q, s);
              im.setMatrixAt(i, m);
            });
            im.instanceMatrix.needsUpdate = true;
            first = im;
          }
          im.computeBoundingSphere();
          im.matrixAutoUpdate = false;
          this.group.add(im);
          if (cast && part.shadow !== null) engine?.castShadow(im, part.shadow);
          engine?.culled?.add(im);
          return im;
        });
      };
      const hiM = hi ? mk(hi, true) : [];
      const loM = lo ? mk(lo, false) : [];
      const cx = GRID_MIN + ((bi % grid) + 0.5) * size;
      const cz = GRID_MIN + (Math.floor(bi / grid) + 0.5) * size;
      list.forEach((it, i) => this.all.push({ x: it.x, z: it.z, chunk: this.chunks.length, idx: i }));
      this.origin.push(new Float32Array((hiM[0] ?? loM[0]).instanceMatrix.array));
      this.chunks.push({ hi: hiM, lo: loM, cx, cz, r: size * 0.71 });
    });
  }

  /** The level drawn within lodDist, come after the scatter was made: every chunk's instances, where they stand now. */
  setHi(level: Level): void {
    for (const c of this.chunks) {
      if (c.hi.length || !c.lo.length) continue;
      const from = c.lo[0];
      let first: THREE.InstancedMesh | null = null;
      c.hi = this.parts(level).map((part) => {
        const im = new THREE.InstancedMesh(part.geo, part.mat, from.count);
        if (first) im.instanceMatrix = first.instanceMatrix;
        else {
          im.instanceMatrix.array.set(from.instanceMatrix.array);
          im.instanceMatrix.needsUpdate = true;
          first = im;
        }
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        im.visible = false;
        this.group.add(im);
        if (part.shadow !== null) this.engine?.castShadow(im, part.shadow);
        this.engine?.culled?.add(im);
        return im;
      });
    }
  }

  update(cam: THREE.Vector3): void {
    for (const c of this.chunks) {
      const d = Math.hypot(c.cx - cam.x, c.cz - cam.z) - c.r;
      const near = c.hi.length > 0 && (d < this.lodDist || !c.lo.length);
      for (const im of c.hi) im.visible = near;
      for (const im of c.lo) im.visible = !near;
    }
    if (this.pools.length && this.nearTick++ % 6 === 0) this.pickNear(cam);
  }

  private pickNear(cam: THREE.Vector3): void {
    const reach = this.pools[this.pools.length - 1].out;
    const around: Array<[number, number]> = [];
    for (let id = 0; id < this.all.length; id++) {
      const a = this.all[id];
      const dx = a.x - cam.x;
      const dz = a.z - cam.z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const d = Math.hypot(dx, dz);
      if (d < reach) around.push([d, id]);
    }
    around.sort((p, q) => p[0] - q[0]);
    // each pool takes the nearest it has room for of what the pools before it left
    const taken = new Set<number>();
    let changed = false;
    for (const pool of this.pools) {
      const first = pool.meshes[0];
      const max = first.instanceMatrix.count;
      const was = new Set(pool.ids);
      const ids: number[] = [];
      for (const [d, id] of around) {
        if (ids.length >= max) break;
        // one that is already in stays in a little longer, so nothing flickers on the edge
        if (!taken.has(id) && d < (was.has(id) ? pool.out : pool.in)) ids.push(id);
      }
      for (const id of ids) taken.add(id);
      ids.sort((p, q) => p - q);
      if (ids.length === pool.ids.length && ids.every((v, i) => v === pool.ids[i])) continue;
      ids.forEach((id, i) => {
        const a = this.all[id];
        this.m4.fromArray(this.origin[a.chunk], a.idx * 16);
        first.setMatrixAt(i, this.m4);
      });
      for (const im of pool.meshes) im.count = ids.length;
      first.instanceMatrix.needsUpdate = true;
      pool.ids = ids;
      changed = true;
    }
    if (!changed) return;
    // (a tree in any pool is gone from its chunk, and back in it when no pool holds it)
    const touched = new Set<number>();
    const put = (id: number, own: boolean): void => {
      const a = this.all[id];
      const c = this.chunks[a.chunk];
      if (own) this.m4.fromArray(this.origin[a.chunk], a.idx * 16);
      c.hi[0]?.setMatrixAt(a.idx, own ? this.m4 : this.zero);
      c.lo[0]?.setMatrixAt(a.idx, own ? this.m4 : this.zero);
      touched.add(a.chunk);
    };
    for (const id of this.taken) if (!taken.has(id)) put(id, true);
    for (const id of taken) if (!this.taken.has(id)) put(id, false);
    this.taken = taken;
    for (const ci of touched) {
      const hi = this.chunks[ci].hi[0];
      if (hi) hi.instanceMatrix.needsUpdate = true;
      const lo = this.chunks[ci].lo[0];
      if (lo) lo.instanceMatrix.needsUpdate = true;
    }
  }
}

export class Flora {
  readonly group = new THREE.Group();
  readonly placed: Placed[] = [];
  private scatters: Scatter[] = [];
  private readonly engine: Engine;
  /** Work put off to a frame of its own, one piece a frame (the trees' later levels as they land). */
  private later: Array<() => void> = [];
  // a poplar's crown for the shade it throws: where it begins and its half-width, as shares of the tree's height
  // (the old poplars' until the trees' files say theirs)
  private poplarCrown = { from: 0.28, half: 0.085, bole: 0.45 };

  constructor(zone: Zone, engine: Engine) {
    this.engine = engine;
    const q = engine.quality;
    // on the phone a thing's richer build is picked by the thing, the nearest of its kind, and not by the chunk
    const byTree = q.tier === 'phone';
    const trees = treeKit();
    if (trees) this.poplarCrown = { from: trees.trees.poplar.crownFrom, half: (trees.trees.poplar.crownRadius + trees.trees['poplar-b'].crownRadius) * 0.5, bole: 0.8 };
    const s = newSurface();
    const spruce: Inst[][] = [[], [], []];
    const poplar: Inst[][] = [[], []];
    const rocks: Inst[][] = [[], [], []];
    const step = 3.4 / Math.sqrt(q.trees);
    const lim = -GRID_MIN - 4;

    for (let z = -lim; z < lim; z += step) {
      for (let x = -lim; x < lim; x += step) {
        const ix = Math.round(x / step);
        const iz = Math.round(z / step);
        const jx = x + (hash2(ix, iz, 41) - 0.5) * step * 0.95;
        const jz = z + (hash2(ix, iz, 42) - 0.5) * step * 0.95;
        zone.surfaceAt(jx, jz, s);
        const r = hash2(ix, iz, 43);
        if (s.forest > 0.35 && r < s.forest * 0.92 && zone.roadDistAt(jx, jz) > 5.5 && zone.roadLineDistAt(jx, jz) > 5.5 && !nearPad(jx, jz, 3) && !nearLedgeTrack(jx, jz, 3) && skyRideDist(jx, jz) > 5.2 && zone.waterDepthAt(jx, jz) <= 0) {
          const y = zone.heightAt(jx, jz);
          const big = fbm(jx * 0.03, jz * 0.03, 2, 44);
          // shorter and sparser toward the treeline
          const alt = 1 - smoothstep(70, 108, y) * 0.45;
          const h = lerp(8.5, 21, Math.pow(hash2(ix, iz, 45), 1.4) * 0.6 + big * 0.5) * alt;
          const v = Math.floor(hash2(ix, iz, 46) * 3);
          spruce[v].push({ x: jx, y: y - 0.25, z: jz, rot: hash2(ix, iz, 47) * 6.28, sx: h * (0.82 + hash2(ix, iz, 48) * 0.36), sy: h, tilt: (hash2(ix, iz, 49) - 0.5) * 0.08 });
          this.placed.push({ x: jx, y, z: jz, r: 0.3 + h * 0.012, h, kind: 'spruce' });
        }
      }
    }
    // poplars: wet ground along the river and stream
    const pstep = 6.2;
    for (let z = -lim; z < lim; z += pstep) {
      for (let x = -lim; x < lim; x += pstep) {
        const ix = Math.round(x / pstep);
        const iz = Math.round(z / pstep);
        const jx = x + (hash2(ix, iz, 51) - 0.5) * pstep;
        const jz = z + (hash2(ix, iz, 52) - 0.5) * pstep;
        zone.surfaceAt(jx, jz, s);
        const grove = fbm(jx * 0.025 + 7, jz * 0.025, 2, 53);
        const wetOk = s.wet > 0.3 && s.gravel < 0.2 && hash2(ix, iz, 54) < s.wet * smoothstep(0.42, 0.62, grove) * 0.9;
        // the Shallows are named for them: a stand on every bar of shingle and all round the water
        const fordOk = Math.hypot((jx - SHALLOWS.x) / SHALLOWS.rx, (jz - SHALLOWS.z) / SHALLOWS.rz) < 1.42 && hash2(ix, iz, 54) < 0.54;
        if ((wetOk || fordOk) && s.road < 0.1 && zone.heightAt(jx, jz) < 12 && zone.slopeAt(jx, jz) < 0.5 && !nearPad(jx, jz, 4) && zone.roadDistAt(jx, jz) > 10 && zone.roadLineDistAt(jx, jz) > 10 && zone.waterDepthAt(jx, jz) <= 0 && marshAt(jx, jz) < 0.3 && !nearCorner(jx, jz, 3.5)) {
          const y = zone.heightAt(jx, jz);
          const h = lerp(11, 20, hash2(ix, iz, 55));
          // (one of the row by the drove road was drawn as a fir, for a painted look target since retired: 9 m from the
          // lens of the game's first frame it stood as a dark banded column down the picture's left. It is the poplar
          // the row gives it again; what is solid there never changed)
          poplar[Math.floor(hash2(ix, iz, 56) * 2)].push({ x: jx, y: y - 0.2, z: jz, rot: hash2(ix, iz, 57) * 6.28, sx: h * (0.85 + hash2(ix, iz, 58) * 0.4), sy: h, tilt: (hash2(ix, iz, 59) - 0.5) * 0.06 });
          this.placed.push({ x: jx, y, z: jz, r: 0.3 + h * 0.012, h, kind: 'poplar' });
        }
      }
    }
    // reeds: beds standing in the shallows and on the mud of Heron Marsh, open pools left between them
    const reeds: Inst[] = [];
    const rs = 0.95;
    for (let z = MARSH.z - MARSH.rz * 1.3; z < MARSH.z + MARSH.rz * 1.3; z += rs) {
      for (let x = MARSH.x - MARSH.rx * 1.3; x < MARSH.x + MARSH.rx * 1.3; x += rs) {
        const ix = Math.round(x / rs);
        const iz = Math.round(z / rs);
        const jx = x + (hash2(ix, iz, 71) - 0.5) * rs;
        const jz = z + (hash2(ix, iz, 72) - 0.5) * rs;
        if (marshAt(jx, jz) < 0.4) continue;
        const y = zone.heightAt(jx, jz);
        const depth = WATER_Y - y;
        if (depth < -0.26 || depth > 0.44) continue;
        const bed = fbm(jx * 0.085 + 11, jz * 0.085, 2, 73);
        if (hash2(ix, iz, 74) > smoothstep(0.38, 0.54, bed) * 0.92) continue;
        const h = lerp(1.7, 2.7, hash2(ix, iz, 75));
        reeds.push({ x: jx, y: y - 0.08, z: jz, rot: hash2(ix, iz, 76) * 6.28, sx: h * (0.8 + hash2(ix, iz, 77) * 0.5), sy: h, tilt: (hash2(ix, iz, 78) - 0.5) * 0.12 });
      }
    }

    // rocks
    const rstep = 5.2;
    for (let z = -lim; z < lim; z += rstep) {
      for (let x = -lim; x < lim; x += rstep) {
        const ix = Math.round(x / rstep);
        const iz = Math.round(z / rstep);
        const jx = x + (hash2(ix, iz, 61) - 0.5) * rstep;
        const jz = z + (hash2(ix, iz, 62) - 0.5) * rstep;
        if (zone.roadDistAt(jx, jz) < 4 || nearPad(jx, jz, -3) || nearLedgeTrack(jx, jz, 5.5) || skyRideDist(jx, jz) < 5 || nearCorner(jx, jz, 2)) continue;
        zone.surfaceAt(jx, jz, s);
        const r = hash2(ix, iz, 63);
        let size = 0;
        // talus: fallen blocks at the foot of a face (these may lie on the rim of a levelled floor; nothing else may)
        if (r < 0.45 && zone.slopeAt(jx, jz) < 0.6 && underCliff(zone, jx, jz)) size = lerp(0.7, 3.4, Math.pow(hash2(ix, iz, 64), 1.6));
        else if (nearPad(jx, jz, 2)) continue;
        // (not on a face too steep to hold one: boulders hung on the wall under Eagle's Tooth like pillows)
        else if (s.rock > 0.35 && r < 0.3 && zone.slopeAt(jx, jz) < 0.85) size = lerp(1.6, 5.5, Math.pow(hash2(ix, iz, 64), 2));
        else if (s.gravel > 0.5 && r < 0.2) size = lerp(0.25, 1.1, Math.pow(hash2(ix, iz, 64), 2));
        else if (s.alpine > 0.5 && r < 0.035) size = lerp(0.5, 2.0, hash2(ix, iz, 64));
        else if (r < 0.012 && s.forest < 0.3) size = lerp(0.4, 1.5, hash2(ix, iz, 64));
        else if (s.forest > 0.5 && r < 0.05) size = lerp(0.5, 1.6, hash2(ix, iz, 64));
        if (size <= 0) continue;
        const y = zone.heightAt(jx, jz);
        const sy = size * (0.7 + hash2(ix, iz, 65) * 0.7);
        rocks[Math.floor(hash2(ix, iz, 66) * 3)].push({ x: jx, y: y - sy * 0.12, z: jz, rot: hash2(ix, iz, 67) * 6.28, sx: size, sy, tilt: (hash2(ix, iz, 68) - 0.5) * 0.5 });
        if (size > 0.6) this.placed.push({ x: jx, y, z: jz, r: size * 0.82, h: sy, kind: 'rock' });
      }
    }
    // the outcrops on the rock walls (src/world/rocks.ts), with the Blender rocks only
    if (rockKit()) {
      const oc = outcrops(zone, (x, z) => zone.roadDistAt(x, z) < 5 || nearPad(x, z, 2) || nearLedgeTrack(x, z, 5.5) || skyRideDist(x, z) < 5 || nearCorner(x, z, 2));
      oc.insts.forEach((list, v) => rocks[v].push(...list));
      for (const o of oc.solids) this.placed.push({ x: o.x, y: o.y, z: o.z, r: o.r, h: o.h, kind: 'rock' });
    }

    // the far country: spruce standing in the dark stands painted on the foothills and poplar groves out on the
    // river plains, so every skyline is trees
    const SECTORS = 12;
    const far: Inst[][] = [];
    const groves: Inst[][] = [];
    for (let i = 0; i < SECTORS; i++) {
      far.push([]);
      groves.push([]);
    }
    // two rings: trees one by one out to 760 m, then beyond that every mark stands for a clump (twice the spacing,
    // half again the size) so the stands on the far hills keep a toothed skyline out to 1.4 km for a fifth of the count
    const ring = (from: number, reach: number, fade: number, fstep: number, big: number): void => {
      for (let z = -reach; z < reach; z += fstep) {
        for (let x = -reach; x < reach; x += fstep) {
          const ix = Math.round(x / fstep);
          const iz = Math.round(z / fstep);
          const jx = x + (hash2(ix, iz, 81) - 0.5) * fstep * 0.95;
          const jz = z + (hash2(ix, iz, 82) - 0.5) * fstep * 0.95;
          const dsq = Math.max(Math.abs(jx), Math.abs(jz));
          if (dsq < from) continue;
          const y = baseHeight(jx, jz);
          const thin = 1 - smoothstep(fade, reach, dsq);
          const sec = Math.min(SECTORS - 1, Math.floor(((Math.atan2(jx, jz) + Math.PI) / (Math.PI * 2)) * SECTORS));
          const r = hash2(ix, iz, 83);
          const f = farForest(jx, jz, y) * thin;
          if (f >= 0.45 && r < f * 0.94) {
            // (a belt's teeth are lower toward its edge, so it ends before the saddle and does not bridge it)
            const h = lerp(12, 20, hash2(ix, iz, 84)) * big * (0.6 + 0.4 * smoothstep(0.45, 0.8, f));
            far[sec].push({ x: jx, y: y - 1.4 * big, z: jz, rot: hash2(ix, iz, 85) * 6.28, sx: h * (1 + hash2(ix, iz, 86) * 0.45), sy: h, tilt: (hash2(ix, iz, 87) - 0.5) * 0.08 });
            continue;
          }
          const gv = farGrove(jx, jz, y) * thin;
          if (gv > 0.3 && r < gv * 0.6) {
            const h = lerp(11, 19, hash2(ix, iz, 84)) * big;
            groves[sec].push({ x: jx, y: y - 0.8 * big, z: jz, rot: hash2(ix, iz, 85) * 6.28, sx: h * (0.9 + hash2(ix, iz, 86) * 0.4), sy: h, tilt: (hash2(ix, iz, 87) - 0.5) * 0.05 });
          }
        }
      }
    };
    const fstep = 9 / Math.sqrt(q.trees);
    ring(lim + 5, 760, 759, fstep, 1);
    ring(760, 1400, 1150, fstep * 2, 1.3);

    // ---- the Wishing Elm stands alone in the Wolf Meadows, where its ribbons are tied
    const lt = getPoi('lone_tree');
    const elmY = zone.heightAt(lt.x, lt.z);
    this.placed.push({ x: lt.x, y: elmY, z: lt.z, r: 0.95, h: ELM_H, kind: 'elm' });

    this.stampShade();

    if (trees) this.plant(trees, spruce, poplar, far, groves, { x: lt.x, y: elmY - 0.25, z: lt.z, rot: 0.6, sx: ELM_H, sy: ELM_H, tilt: 0 });
    else this.plantOld(spruce, poplar, far, groves, { x: lt.x, y: elmY - 0.25, z: lt.z, rot: 0.6, sx: ELM_H, sy: ELM_H, tilt: 0 });
    {
      const reedMat = paintMaterial({ sway: 0.16, wrap: 0.7, sheen: 0.35, brush: 0.1, brushScale: 0.8, vary: 0.4, doubleSide: true, hand: 'leaf' });
      // (the phone's by the reed: the nearest of them within reach from the full build, the rest the plain one)
      const sc = byTree ? new Scatter(reeds, null, reedGeo(0, 801), reedMat, 42, engine, CHUNKS_PHONE) : new Scatter(reeds, reedGeo(1, 801), reedGeo(0, 801), reedMat, 42, engine);
      if (byTree) sc.detail(reedGeo(1, 801), reedMat, 42, 48, engine);
      this.scatters.push(sc);
      this.group.add(sc.group);
    }
    const rockMat = paintMaterial({ snow: true, wrap: 0.1, sheen: 0.05, brush: 0.2, brushScale: 0.5, vary: 0.25, hand: 'rock' });
    const kit = rockKit();
    const kitMat = kit ? rockMaterial() : null;
    for (let v = 0; v < 3; v++) {
      // the rocks built in Blender (src/world/rocks.ts): the nearest few from the full build, the rest at two levels
      const k = kit?.[ROCK_NAMES[v]];
      // (the phone's: the nearest of a kind within reach from the middle build, the rest the far one, and no full build)
      const sc = !k || !kitMat ? new Scatter(rocks[v], rockGeo(1, 700 + v), rockGeo(0, 700 + v), rockMat, 80, engine) : byTree ? new Scatter(rocks[v], null, k.far, kitMat, 70, engine, CHUNKS_PHONE) : new Scatter(rocks[v], k.mid, k.far, kitMat, 70, engine);
      if (k && kitMat) {
        if (byTree) sc.detail(k.mid, kitMat, 70, 32, engine);
        else sc.detail(k.near, kitMat, 24, 14, engine);
      }
      this.scatters.push(sc);
      this.group.add(sc.group);
    }
  }

  /**
   * The trees built in Blender (src/world/trees.ts): the nearest few of each kind from the near build (wood in its
   * bark, every spray), the rest within reach from the middle build, and past that the far build, crossed cards with
   * the tree's own side view. The far country's stands are the far build. The world is built with the far build
   * alone (the title waits for no more, docs/FEEL.md); the middle and near builds are fetched then and stood in as
   * they land.
   */
  private plant(kit: TreeKit, spruce: Inst[][], poplar: Inst[][], far: Inst[][], groves: Inst[][], elmAt: Inst): void {
    const engine = this.engine;
    const phone = engine.quality.tier === 'phone';
    TREE_UNIFORMS.uA2C.value = engine.quality.msaa > 0 ? 1 : 0;
    const mats = (atlas: 'broadleaf' | 'conifer', bark: 'poplar' | 'spruce', sway: number, spruceLike: boolean): { level: (t: Tree, i: number) => Part[]; wood: THREE.Material; shade: THREE.Material; far: THREE.Material } => {
      const o = { sway, prune: spruceLike, snow: spruceLike };
      const leaf = leafMaterial(kit, atlas, o);
      const leafShadow = leafShadowMaterial(kit, atlas, o);
      const wood = barkMaterial(kit, bark, o);
      return {
        level: (t, i) => {
          const l = t.levels[i];
          const out: Part[] = [];
          // (the wood's shade is the plain depth: a bole hardly moves, and its limbs' shade is inside the leaves')
          if (l?.wood) out.push({ geo: l.wood, mat: wood });
          if (l?.leaf) out.push({ geo: l.leaf, mat: leaf, shadow: leafShadow });
          return out;
        },
        wood,
        shade: leafShadow,
        far: leafMaterial(kit, atlas, { sway: 0 }),
      };
    };
    const conifer = mats('conifer', 'spruce', 0.035, true);
    const broad = mats('broadleaf', 'poplar', 0.07, false);
    // each stand: (the kind, where, the reach of its middle build, the reach and count of its near one, and on
    // the phone how many of it the middle build is drawn for)
    const stands: Array<{ t: Tree; m: typeof conifer; sc: Scatter; mid: number; near: number; max: number; midMax: number }> = [];
    const stand = (t: Tree, m: typeof conifer, insts: Inst[], mid: number, near: number, max: number, midMax: number): void => {
      const sc = new Scatter(insts, null, m.level(t, 2), m.far, mid, engine, phone ? CHUNKS_PHONE : CHUNKS);
      stands.push({ t, m, sc, mid, near, max, midMax });
      this.scatters.push(sc);
      this.group.add(sc.group);
    };
    // (a wood is hundreds of spruce: on the phone tier the middle build gives way to the far one sooner, and the
    // near build is kept for the few trees a rider stands under. The phone's middle build is by the tree, not by
    // the chunk: the nearest of a stand within its reach, and the rest of the stand is the far build. By the chunk,
    // a rider in a wood drew every spruce of the chunks round him from the middle build, in the scene and again in
    // the shadow map: 538k triangles of flora under the cliff, docs/FEEL.md)
    const SPRUCE = ['spruce', 'spruce-b', 'spruce-c'] as const;
    for (let v = 0; v < 3; v++) stand(kit.trees[SPRUCE[v]], conifer, spruce[v], phone ? 62 : 95, 30, phone ? 4 : 16, 48);
    const POPLAR = ['poplar', 'poplar-b'] as const;
    for (let v = 0; v < 2; v++) stand(kit.trees[POPLAR[v]], broad, poplar[v], 90, 34, phone ? 4 : 10, 14);
    stand(kit.trees.elm, broad, [elmAt], 150, 80, 1, 1);
    const farSpruce = kit.trees.spruce.levels[2].leaf;
    const farPoplar = kit.trees.poplar.levels[2].leaf;
    // (each wood drawn for its trees in the lens only: src/core/instance-cull.ts)
    const wood = (im: THREE.InstancedMesh): void => {
      this.group.add(im);
      engine.culled?.add(im);
    };
    if (farSpruce) for (const list of far) if (list.length) wood(instanced(list, farSpruce, conifer.far));
    if (farPoplar) for (const list of groves) if (list.length) wood(instanced(list, farPoplar, broad.far));
    // the bark's program and the leaves' shadow program are made with the world's, not on the frame the middle and
    // near builds land (a frame held a quarter of a second while playing is the load budget's to refuse): until
    // then one instance of a triangle of no size wears each
    const warm = new THREE.BufferGeometry();
    warm.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    warm.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(12), 4, true));
    warm.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    warm.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
    warm.setAttribute('aTree', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
    const wear = (m: THREE.Material, shade?: THREE.Material): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(warm, m, 1);
      im.setMatrixAt(0, new THREE.Matrix4());
      im.frustumCulled = false;
      this.group.add(im);
      if (shade) engine.castShadow(im, shade);
      return im;
    };
    const warmed = [wear(conifer.wood), wear(broad.far, broad.shade)];
    // (a level is stood in a stand a frame, so its landing is six short pieces of work and not one long one)
    void treeLevel(1).then((ok) => {
      if (!ok) return;
      for (const s of stands) this.later.push(() => (phone ? s.sc.detail(s.m.level(s.t, 1), s.m.far, s.mid, s.midMax, engine) : s.sc.setHi(s.m.level(s.t, 1))));
    });
    void treeLevel(0).then((ok) => {
      if (!ok) return;
      for (const s of stands) this.later.push(() => s.sc.detail(s.m.level(s.t, 0), s.m.far, s.near, s.max, engine));
      this.later.push(() => {
        for (const im of warmed) {
          engine.removeShadow(im);
          this.group.remove(im);
        }
        warm.dispose();
      });
    });
  }

  /** The trees as they were generated before the Blender builds: what stands where the trees' files are not there. */
  private plantOld(spruce: Inst[][], poplar: Inst[][], far: Inst[][], groves: Inst[][], elmAt: Inst): void {
    const engine = this.engine;
    const spruceMat = paintMaterial({ sway: 0.035, snow: true, wrap: 0.42, sheen: 0.3, brush: 0.22, brushScale: 0.55, vary: 0.4, doubleSide: true, seeThrough: true, prune: true, hand: 'leaf' });
    const poplarMat = paintMaterial({ sway: 0.07, wrap: 0.6, sheen: 0.55, brush: 0.12, brushScale: 0.8, vary: 0.35, doubleSide: true, seeThrough: true, hand: 'leaf' });
    for (let v = 0; v < 3; v++) {
      const sc = new Scatter(spruce[v], spruceGeo(9, 7, 500 + v), spruceGeo(5, 4, 500 + v), spruceMat, 95, engine);
      sc.detail(spruceGeo(9, 7, 500 + v, true), spruceMat, 30, 18, engine);
      this.scatters.push(sc);
      this.group.add(sc.group);
    }
    const farMat = paintMaterial({ wrap: 0.42, sheen: 0.2, brush: 0.22, brushScale: 0.55, vary: 0.4, doubleSide: true, hand: 'belt' });
    const farGeo = farSpruceGeo(511);
    const groveGeo = farPoplarGeo(512);
    for (const list of far) if (list.length) this.group.add(instanced(list, farGeo, farMat));
    for (const list of groves) if (list.length) this.group.add(instanced(list, groveGeo, farMat));
    {
      const elm = instanced([elmAt], elmGeo(901), paintMaterial({ sway: 0.07, wrap: 0.6, sheen: 0.55, brush: 0.12, brushScale: 0.8, vary: 0.35, doubleSide: true, seeThrough: true, shadedBark: true, hand: 'leaf' }));
      this.group.add(elm);
      engine?.castShadow(elm);
    }
    for (let v = 0; v < 2; v++) {
      const sc = new Scatter(poplar[v], poplarGeo(2, 600 + v), poplarGeo(1, 600 + v), poplarMat, 34, engine);
      this.scatters.push(sc);
      this.group.add(sc.group);
    }
  }

  /** Darken the ground mask under every tree so distant stands sit on the land. */
  private stampShade(): void {
    const d2 = maskData.d2;
    if (!d2) return;
    const ext = (GRID_N - 1) * CELL;
    const m = MASK_N;
    for (const p of this.placed) {
      if (p.kind === 'rock') continue;
      const rad = (p.kind === 'spruce' ? p.h * 0.2 : p.kind === 'elm' ? p.h * 0.5 : p.h * Math.max(0.16, this.poplarCrown.half)) + 0.8;
      const fx = ((p.x - GRID_MIN) / ext) * m;
      const fz = ((p.z - GRID_MIN) / ext) * m;
      const rt = (rad / ext) * m;
      const r = Math.ceil(rt) + 1;
      for (let j = Math.floor(fz) - r; j <= Math.floor(fz) + r; j++) {
        if (j < 0 || j >= m) continue;
        for (let i = Math.floor(fx) - r; i <= Math.floor(fx) + r; i++) {
          if (i < 0 || i >= m) continue;
          const d = Math.hypot(i + 0.5 - fx, j + 0.5 - fz) / rt;
          const v = Math.max(0, 1 - d * d * 0.7) * 255;
          const o = (j * m + i) * 4 + 2;
          if (v > d2[o]) d2[o] = v;
        }
      }
    }
    if (G.uMask2.value) G.uMask2.value.needsUpdate = true;
  }

  update(cam: THREE.Vector3): void {
    TREE_UNIFORMS.uA2C.value = this.engine.quality.msaa > 0 ? 1 : 0;
    // (the trees' normal maps are fetched on a tier that reads them, and not before)
    if (this.engine.quality.tier !== 'phone') treeDetail();
    this.later.shift()?.();
    for (const s of this.scatters) s.update(cam);
    this.shade(G.uSunDir.value);
  }

  private shadeCtx: CanvasRenderingContext2D | null = null;
  private shadeTex: THREE.CanvasTexture | null = null;
  private shadeDir = new THREE.Vector3();

  /**
   * The far tier of the trees' shadows (the graphics bible, 2.1: shadows in tiers, drawn again only when needed).
   * The one shadow map reaches 42 to 56 m from the lens; past it no tree cast anything, and a meadow of poplars
   * stood in even light. Here every standing tree's shadow is drawn on the ground from where it stands, a crown's
   * length and width laid away from the light, into one mask over the zone (0.6 m a texel). The ground and the grass
   * read it where the map has faded (hand.ts). It is drawn again when the light has moved two degrees, which moves
   * the tip of a 20 m tree's noon shadow by about one texel.
   */
  private shade(light: THREE.Vector3): void {
    if (typeof document === 'undefined' || !G.uWorld) return;
    const SIZE = 1024;
    if (!this.shadeCtx) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = SIZE;
      this.shadeCtx = cv.getContext('2d');
      if (!this.shadeCtx) return;
      const tex = new THREE.CanvasTexture(cv);
      tex.flipY = false;
      // (with mips: the ground far off reads it at the mip its marks are the size of, hand.ts)
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.colorSpace = THREE.NoColorSpace;
      // (one channel: the ground and the grass read its red, so it is held as red alone, a quarter of the RGBA)
      tex.format = THREE.RedFormat;
      this.shadeTex = tex;
      G.uTreeShadeTex.value = tex;
      this.shadeDir.set(0, 0, 0);
    }
    if (this.shadeDir.lengthSq() > 0 && this.shadeDir.dot(light) > 0.99939) return;
    this.shadeDir.copy(light);
    const ctx = this.shadeCtx;
    const w = G.uWorld.value as THREE.Vector4;
    const px = (v: number): number => (v - w.x) * w.y * SIZE;
    const m = w.y * SIZE; // texels a metre
    const lh = Math.hypot(light.x, light.z);
    const dx = lh > 1e-4 ? -light.x / lh : 0;
    const dz = lh > 1e-4 ? -light.z / lh : -1;
    // metres of shadow to a metre of height, held to six: a longer one has left the mask's use
    const k = Math.min(6, lh / Math.max(light.y, 0.05));
    const ang = Math.atan2(dz, dx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    for (const t of this.placed) {
      if (t.kind === 'rock') continue;
      const x = px(t.x);
      const z = px(t.z);
      if (t.kind === 'spruce') {
        // a fir: its skirt's own footprint, and a point laid away from the light
        const hw = t.h * 0.15 * m;
        const len = t.h * k * m;
        ctx.beginPath();
        ctx.arc(x, z, hw, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - dz * hw, z + dx * hw);
        ctx.lineTo(x + dx * len, z + dz * len);
        ctx.lineTo(x + dz * hw, z - dx * hw);
        ctx.fill();
      } else {
        // a poplar or the elm: the bole's line, then the crown's oval from where its leaves begin to its top
        const elm = t.kind === 'elm';
        const lo = (elm ? 0.3 : this.poplarCrown.from) * t.h * k * m;
        const hi = t.h * k * m;
        const hw = Math.max(1, (elm ? 0.5 : this.poplarCrown.half) * t.h * m);
        ctx.lineWidth = Math.max(1, (elm ? 1.4 : this.poplarCrown.bole) * m);
        ctx.beginPath();
        ctx.moveTo(x, z);
        ctx.lineTo(x + dx * lo, z + dz * lo);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x + dx * (lo + hi) * 0.5, z + dz * (lo + hi) * 0.5, (hi - lo) * 0.5 + hw, hw, ang, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (this.shadeTex) this.shadeTex.needsUpdate = true;
  }
}
