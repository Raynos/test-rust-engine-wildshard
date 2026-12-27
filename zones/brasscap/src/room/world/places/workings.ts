// Inside the mesas: the timber, track, lamps and machinery of the mines.
// The rock itself is cut by the bake from world/mines.ts; this file stands
// the works in it.
import { baulk, planks, plate, tbox, trod } from '../props/joinery.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { nameBoard } from './boards.ts';
import { GALLERIES, SHAFTS, chamberAt, galleryPath } from '../mines.ts';
import type { Chamber, Gallery, MineShaft } from '../mines.ts';
import { buildMinesNorth } from './mines-north.ts';
import { buildMinesSouth } from './mines-south.ts';
import type { KeepOut } from '../scatter.ts';
import { building } from './frontier.ts';
import { WOOD, barrel, crate, lanternBody, made } from '../props/town.ts';

const TIM: Col = 0x5a4130;
const TIM_D: Col = 0x46321f;
const PLANK: Col = 0x8a6a48;
const IRON: Col = 0x2f2c2a;
const RUST: Col = 0x6a3d2a;
const FLAME: Col = [6.5, 3.4, 1.0];
const LAMP = 0xffa550;

/** A miner's lantern hung at a point of the frame `m` is in; lights the rock for `radius` metres. */
export function hang(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, radius = 15, lit = true): void {
  lanternBody(m, x, y - 0.06, z, lit, 0.11, 1, FLAME);
  if (lit) d.lamps.push({ pos: m.xf(x, y - 0.06, z), color: LAMP, radius, flicker: 0.14 });
}

/** One hung from a timber by a hook at (x, y, z), its light left to the caller. */
function hook(d: Dresser, x: number, y: number, z: number, yaw: number): void {
  d.place(x, z, yaw, (m) => lanternBody(m, 0, -0.46, 0, true, 0.12, 1, FLAME), y);
}

function kinds(d: Dresser): void {
  // a timber set for a 5 m gallery: two posts leaning in, a cap, wedges, lagging
  d.kind(
    'mine_set',
    (m) => {
      for (const sx of [-1, 1]) {
        trod(m, [sx * 2.28, -0.35, 0], [sx * 1.86, 3.3, 0], 0.15, 0.13, TIM);
        trod(m, [sx * 2.0, 2.3, 0], [sx * 1.15, 3.3, 0], 0.07, 0.07, shade(TIM, 0.85));
        tbox(m, sx * 1.98, 3.36, 0.0, 0.3, 0.1, 0.3, shade(TIM, 1.25));
      }
      tbox(m, 0, 3.46, 0, 4.5, 0.27, 0.3, shade(TIM, 1.1));
      // lagging boards jammed between cap and rock
      tbox(m, -1.1, 3.64, 0.1, 0.8, 0.07, 1.5, shade(TIM, 0.75));
      tbox(m, 0.2, 3.66, -0.1, 0.7, 0.07, 1.3, shade(TIM, 0.9));
      tbox(m, 1.2, 3.63, 0.15, 0.75, 0.07, 1.6, shade(TIM, 0.8));
    },
    'none',
    false,
    110,
    undefined,
    { reach: [9, 26] },
  );
  // cribbing round a shaft: a square of timbers wedged against the rock
  d.kind(
    'shaft_crib',
    (m) => {
      for (const s of [-1, 1]) {
        tbox(m, 0, 0, s * 2.7, 5.9, 0.24, 0.24, shade(TIM, 0.9 + 0.1 * s));
        tbox(m, s * 2.7, 0.2, 0, 0.24, 0.24, 5.9, shade(TIM, 1.0 - 0.1 * s));
        tbox(m, s * 1.48, 0.1, 0, 0.3, 0.2, 5.4, TIM_D);
      }
    },
    'none',
    false,
    90,
  );
  // a heap of broken ore
  d.kind(
    'ore_heap',
    (m) => {
      m.blob(0, 0.25, 0, 1.3, 0.55, 1.1, 6, 3, 0x6a5a52, 0);
      m.blob(0.5, 0.5, 0.3, 0.5, 0.35, 0.45, 5, 2, 0x8a8a96, 0.35);
      m.blob(-0.5, 0.42, -0.2, 0.4, 0.3, 0.4, 5, 2, 0x5a4a44, 0);
    },
    'none',
    false,
    80,
  );
}

