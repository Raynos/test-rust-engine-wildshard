// What stands behind a false-front building, so its back is not a blank
// plank wall to the lane that passes it: a back door on a stoop, a lean-to
// under a tin roof, an outside stair to an upper door, a woodpile, crates, a
// rain barrel, a privy out in the yard. All of it is built into the dresser's
// cell of the building it belongs to (no draw of its own), and what is solid
// to the eye stops the drifter.
import * as THREE from 'three';
import { mixCol, shade } from '../../chars/build.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { GROUPS_WORLD } from '../../../cuts/solids.ts';
import type { Dresser } from '../dress.ts';
import { baulk, endGrain, IRON_DARK, planks, quad, roofPlane, tbox } from './joinery.ts';
import type { V3 } from './joinery.ts';
import { crate, made, PAINT, WOOD } from './town.ts';

/** Floor height of a building over its ground (town.ts `building`). */
const FL = 0.34;
const TIN: Col = 0x7f8388;

/**
 * What a back gets. Every x is along the back wall from its middle, seen from
 * behind the building (+x to the right hand of someone facing the wall).
 */
export interface BackKit {
  /** A back door on a stoop, at x. */
  door?: number;
  /** That door is a way into a room, and stands open: the house has the hole, the frame and the leaf of it (places/frontier.ts). */
  way?: boolean;
  /** A lean-to against the wall: its middle and its width. */
  leanTo?: [number, number];
  /** An outside stair to a door on the upper floor: x of the landing, and the way the flight climbs (+1 toward +x). */
  stair?: [number, 1 | -1];
  /** Stacked crates, at x. */
  crates?: number;
  /** A woodpile against the wall, at x. */
  woodpile?: number;
  /** A rain barrel at the wall, at x. */
  barrel?: number;
  /** A privy in the yard: x, and how far out from the wall. */
  privy?: [number, number];
}

export interface BackOf {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  wall: Col;
  trim: Col;
  kit: BackKit;
}

const seedOf = (r: Rng): number => Math.floor(r.next() * 9973) + 1;

/** A ledged plank door in its casing, on the wall (z = 0) with its sill at y0. */
function backDoor(m: MeshBuilder, x0: number, y0: number, wall: Col, trim: Col, rng: Rng): void {
  const dw = 0.92;
  const dh = 2.02;
  const col = shade(mixCol(wall, WOOD.dark, 0.6), 0.92);
  planks(m, [x0 - dw / 2, y0, 0.035], [dw, 0, 0], [0, dh, 0], col, seedOf(rng), { bw: 0.23, gap: 0.012, th: 0.02, k0: 0.78, k1: 1.05 });
  // (the ledges and the latch are a face each: nobody sees the edge of a board a thumb thick)
  const face = (cx: number, cy: number, z: number, w: number, h: number, c: Col, gloss = 0): void =>
    quad(m, [cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z], shade(c, 0.9), shade(c, 0.9), c, c, gloss);
  for (const yy of [0.28, 1.74]) face(x0, y0 + yy, 0.075, dw - 0.08, 0.12, shade(col, 0.8));
  for (const sx of [-1, 1]) tbox(m, x0 + sx * (dw / 2 + 0.05), y0 + dh / 2 + 0.03, 0.045, 0.1, dh + 0.06, 0.09, trim);
  tbox(m, x0, y0 + dh + 0.09, 0.05, dw + 0.32, 0.13, 0.1, trim);
  face(x0 + dw / 2 - 0.11, y0 + 1.02, 0.08, 0.04, 0.15, IRON_DARK, 0.4);
}

