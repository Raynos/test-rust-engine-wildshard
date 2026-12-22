// Reusable pieces: mudbrick houses, awnings, stalls, palms, pottery, lanterns, carts, tents, bones.
// Everything goes into an Area's prop batch; solid pieces add their own colliders.

import * as THREE from 'three';
import { Solid } from '../../render/occlusion.ts';
import { carpet, loomPanel, pitch } from './shelter.ts';
import { cargoCase as crate, sack } from './cargo.ts';
import { M, S, boxGeo, curve, cylGeo, latheGeo, panelGrid, sheetGeo, tubeGeo, rnd } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { earthenware } from './lastwaterCeramics.ts';
import { wreckPennant, wreckStone } from './wreckShelters.ts';
import { closedDoor, houseTrim, portal, stonestairs, windowJamb } from './lastwaterArchitecture.ts';
import type { HouseStyle } from './lastwaterArchitecture.ts';

export const PAL = {
  plaster: [0xd9bb8f, 0xc9a67c, 0xe3caa3, 0xbf9566, 0xd2ae84],
  redwash: 0xb36a4a,
  wood: 0x6b4a2e, woodDark: 0x47301f, woodPale: 0x9c8466,
  stone: 0xa8957a, stoneDark: 0x7c6c58,
  indigo: 0x27477a, saffron: 0xd9952a, madder: 0xa63a2a, teal: 0x2f7a78, cream: 0xe6d8b8, plum: 0x6a3a5a, sage: 0x7f8f5a,
  leaf: 0x5a8230, leafDry: 0x8f8a42, frondDead: 0x8a6a3c,
  brass: 0xc9a25a, iron: 0x3b3733,
  lantern: 0xffb45a, fire: 0xff7a22, ember: 0xff4a12,
  signal: 0x55e6d2,
  bone: 0xe0d6bf, boneOld: 0xb8ab90,
  rope: 0xb09a6e, straw: 0xc9ac62, hide: 0x9a6a42, clay: 0xb5673e, clayPale: 0xcf9a6a, clayDark: 0x7a4630,
  water: 0x2f7f8a,
} as const;

const CLOTHS = [PAL.indigo, PAL.saffron, PAL.madder, PAL.teal, PAL.cream, PAL.plum];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export interface HouseOpts {
  color?: number;
  wallSurface?: number;
  /** Awning colours over the door: [a, b] stripes. */
  awning?: [number, number] | null;
  dome?: boolean;
  /** Second, smaller storey on the roof: fraction of the footprint. */
  upper?: number;
  stairs?: boolean;
  beams?: boolean;
  /** No door (blind store-room / wall tower). */
  blind?: boolean;
  windows?: number;
  lantern?: boolean;
  collide?: boolean;
  facade?: { style: HouseStyle; details: Batch };
}