/** An ore cart standing on the frame's origin, running along local z. */
export function oreCart(m: MeshBuilder, x: number, y: number, z: number, yaw: number, full = true): void {
  if (made(m, 'ore_cart', x, y, z, yaw)) {
    // (art/mine: a full one is the same cart with a load in it)
    if (full) made(m, 'ore_load', x, y, z, yaw);
    return;
  }
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      m.push().translate(sx * 0.305, 0.2, sz * 0.48).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.04, 0.04, 0, 0.2, 0.2, 8, IRON, 0.45);
      m.pop();
    }
    m.box(0, 0.2, sz * 0.48, 0.74, 0.06, 0.06, IRON, 0.4);
  }
  tbox(m, 0, 0.36, 0, 0.7, 0.1, 1.4, TIM_D);
  // the tub: wider at the lip than at the floor
  if (full) {
    m.taper(0, 0.41, 0, 0.78, 0.74, 1.3, 1.22, 1.14, RUST, 0.25);
    m.blob(0, 1.12, 0, 0.42, 0.24, 0.62, 6, 2, 0x6a5a52, 0);
    m.blob(0.12, 1.24, 0.2, 0.18, 0.14, 0.2, 5, 2, 0x9a9aa8, 0.4);
  } else {
    // an empty one is hollow, so it reads as a tub and not a block, most of all on its side:
    // the plates outside, the same plates seen from within, the floor down in the dark
    const ring = (hx: number, hz: number, y: number): [number, number, number][] => [
      [-hx, y, -hz],
      [hx, y, -hz],
      [hx, y, hz],
      [-hx, y, hz],
    ];
    const ob = ring(0.39, 0.65, 0.41);
    const ot = ring(0.476, 0.741, 1.15);
    const it = ring(0.44, 0.705, 1.15);
    const ib = ring(0.36, 0.62, 0.5);
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      m.poly([ob[k]!, ot[k]!, ot[n]!, ob[n]!], shade(RUST, k % 2 ? 0.92 : 1.05), 0.25, undefined, true);
      m.poly([ib[k]!, it[k]!, it[n]!, ib[n]!], shade(RUST, k % 2 ? 0.4 : 0.5), 0, undefined, true);
    }
    m.poly(ib, shade(RUST, 0.22), 0, undefined, true);
  }
  for (const sz of [-1, 1]) m.box(0, 1.14, sz * 0.74, 0.98, 0.06, 0.06, IRON, 0.4);
  for (const sx of [-1, 1]) m.box(sx * 0.48, 1.14, 0, 0.06, 0.06, 1.5, IRON, 0.4);
  m.pop();
}

// ====================================================================== galleries