/** The stoop under a back door: a landing at the sill and one step down, on bearers that go into the ground. */
function stoop(m: MeshBuilder, x0: number, dy: number): void {
  const col = shade(WOOD.grey, 0.95);
  tbox(m, x0, FL - 0.03, 0.43, 1.34, 0.06, 0.8, col);
  tbox(m, x0, FL / 2 - 0.03, 1.0, 1.22, 0.055, 0.34, shade(col, 0.9));
  const low = Math.min(0, dy) - 0.3;
  // a bearer shows its outer face and its end: the rest is under the boards
  const bearer = (sx: number, top: number, z0: number, z1: number, c: Col): void => {
    const xo = x0 + sx + Math.sign(sx) * 0.04;
    const xi = x0 + sx - Math.sign(sx) * 0.04;
    const dk = shade(c, 0.7);
    if (sx > 0) quad(m, [xo, low, z1], [xo, low, z0], [xo, top, z0], [xo, top, z1], dk, dk, c, c);
    else quad(m, [xo, low, z0], [xo, low, z1], [xo, top, z1], [xo, top, z0], dk, dk, c, c);
    const l = Math.min(xo, xi);
    quad(m, [l, low, z1], [l + 0.08, low, z1], [l + 0.08, top, z1], [l, top, z1], dk, dk, c, c);
  };
  for (const sx of [-0.57, 0.57]) {
    bearer(sx, FL - 0.06, 0.05, 0.81, shade(WOOD.dark, 0.8));
    bearer(sx, FL / 2 - 0.06, 0.85, 1.15, shade(WOOD.dark, 0.74));
  }
}

/** A rain barrel standing at (x, z): staves with a bilge, an iron hoop at each chime, the head down inside. */
function rainBarrel(m: MeshBuilder, x: number, z: number, y: number, rng: Rng): void {
  if (made(m, 'barrel_water', x, y, z, x * 3)) return;
  const N = 7;
  const ph = rng.range(0, 1);
  const ring: [number, number][] = [
    [0, 0.29],
    [0.07, 0.3],
    [0.46, 0.36],
    [0.85, 0.3],
    [0.92, 0.29],
  ];
  const iron = shade(IRON_DARK, 1.5);
  const head = m.vert(x, y + 0.87, z, shade(WOOD.raw, 0.6), 0);
  for (let i = 0; i < N; i++) {
    const a0 = ((i + ph) / N) * Math.PI * 2;
    const a1 = ((i + 1 + ph) / N) * Math.PI * 2;
    const p = (a: number, k: number): V3 => [x + Math.cos(a) * ring[k]![1], y + ring[k]![0], z + Math.sin(a) * ring[k]![1]];
    const st = shade(WOOD.raw, rng.range(0.82, 1.08));
    for (let k = 0; k < 4; k++) {
      const hoop = k === 0 || k === 3;
      const lo = hoop ? iron : shade(st, k === 1 ? 0.7 : 1);
      const hi = hoop ? iron : shade(st, k === 1 ? 1 : 0.92);
      quad(m, p(a1, k), p(a0, k), p(a0, k + 1), p(a1, k + 1), lo, lo, hi, hi, hoop ? 0.3 : 0);
    }
    const hc = shade(WOOD.raw, i < N / 2 ? 0.66 : 0.54);
    m.tri(head, m.vert(x + Math.cos(a1) * 0.27, y + 0.87, z + Math.sin(a1) * 0.27, hc, 0), m.vert(x + Math.cos(a0) * 0.27, y + 0.87, z + Math.sin(a0) * 0.27, hc, 0));
  }
}

/** A billet of split firewood lying along +z from the origin: three faces and its cut end. */
function billet(m: MeshBuilder, s: number, len: number, col: Col, rng: Rng): void {
  const a0 = rng.range(0, 6.3);
  const at = (k: number, z: number): V3 => {
    const a = a0 + (k * Math.PI * 2) / 3 + (k === 1 ? 0.25 : 0);
    return [Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62, z];
  };
  for (let k = 0; k < 3; k++) {
    const c = shade(col, k === 0 ? 1.05 : k === 1 ? 0.8 : 0.92);
    quad(m, at(k, 0), at(k + 1, 0), at(k + 1, len), at(k, len), c);
  }
  const eg = endGrain(col);
  m.tri(m.vert(...at(0, len), eg, 0), m.vert(...at(1, len), eg, 0), m.vert(...at(2, len), shade(eg, 0.86), 0));
}