/** A mudbrick house. Local +z is the front (door side). Returns the ground y it stands on. */
export function house(A: Area, x: number, z: number, w: number, d: number, h: number, yaw: number, o: HouseOpts = {}): number {
  const b = A.props;
  const r = A.rng;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  let y = Infinity;
  for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
    y = Math.min(y, A.h(x + lx * cs + lz * sn, z - lx * sn + lz * cs));
  }
  y -= 0.15;
  if(A.name==='lastwater')A.occluders.push(new Solid(x,y+h/2,z,w*.46,h/2-.08,d*.46,yaw));
  const col = o.color ?? PAL.plaster[Math.floor(r() * PAL.plaster.length)];
  const facade = o.facade;
  const detail = (fn: (detailBatch: Batch, style: HouseStyle) => void) => {
    if (facade) facade.details.frame(x, y, z, yaw, () => fn(facade.details, facade.style));
  };
  const seed = (Math.round(x * 100) | 0) ^ Math.imul(Math.round(z * 100), 731);
  const prevG = b.ground;
  b.ground = y + 0.15;
  const wallSurface = o.wallSurface ?? S.PLASTER;
  b.frame(x, y, z, yaw, () => {
    b.box(0, -0.6, 0, w, h + 0.6, d, { color: col, surf: wallSurface, taper: 0.045, ao: 0.28, tint: 0.05 });
    const tw = w * (1 - 0.045), td = d * (1 - 0.045);
    // parapet with worn, uneven corners
    const ph = 0.42;
    b.box(0, h, td / 2 - 0.14, tw, ph, 0.28, { color: col, surf: wallSurface, tint: 0.06 });
    b.box(0, h, -td / 2 + 0.14, tw, ph, 0.28, { color: col, surf: wallSurface, tint: 0.06 });
    b.box(tw / 2 - 0.14, h, 0, 0.28, ph, td - 0.56, { color: col, surf: wallSurface, tint: 0.06 });
    b.box(-tw / 2 + 0.14, h, 0, 0.28, ph, td - 0.56, { color: col, surf: wallSurface, tint: 0.06 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.box(sx * (tw / 2 - 0.2), h + ph, sz * (td / 2 - 0.2), 0.4, 0.22 + r() * 0.2, 0.4, { color: col, surf: wallSurface, taper: 0.3 });
    }
    // roof beams poking through the wall
    if (o.beams !== false) {
      const n = Math.max(2, Math.floor(w / 1.15));
      for (let i = 0; i < n; i++) {
        const bx = -w / 2 + (w / n) * (i + 0.5);
        b.add(cylGeo(0.075, 0.075, d + 0.9, 6), M(bx, h - 0.42, -d / 2 - 0.45, 0, Math.PI / 2), { color: PAL.woodDark, surf: S.WOOD, tint: 0.2 });
      }
    }
    // The service façades have closed, inset doors. Their closed hulls already match the house.
    if (!o.blind && facade) {
      closedDoor(b, d, facade.style);
      r(); r(); // legacy hinge and paint rolls keep the adjacent homes on their existing stream
      detail((bits, style) => portal(bits, d, style, seed));
    } else if (!o.blind) {
      const dw = 1.05, dh = 2.05;
      b.box(0, 0.12, d / 2 - 0.04, dw, dh, 0.12, { color: 0x1a1410, surf: S.VOID });
      b.box(0, dh + 0.1, d / 2 + 0.02, dw + 0.5, 0.2, 0.2, { color: PAL.wood, surf: S.WOOD });
      b.box(-dw / 2 - 0.09, 0.1, d / 2 + 0.01, 0.16, dh, 0.16, { color: PAL.wood, surf: S.WOOD });
      b.box(dw / 2 + 0.09, 0.1, d / 2 + 0.01, 0.16, dh, 0.16, { color: PAL.wood, surf: S.WOOD });
      b.box(0, 0, d / 2 + 0.3, dw + 0.7, 0.14, 0.6, { color: PAL.stone, surf: S.STONE });
      // half-open plank door
      b.add(boxGeo(0.07, dh - 0.1, dw * 0.9), M(-dw / 2 + 0.02, 0.14, d / 2 + 0.06, -0.5 - r() * 0.7), { color: [PAL.teal, PAL.indigo, PAL.wood, PAL.madder][Math.floor(r() * 4)], surf: S.WOOD, tint: 0.1 });
    }
    // windows: small, deep, high
    const nw = o.windows ?? Math.max(1, Math.floor(w / 2.6));
    for (let i = 0; i < nw; i++) {
      const wx = -w / 2 + (w / (nw + 1)) * (i + 1) + (o.blind ? 0 : (i < nw / 2 ? -0.7 : 0.7));
      if (!o.blind && Math.abs(wx) < 1.2) continue;
      const wy = Math.min(h - 1.25, 1.75 + r() * 0.3);
      b.box(wx, wy, d / 2 - 0.05, 0.46, 0.7, 0.12, { color: 0x1a1410, surf: S.VOID });
      b.box(wx, wy - 0.09, d / 2 + 0.03, 0.66, 0.09, 0.2, { color: PAL.wood, surf: S.WOOD });
      for (let k = -1; k <= 1; k++) b.box(wx + k * 0.13, wy, d / 2 + 0.015, 0.035, 0.7, 0.035, { color: PAL.woodDark, surf: S.WOOD });
      detail((bits, style) => windowJamb(bits, wx, wy, d, style));
    }
    detail((bits, style) => houseTrim(bits, w, d, h, style, seed));
    // side and back slits
    for (const sx of [-1, 1]) {
      if (r() < 0.75) b.add(boxGeo(0.12, 0.6, 0.36), M(sx * (w / 2 - 0.05), Math.min(h - 1.2, 1.9), rnd(r, -d * 0.25, d * 0.25)), { color: 0x1a1410, surf: S.VOID });
    }
    if (o.awning) awning(b, 0, 2.5, d / 2, Math.min(w - 0.4, 3.4), 2.1, o.awning, r);
    if (o.dome) {
      const dr = Math.min(tw, td) * 0.33;
      const prof: [number, number][] = [];
      for (let i = 0; i <= 7; i++) { const t = (i / 7) * Math.PI * 0.5; prof.push([Math.cos(t) * dr, Math.sin(t) * dr * 0.92]); }
      b.box(0, h, 0, dr * 2.1, 0.3, dr * 2.1, { color: col, surf: wallSurface });
      b.add(latheGeo(prof, 12), M(0, h + 0.3, 0), { color: 0xe9dcc0, surf: wallSurface, tint: 0.04 });
      b.cyl(0, h + 0.3 + dr * 0.9, 0, 0.02, 0.05, 0.5, { color: PAL.brass, surf: S.METAL, seg: 5 });
    }
    if (o.upper) {
      const uw = tw * o.upper, ud = td * 0.62, uh = 2.3;
      const ux = (tw - uw) / 2 - 0.3, uz = -(td - ud) / 2 + 0.3;
      b.box(ux, h, uz, uw, uh, ud, { color: col, surf: wallSurface, taper: 0.04, ao: 0.2, tint: 0.08, ground: null });
      b.box(ux, h + uh, uz, uw * 0.97, 0.3, ud * 0.97, { color: col, surf: wallSurface, taper: 0.03, ground: null });
      b.box(ux - uw * 0.2, h + 0.95, uz + ud / 2 - 0.04, 0.5, 0.8, 0.12, { color: 0x1a1410, surf: S.VOID });
      b.box(ux + uw * 0.2, h + 0.1, uz + ud / 2 - 0.04, 0.85, 1.8, 0.12, { color: 0x1a1410, surf: S.VOID });
    }
    if (o.stairs) {
      detail((bits, style) => stonestairs(bits, w, d, h, style, seed));
      // stair up the right-hand side to the roof
      const steps = Math.ceil(h / 0.3);
      for (let i = 0; i < steps; i++) {
        b.box(w / 2 + 0.55, -0.3, d / 2 - 0.4 - i * 0.42, 1.0, 0.3 + (i + 1) * (h / steps), 0.44, { color: col, surf: S.PLASTER, tint: 0.07 });
      }
    }
    if (o.lantern !== false && !o.blind) wallLantern(b, 1.0, 2.35, d / 2 + 0.02);
  });
  b.ground = prevG;
  if (o.collide !== false) {
    A.solid(x, y + h / 2, z, w / 2, h / 2 + 0.5, d / 2, yaw);
    if (o.stairs) {
      // a ramp the capsule can walk: three rising boxes
      for (let i = 0; i < 4; i++) {
        const lx = w / 2 + 0.55, lz = d / 2 - 0.6 - (i + 0.5) * ((Math.ceil(h / 0.3) * 0.42) / 4);
        const hh = ((i + 1) / 4) * h;
        A.solid(x + lx * cs + lz * sn, y + hh / 2 - 0.1, z - lx * sn + lz * cs, 0.5, hh / 2, (Math.ceil(h / 0.3) * 0.42) / 8, yaw);
      }
    }
  }
  return y + 0.15;
}