function dressGallery(d: Dresser, g: Gallery): void {
  const path = galleryPath(g.id);
  const L = path.length;
  const p: [number, number, number] = [0, 0, 0];
  const t: [number, number, number] = [0, 0, 0];
  const sx = g.w / 5;
  const sy = g.h / 4.3;

  // ---- timber sets and lamps
  let n = 0;
  const STEP = g.bare ? 13 : 4.4;
  for (let s = 2.2; s < L - 1.5; s += STEP) {
    path.at(s, p);
    path.tangent(s, t);
    const yaw = Math.atan2(t[0], t[2]);
    const open = chamberAt(p[0], p[1] + 1.5, p[2], 0.86);
    if (g.bare) {
      // unmapped passages: no timber, only what glows on the rock
      if (!open) glow(d, p[0] - t[2] * (g.w / 2 - 0.5), p[1] + 1.2 + hash1(s) * 1.2, p[2] + t[0] * (g.w / 2 - 0.5), 9);
      continue;
    }
    if (open) continue;
    const i = n++;
    d.put('mine_set', p[0], p[1], p[2], yaw, sx, 0.8 + 0.35 * hash1(s * 1.7 + g.w), sy);
    // (the last of the way down to the Mother Lode is left dark: the first sight of the silver is lit by nothing but itself)
    if (i % 3 === 1 && !(g.id === 'lode_way' && s > L - 14)) {
      const side = (i / 3) & 1 ? 1 : -1;
      const off = side * 1.25 * sx;
      const lx = p[0] + t[2] * off;
      const lz = p[2] - t[0] * off;
      const ly = p[1] + 3.3 * sy;
      hook(d, lx, ly, lz, yaw);
      d.lamps.push({ pos: new THREE.Vector3(lx, ly - 0.5, lz), color: LAMP, radius: 15, flicker: 0.16 });
    }
  }

  // ---- ore-cart track
  if (g.rails) {
    const SEG = 1.4;
    const CHUNK = 16;
    for (let s0 = 0.4; s0 < L - 0.4; s0 += CHUNK) {
      path.at(s0, p);
      const ox = p[0];
      const oy = p[1];
      const oz = p[2];
      const m = d.at(ox, oz, 0, oy);
      const s1 = Math.min(L - 0.4, s0 + CHUNK);
      let prev: [number, number, number, number, number] | null = null;
      for (let s = s0; s <= s1 + 1e-3; s += SEG) {
        const ss = Math.min(s, s1);
        path.at(ss, p);
        path.tangent(ss, t);
        const tl = Math.hypot(t[0], t[2]) || 1;
        const nx = t[2] / tl;
        const nz = -t[0] / tl;
        const cur: [number, number, number, number, number] = [p[0] - ox, p[1] - oy + 0.14, p[2] - oz, nx, nz];
        if (prev) {
          for (const side of [-1, 1]) {
            m.rod([prev[0] + prev[3] * 0.305 * side, prev[1], prev[2] + prev[4] * 0.305 * side], [cur[0] + cur[3] * 0.305 * side, cur[1], cur[2] + cur[4] * 0.305 * side], 0.045, 0.045, 4, 0x5a544e, 0.5);
          }
          // two ties under each length of rail
          for (const u of [0.25, 0.75]) {
            const tx = prev[0] + (cur[0] - prev[0]) * u;
            const ty = prev[1] + (cur[1] - prev[1]) * u - 0.09;
            const tz = prev[2] + (cur[2] - prev[2]) * u;
            m.push().translate(tx, ty, tz).rotate(0, Math.atan2(t[0], t[2]), 0);
            tbox(m, 0, 0, 0, 1.05, 0.09, 0.17, shade(TIM_D, 0.8 + 0.4 * hash1(s * 3.1 + u)));
            m.pop();
          }
        }
        prev = cur;
      }
      m.pop();
    }
  }
}

/** Something cold that glows on the rock where no lamp was ever hung. */
export function glow(d: Dresser, x: number, y: number, z: number, radius: number): void {
  const m = d.at(x, z, hash1(x + z) * 6, y);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    m.blob(Math.cos(a) * 0.3 * (i % 3), 0.1 * i - 0.2, Math.sin(a) * 0.25, 0.09 + 0.03 * (i % 2), 0.07, 0.09, 5, 2, [0.5, 2.2, 2.6], 0);
  }
  m.pop();
  d.lamps.push({ pos: new THREE.Vector3(x, y, z), color: 0x58c8e0, radius, flicker: 0.04 });
}

// ====================================================================== shafts