/** A lean-to shed against the wall: upright boards, a plank door, a tin roof falling away from the wall. */
function leanTo(m: MeshBuilder, xc: number, lw: number, wall: Col, trim: Col, rng: Rng): void {
  const ld = 2.3;
  const hw = 2.8;
  const hf = 2.05;
  const col = shade(mixCol(wall, WOOD.grey, 0.55), 0.94);
  const x0 = xc - lw / 2;
  const x1 = xc + lw / 2;
  const o = { bw: 0.27, gap: 0.014, th: 0.02, k0: 0.7, k1: 1.05 };
  planks(m, [x0, -0.3, ld], [lw, 0, 0], [0, hf + 0.3, 0], col, seedOf(rng), o);
  planks(m, [x1, -0.3, ld], [0, 0, -ld], [0, hf + 0.3, 0], shade(col, 0.88), seedOf(rng), o);
  planks(m, [x0, -0.3, 0], [0, 0, ld], [0, hf + 0.3, 0], shade(col, 0.8), seedOf(rng), o);
  const g = shade(col, 0.82);
  quad(m, [x1, hf, ld], [x1, hf, 0], [x1, hw, 0], [x1, hw, 0], g);
  quad(m, [x0, hf, 0], [x0, hf, ld], [x0, hw, 0], [x0, hw, 0], shade(g, 0.9));
  for (const px of [x0, x1]) tbox(m, px, hf / 2 - 0.15, ld, 0.11, hf + 0.3, 0.11, shade(col, 0.72));
  tbox(m, xc, hf - 0.04, ld + 0.01, lw + 0.1, 0.12, 0.07, shade(col, 0.74));
  // its door, off the middle, and a pane of glass gone dark
  const dx = xc + lw * 0.16;
  const dcol = shade(mixCol(wall, WOOD.dark, 0.6), 0.86);
  planks(m, [dx - 0.4, 0.06, ld + 0.03], [0.8, 0, 0], [0, 1.78, 0], dcol, seedOf(rng), { bw: 0.2, gap: 0.012, th: 0.02, k0: 0.8, k1: 1.04 });
  for (const yy of [0.3, 1.5]) tbox(m, dx, 0.06 + yy, ld + 0.055, 0.74, 0.1, 0.03, shade(dcol, 0.8));
  m.box(dx + 0.3, 0.98, ld + 0.07, 0.04, 0.13, 0.03, IRON_DARK, 0.4);
  if (lw > 2.9) {
    const wx = xc - lw * 0.28;
    m.box(wx, 1.35, ld + 0.02, 0.5, 0.5, 0.03, 0x1e1a18, 0.5);
    for (const sx of [-1, 1]) tbox(m, wx + sx * 0.28, 1.35, ld + 0.035, 0.07, 0.64, 0.05, trim);
    for (const sy of [-1, 1]) tbox(m, wx, 1.35 + sy * 0.28, ld + 0.035, 0.5, 0.07, 0.05, trim);
  }
  roofPlane(m, [x0 - 0.2, hf - 0.07, ld + 0.28], [lw + 0.4, 0, 0], [0, hw - hf + 0.16, -(ld + 0.28)], TIN, rng, true);
}

const STEPS = 17;
const GOING = 0.27;
/** Where a flight to a landing at xl starts and ends along the wall. */
function flightEnds(xl: number, dir: number): { foot: number; head: number } {
  const head = xl - dir * 0.62;
  return { foot: head - dir * STEPS * GOING, head };
}

