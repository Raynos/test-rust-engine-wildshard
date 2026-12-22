// The Heartpine: the colossal mana tree at the centre of the zone, rising through every realm.
import * as THREE from 'three';
import { patchMaterial, texPair, tex, LEAF_LIGHT } from '../../cuts/gfx.ts';
import { Geo, tube, card, CELL } from './treegen.ts';
import { MANA, groundHeight } from './layout.ts';
import { mulberry32, lerp } from '../core/noise.ts';

export const HEART = {
  /** trunk radius at height y (smooth part, without root lobes) */
  radius(y: number): number {
    const t = Math.min(1, Math.max(0, y) / 236);
    const base = lerp(MANA.trunkR, 4.5, Math.pow(t, 0.8));
    const flare = y < 26 ? 11 * Math.pow(1 - Math.max(y, 0) / 26, 2.2) : 0;
    return base + flare;
  },
  crownBase: 138,
  top: 246,
  // The bark as actually built (all heights relative to the tree's base). The Heartwood lives inside:
  // a burl swells around the heart chamber, and above the elven realm the trunk opens into the crown
  // cup, a bowl of living wood 66 m across whose rim (rimY) rings the final arena.
  burlY: 95, burlH: 14, burlAmp: 5.5,
  cupY0: 150, rimY: 211.7, rimR: 33,
  /** 0..1 how far into the crown cup's flare height y is */
  cupT(y: number): number { return Math.pow(Math.min(1, Math.max(0, (y - HEART.cupY0) / (HEART.rimY - HEART.cupY0))), 2.2); },
  /** exterior radius at height y including the heart burl and the crown cup (no root lobes) */
  outer(y: number): number {
    const r = HEART.radius(y), u = (y - HEART.burlY) / HEART.burlH;
    const burl = Math.abs(u) < 1 ? HEART.burlAmp * (1 - u * u) * (1 - u * u) : 0;
    return r + burl + (HEART.rimR - r) * HEART.cupT(y);
  },
  /** trunk centreline offset [x, z] at height y */
  axis(y: number): [number, number] { return [Math.sin(y * 0.02) * 2.2 * (y / 240), Math.cos(y * 0.017) * 2.2 * (y / 240)]; },
  /** radius multiplier of the bark at tube angle a (direction (cos a, 0, -sin a)) and height y: root lobes and wobble */
  shape(a: number, y: number): number {
    const lob = 1.3;
    const f = y < 30 ? Math.pow(1 - Math.max(y, -2) / 30, 1.5) : 0;
    const wob = (1 - HEART.cupT(y)) * (0.035 * Math.sin(a * 9 + y * 0.11) + 0.02 * Math.sin(a * 23 + y * 0.3));
    return 1 + f * (0.34 * Math.sin(a * 7 + lob) + 0.2 * Math.sin(a * 11 + lob * 2.1) + 0.1 * Math.sin(a * 17)) + wob;
  },
};

/** Hollow collider for the trunk (world space): a lathe just inside the bark, root lobes, burl and cup
 *  included, open at the cup rim. Solid to walkers and bullets from outside, walkable inside. */
export function trunkShell(): { vertices: Float32Array; indices: Uint32Array } {
  const gy = groundHeight(MANA.x, MANA.z), segs = 56, ys: number[] = [];
  for (let y = -12; y < HEART.rimY; y += y < 30 ? 1.5 : 3) ys.push(y);
  ys.push(HEART.rimY);
  const v = new Float32Array(ys.length * segs * 3), idx: number[] = [];
  ys.forEach((y, i) => {
    const [ax, az] = HEART.axis(y), r = HEART.outer(y) * 0.985;
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2, rr = r * HEART.shape(a, y), o = (i * segs + k) * 3;
      v[o] = MANA.x + ax + Math.cos(a) * rr; v[o + 1] = gy + y; v[o + 2] = MANA.z + az - Math.sin(a) * rr;
      if (i > 0) { const p = (i - 1) * segs, c = i * segs, k1 = (k + 1) % segs; idx.push(p + k, p + k1, c + k, p + k1, c + k1, c + k); }
    }
  });
  return { vertices: v, indices: Uint32Array.from(idx) };
}