/** Deck of planks round the cage hole at a landing, top at y (solid). */
function collar(d: Dresser, s: MineShaft, y: number, raised: number): void {
  const R = 3.7;
  const HOLE = 1.3;
  const TOP = 0.05;
  d.place(
    s.x,
    s.z,
    0,
    (m) => {
      // planks run east-west, left out over the hole
      const N = Math.round((2 * R) / 0.34);
      for (let k = 0; k < N; k++) {
        const z = -R + (k + 0.5) * ((2 * R) / N);
        const col = shade(PLANK, 0.72 + 0.34 * hash1(k * 5.3 + s.x));
        if (Math.abs(z) < HOLE) {
          for (const sx of [-1, 1]) tbox(m, (sx * (R + HOLE)) / 2, TOP - 0.05, z, R - HOLE, 0.1, (2 * R) / N - 0.02, col);
        } else tbox(m, 0, TOP - 0.05, z, 2 * R, 0.1, (2 * R) / N - 0.02, col);
      }
      // the bearers under them
      for (const sx of [-1, 1]) {
        tbox(m, sx * (HOLE + 0.12), TOP - 0.24, 0, 0.26, 0.3, 2 * R + 0.2, TIM);
        tbox(m, 0, TOP - 0.24, sx * (HOLE + 0.12), 2 * R + 0.2, 0.3, 0.26, TIM);
        tbox(m, sx * (R - 0.1), TOP - 0.24, 0, 0.22, 0.3, 2 * R, TIM_D);
      }
      if (raised > 0.1) {
        // a skirt and a step up all round
        for (const sx of [-1, 1]) {
          tbox(m, sx * R, TOP - 0.05 - raised / 2, 0, 0.1, raised + 0.1, 2 * R, TIM_D);
          tbox(m, 0, TOP - 0.05 - raised / 2, sx * R, 2 * R, raised + 0.1, 0.1, TIM_D);
        }
      }
    },
    y,
  );
  const hh = Math.max(0.12, raised / 2 + 0.06);
  for (const sx of [-1, 1]) {
    d.solid(s.x, s.z, 0, y, (sx * (R + HOLE)) / 2, TOP - hh, 0, (R - HOLE) / 2, hh, R);
    d.solid(s.x, s.z, 0, y, 0, TOP - hh, (sx * (R + HOLE)) / 2, HOLE, hh, (R - HOLE) / 2);
  }
}