/** An outside stair along the wall to a landing at `top`, a door on the wall there, a rail on the open side. */
function stair(m: MeshBuilder, xl: number, dir: number, top: number, wall: Col, trim: Col, rng: Rng): void {
  const n = STEPS;
  const going = GOING;
  const { foot, head } = flightEnds(xl, dir);
  const z0 = 0.1;
  const z1 = 1.1;
  const tim = shade(WOOD.dark, 0.95);
  for (const zz of [z0 + 0.04, z1 - 0.04]) baulk(m, [foot, -0.16, zz], [head, top - 0.16, zz], 0.07, 0.26, shade(tim, zz > 0.5 ? 1.05 : 0.85), { caps: 3, seed: 5 });
  for (let k = 1; k < n; k++) tbox(m, foot + dir * going * k, (top * k) / n - 0.025, (z0 + z1) / 2, 0.29, 0.05, z1 - z0 - 0.02, shade(WOOD.grey, 0.78 + 0.3 * rng.next()));
  // the landing on two posts, braced back to the wall
  planks(m, [xl - 0.62, top, 1.42], [1.24, 0, 0], [0, 0, -1.36], shade(WOOD.grey, 0.92), seedOf(rng), { bw: 0.21, gap: 0.012, th: 0.05, ends: 1, edges: true, under: true });
  for (const sx of [-0.56, 0.56]) {
    baulk(m, [xl + sx, -0.3, 1.34], [xl + sx, top + 1.0, 1.34], 0.1, 0.1, tim, { k0: 0.6, k1: 1.05, caps: 2, seed: 9 });
    baulk(m, [xl + sx, top - 0.14, 1.34], [xl + sx, top - 0.14, 0.04], 0.07, 0.16, shade(tim, 0.85), { caps: 0, seed: 3 });
    baulk(m, [xl + sx, top - 1.1, 1.34], [xl + sx, top - 0.2, 0.3], 0.06, 0.09, shade(tim, 0.9), { caps: 0, seed: 4 });
  }
  // rails: round the landing, and down the open side of the flight
  for (const h of [0.52, 0.98]) {
    baulk(m, [xl - 0.56, top + h, 1.34], [xl + 0.56, top + h, 1.34], 0.05, 0.09, shade(tim, 1.1), { caps: 0, seed: 6 });
    baulk(m, [xl + dir * 0.56, top + h, 1.34], [xl + dir * 0.56, top + h, 0.06], 0.05, 0.09, shade(tim, 1.0), { caps: 0, seed: 7 });
    baulk(m, [foot, h, z1], [head, top + h, z1], 0.05, 0.09, shade(tim, 1.1), { caps: 3, seed: 8 });
  }
  for (const t of [0, 0.5]) {
    const px = foot + (head - foot) * t;
    baulk(m, [px, top * t - 0.3, z1], [px, top * t + 1.0, z1], 0.08, 0.08, tim, { k0: 0.7, k1: 1.05, caps: 2, seed: 11 });
  }
  backDoor(m, xl, top + 0.02, wall, trim, rng);
}

/** Split firewood stacked against the wall between two stakes, cut ends out. */
function woodpile(m: MeshBuilder, x0: number, rng: Rng): void {
  if (made(m, 'firewood', x0, 0, 0.3, 0)) return;
  // each billet split from the round and thrown on as it came: no two the same size or the same way up
  for (let r = 0; r < 3; r++) {
    let cx = x0 - 0.78 + (r % 2) * 0.07;
    const end = x0 + 0.8 - r * 0.07;
    for (let i = 0; cx < end; i++) {
      const s = rng.range(0.16, 0.26);
      cx += s * 0.62;
      m.push().translate(cx, 0.11 + r * 0.21 + rng.range(-0.015, 0.03), 0.08).rotate(rng.range(-0.05, 0.05), rng.range(-0.06, 0.06), 0);
      billet(m, s * rng.range(0.85, 1.05), 0.44 + rng.range(-0.07, 0.08), shade(mixCol(WOOD.raw, WOOD.dark, rng.range(0.25, 0.75)), rng.range(0.78, 1.08)), rng);
      m.pop();
      cx += s * 0.62;
    }
  }
  for (const sx of [-0.92, 0.9]) tbox(m, x0 + sx, 0.3, 0.3, 0.07, 1.1, 0.07, shade(WOOD.grey, 0.8));
}