/** A striped awning hung from a wall at (x, y, z) reaching out along +z, on two poles. */
export function awning(b: Batch, x: number, y: number, z: number, w: number, reach: number, cols: [number, number], r: Rng, poles = true) {
  _a.set(x - w / 2, y, z + 0.05); _b.set(x + w / 2, y, z + 0.05);
  _c.set(x + w / 2, y - 0.45, z + reach); _d.set(x - w / 2, y - 0.45, z + reach);
  const g = sheetGeo(_a, _b, _c, _d, 8, 5, { sag: 0.16 + r() * 0.1, stripes: [cols[0], cols[1], 6 + Math.floor(r() * 3)], scallop: 0.12 });
  b.add(g, null, { surf: S.CLOTH, double: true, ground: null, sway: (lx, ly, lz) => Math.max(0, (lz - z) / reach - 0.2) * 0.22 });
  if (poles) {
    for (const sx of [-1, 1]) b.cyl(x + sx * (w / 2 - 0.05), 0, z + reach - 0.05, 0.035, 0.045, y - 0.42, { color: PAL.woodPale, surf: S.WOOD, seg: 5 });
  }
}

export function wallLantern(b: Batch, x: number, y: number, z: number) {
  b.box(x, y + 0.3, z + 0.14, 0.04, 0.04, 0.3, { color: PAL.iron, surf: S.METAL, ground: null, center: true, cutaway: true });
  lanternBody(b, x, y, z + 0.26);
}

export function lanternBody(b: Batch, x: number, y: number, z: number, s = 1) {
  b.box(x, y - 0.03 * s, z, 0.17 * s, 0.03 * s, 0.17 * s, { color: PAL.brass, surf: S.METAL, ground: null, cutaway: true });
  b.box(x, y, z, 0.13 * s, 0.2 * s, 0.13 * s, { color: PAL.lantern, surf: S.GLASS, glow: 5.5, ground: null, cutaway: true });
  b.cyl(x, y + 0.2 * s, z, 0.02 * s, 0.11 * s, 0.09 * s, { color: PAL.brass, surf: S.METAL, seg: 4, ground: null, ry: Math.PI / 4, cutaway: true });
}

/** A lamp post: a leaning timber with a hanging lantern. */
export function lampPost(A: Area, x: number, z: number, h = 3.1, yaw = 0) {
  const b = A.props, y = A.h(x, z);
  b.frame(x, y, z, yaw, () => {
    b.cyl(0, -0.3, 0, 0.05, 0.075, h + 0.3, { color: PAL.woodDark, surf: S.WOOD, seg: 6, ground: y });
    b.beam(0, h - 0.15, 0, 0.62, h + 0.05, 0, 0.035, { color: PAL.woodDark, surf: S.WOOD, ground: null });
    b.beam(0.56, h, 0, 0.56, h - 0.28, 0, 0.01, { color: PAL.iron, surf: S.METAL, ground: null, cutaway: true });
    lanternBody(b, 0.56, h - 0.55, 0, 1.15);
  });
  A.post(x, y, z, h, 0.1);
}

/** Bunting / lantern line between two points, sagging. */
export function bunting(b: Batch, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: Rng,
  lanterns: boolean | { knot: number; hang: (b:Batch,x:number,y:number,z:number)=>void } = false) {
  const n = Math.max(4, Math.round(Math.hypot(bx - ax, bz - az) / 0.7));
  const sag = 0.35 + Math.hypot(bx - ax, bz - az) * 0.035;
  let px = ax, py = ay, pz = az;
  const dx = bx - ax, dz = bz - az, dl = Math.hypot(dx, dz) || 1;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = ax + dx * t, z = az + dz * t, y = ay + (by - ay) * t - Math.sin(Math.PI * t) * sag;
    b.beam(px, py, pz, x, y, z, 0.012, { color: PAL.rope, surf: S.WOOD, ground: null });
    if (i < n) {
      if (lanterns && i % 4 === 2) {
        if (typeof lanterns==='object' && i===lanterns.knot) lanterns.hang(b,x,y,z);
        else lanternBody(b, x, y - 0.3, z, 0.9);
      } else {
        // a pennant: a small triangle of cloth
        const g = new THREE.BufferGeometry();
        const hw = 0.16, hl = 0.34 + r() * 0.12;
        g.setAttribute('position', new THREE.Float32BufferAttribute([-hw * dx / dl, 0, -hw * dz / dl, hw * dx / dl, 0, hw * dz / dl, 0, -hl, 0], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0.15, 0.3], 2));
        g.computeVertexNormals();
        g.computeBoundingBox();
        b.add(g, M(x, y, z), { color: CLOTHS[Math.floor(r() * CLOTHS.length)], surf: S.CLOTH, double: true, ground: null, sway: (_x, ly) => Math.min(1, -ly * 2.2) * 0.5 });
      }
    }
    px = x; py = y; pz = z;
  }
}