function dressShaft(d: Dresser, s: MineShaft, keep: KeepOut[]): void {
  const bottom = s.stops[0]!;
  const top = s.stops[s.stops.length - 1]!;
  const head = s.open ? 9.2 : 4.6;
  // ---- guides the cage's shoes run on, top to bottom
  d.place(
    s.x,
    s.z,
    0,
    (m) => {
      const h = top + head - bottom;
      for (const sx of [-1, 1]) tbox(m, sx * 1.48, h / 2, 0, 0.14, h, 0.16, TIM_D);
    },
    bottom,
  );
  // ---- cribbing down the rock, and a lamp now and then so the ride has a rhythm
  let k = 0;
  for (let y = bottom + 5; y < top - 3; y += 6) {
    if (s.stops.some((sy) => Math.abs(sy + 2 - y) < 3.2)) continue;
    d.put('shaft_crib', s.x, y, s.z, 0, 1, 0.8 + 0.3 * hash1(y));
    if (k++ % 4 === 1) {
      hook(d, s.x + 2.4, y - 0.1, s.z - 2.4, 0);
      d.lamps.push({ pos: new THREE.Vector3(s.x + 2.2, y - 0.6, s.z - 2.2), color: LAMP, radius: 13, flicker: 0.16 });
    }
  }
  // ---- landings
  s.stops.forEach((y, i) => {
    const surface = s.open && i === s.stops.length - 1;
    collar(d, s, y, surface ? y - d.ground.heightAt(s.x + 5, s.z) : 0);
    if (!surface) {
      // a lamp post and a level board at each underground landing
      d.place(
        s.x,
        s.z,
        0,
        (m) => {
          tbox(m, 3.2, 1.5, -3.2, 0.14, 3.0, 0.14, TIM_D);
          tbox(m, 2.9, 2.9, -3.2, 0.7, 0.08, 0.08, TIM_D);
          hang(d, m, 2.6, 2.6, -3.2, 27);
          tbox(m, -3.2, 1.5, 3.2, 0.14, 3.0, 0.14, TIM_D);
          tbox(m, -2.9, 2.9, 3.2, 0.7, 0.08, 0.08, TIM_D);
          hang(d, m, -2.6, 2.6, 3.2, 27);
          tbox(m, -3.2, 1.1, -3.2, 0.12, 2.2, 0.12, TIM_D);
          m.push().translate(-3.2, 1.9, -3.1).rotate(0, 0.5, 0);
          nameBoard(d, m, `${Math.round(((top - y) * 3.28) / 10) * 10} FT`, 0, 0, 0.06, 1.3, 0.5, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a' });
          m.pop();
        },
        y,
      );
    }
  });
  if (s.open) headframe(d, s, top, head, keep);
  else {
    // an underground winze: a timber gallows over the hole carries the sheave
    d.place(
      s.x,
      s.z,
      0,
      (m) => {
        for (const sx of [-1, 1]) {
          trod(m, [sx * 3.0, 0, 0.9], [sx * 1.7, head + 0.8, 0.2], 0.17, 0.14, TIM);
          trod(m, [sx * 3.0, 0, -0.9], [sx * 1.7, head + 0.8, -0.2], 0.17, 0.14, TIM);
        }
        tbox(m, 0, head + 0.9, 0, 4.0, 0.3, 0.6, shade(TIM, 1.1));
        sheave(m, 0, head + 0.25, 0, 0.6);
        hang(d, m, 1.2, head + 0.3, 0.5, 15);
      },
      top,
    );
    for (const sx of [-1, 1]) d.post(s.x + sx * 3.0, top, s.z, 0.3, 2.5);
  }
}

export function sheave(m: MeshBuilder, x: number, y: number, z: number, r: number): void {
  m.push().translate(x, y, z).rotate(0, 0, Math.PI / 2);
  m.cyl(0, -0.09, 0.09, 0, r, r, 14, IRON, 0.5);
  m.cyl(0, -0.14, 0.14, 0, r * 0.8, r * 0.8, 14, 0x4a2a22, 0.2);
  m.cyl(0, -0.4, 0.4, 0, 0.1, 0.1, 6, IRON, 0.5);
  m.pop();
}

/**
 * The headframe over an open shaft: four raking legs to a sheave deck, two
 * back-stays toward the hoist house, the rope running down to its drum.
 */
function headframe(d: Dresser, s: MineShaft, top: number, head: number, keep: KeepOut[]): void {
  // the hoist house stands north of the Hollis shaft (the hill rises south of it), west of the Consolidated
  const yaw = s.id === 'hollis_cage' ? Math.PI : -Math.PI / 2;
  const gy = d.ground.heightAt(s.x + Math.sin(yaw) * 8, s.z + Math.cos(yaw) * 8);
  const base = gy - top;
  const HY = head + 0.9; // sheave axle above the top landing
  // what stands in the yard stands on its own ground, not on the hoist house's
  const lie = d.lie(s.x, s.z, yaw, top);
  const at = {
    bin: lie(-7.4, 2.0, 1.5, 1.3), full: lie(-4.6, 5.9, 0.4, 0.6), empty: lie(-4.2, 7.7, 0.4, 0.6),
    stack: lie(5.54, -0.95, 0.5, 2.3), barrel: lie(4.6, 5.2, 0.3), crate: lie(5.6, 5.0, 0.4),
  };
  d.place(
    s.x,
    s.z,
    yaw,
    (m) => {
      // local +z points at the hoist house
      for (const sx of [-1, 1]) {
        // front legs (away from the hoist) nearly plumb, back legs raking
        baulk(m, [sx * 3.3, base - 0.5, -3.4], [sx * 1.25, HY + 0.2, -0.75], 0.4, 0.4, TIM, { arris: true, k0: 0.7, k1: 1.08, caps: 2, up: [0, 0, 1] });
        baulk(m, [sx * 3.3, base - 0.5, 3.2], [sx * 1.25, HY + 0.2, 0.75], 0.4, 0.4, TIM, { arris: true, k0: 0.7, k1: 1.08, caps: 2, up: [0, 0, 1] });
        // back-stays toward the hoist
        baulk(m, [sx * 1.6, base - 0.5, 10.5], [sx * 1.0, HY + 0.1, 0.9], 0.32, 0.32, shade(TIM, 0.9), { k0: 0.7, k1: 1.06, caps: 0 });
        // girts and cross braces, three tiers
        for (let k = 1; k <= 3; k++) {
          const u = k / 4;
          const y = base + (HY - base) * u;
          const hx = 3.3 + (1.25 - 3.3) * u;
          const zf = -3.4 + (-0.75 + 3.4) * u;
          const zb = 3.2 + (0.75 - 3.2) * u;
          tbox(m, sx * hx, y, (zf + zb) / 2, 0.16, 0.18, zb - zf, shade(TIM, 1.1));
          for (const zz of [zf, zb]) plate(m, [sx * (hx + 0.215), y, zz], [sx, 0, 0], [0, 0, 1], 0.34, 0.3, 4);
          if (sx > 0) {
            tbox(m, 0, y, zf, 2 * hx, 0.18, 0.16, shade(TIM, 1.1));
            tbox(m, 0, y, zb, 2 * hx, 0.18, 0.16, shade(TIM, 1.1));
          }
          const u0 = (k - 1) / 4;
          const y0 = base + (HY - base) * u0;
          const hx0 = 3.3 + (1.25 - 3.3) * u0;
          const zf0 = -3.4 + (-0.75 + 3.4) * u0;
          const zb0 = 3.2 + (0.75 - 3.2) * u0;
          baulk(m, [sx * hx0, y0, zf0], [sx * hx, y, zb], 0.07, 0.14, shade(TIM, 0.8), { caps: 0, up: [sx, 0, 0] });
          baulk(m, [sx * hx0, y0, zb0], [sx * hx, y, zf], 0.07, 0.14, shade(TIM, 0.74), { caps: 0, up: [sx, 0, 0] });
        }
      }
      // the sheave deck and its little tin roof
      tbox(m, 0, HY - 0.35, 0, 3.2, 0.2, 2.2, shade(PLANK, 0.6));
      planks(m, [-1.6, HY - 0.228, -1.1], [0, 0, 2.2], [3.2, 0, 0], PLANK, Math.round(s.x), { bw: 0.3, th: 0.02, uneven: 0.12 });
      for (const sx of [-1, 1]) m.box(sx * 0.42, HY + 0.05, 0, 0.16, 0.7, 0.8, IRON, 0.3);
      sheave(m, 0, HY, 0, 1.25);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 1.4, HY + 1.0, sz * 0.95, 0.1, 2.6, 0.1, TIM_D);
      m.taper(0, HY + 2.3, 0, 3.6, 0.7, 2.8, 0.3, 0.3, 0x7f8388, 0.4);
      // a ladder up the front
      for (let y = base + 0.4; y < HY - 0.6; y += 0.42) {
        const u = (y - base) / (HY - base);
        tbox(m, 0, y, -3.4 + 2.65 * u - 0.05, 0.5, 0.05, 0.05, TIM_D);
      }
      for (const sx of [-1, 1]) trod(m, [sx * 0.27, base, -3.45], [sx * 0.27, HY - 0.4, -0.8], 0.035, 0.035, TIM_D);
      // the rope from the sheave to the drum
      m.rod([0, HY + 1.2, 0.3], [0, base + 1.9, 13.2], 0.03, 0.03, 4, 0x8a7a5a, 0);
      // lamps on the frame
      hang(d, m, 1.9, 3.0, -2.2, 15);
      hang(d, m, 0, HY - 0.9, 0.9, 12);
      // ---- the yard: ore bin, a couple of carts on a spur, timber stack
      // (a horse's width between the bin and the first cart: with less the mare jumped the cart and was caught against the bin)
      m.push().translate(-7.4, at.bin, 2.0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 1.5, 1.3, sz * 1.3, 0.22, 2.6, 0.22, TIM);
      m.taper(0, 1.5, 0, 2.2, 1.9, 2.2, 1.55, 1.4, shade(PLANK, 0.8), 0);
      // a rim of timber round its mouth, and the ore heaped in it. (Both were a metre up, a black lid with nothing under it.)
      for (const sz of [-1, 1]) tbox(m, 0, 2.42, sz * 1.5, 3.4, 0.16, 0.14, TIM_D);
      for (const sx of [-1, 1]) tbox(m, sx * 1.62, 2.42, 0, 0.14, 0.16, 3.1, TIM_D);
      m.blob(0, 2.36, 0, 1.45, 0.5, 1.3, 7, 2, 0x6a5a52, 0);
      m.pop();
      oreCart(m, -4.6, at.full, 5.9, 0.25, true);
      oreCart(m, -4.2, at.empty, 7.7, 0.25, false);
      for (let i = 0; i < 7; i++) tbox(m, 5.2 + (i % 3) * 0.34, at.stack + 0.14 + Math.floor(i / 3) * 0.27, -1.0 + (i % 2) * 0.1, 0.3, 0.25, 4.6, shade(TIM, 0.8 + 0.35 * hash1(i * 2.7)));
      barrel(m, 4.6, 5.2, at.barrel);
      crate(m, 5.6, 5.0, at.crate, 0.8, 0.3);
    },
    top,
  );
  // legs you can't walk through
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (const [lx, lz] of [
    [3.2, -3.3],
    [-3.2, -3.3],
    [3.2, 3.1],
    [-3.2, 3.1],
    [1.6, 10.3],
    [-1.6, 10.3],
  ] as [number, number][]) d.post(s.x + lx * c + lz * sn, gy - 0.5, s.z - lx * sn + lz * c, 0.3, 3.2);
  d.solid(s.x, s.z, yaw, top + at.bin, -7.4, 1.25, 2.0, 1.75, 1.25, 1.6);
  // and what stands in the yard: the timber stack, the two carts, the barrel and the crate
  d.solid(s.x, s.z, yaw, top + at.stack, 5.54, 0.41, -0.95, 0.5, 0.41, 2.35);
  const yard = (lx: number, lz: number): [number, number] => [s.x + lx * c + lz * sn, s.z - lx * sn + lz * c];
  for (const [lx, lz, on] of [
    [-4.6, 5.9, at.full],
    [-4.2, 7.7, at.empty],
  ] as [number, number, number][]) {
    const [x, z] = yard(lx, lz);
    d.solid(x, z, yaw + 0.25, top + on, 0, 0.62, 0, 0.4, 0.62, 0.7);
  }
  const [bx, bz] = yard(4.6, 5.2);
  d.post(bx, top + at.barrel, bz, 0.36, 0.92);
  const [kx, kz] = yard(5.6, 5.0);
  d.solid(kx, kz, yaw + 0.3, top + at.crate, 0, 0.4, 0, 0.4, 0.4, 0.4);
  // ---- the hoist house
  const hx = s.x + Math.sin(yaw) * 12.2;
  const hz = s.z + Math.cos(yaw) * 12.2;
  building(d, hx, hz, yaw + Math.PI, {
    w: 8.5,
    d: 6,
    h: 3.9,
    wall: s.id === 'hollis_cage' ? WOOD.grey : WOOD.red,
    trim: WOOD.dark,
    roof: 0x4a4e52,
    door: 'single',
    windows: 1,
    lit: 1,
    sign: s.id === 'hollis_cage' ? 'Hollis Shaft' : 'Consolidated No. 1',
    signSub: s.id === 'hollis_cage' ? 'Underhalt · 750 ft' : 'Silver Mining Co.',
    signBg: '#2c2420',
    chimney: true,
    seed: Math.round(s.x),
  });
  keep.push({ x: s.x + Math.sin(yaw) * 5, z: s.z + Math.cos(yaw) * 5, r: 15 });
}