/** A privy: upright boards, a shed roof, a door with a crescent cut in it. Its door is on its +x side. */
function privy(m: MeshBuilder, rng: Rng): void {
  const s = 1.16;
  const hf = 2.3;
  const hb = 1.98;
  const h = s / 2;
  const col = shade(WOOD.grey, 0.98);
  const o = { bw: 0.2, gap: 0.012, th: 0.02, k0: 0.7, k1: 1.06 };
  planks(m, [h, -0.25, h], [0, 0, -s], [0, hf + 0.25, 0], col, seedOf(rng), o);
  planks(m, [-h, -0.25, -h], [0, 0, s], [0, hb + 0.25, 0], shade(col, 0.82), seedOf(rng), o);
  planks(m, [-h, -0.25, h], [s, 0, 0], [0, hb + 0.25, 0], shade(col, 0.92), seedOf(rng), o);
  planks(m, [h, -0.25, -h], [-s, 0, 0], [0, hb + 0.25, 0], shade(col, 0.86), seedOf(rng), o);
  const g = shade(col, 0.86);
  quad(m, [-h, hb, h], [h, hb, h], [h, hf, h], [h, hf, h], g);
  quad(m, [h, hb, -h], [-h, hb, -h], [h, hf, -h], [h, hf, -h], shade(g, 0.92));
  // the door, a hand proud of the boards, with its crescent and a wooden turn-button
  const dcol = shade(WOOD.tan, 0.8);
  planks(m, [h + 0.03, 0.08, 0.36], [0, 0, -0.72], [0, 1.82, 0], dcol, seedOf(rng), { bw: 0.18, gap: 0.012, th: 0.02, k0: 0.8, k1: 1.04 });
  for (const yy of [0.3, 1.55]) tbox(m, h + 0.055, 0.08 + yy, 0, 0.03, 0.1, 0.66, shade(dcol, 0.8));
  const dark: Col = 0x15110f;
  quad(m, [h + 0.052, 1.36, 0.07], [h + 0.052, 1.3, -0.02], [h + 0.052, 1.42, -0.09], [h + 0.052, 1.52, 0.02], dark);
  m.box(h + 0.06, 1.0, -0.3, 0.03, 0.12, 0.04, shade(WOOD.dark, 0.8), 0);
  roofPlane(m, [-h - 0.16, hb - 0.06, -h - 0.14], [0, 0, s + 0.28], [s + 0.34, hf - hb + 0.1, 0], WOOD.dark, rng, false);
}