/** A tall banner on a pole: `h` pole height, cloth hangs from a cross-arm. */
export function banner(A: Area, x: number, z: number, h: number, color: number, o: { yaw?: number; accent?: number; len?: number; y?: number; collide?: boolean; width?: number } = {}) {
  const b = A.props, y = o.y ?? A.h(x, z);
  const len = o.len ?? h * 0.55, w = o.width ?? 0.75;
  b.frame(x, y, z, o.yaw ?? 0, () => {
    b.cyl(0, -0.4, 0, 0.04, 0.07, h + 0.4, { color: PAL.woodDark, surf: S.WOOD, seg: 6, ground: y });
    b.beam(-0.08, h - 0.12, 0, w + 0.12, h - 0.12, 0, 0.03, { color: PAL.woodDark, surf: S.WOOD, ground: null });
    _a.set(0.06, h - 0.14, 0); _b.set(w + 0.04, h - 0.14, 0); _c.set(w + 0.04, h - 0.14 - len, 0); _d.set(0.06, h - 0.14 - len, 0);
    const g = sheetGeo(_a, _b, _c, _d, 3, 8, { sag: 0, stripes: [color, o.accent ?? color, 3] });
    b.add(g, null, { surf: S.CLOTH, double: true, ground: null, sway: (_lx, ly) => Math.pow(Math.min(1, Math.max(0, (h - 0.14 - ly) / len)), 1.3) * 0.75 });
    b.cyl(0, h, 0, 0.0, 0.06, 0.16, { color: PAL.brass, surf: S.METAL, seg: 5, ground: null });
  });
  if (o.collide !== false) A.post(x, y, z, h, 0.09);
}

const POT_PROFILES: [number, number][][] = [
  [[0.0, 0], [0.16, 0], [0.3, 0.14], [0.36, 0.36], [0.3, 0.6], [0.16, 0.76], [0.15, 0.86], [0.2, 0.92], [0.17, 0.93], [0.12, 0.84]],
  [[0.0, 0], [0.12, 0], [0.22, 0.2], [0.24, 0.5], [0.14, 0.8], [0.1, 1.0], [0.14, 1.08], [0.11, 1.09], [0.08, 1.0]],
  [[0.0, 0], [0.2, 0], [0.34, 0.1], [0.36, 0.26], [0.3, 0.32], [0.33, 0.36], [0.31, 0.37], [0.26, 0.3]],
  [[0.0, 0], [0.26, 0], [0.42, 0.25], [0.46, 0.6], [0.36, 0.95], [0.24, 1.08], [0.28, 1.16], [0.24, 1.17], [0.2, 1.08]],
];
const potGeos: THREE.BufferGeometry[] = [];
export function pot(b: Batch, x: number, y: number, z: number, kind: number, s = 1, color: number = PAL.clay, tilt = 0, r?: Rng) {
  if (!potGeos.length) for (const p of POT_PROFILES) potGeos.push(latheGeo(p, 9));
  b.add(potGeos[kind % potGeos.length], M(x, y - 0.02, z, r ? r() * 6 : 0, tilt, 0, s), { color, color2: color, surf: S.PLASTER, ao: 0.3, tint: 0.14 });
}

/** A cluster of pots, jars and baskets. */
export function potCluster(A: Area, x: number, z: number, n: number, spread = 0.9) {
  const r = A.rng, b = A.props;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * spread;
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    const col = [PAL.clay, PAL.clayPale, PAL.clayDark, PAL.clay][Math.floor(r() * 4)];
    pot(b, px, A.h(px, pz), pz, Math.floor(r() * 4), 0.7 + r() * 0.5, col, r() < 0.12 ? 1.45 : 0, r);
  }
}

export { crate, sack };

export function barrel(b: Batch, x: number, y: number, z: number, s = 1) {
  b.add(latheGeo([[0, 0], [0.26, 0], [0.31, 0.3], [0.31, 0.5], [0.26, 0.8], [0, 0.8]], 10), M(x, y, z, 0, 0, 0, s), { color: PAL.wood, surf: S.WOOD, ao: 0.3, tint: 0.12 });
  for (const hy of [0.14, 0.66]) b.cyl(x, y + hy * s, z, 0.3 * s, 0.3 * s, 0.045 * s, { color: PAL.iron, surf: S.METAL, seg: 10, open: true });
}

/** Stacked goods: crates, sacks, a barrel. */
export function goods(A: Area, x: number, z: number, n: number, spread = 1.1) {
  const r = A.rng, b = A.props;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * spread;
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = A.h(px, pz);
    const k = r();
    if (k < 0.4) { const s = 0.5 + r() * 0.35; crate(b, px, py, pz, s, r() * 3); if (r() < 0.35) crate(b, px, py + s * 0.84, pz, s * 0.8, r() * 3); }
    else if (k < 0.75) sack(b, px, py, pz, 0.9 + r() * 0.4, r() * 6, r() < 0.3 ? 0x9a7f52 : 0xb89c6a);
    else barrel(b, px, py, pz, 0.9 + r() * 0.25);
  }
}

export const rug = carpet;