// ====================================================================== chambers

/** Lamp posts standing round a chamber's floor, so no cavern is ever black. */
export function chamberLamps(d: Dresser, c: Chamber, n: number, frac = 0.55, radius = 19): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash1(c.c[0] + i) * 0.6;
    const x = c.c[0] + Math.cos(a) * c.r[0] * frac;
    const z = c.c[2] + Math.sin(a) * c.r[2] * frac;
    d.place(
      x,
      z,
      a,
      (m) => {
        tbox(m, 0, 1.7, 0, 0.15, 3.4, 0.15, TIM_D);
        tbox(m, 0.3, 3.2, 0, 0.75, 0.09, 0.09, TIM_D);
        trod(m, [0, 2.4, 0], [0.5, 3.15, 0], 0.04, 0.04, TIM_D);
        hang(d, m, 0.6, 2.85, 0, radius);
      },
      c.floorY,
    );
    d.post(x, c.floorY, z, 0.14, 3);
  }
}

export function buildWorkings(d: Dresser, keep: KeepOut[]): void {
  kinds(d);
  for (const g of GALLERIES) dressGallery(d, g);
  for (const s of SHAFTS) dressShaft(d, s, keep);
  buildMinesNorth(d, keep);
  buildMinesSouth(d, keep);
}