const _c = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Build what stands behind one building (the same x, z, yaw, width and depth its `building` call has). */
export function back(d: Dresser, b: BackOf, seed = 1): void {
  const { x, z, yaw, w, kit } = b;
  const dep = b.d;
  const rng = new Rng(seed * 613 + 7);
  const gy = d.ground.heightAt(x, z);
  const sn = Math.sin(yaw);
  const cs = Math.cos(yaw);
  // the frame of the back wall (x along it, z out from it) to the world
  const wp = (bx: number, by: number, bz: number): V3 => {
    const lx = -bx;
    const lz = -dep - bz;
    return [x + lx * cs + lz * sn, gy + by, z - lx * sn + lz * cs];
  };
  /** How the ground at a spot behind the wall stands to the building's own. */
  const lie = (bx: number, bz: number): number => {
    const p = wp(bx, 0, bz);
    return d.ground.heightAt(p[0], p[2]) - gy;
  };
  const solid = (bx: number, by: number, bz: number, hx: number, hy: number, hz: number): void => d.solid(x, z, yaw, gy, -bx, by, -dep - bz, hx, hy, hz);
  const fit = (v: number, half: number): number => Math.max(-w / 2 + half, Math.min(w / 2 - half, v));
  const tone = (c: Col): Col => mixCol(c, 0x9c8468, 0.06);
  const wall = tone(b.wall);
  const trim = tone(b.trim);
  const flight = kit.stair ? { ...flightEnds(kit.stair[0], kit.stair[1]), top: 3.25 + FL } : null;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      if (kit.door !== undefined) {
        const dx = fit(kit.door, 0.7);
        if (kit.way) seedOf(rng);
        else backDoor(m, dx, FL, wall, trim, rng);
        stoop(m, dx, lie(dx, 0.6));
      }
      if (kit.leanTo) {
        const [xc, lw] = kit.leanTo;
        const dy = lie(xc, 1.2);
        m.push().translate(0, Math.min(0, dy), 0);
        leanTo(m, fit(xc, lw / 2), lw, wall, trim, rng);
        m.pop();
      }
      if (kit.stair && flight) stair(m, kit.stair[0], kit.stair[1], flight.top, wall, trim, rng);
      if (kit.woodpile !== undefined) {
        m.push().translate(0, lie(kit.woodpile, 0.3), 0);
        woodpile(m, kit.woodpile, rng);
        m.pop();
      }
      if (kit.crates !== undefined) {
        const cx = kit.crates;
        const dy = lie(cx, 0.5);
        crate(m, cx, 0.5, dy, 0.72, 0.1, WOOD.tan);
        crate(m, cx + 0.1, 0.5, dy + 0.72, 0.54, 0.34, WOOD.grey);
      }
      if (kit.barrel !== undefined) rainBarrel(m, kit.barrel, 0.44, lie(kit.barrel, 0.44), rng);
      if (kit.privy) {
        const [px, out] = kit.privy;
        m.push().translate(px, lie(px, out), out);
        privy(m, rng);
        m.pop();
      }
      m.pop();
    },
    gy,
  );
  // ---- what stops a body
  if (kit.door !== undefined) {
    const dx = fit(kit.door, 0.7);
    solid(dx, FL / 2 - 0.2, 0.43, 0.67, FL / 2 + 0.2, 0.4);
    solid(dx, FL / 4 - 0.2, 1.0, 0.61, FL / 4 + 0.2, 0.17);
  }
  if (kit.leanTo) {
    const [xc, lw] = kit.leanTo;
    // its body to the low edge, and the roof up to the wall
    const xm = fit(xc, lw / 2);
    const ly = Math.min(0, lie(xc, 1.2));
    solid(xm, 0.8 + ly, 1.15, lw / 2, 1.2, 1.15);
    d.prism(x, z, yaw, gy + ly, [[-dep - 2.3, 1.9], [-dep, 1.9], [-dep, 2.91], [-dep - 2.3, 2.1]], -xm - lw / 2, -xm + lw / 2, true);
  }
  if (kit.woodpile !== undefined) solid(kit.woodpile, 0.4 + lie(kit.woodpile, 0.3), 0.3, 0.95, 0.45, 0.28);
  if (kit.crates !== undefined) {
    const dy = lie(kit.crates, 0.5);
    solid(kit.crates, 0.36 + dy, 0.5, 0.4, 0.36, 0.4);
    solid(kit.crates + 0.1, 0.99 + dy, 0.5, 0.31, 0.27, 0.31);
  }
  if (kit.barrel !== undefined) {
    const p = wp(kit.barrel, lie(kit.barrel, 0.44), 0.44);
    d.post(p[0], p[1], p[2], 0.36, 0.92);
  }
  if (kit.privy) {
    const [px, out] = kit.privy;
    solid(px, 0.88 + lie(px, out), out, 0.6, 1.03, 0.6);
    // (the roof rises to the door's side, +x of this frame, which is -x of the building's)
    d.prism(x, z, yaw, gy + lie(px, out), [[-px - 0.6, 1.8], [-px + 0.6, 1.8], [-px + 0.6, 1.98], [-px - 0.6, 2.32]], -dep - out - 0.6, -dep - out + 0.6);
  }
  if (flight) {
    // the flight is one ramp, the landing one floor; the rail on the open side stops a body walking off
    const f = flight;
    const a = wp(f.foot, 0, 0.6);
    const c = wp(f.head, f.top, 0.6);
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const dz = c[2] - a[2];
    const run = Math.hypot(dx, dz);
    const len = Math.hypot(run, dy);
    _q.setFromEuler(_e.set(-Math.atan2(dy, run), Math.atan2(dx, dz), 0, 'YXZ'));
    _c.set((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - 0.12, (a[2] + c[2]) / 2);
    d.physics.addBox(_c, _h.set(0.5, 0.1, len / 2 + 0.05), _q, GROUPS_WORLD);
    const xl = kit.stair![0];
    solid(xl, f.top - 0.1, 0.74, 0.62, 0.1, 0.68);
    solid(xl, f.top + 0.5, 1.4, 0.62, 0.55, 0.05);
    solid(xl + kit.stair![1] * 0.62, f.top + 0.5, 0.74, 0.05, 0.55, 0.68);
    const o = wp(f.foot, 0, 1.14);
    const p = wp(f.head, f.top, 1.14);
    _c.set((o[0] + p[0]) / 2, (o[1] + p[1]) / 2 + 0.5, (o[2] + p[2]) / 2);
    d.physics.addBox(_c, _h.set(0.04, 0.55, len / 2), _q, GROUPS_WORLD);
    for (const sx of [-0.56, 0.56]) {
      const q = wp(xl + sx, 0, 1.34);
      d.post(q[0], q[1] - 0.3, q[2], 0.08, f.top + 0.3);
    }
  }
}