/** A market stall: four posts, a draped canopy, a counter with goods. */
export function stall(A: Area, x: number, z: number, yaw: number, cols: [number, number], ware: 'pots' | 'fruit' | 'cloth' | 'tools' | 'water' = 'pots', w = 3.0, d = 2.2) {
  const b = A.props, r = A.rng, y = A.h(x, z);
  const prevG = b.ground;
  b.ground = y;
  b.frame(x, y, z, yaw, () => {
    const h = 2.35;
    for (const [sx, sz, hh] of [[-1, -1, h + 0.35], [1, -1, h + 0.35], [-1, 1, h], [1, 1, h]]) {
      b.cyl(sx * w / 2, -0.2, sz * d / 2, .047, .069, hh + .224,
        { color: PAL.wood, color2: PAL.woodPale, surf: S.WOOD, seg: 7, rz: sx * .017 });
      for (let i = 0; i < 3; i++) b.cyl(sx * w / 2 - sx * .037, hh - .13 + i * .031, sz * d / 2,
        .067, .064, .024, { color: i % 2 ? 0xa4794e : 0xc5a06a, surf: S.WOOD, seg: 6, ground: null, close: true });
    }
    const cover = (u: number, v: number): [number, number, number] => [
      (w + .46) * (u - .5),
      h + .36 - v * .495 - .196 * Math.sin(Math.PI * v) * (.69 + .31 * Math.sin(Math.PI * u)) +
        .038 * Math.sin(u * Math.PI * 7) * Math.sin(Math.PI * v),
      -d / 2 - .231 + (d + .75) * v,
    ];
    b.add(loomPanel(8, 8, cover), null, {
      color: cols[0], dye: cols[1], surf: S.FLY, double: true, ground: null,
      sway: (_lx, _ly, lz) => Math.max(0, (lz + d / 2) / d - .5) * .18,
    });
    for (const sz of [-1, 1]) b.beam(-w / 2 - .19, h + (sz < 0 ? .316 : -.039), sz * d / 2,
      w / 2 + .19, h + (sz < 0 ? .35 : -.043), sz * d / 2, .055,
      { color: PAL.woodDark, color2: PAL.woodPale, surf: S.WOOD, round: true, ground: null });

    // The solid counter still supports the same shelves and front working edge.
    b.box(0, 0, d / 2 - .35, w - .3, .847, .7, { color: PAL.wood, surf: S.WOOD, ao: .29, tint: .1 });
    for (let j = 0; j < 3; j++) b.box(0, .847 + .003 * Math.cos(j), d / 2 - .620 + j * .272,
      w - .11 - j * .012, .064, .259, { color: [PAL.woodPale, 0xb19471, 0x987850][j], surf: S.WOOD });
    b.add(loomPanel(8, 6, (u, v) => [
      (u - .5) * (w - .346), .829 - .57 * v, d / 2 + .021 + Math.sin(u * Math.PI * 9) * .026 * v,
    ]), null, { surf: S.RUG, color: cols[0], dye: cols[1], double: true, ground: null });
    const top = 0.91;
    for (let i = 0; i < 6; i++) {
      const gx = -w / 2 + 0.45 + ((w - 0.9) / 5) * i + (r() - 0.5) * 0.1, gz = d / 2 - 0.35 + (r() - 0.5) * 0.3;
      if (ware === 'pots' || ware === 'water') {
        const kind = Math.floor(r() * 3), scale = .35 + r() * .2;
        const dye = ware === 'water' ? 0 : Math.floor(r() * 3);
        const base = [0xba7349, 0x97563b, 0xad684b][dye];
        earthenware(b, gx, top, gz, { kind, scale, base, yaw: r() * 6, detail: false,
          finish: dye === 0 ? 'painted' : dye === 2 ? 'glazed' : 'bare', water: ware === 'water' });
      }
      else if (ware === 'fruit') {
        const fruit = [0xbf6732, 0x933d27, 0xcfa13f, 0x777d44][Math.floor(r() * 4)];
        const hue = 0.89 + b.rng() * .21;
        const random = mulberry32(Math.round(x * 700 + z * 761 + i * 43));
        b.add(latheGeo([[0, 0], [.151, 0], [.204, .031], [.224, .114], [.229, .128],
          [.209, .141], [.19, .12], [.163, .052], [0, .031]], 8), M(gx, top, gz),
          { color: 0xb58b4e, color2: 0xd8ae72, surf: S.WOOD, ground: null });
        const shape = new THREE.IcosahedronGeometry(.058);
        for (let f = 0; f < 11; f++) {
          const u = random(), a = random() * Math.PI * 2;
          const d = Math.sqrt(u) * .159;
          const color = new THREE.Color(fruit).multiplyScalar(hue * (.80 + .38 * random())).getHex();
          b.add(shape, M(gx + d * Math.sin(a), top + .128 + (1 - u) * .087, gz + d * Math.cos(a),
            a * .21, random() * 2.25, random() * .7, [.95, 1.1 + .2 * random(), .9]),
            { color, surf: S.PLASTER, ground: null });
        }
        shape.dispose();
      } else if (ware === 'cloth') {
        b.box(gx, top, gz, 0.34, 0.07 + r() * 0.16, 0.5, { color: CLOTHS[Math.floor(r() * CLOTHS.length)], surf: S.CLOTH, ground: null, ry: (r() - 0.5) * 0.3 });
      } else {
        b.box(gx, top, gz, 0.07, 0.03, 0.5 + r() * 0.2, { color: PAL.iron, surf: S.METAL, ground: null, ry: (r() - 0.5) * 0.6 });
        b.box(gx, top, gz + 0.3, 0.05, 0.05, 0.18, { color: PAL.wood, surf: S.WOOD, ground: null });
      }
    }
    // hanging things from the front rail
    b.beam(-w / 2, h - 0.02, d / 2, w / 2, h - 0.02, d / 2, 0.025, { color: PAL.woodPale, surf: S.WOOD, ground: null });
    for (let i = 0; i < 4; i++) {
      const hx = -w / 2 + 0.4 + ((w - 0.8) / 3) * i;
      if (ware === 'cloth') b.box(hx, h - 0.95, d / 2, 0.42, 0.9, 0.02, { color: CLOTHS[(i + 1) % CLOTHS.length], surf: S.CLOTH, ground: null, sway: 0 });
      else if (i % 2 === 0) lanternBody(b, hx, h - 0.42, d / 2, 0.8);
      else { b.beam(hx, h - 0.02, d / 2, hx, h - 0.4, d / 2, 0.008, { color: PAL.rope, surf: S.WOOD, ground: null }); pot(b, hx, h - 0.62, d / 2, 2, 0.4, PAL.brass, 0, r); }
    }
  });
  b.ground = prevG;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const lz = d / 2 - 0.35;
  A.solid(x + lz * sn, y + 0.45, z + lz * cs, (w - 0.3) / 2, 0.45, 0.38, yaw);
}

// ---- palms ---------------------------------------------------------------------------------

export { palm } from './dateGrove.ts';