/** (x, y, z) is inside the bark as trunkShell() builds it (world space): in the Heartwood's hollows or
 *  in the wood round them (heartwood.ts heartRock tells which). Above the cup rim it is open sky. */
export function insideBark(x: number, y: number, z: number): boolean {
  const gy = groundHeight(MANA.x, MANA.z), h = y - gy;
  if (h < -12 || h > HEART.rimY) return false;
  const [ax, az] = HEART.axis(h), dx = x - MANA.x - ax, dz = z - MANA.z - az, r = Math.hypot(dx, dz);
  if (r > HEART.outer(h) * 1.6) return false;
  return r < HEART.outer(h) * 0.985 * HEART.shape(Math.atan2(-dz, dx), h);
}

/** Is a crown-local point inside the crown cup's wood or the open arena above it (no foliage there)? */
function inCup(x: number, y: number, z: number): boolean {
  if (y < HEART.cupY0 - 6) return false;
  const [ax, az] = HEART.axis(Math.min(y, HEART.rimY)), r = Math.hypot(x - ax, z - az);
  return y > HEART.rimY - 4 ? r < HEART.rimR + 3 : r < HEART.outer(y) + 1;
}

/** Foliage-free capsules (world space: a, b, radius) for structures built into the crown. Cards that
 *  would sweep through one are left out; the random sequence is unchanged so the rest stays put.
 *  Filled at import time by the realms that build into the tree (canopy.ts). */
export const HEART_CLEAR: { a: [number, number, number]; b: [number, number, number]; r: number }[] = [];
function cleared(c: THREE.Vector3, dir: THREE.Vector3, len: number, ox: number, oy: number, oz: number): boolean {
  for (let i = 0; i <= 3; i++) {
    const t = (i / 3) * len, px = c.x + dir.x * t + ox, py = c.y + dir.y * t + oy, pz = c.z + dir.z * t + oz;
    for (const q of HEART_CLEAR) {
      const ux = q.b[0] - q.a[0], uy = q.b[1] - q.a[1], uz = q.b[2] - q.a[2];
      const l2 = ux * ux + uy * uy + uz * uz;
      const f = l2 > 0 ? Math.max(0, Math.min(1, ((px - q.a[0]) * ux + (py - q.a[1]) * uy + (pz - q.a[2]) * uz) / l2)) : 0;
      const dx = px - q.a[0] - ux * f, dy = py - q.a[1] - uy * f, dz = pz - q.a[2] - uz * f;
      const rr = q.r + len * 0.3;
      if (dx * dx + dy * dy + dz * dz < rr * rr) return true;
    }
  }
  return false;
}

/** The collider paths are also needed by the cave mesher before a tree has
 * been drawn. Use the same seed and samples in either construction order. */
export function heartRoots(rnd = mulberry32(4242),
  draw?: (points: THREE.Vector3[], radii: number[]) => void): number[] {
  const gy = groundHeight(MANA.x, MANA.z), samples: number[] = [];
  for (let i = 0; i < 13; i++) {
    const a0 = (i / 13) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    const L = 38 + rnd() * 34;
    const rp: THREE.Vector3[] = [], rr: number[] = [];
    let a = a0;
    const r0 = 3.4 + rnd() * 2.2;
    for (let k = 0; k <= 9; k++) {
      const u = k / 9;
      const d = MANA.trunkR * 0.75 + L * u;
      a += (rnd() - 0.5) * 0.22;
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      const rad = lerp(r0, 0.35, Math.pow(u, 0.75));
      const lift = k === 0 ? 9 : Math.sin(u * 9 + i) * 0.6 * (1 - u);
      const y = groundHeight(MANA.x + x, MANA.z + z) - gy + rad * (0.35 - 0.75 * u) + lift * (k === 0 ? 1 : 0.7) + (k === 1 ? 3.2 : 0);
      rp.push(new THREE.Vector3(x, y, z)); rr.push(rad);
      samples.push(MANA.x + x, gy + y, MANA.z + z, rad);
    }
    draw?.(rp, rr);
  }
  return samples;
}