const E = Math.PI / 2;
const W = -Math.PI / 2;
const WEST_X = 217.4;
const EAST_X = 238.6;

/**
 * The backs of Brasscap that face a lane (docs/round-1/world.md lists the
 * thirteen): the same places, sizes and paint as the `building` calls in
 * places/brasscap.ts. The west row's backs look west (+x of a back is south
 * there), the east row's look east (+x is north). Doc Halloran's has the
 * livery lane a pace off its north corner, so everything of his is shallow
 * and at the south end.
 */
export function brasscapBacks(d: Dresser): void {
  // ?natoff=backs leaves the walls blank, as scatter.ts leaves a layer unsown: the before picture, and what they cost
  if (typeof location !== 'undefined' && (new URLSearchParams(location.search).get('natoff') ?? '').split(',').includes('backs')) return;
  const backs: BackOf[] = [
    { x: WEST_X, z: 58, yaw: E, w: 9, d: 9, wall: WOOD.grey, trim: WOOD.dark, kit: { door: -1.6, woodpile: 2.6, barrel: 0.6 } },
    { x: WEST_X, z: 78, yaw: E, w: 11, d: 11, wall: PAINT.green, trim: PAINT.pale, kit: { door: -0.4, way: true, leanTo: [3.4, 3.4], crates: -4.2, barrel: -2.2 } },
    { x: WEST_X, z: 89.5, yaw: E, w: 8, d: 9, wall: WOOD.raw, trim: WOOD.black, kit: { door: 1.6, crates: -2.6 } },
    { x: WEST_X, z: 107, yaw: E, w: 8, d: 8, wall: PAINT.cream, trim: PAINT.blue, kit: { door: 0.4, woodpile: 2.9, barrel: 1.5 } },
    { x: WEST_X, z: 118.5, yaw: E, w: 8.5, d: 9, wall: WOOD.tan, trim: WOOD.dark, kit: { door: 2.4, leanTo: [-2.2, 3.2] } },
    { x: EAST_X, z: 61.8, yaw: W, w: 9, d: 10, wall: PAINT.blue, trim: PAINT.pale, kit: { door: 0.8, way: true, crates: -3.2, barrel: 3 } },
    { x: EAST_X, z: 75.2, yaw: W, w: 14, d: 13, wall: PAINT.red, trim: PAINT.pale, kit: { stair: [-1.6, 1], door: 2.6, crates: 4.6, barrel: 1.3, privy: [4.4, 7.5] } },
    { x: EAST_X, z: 98, yaw: W, w: 11, d: 11, wall: WOOD.tan, trim: WOOD.red, kit: { door: 0.6, leanTo: [-3.3, 3.6], crates: 2.6, woodpile: 4.3 } },
    { x: EAST_X, z: 109.6, yaw: W, w: 8, d: 8, wall: WOOD.grey, trim: PAINT.green, kit: { door: -1.2, way: true, woodpile: 2.2 } },
    { x: 203, z: 110, yaw: E, w: 12, d: 14, wall: PAINT.red, trim: PAINT.pale, kit: { door: 3.6, leanTo: [-2.6, 4.2], barrel: 1.6 } },
    { x: 198, z: 80, yaw: E, w: 8, d: 6, wall: WOOD.raw, trim: WOOD.dark, kit: { door: -1.4, woodpile: 1.8, privy: [2.4, 6] } },
    { x: 262, z: 62, yaw: W, w: 6, d: 6, wall: WOOD.tan, trim: WOOD.dark, kit: { door: 1.2, barrel: -1.6, privy: [-1.6, 5.5] } },
    { x: 208, z: 132, yaw: 0, w: 6, d: 6, wall: WOOD.tan, trim: WOOD.dark, kit: { door: -1.2, woodpile: 1.4 } },
  ];
  backs.forEach((b, i) => back(d, b, i + 1));
}