/** Reeds / tall grass clump. */
export function reeds(A: Area, x: number, z: number, n: number, spread: number, h = 1.5, color = 0x7d8a3a) {
  const b = A.props, r = A.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * spread;
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = A.h(px, pz);
    const hh = h * (0.6 + r() * 0.7);
    const bend = (r() - 0.5) * 0.5, ry = r() * 6.28;
    const g = bladeGeo(hh, 0.035 + r() * 0.02, bend);
    b.add(g, M(px, py - 0.05, pz, ry), { color, color2: r() < 0.3 ? 0xb5a55a : 0x9aa04a, surf: S.LEAF, double: true, ground: null, tint: 0.2, sway: (_x, ly) => Math.pow(ly / hh, 1.6) * 0.5 });
    if (r() < 0.25) b.cyl(px + Math.sin(ry) * bend * hh * 0.6, py + hh * 0.86, pz + Math.cos(ry) * bend * hh * 0.6, 0.02, 0.035, 0.24, { color: 0x5a3e26, surf: S.WOOD, seg: 5, ground: null, sway: 0.5 });
  }
}
const bladeCache = new Map<string, THREE.BufferGeometry>();
function bladeGeo(h: number, w: number, bend: number): THREE.BufferGeometry {
  const key = `${h.toFixed(1)}:${w.toFixed(2)}:${bend.toFixed(1)}`;
  let g = bladeCache.get(key);
  if (g) return g;
  const pos: number[] = [], idx: number[] = [], uv: number[] = [];
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const t = i / n, ww = w * (1 - t * 0.85);
    pos.push(-ww, h * t, bend * h * t * t, ww, h * t, bend * h * t * t);
    uv.push(0, t * h, ww * 2, t * h);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.userData.panelLevels = [
    panelGrid(2,[0,1],[0,2,4],true),
    panelGrid(2,[0,1],[0,4],true),
  ];
  bladeCache.set(key, g);
  return g;
}

// ---- camp and road furniture ------------------------------------------------------------------

/** A low tent: ridge pole, two A-frames, draped cloth, guy ropes. */
export function tent(A: Area, x: number, z: number, yaw: number, w = 3.2, l = 3.6, h = 2.1, cols: [number, number] = [PAL.cream, PAL.madder]) {
  const lining = CLOTHS[Math.floor(A.rng() * CLOTHS.length)];
  pitch(A,x,z,yaw,w,l,h,cols,lining);
}

export { hearth as campfire } from './hearth.ts';

/** A two-wheeled cart. `wreck` tips it, breaks a wheel and spills the load. */
export function cart(A: Area, x: number, z: number, yaw: number, o: { wreck?: boolean; load?: 'water' | 'goods' | 'none'; collide?: boolean } = {}) {
  const b = A.props, r = A.rng, y = A.h(x, z);
  const prevG = b.ground;
  b.ground = y;
  const tilt = o.wreck ? 0.34 : 0.0;
  const m = M(x, y + (o.wreck ? 0.1 : 0), z, yaw, o.wreck ? 0.1 : -0.04, tilt);
  const prev = b.xf;
  b.xf = prev ? prev.clone().multiply(m) : m;
  const wheel = (wx: number, wz: number, broken: boolean) => {
    if (broken) return;
    b.add(new THREE.TorusGeometry(0.62, 0.06, 5, 14), M(wx, 0.66, wz, Math.PI / 2), { color: PAL.woodDark, surf: S.WOOD });
    for (let i = 0; i < 4; i++) b.add(boxGeo(0.05, 1.2, 0.05), M(wx, 0.66, wz, 0, (i / 4) * Math.PI, 0).multiply(M(0, -0.6, 0)), { color: PAL.wood, surf: S.WOOD });
    b.add(cylGeo(0.1, 0.1, 0.2, 6), M(wx - 0.1, 0.66, wz, 0, 0, -Math.PI / 2), { color: PAL.iron, surf: S.METAL });
  };
  b.box(0, 0.74, 0, 1.5, 0.1, 2.6, { color: PAL.wood, surf: S.WOOD, tint: 0.1 });
  for (const sx of [-1, 1]) {
    b.box(sx * 0.74, 0.84, 0, 0.06, 0.5, 2.6, { color: PAL.woodPale, surf: S.WOOD, tint: 0.1 });
    for (let i = 0; i < 4; i++) b.box(sx * 0.78, 0.74, -1.1 + i * 0.73, 0.06, 0.74, 0.08, { color: PAL.woodDark, surf: S.WOOD });
  }
  b.box(0, 0.84, -1.28, 1.5, 0.5, 0.06, { color: PAL.woodPale, surf: S.WOOD });
  wheel(-0.92, 0.1, false);
  wheel(0.92, 0.1, !!o.wreck);
  // shafts
  for (const sx of [-1, 1]) b.beam(sx * 0.5, 0.74, 1.3, sx * 0.42, o.wreck ? 0.9 : 0.5, 3.4, 0.045, { color: PAL.woodPale, surf: S.WOOD, round: true });
  if (o.load === 'water') {
    for (let i = 0; i < 3; i++) {
      b.add(cylGeo(0.36, 0.36, 0.9, 10), M(-0.02 + (i % 2) * 0.04, 1.2, -0.85 + i * 0.82, 0, 0, Math.PI / 2).multiply(M(0, -0.45, 0)), { color: PAL.woodPale, surf: S.WOOD, tint: 0.1 });
      for (const hx of [-0.3, 0.3]) b.add(cylGeo(0.37, 0.37, 0.05, 10, true), M(hx, 1.2, -0.85 + i * 0.82, 0, 0, Math.PI / 2), { color: PAL.iron, surf: S.METAL });
    }
  } else if (o.load === 'goods') {
    for (let i = 0; i < 5; i++) {
      if (r() < 0.5) crate(b, (r() - 0.5) * 0.7, 0.84, -0.9 + i * 0.45, 0.5 + r() * 0.2, r());
      else sack(b, (r() - 0.5) * 0.7, 0.84, -0.9 + i * 0.45, 0.9, r() * 6);
    }
    b.box(0, 1.34, -0.2, 1.4, 0.03, 1.8, { color: CLOTHS[Math.floor(r() * CLOTHS.length)], surf: S.CLOTH, sway: 0.03 });
  }
  b.xf = prev;
  if (o.wreck) {
    // the lost wheel and spilled load
    const wx = x + Math.cos(yaw) * 2.2 + 0.6, wz = z - Math.sin(yaw) * 2.2 + 0.9;
    b.add(new THREE.TorusGeometry(0.62, 0.06, 5, 14), M(wx, A.h(wx, wz) + 0.08, wz, 0.4, Math.PI / 2 - 0.12), { color: PAL.woodDark, surf: S.WOOD });
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.28, d = 1.4 + r() * 1.8;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (o.load === 'water') barrel(b, px, A.h(px, pz) - 0.1, pz, 0.9);
      else if (r() < 0.5) crate(b, px, A.h(px, pz) - 0.12, pz, 0.55, r() * 3);
      else sack(b, px, A.h(px, pz) - 0.05, pz, 1, r() * 6);
    }
  }
  b.ground = prevG;
  if (o.collide !== false) A.solid(x, y + 0.7, z, 0.85, 0.7, 1.4, yaw);
}