export class Heartpine {
  /** Ends of the foliage on each limb, before any cards are reordered. */
  readonly boughEnds: number[] = [];
  readonly group = new THREE.Group();
  readonly leafMat: THREE.MeshStandardMaterial;
  readonly barkMat: THREE.MeshStandardMaterial;
  /** root tubes for physics: [x,y,z,r] samples */
  readonly rootSamples: number[];
  readonly limbTips: THREE.Vector3[] = [];
  /** the most recently built tree (the Heartwood reads its root samples) */
  static last: Heartpine | null = null;

  constructor() {
    Heartpine.last = this;
    const rnd = mulberry32(4242);
    const bark = new Geo(), leaf = new Geo();
    const gy = groundHeight(MANA.x, MANA.z);
    // --- trunk: flared root lobes, the heart burl, then the crown cup opening at the rim (no cap) ----
    const ys = [-8, -3, 0, 2, 4, 7, 11, 16, 22, 30, 42, 56, 72, 81, 86, 90, 94, 98, 102, 106, 110, 116, 124, 138, 150, 158, 166, 174, 181, 187, 192, 196.5, 200.5, 204, 207, 209.3, 211, HEART.rimY];
    const pts = ys.map((y) => { const [x, z] = HEART.axis(y); return new THREE.Vector3(x, y, z); });
    const t0 = bark.count;
    tube(bark, pts, ys.map((y) => HEART.outer(y)), {
      segs: 44, uRep: 12, vScale: 1 / 9, cap: false,
      shape: (a, _i, y) => HEART.shape(a, y),
      color: (_i, y, c) => { const m = 0.6 + 0.4 * Math.min(1, Math.max(0, y) / 40); c[0] = m; c[1] = m; c[2] = m * 0.97; },
    });
    // tilt the trunk normals by the profile slope so the burl and the cup's underside shade correctly
    for (let i = 0; i < ys.length; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(ys.length - 1, i + 1);
      const slope = (HEART.outer(ys[i1]) - HEART.outer(ys[i0])) / (ys[i1] - ys[i0]);
      for (let k = 0; k <= 44; k++) {
        const o = (t0 + i * 45 + k) * 3, n = bark.nor;
        const l = Math.hypot(n[o], n[o + 2], slope);
        n[o] /= l; n[o + 2] /= l; n[o + 1] = -slope / l;
      }
    }
    // --- great roots snaking over the ground ---------------------------------------------------
    this.rootSamples = heartRoots(rnd, (rp, rr) => {
      tube(bark, rp, rr, { segs: 12, uRep: 2, vScale: 1 / 6, cap: true, color: (_j, _y, c) => { c[0] = 0.62; c[1] = 0.62; c[2] = 0.6; } });
    });
    // --- the crown: great boughs + foliage clouds ----------------------------------------------
    const tint = [0.58, 0.68, 0.42];
    const base = new THREE.Vector3(), radial = new THREE.Vector3(), tang = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    const cloud = (c: THREE.Vector3, size: number, shade: number, n: number) => {
      for (let k = 0; k < n; k++) {
        const az = rnd() * 6.283, el = (rnd() - 0.35) * 0.9;
        dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        side.crossVectors(UP, dir).normalize(); side.applyAxisAngle(dir, (rnd() - 0.5) * 1.2);
        nrm.copy(UP).multiplyScalar(0.7).addScaledVector(dir, 0.6).normalize();
        const s = size * (0.75 + rnd() * 0.5);
        const cell = rnd() < 0.7 ? CELL.spruce : CELL.spruce;
        if (HEART_CLEAR.length && cleared(c, dir, s, MANA.x, gy, MANA.z)) continue;
        if (inCup(c.x, c.y, c.z) || inCup(c.x + dir.x * s * 0.5, c.y + dir.y * s * 0.5, c.z + dir.z * s * 0.5) || inCup(c.x + dir.x * s, c.y + dir.y * s, c.z + dir.z * s)) continue;
        card(leaf, c, dir, side, { cell, len: s, width: s * 0.9, bend: 0.22, segs: 2, nrm, tint, ao0: 0.42 * shade, ao1: shade, wind: 0.5 });
      }
    };
    // A rim tree's foliage, seen from the Crown at twenty metres: a mass of boughs, each a card five to seven
    // metres long, packed in a ball and darker toward its heart. (One card per bough of a cloud twenty metres
    // across read from the arena as a fan of flat sheets.)
    const M = mulberry32(7741);
    const mass = (c: THREE.Vector3, size: number, shade: number, n: number) => {
      const o = new THREE.Vector3(), q = new THREE.Vector3();
      for (let k = 0; k < n * 5; k++) rnd();   // (the dice the cloud it replaces would have thrown: every limb after this one stays where it was)
      for (let k = 0; k < n * 5; k++) {
        const az = M() * 6.283, el = (M() - 0.4) * 1.6, rr = size * 0.42 * Math.cbrt(M());
        o.set(Math.sin(az) * Math.cos(el), Math.sin(el) * 0.62, Math.cos(az) * Math.cos(el)).multiplyScalar(rr); q.copy(c).add(o);
        dir.set(o.x, 0, o.z); if (dir.lengthSq() < 0.01) dir.set(Math.sin(az), 0, Math.cos(az)); dir.normalize(); dir.y = -0.22 + (M() - 0.5) * 0.3; dir.normalize();
        side.crossVectors(UP, dir).normalize(); side.applyAxisAngle(dir, (M() - 0.5) * 0.7);
        nrm.copy(UP).multiplyScalar(0.75).addScaledVector(dir, 0.55).normalize();
        const s2 = size * 0.34 * (0.75 + M() * 0.5), deep = rr / (size * 0.42), sh = shade * lerp(0.5, 1.0, deep) * lerp(0.72, 1.0, Math.max(0, Math.min(1, 0.5 + o.y / (size * 0.3))));
        if (HEART_CLEAR.length && cleared(q, dir, s2, MANA.x, gy, MANA.z)) continue;
        if (inCup(q.x, q.y, q.z) || inCup(q.x + dir.x * s2, q.y + dir.y * s2, q.z + dir.z * s2)) continue;
        card(leaf, q, dir, side, { cell: CELL.spruce, len: s2, width: s2 * 0.8, bend: 0.25, segs: 2, nrm, tint, ao0: 0.45 * sh, ao1: sh, wind: 0.5 });
      }
    };
    // Keep the separate limbs and the dense masses by the rim apart. They share
    // the trunk's coordinate system, so the paths through the crown stay open.
    const endMass = () => {
      if (leaf.count > (this.boughEnds.at(-1) ?? 0)) this.boughEnds.push(leaf.count);
    };
    const limbs = 22;
    for (let i = 0; i < limbs; i++) {
      const t = (i + rnd() * 0.6) / limbs;
      const y = lerp(HEART.crownBase - 14, HEART.top - 22, Math.pow(t, 0.85));
      const az = i * 2.399 + rnd() * 0.4;
      const L = lerp(96, 26, Math.pow(t, 0.9)) * (0.82 + rnd() * 0.36);
      const el = lerp(0.12, 0.7, t);
      radial.set(Math.sin(az), 0, Math.cos(az)); tang.crossVectors(UP, radial);
      const r0 = Math.min(HEART.radius(y) * 0.5, 4.4);
      const lp: THREE.Vector3[] = [], lr: number[] = [];
      const bendA = (rnd() - 0.5) * 0.7;
      for (let k = 0; k <= 7; k++) {
        const u = k / 7;
        const d = HEART.radius(y) * 0.4 + L * u;
        base.set(0, y, 0).addScaledVector(radial, d * Math.cos(el)).addScaledVector(tang, Math.sin(u * 2.4) * L * 0.16 * bendA);
        base.y += d * Math.sin(el) * (1 - 0.35 * u) - Math.sin(u * Math.PI) * L * 0.04 + u * u * L * 0.1;
        lp.push(base.clone()); lr.push(lerp(r0, 0.35, Math.pow(u, 0.6)));
      }
      // Limbs that would cross the open arena above the cup's floor grow from its rim instead.
      const [rx, rz] = HEART.axis(HEART.rimY);
      const rim = lp.some((p, k) => Math.hypot(p.x - rx, p.z - rz) < HEART.rimR - 0.5 && p.y + lr[k] > HEART.rimY - 2.2);
      if (rim) for (let k = 0; k <= 7; k++) {
        const u = k / 7, d = HEART.rimR - 1.2 + L * 0.85 * u;
        lp[k].set(rx, HEART.rimY - 0.3, rz).addScaledVector(radial, d * Math.cos(el)).addScaledVector(tang, Math.sin(u * 2.4) * L * 0.16 * bendA);
        lp[k].y += L * 0.85 * u * Math.sin(el) * (1 - 0.35 * u) - Math.sin(u * Math.PI) * L * 0.03 + u * u * L * 0.08;
        lr[k] = lerp(Math.min(r0, 2.2), 0.35, Math.pow(u, 0.6));
      }
      // The part of a limb inside the bark is never seen, but above the elven realm the Heartwood is
      // hollow: those limbs start just under the bark (a thin root inside, full girth where they exit).
      let tp = lp, tr = lr;
      if (rim) {
        tp = [base.set(rx, HEART.rimY - 1.5, rz).addScaledVector(radial, HEART.rimR - 4.4).clone(), ...lp]; tr = [0.3, ...lr];
      } else if (y > 145) {
        const out = (p: THREE.Vector3) => { const [ax, az] = HEART.axis(p.y); return Math.hypot(p.x - ax, p.z - az) - (HEART.outer(p.y) - 0.3); };
        let k = 1; while (k < 7 && out(lp[k]) < 0) k++;
        let lo = 0, hi = 1;
        for (let it = 0; it < 20; it++) { const m = (lo + hi) / 2; if (out(base.lerpVectors(lp[k - 1], lp[k], m)) < 0) lo = m; else hi = m; }
        const e = new THREE.Vector3().lerpVectors(lp[k - 1], lp[k], hi), re = lerp(lr[k - 1], lr[k], hi);
        const s = e.clone().addScaledVector(base.subVectors(lp[k], lp[k - 1]).normalize(), -1.6);
        tp = [s, e, ...lp.slice(k)]; tr = [0.3, re, ...lr.slice(k)];
      }
      tube(bark, tp, tr, { segs: 10, uRep: 2, vScale: 1 / 7, cap: true, color: (_j, _y, c) => { c[0] = 0.8; c[1] = 0.79; c[2] = 0.76; } });
      this.limbTips.push(lp[7].clone());
      const shade = lerp(0.6, 1.0, t);
      // From the Crown a rim limb is a tree standing on the arena's edge, and it was a bare tapered pole under
      // foliage cards the size of a house. It gets a foot of roots that grip the rim and whorls of boughs with
      // needle sprays laid along them, as the forest's firs have. (Dice of its own: nothing else moves.)
      if (rim) {
        const D = mulberry32(900 + i * 17), bc = (_j: number, _y: number, c: number[]): void => { c[0] = 0.8; c[1] = 0.79; c[2] = 0.76; };
        const foot = lp[0], o1 = new THREE.Vector3(), sd = new THREE.Vector3(), up1 = new THREE.Vector3(0, 1, 0), nUp = new THREE.Vector3(0, 1, 0);
        for (let b = 0; b < 6; b++) {
          const ba = az + (b / 6) * 6.283 + 0.4 + D() * 0.3; o1.set(Math.sin(ba), 0, Math.cos(ba));
          const reach = lr[0] * (2.2 + D() * 0.9) * (o1.dot(radial) < -0.3 ? 0.55 : 1);   // short on the arena's side
          tube(bark, [foot.clone().addScaledVector(up1, 3.4 + D()).addScaledVector(o1, lr[0] * 0.6), foot.clone().addScaledVector(up1, 1.3).addScaledVector(o1, lr[0] * 1.35), foot.clone().addScaledVector(up1, -0.5).addScaledVector(o1, reach)], [lr[0] * 0.5, lr[0] * 0.44, lr[0] * 0.2], { segs: 7, uRep: 1, vScale: 1 / 4, color: bc });
        }
        for (let w = 0; w < 12; w++) {
          const f = (0.05 + w * 0.05) * 7, k0 = Math.floor(f), ft = f - k0;
          const c = lp[k0].clone().lerp(lp[k0 + 1], ft), rr = lerp(lr[k0], lr[k0 + 1], ft);
          for (let b = 0; b < 5; b++) {
            const ba = w * 1.3 + (b / 5) * 6.283 + D() * 0.5; o1.set(Math.sin(ba), 0, Math.cos(ba));
            const bl = lerp(12, 6, w / 11) * (0.8 + D() * 0.4);
            const p0 = c.clone().addScaledVector(o1, rr * 0.8), p1 = p0.clone().addScaledVector(o1, bl * 0.5), p2 = p0.clone().addScaledVector(o1, bl);
            p1.y -= bl * 0.1; p2.y -= bl * 0.04;                                   // a bough sags from its weight and lifts at the tip
            if (Math.hypot(p2.x - rx, p2.z - rz) < HEART.rimR - 4 && p2.y < HEART.rimY + 4.5) continue;   // not across the arena at head height
            tube(bark, [p0, p1, p2], [rr * 0.2 + 0.09, 0.15, 0.05], { segs: 5, uRep: 1, vScale: 1 / 4, color: bc });
            sd.crossVectors(up1, o1).normalize();
            for (let q = 0; q < 4; q++) {
              const uu = 0.28 + q * 0.22, pc = p0.clone().lerp(p2, uu); pc.y -= Math.sin(uu * Math.PI) * bl * 0.07;
              for (const sg of [-1, 1]) {
                dir.copy(o1).multiplyScalar(0.55).addScaledVector(sd, sg * 0.8); dir.y -= 0.12; dir.normalize();
                side.crossVectors(up1, dir).normalize();
                card(leaf, pc, dir, side, { cell: CELL.spruce, len: bl * 0.42, width: bl * 0.34, bend: 0.25, segs: 2, nrm: nUp, tint, ao0: 0.5 * shade, ao1: shade, wind: 0.5 });
              }
            }
            dir.copy(o1); dir.y -= 0.1; dir.normalize(); side.crossVectors(up1, dir).normalize();
            card(leaf, p0.clone().lerp(p2, 0.82), dir, side, { cell: CELL.spruce, len: bl * 0.5, width: bl * 0.4, bend: 0.25, segs: 2, nrm: nUp, tint, ao0: 0.5 * shade, ao1: shade, wind: 0.5 });
          }
        }
      }
      endMass();
      for (let k = 2; k <= 7; k++) {
        const u = k / 7;
        const size = lerp(15, 21, u) * (0.8 + rnd() * 0.4) * (rim && k <= 4 ? 0.5 : 1);   // (a rim limb's low foliage is its boughs, below)
        (rim ? mass : cloud)(lp[k].clone().add(new THREE.Vector3(0, 1.5, 0)), size, shade, k === 7 ? 9 : 6);
        // secondary branchlets
        for (const sgn of [-1, 1]) {
          if (rnd() < 0.25) continue;
          const sl = L * (0.16 + rnd() * 0.14) * (1.1 - u * 0.5);
          const p0 = lp[k].clone();
          const p1 = p0.clone().addScaledVector(tang, sgn * sl * 0.8).addScaledVector(radial, sl * 0.45).add(new THREE.Vector3(0, sl * 0.2, 0));
          tube(bark, [p0, p0.clone().lerp(p1, 0.5).add(new THREE.Vector3(0, sl * 0.06, 0)), p1], [lr[k] * 0.55, lr[k] * 0.32, 0.18], { segs: 6, uRep: 1, vScale: 1 / 5, color: (_j, _y, c) => { c[0] = 0.8; c[1] = 0.79; c[2] = 0.76; } });
          (rim ? mass : cloud)(p1, size * 0.85, shade * 0.95, 5);
          (rim ? mass : cloud)(p0.clone().lerp(p1, 0.55), size * 0.7, shade * 0.85, 3);
        }
        if (rim && k % 2 === 1) endMass();
      }
      endMass();
    }
    cloud(new THREE.Vector3(0, HEART.top - 6, 0), 24, 1.05, 12);
    cloud(new THREE.Vector3(0, HEART.top - 20, 0), 22, 1.0, 10);

    endMass();

    // --- materials -----------------------------------------------------------------------------
    const bp = texPair('bark_old');
    const bm = new THREE.MeshStandardMaterial({ map: bp.map, normalMap: bp.nra, roughness: 1, vertexColors: true });
    bm.normalScale.setScalar(1.3);
    this.barkMat = patchMaterial(bm, {
      nra: true, canopy: true, key: 'heartbark',
      fragmentPars: /* glsl */ `
        float hpHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float hpNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hpHash( i ), hpHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hpHash( i + vec2( 0.0, 1.0 ) ), hpHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        vec3 hpGlow;`,
      // two-scale bark: the giant unwrap carries the furrows, a fine repeat carries the grain up close
      fragmentColor: /* glsl */ `
        {
          vec3 fine = texture2D( map, vMapUv * 6.0 ).rgb;
          float lum = dot( diffuseColor.rgb, vec3( 0.333 ) );
          diffuseColor.rgb *= 0.5 + fine * 1.5;   // (1.9 burned the ridges out to cream wherever the sun met them)
          diffuseColor.rgb *= vec3( 0.72, 0.53, 0.41 );                // (the texture is olive: an old pine is red-brown)
          // moss creeping up the north side and the roots
          // (by the bark's own shade, as the glow is; and it likes what faces the sky)
          float hpUp = clamp( inverseTransformDirection( normalize( vNormal ), viewMatrix ).y, 0.0, 1.0 );
          float moss = smoothstep( 0.5, 0.85, hpNoise( vMapUv * vec2( 3.0, 1.2 ) ) * 0.8 + hpNoise( vMapUv * vec2( 17.0, 6.0 ) ) * 0.25 + ( 0.16 - lum / max( vColor.r, 0.3 ) ) + hpUp * 0.45 ) * ( 1.0 - smoothstep( 1.0, 22.0, vPhWorld.y - ${gy.toFixed(1)} ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.19, 0.055 ) * ( 0.6 + fine.g ), moss * 0.7 );
          // mana: slow amber light breathing in the deepest furrows
          float furrow = ( 1.0 - smoothstep( 0.03, 0.09, lum / max( vColor.r, 0.3 ) ) ) *   // (by the bark's own shade: the roots are painted darker, and all of a root glowed)
             smoothstep( 0.35, 0.7, hpNoise( vMapUv * vec2( 5.0, 0.9 ) + vec2( 0.0, - uTime * 0.012 ) ) );
          float pulse = 0.6 + 0.4 * sin( uTime * 0.5 + vPhWorld.y * 0.05 );
          hpGlow = vec3( 1.0, 0.5, 0.12 ) * furrow * pulse * 1.1;
        }`,
      fragmentEnd: `outgoingLight += hpGlow;`,
    });
    const boughs = tex('tex/boughs.webp', true, false);
    const lm = new THREE.MeshStandardMaterial({ map: boughs, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8 });
    lm.alphaToCoverage = true;
    this.leafMat = patchMaterial(lm, {
      softAlpha: true, nearFade: true, key: 'heartleaf',
      vertexPars: `attribute float aWind;`,
      vertexMain: /* glsl */ `{ float g = sin( uTime * 0.4 + position.x * 0.05 + position.z * 0.04 ); transformed.x += g * aWind * 0.25 * uWind.z; transformed.y += sin( uTime * 1.7 + position.x * 0.3 ) * aWind * 0.12 * uWind.z; }`,
      fragmentNormal: LEAF_LIGHT,
    });
    const bMesh = new THREE.Mesh(bark.build(), this.barkMat);
    bMesh.castShadow = true; bMesh.receiveShadow = true;
    const lMesh = new THREE.Mesh(leaf.build(), this.leafMat);
    lMesh.castShadow = false; lMesh.receiveShadow = false;
    this.group.add(bMesh, lMesh);
    this.group.position.set(MANA.x, gy, MANA.z);
    this.group.updateMatrixWorld(true);
    for (const m of [bMesh, lMesh]) { m.matrixAutoUpdate = false; m.updateMatrix(); }
  }
}