/** A pile of stones marking the way; `flag` adds a rag on a stick. */
export function cairn(A: Area, x: number, z: number, h = 1.2, flag: number | null = null) {
  const b = A.props, r = A.rng, y = A.h(x,z);
  const seed = Math.imul(Math.round(x*200),47) ^ Math.round(z*239);
  const shades = [0x94674d,0xae906c,0xb39268,0xc3a97c,0x8c725a,0xb58458];
  let yy = y-.1, size = h*.34, i = 0;
  // Use the same four layout samples and one tint per course. Other
  // residents of this area, including their solid posts, share both streams.
  while (yy < y+h) {
    const dx = (r()-.5)*size*.34, dz = (r()-.5)*size*.34;
    const wide = .91 + r()*.53, deep = .68 + r()*.24;
    const dye = shades[Math.floor(b.rng()*shades.length)];
    const thick = size*.78;
    wreckStone(b,x+dx,yy,z+dz,size*wide,thick*1.15,deep,seed+i*157,
      {color:dye,ground:y,slate:true});
    yy += thick;
    i++;
    size *= .8;
    if (size < .08) break;
  }
  if (flag !== null) {
    const angle = .17*Math.sin(seed) - .16;
    wreckPennant(A,x,z,yy-y-.22,yy-y+.945,.91,.374,flag,angle,true);
  }
}

/** Animal bones: a ribcage with spine and skull, half buried. `s` scales it (1 = camel-sized). */
export function carcass(A: Area, x: number, z: number, yaw: number, s = 1, color: number = PAL.bone) {
  const b = A.props, r = A.rng, y = A.h(x, z);
  const prevG = b.ground;
  b.ground = y;
  b.frame(x, y - 0.12 * s, z, yaw, () => {
    const spine = curve([[0, 0.3 * s, -1.2 * s], [0, 0.62 * s, -0.4 * s], [0, 0.6 * s, 0.5 * s], [0, 0.34 * s, 1.3 * s]], 10);
    b.add(tubeGeo(spine, 0.06 * s, 5), null, { color, surf: S.BONE });
    for (let i = 0; i < 7; i++) {
      const t = -0.7 + i * 0.26;
      const hgt = (0.62 - Math.abs(t) * 0.12) * s;
      const wide = (0.5 - Math.abs(t - 0.1) * 0.22) * s;
      for (const sx of [-1, 1]) {
        if (r() < 0.14) continue;
        const rib = curve([[0, hgt, t * s], [sx * wide * 0.8, hgt * 0.95, t * s + 0.03], [sx * wide, hgt * 0.45, t * s + 0.06], [sx * wide * 0.7, -0.05, t * s + 0.1]], 6);
        b.add(tubeGeo(rib, (tt) => (0.035 - 0.015 * tt) * s, 4), null, { color, surf: S.BONE, tint: 0.08 });
      }
    }
    // skull
    b.add(new THREE.SphereGeometry(0.2 * s, 7, 5), M(0.1 * s, 0.22 * s, 1.55 * s, 0.3, 0.3, 0, [0.8, 0.75, 1.5]), { color, surf: S.BONE });
    b.box(0.16 * s, 0.1 * s, 1.85 * s, 0.14 * s, 0.1 * s, 0.34 * s, { color, surf: S.BONE, ry: 0.3 });
  });
  b.ground = prevG;
}

/** A signpost with pointing boards. */
export function signpost(A: Area, x: number, z: number, arms: number[], h = 2.6) {
  const b = A.props, y = A.h(x, z);
  b.cyl(x, y - 0.4, z, 0.055, 0.075, h + 0.4, { color: PAL.woodDark, surf: S.WOOD, seg: 6, ground: y, rz: 0.04 });
  arms.forEach((a, i) => {
    b.add(boxGeo(1.25, 0.24, 0.045), M(x, y + h - 0.35 - i * 0.34, z, a).multiply(M(0.52, 0, 0)), { color: PAL.woodPale, surf: S.WOOD, ground: null, tint: 0.12 });
  });
  A.post(x, y, z, h, 0.09);
}

/** Post-and-rail fence along a polyline (closed if `loop`). Leaves gaps where `gap(i)` is true. */
export function fence(A: Area, pts: [number, number][], o: { h?: number; loop?: boolean; gap?: (i: number) => boolean; rails?: number; collide?: boolean } = {}) {
  const b = A.props, r = A.rng;
  const h = o.h ?? 1.15, n = pts.length;
  for (let i = 0; i < (o.loop ? n : n - 1); i++) {
    const a = pts[i], c = pts[(i + 1) % n];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const segs = Math.max(1, Math.round(len / 1.9));
    for (let k = 0; k <= segs; k++) {
      if (k === segs && (o.loop || i < n - 2)) continue;
      const t = k / segs, px = a[0] + (c[0] - a[0]) * t, pz = a[1] + (c[1] - a[1]) * t, py = A.h(px, pz);
      b.cyl(px, py - 0.3, pz, 0.045, 0.06, h + 0.3 + r() * 0.12, { color: PAL.woodDark, surf: S.WOOD, seg: 5, ground: py, rz: (r() - 0.5) * 0.08, rx: (r() - 0.5) * 0.08 });
    }
    if (o.gap?.(i)) continue;
    const ya = A.h(a[0], a[1]), yc = A.h(c[0], c[1]);
    for (let k = 0; k < (o.rails ?? 2); k++) {
      const hy = h * (0.42 + k * 0.45);
      b.beam(a[0], ya + hy + (r() - 0.5) * 0.06, a[1], c[0], yc + hy + (r() - 0.5) * 0.06, c[1], 0.035, { color: PAL.woodPale, surf: S.WOOD, round: true, ground: null, tint: 0.15 });
    }
    if (o.collide !== false) {
      const yaw = Math.atan2(c[0] - a[0], c[1] - a[1]);
      A.solid((a[0] + c[0]) / 2, (ya + yc) / 2 + h / 2, (a[1] + c[1]) / 2, 0.08, h / 2, len / 2, yaw);
    }
  }
}

/** Water / feed trough. */
export function trough(A: Area, x: number, z: number, yaw: number, water = true) {
  const b = A.props, y = A.h(x, z);
  b.frame(x, y, z, yaw, () => {
    b.box(0, 0, 0, 0.7, 0.45, 2.2, { color: PAL.stone, surf: S.STONE, ao: 0.3, ground: y });
    b.box(0, 0.4, 0, 0.5, 0.06, 2.0, { color: water ? 0x2a5a66 : PAL.straw, surf: water ? S.GLASS : S.WOOD, ground: null });
  });
  A.solid(x, y + 0.22, z, 0.35, 0.25, 1.1, yaw);
}

/** A weapon / tool rack: frame with things leaning on it. */
export function rack(A: Area, x: number, z: number, yaw: number, kind: 'weapons' | 'hides' = 'weapons') {
  const b = A.props, y = A.h(x, z);
  const prevG = b.ground;
  b.ground = y;
  b.frame(x, y, z, yaw, () => {
    for (const sx of [-1, 1]) b.cyl(sx * 0.9, -0.2, 0, 0.04, 0.05, 2.0, { color: PAL.woodDark, surf: S.WOOD, seg: 5 });
    b.beam(-1.0, 1.7, 0, 1.0, 1.7, 0, 0.035, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: null });
    b.beam(-1.0, 0.6, 0, 1.0, 0.6, 0, 0.035, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: null });
    if (kind === 'weapons') {
      for (let i = 0; i < 5; i++) {
        const gx = -0.72 + i * 0.36;
        if (i % 3 === 0) {
          b.beam(gx, 0.02, 0.22, gx, 2.3, 0.02, 0.022, { color: PAL.woodPale, surf: S.WOOD, round: true });
          b.add(cylGeo(0, 0.05, 0.36, 4), M(gx, 2.3, 0.02, 0, -0.09, 0), { color: 0xb8b4aa, surf: S.METAL, ground: null });
        } else if (i % 3 === 1) {
          // scimitar: curved blade
          const blade = curve([[gx, 0.5, 0.2], [gx, 1.1, 0.12], [gx + 0.06, 1.5, 0.06], [gx + 0.16, 1.72, 0.04]], 6);
          b.add(tubeGeo(blade, (t) => 0.05 * (1 - t * 0.7), 4, { flat: 0.18 }), null, { color: 0xc4c0b6, surf: S.METAL, ground: null });
          b.box(gx, 0.28, 0.22, 0.04, 0.22, 0.04, { color: PAL.woodDark, surf: S.WOOD, ground: null, rx: -0.12 });
        } else {
          // long rifle
          b.beam(gx, 0.05, 0.24, gx, 1.95, 0.03, 0.02, { color: PAL.iron, surf: S.METAL, round: true });
          b.box(gx, 0.05, 0.24, 0.05, 0.6, 0.11, { color: PAL.wood, surf: S.WOOD, rx: -0.11 });
        }
      }
    } else {
      for (let i = 0; i < 2; i++) {
        _a.set(-0.85 + i * 0.9, 1.68, 0); _b.set(-0.1 + i * 0.9, 1.68, 0); _c.set(-0.02 + i * 0.9, 0.66, 0.02); _d.set(-0.93 + i * 0.9, 0.66, 0.02);
        b.add(sheetGeo(_a, _b, _c, _d, 3, 3, { sag: 0 }), null, { color: i ? 0x8a5a3a : PAL.hide, surf: S.CLOTH, double: true, ground: null, sway: 0.02 });
      }
    }
  });
  b.ground = prevG;
  A.solid(x, y + 0.9, z, 1.0, 0.9, 0.15, yaw);
}

/** A ladder leaning from the ground to height `h`. */
export function ladder(b: Batch, x: number, y: number, z: number, h: number, yaw: number, lean = 0.22) {
  b.frame(x, y, z, yaw, () => {
    const l = h / Math.cos(lean);
    for (const sx of [-1, 1]) b.add(cylGeo(0.03, 0.035, l, 5), M(sx * 0.24, 0, 0, 0, -lean), { color: PAL.woodPale, surf: S.WOOD });
    for (let i = 1; i < l / 0.34; i++) {
      b.add(cylGeo(0.022, 0.022, 0.5, 4), M(-0.25, i * 0.34 * Math.cos(lean), -i * 0.34 * Math.sin(lean), 0, 0, -Math.PI / 2), { color: PAL.wood, surf: S.WOOD, ground: null });
    }
  });
}
