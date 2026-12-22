// Building pieces for the Unfinished Giant and the Hollowstone Quarry:
// masons' scaffolds, plank and stone stairs, kerbs, catch nets, rope fences,
// unlit lanterns, flame bowls and warden plinths. Everything works in the
// PropSet's current frame (call inside `ps.at`), so it can be used in the
// Giant's own frame or out on the quarry floor.
import * as THREE from 'three';
import { C } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';

export type V3 = [x: number, y: number, z: number];

/** Hollowstone: pale, faceted, with a warm bounce low down. */
export const HS = {
  lo: 0xa39882, hi: 0xe6dcc2, warm: 0xd8bc94, mid: 0xc6bca4,
  roughLo: 0x8f8676, roughHi: 0xbfb49b, chisel: 0x6f675a, dark: 0x4a4540,
  mark: 0xffd78a, moss: 0x55863a, mossHi: 0x93c257, beard: 0x4d8436, beardHi: 0xa3cf62,
  hay: 0xcaa64e, hayHi: 0xe8c96a, rubble: 0x9a917f,
} as const;

/** Faint self-light for masons' marks and unlit lantern glass (never more than 0.3). */
export const FAINT = 0.3;

const up = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ timber
/** A timber post from y0 to y1. */
export function post(ps: PropSet, x: number, z: number, y0: number, y1: number, r = 0.2): void {
  ps.wood.limb(x, y0, z, x, y1, z, r, r * 0.9, 5, { color: C.timber, colorTop: C.timberLight });
}

/** A rope (thin limb) from a to b. */
export function rope(ps: PropSet, a: V3, b: V3, r = 0.05): void {
  ps.wood.limb(a[0], a[1], a[2], b[0], b[1], b[2], r, r, 4, { color: C.rope });
}

/** A rope that sags between a and b. */
export function sagRope(ps: PropSet, a: V3, b: V3, sag = 0.3, r = 0.045): void {
  const n = 3;
  let p = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const q: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
    rope(ps, p, q, r);
    p = q;
  }
}

export interface DeckOpts {
  /** planks run along x or z */
  along?: 'x' | 'z';
  /** run posts at the corners down to this height (frame y) */
  postsTo?: number;
  /** extra posts along the long sides */
  midPosts?: boolean;
  collide?: boolean;
  seed?: number;
}

/** A plank deck over [x0,x1]×[z0,z1] with its walking surface at y. */
export function plankDeck(ps: PropSet, x0: number, x1: number, z0: number, z1: number, y: number, o: DeckOpts = {}): void {
  const W = ps.wood;
  const r = mulberry32(o.seed ?? Math.round(x0 * 13 + z0 * 7 + y));
  const along = o.along ?? (x1 - x0 > z1 - z0 ? 'x' : 'z');
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const span = along === 'x' ? d : w, n = Math.max(2, Math.round(span / 0.6));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, col = r() > 0.5 ? C.plank : C.plankLight;
    if (along === 'x') W.box(w + 0.1, 0.16, span / n - 0.04, [cx, y - 0.08, z0 + t * d], { color: col, colorTop: C.plankLight });
    else W.box(span / n - 0.04, 0.16, d + 0.1, [x0 + t * w, y - 0.08, cz], { color: col, colorTop: C.plankLight });
  }
  // joists under the planks
  for (const s of [-1, 1]) {
    if (along === 'x') W.box(w, 0.26, 0.24, [cx, y - 0.29, cz + s * (d / 2 - 0.2)], { color: C.timber });
    else W.box(0.24, 0.26, d, [cx + s * (w / 2 - 0.2), y - 0.29, cz], { color: C.timber });
  }
  if (o.postsTo !== undefined && o.postsTo < y - 0.5) {
    const xs = [x0 + 0.2, x1 - 0.2], zs = [z0 + 0.2, z1 - 0.2];
    for (const px of xs) for (const pz of zs) post(ps, px, pz, o.postsTo - 0.3, y - 0.2);
    if (o.midPosts) {
      if (w > d) for (const pz of zs) post(ps, cx, pz, o.postsTo - 0.3, y - 0.2);
      else for (const px of xs) post(ps, px, cz, o.postsTo - 0.3, y - 0.2);
    }
    // a cross brace on each long side
    const h = y - o.postsTo;
    if (h > 2) {
      if (w >= d) for (const pz of zs) W.limb(x0 + 0.2, o.postsTo + 0.4, pz, x1 - 0.2, y - 0.5, pz, 0.09, 0.09, 4, { color: C.timberLight });
      else for (const px of xs) W.limb(px, o.postsTo + 0.4, z0 + 0.2, px, y - 0.5, z1 - 0.2, 0.09, 0.09, 4, { color: C.timberLight });
    }
  }
  if (o.collide ?? true) ps.box(cx, y - 0.2, cz, w / 2, 0.2, d / 2);
}

/** A flat stone slab (deck) with its top at y, optionally solid down to `base`. */
export function stoneDeck(ps: PropSet, x0: number, x1: number, z0: number, z1: number, y: number, base = y - 0.6, seed = 1, collide = true): void {
  const h = y - base, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  ps.stone.box(x1 - x0, h, z1 - z0, [cx, base + h / 2, cz], { color: HS.lo, colorTop: HS.mid, lumpy: 0.05, seed, speckle: 0.05 });
  if (collide) ps.box(cx, base + h / 2, cz, (x1 - x0) / 2, h / 2, (z1 - z0) / 2);
}

export type FlightStyle = 'timber' | 'stone' | 'plank';

/**
 * A walkable flight from a to b (the walking surface runs along the centre
 * line, `hw` to each side): a ramp collider, treads, and low side kerbs.
 * Stone flights stand on a solid mass down to `base`.
 */
export function flight(ps: PropSet, a: V3, b: V3, hw: number, style: FlightStyle, o: { base?: number; kerbs?: boolean | 'left' | 'right'; postsTo?: number; seed?: number } = {}): void {
  ps.ramp(a[0], a[1], a[2], b[0], b[1], b[2], hw, 0.4);
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const run = Math.hypot(dx, dz), len = Math.hypot(run, dy);
  const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, run);
  const ux = dx / run, uz = dz / run; // along, horizontal
  const sx = uz, sz = -ux; // to the side (right of the direction)
  const r = mulberry32(o.seed ?? Math.round(a[0] * 31 + a[2] * 17));
  const n = Math.max(3, Math.round(Math.max(Math.abs(dy) / 0.42, run / 0.9)));
  const at = (t: number): V3 => [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
  if (style === 'stone') {
    const base = o.base ?? Math.min(a[1], b[1]) - 0.8;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, p = at(t);
      const top = p[1] + Math.abs(dy) / n * 0.3, h = Math.max(0.4, top - base);
      ps.stone.box(hw * 2, h, run / n + 0.06, [p[0], top - h / 2, p[2], 0, yaw, 0], { color: i % 2 ? HS.lo : HS.roughLo, colorTop: r() > 0.4 ? HS.hi : HS.mid, lumpy: 0.04, seed: i + 3, speckle: 0.05 });
    }
    // the mass under the treads is as solid as it is drawn: stepped boxes, each topped a little under the ramp's
    // underside at its lower end, so the treads are walked on the ramp as before and a hero on the floor beside the
    // flight meets stone, not air (the stair tower's flights in the quarry pit were walked through, lead's queue 4).
    // A step too low to matter at the foot is left out, so the flight is still stepped onto there.
    if (o.base !== undefined) {
      const k = Math.max(2, Math.ceil(run / 1.2));
      for (let i = 0; i < k; i++) {
        const t0 = i / k, t1 = (i + 1) / k, p0 = at(t0), p1 = at(t1);
        const top = Math.min(p0[1], p1[1]) - 0.45, h = top - base;
        if (h < 0.3) continue;
        const m = at((t0 + t1) / 2);
        ps.box(m[0], base + h / 2, m[2], hw, h / 2, run / k / 2 + 0.02, yaw);
      }
    }
  } else {
    // two stringers along the slope
    for (const s of [-1, 1]) {
      const m = at(0.5);
      ps.wood.box(0.22, 0.5, len, [m[0] + sx * s * (hw - 0.12), m[1] - 0.3, m[2] + sz * s * (hw - 0.12), -pitch, yaw, 0], { color: C.timber, colorTop: C.timberLight });
    }
    if (style === 'timber') {
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, p = at(t);
        ps.wood.box(hw * 2 - 0.1, 0.14, run / n + 0.1, [p[0], p[1] + Math.abs(dy) / n * 0.25 - 0.02, p[2], 0, yaw, 0], { color: r() > 0.5 ? C.plank : C.plankLight, colorTop: C.plankLight });
      }
    } else {
      // a gangplank: boards along the slope with cleats across
      const m = at(0.5);
      const nb = Math.max(3, Math.round(hw * 2 / 0.5));
      for (let k = 0; k < nb; k++) {
        const off = -hw + (k + 0.5) * (hw * 2 / nb);
        ps.wood.box(hw * 2 / nb - 0.04, 0.12, len, [m[0] + sx * off, m[1] - 0.06, m[2] + sz * off, -pitch, yaw, 0], { color: k % 2 ? C.plank : C.plankLight, colorTop: C.plankLight });
      }
      const nc = Math.max(2, Math.round(len / 0.7));
      for (let i = 0; i < nc; i++) {
        const p = at((i + 0.5) / nc);
        ps.wood.box(hw * 2 - 0.2, 0.08, 0.12, [p[0], p[1] + 0.04, p[2], -pitch, yaw, 0], { color: C.timber });
      }
    }
    if (o.postsTo !== undefined) {
      for (const t of [0.15, 0.5, 0.85]) {
        const p = at(t);
        if (p[1] - o.postsTo < 1.5) continue;
        for (const s of [-1, 1]) post(ps, p[0] + sx * s * (hw - 0.15), p[2] + sz * s * (hw - 0.15), o.postsTo - 0.3, p[1] - 0.45, 0.17);
      }
    }
  }
  // low side kerbs (not railings: you can still hop over them)
  const kerbs = o.kerbs ?? true;
  if (kerbs) {
    for (const s of [-1, 1]) {
      if (kerbs === 'left' && s > 0) continue;
      if (kerbs === 'right' && s < 0) continue;
      const ox = sx * s * (hw + 0.14), oz = sz * s * (hw + 0.14);
      ps.ramp(a[0] + ox, a[1] + 0.4, a[2] + oz, b[0] + ox, b[1] + 0.4, b[2] + oz, 0.14, 0.7);
      const m = at(0.5);
      if (style === 'stone') ps.stone.box(0.3, 0.55, len, [m[0] + ox, m[1] + 0.12, m[2] + oz, -pitch, yaw, 0], { color: HS.roughLo, colorTop: HS.mid, lumpy: 0.03 });
      else ps.wood.box(0.12, 0.42, len, [m[0] + ox, m[1] + 0.2, m[2] + oz, -pitch, yaw, 0], { color: C.timber, colorTop: C.timberLight });
    }
  }
}

/** A low kerb along a deck edge from (ax,az) to (bx,bz), standing on y. */
export function kerb(ps: PropSet, ax: number, az: number, bx: number, bz: number, y: number, mat: 'stone' | 'wood' = 'stone', h = 0.42): void {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.05) return;
  const ry = Math.atan2(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
  if (mat === 'stone') ps.stone.box(0.45, h, len, [cx, y + h / 2 - 0.02, cz, 0, ry, 0], { color: HS.roughLo, colorTop: HS.mid, lumpy: 0.04, seed: Math.round(len * 10) });
  else ps.wood.box(0.18, h, len, [cx, y + h / 2, cz, 0, ry, 0], { color: C.timber, colorTop: C.timberLight });
  ps.box(cx, y + h / 2, cz, 0.22, h / 2, len / 2, ry);
}

/** A rope catch-net over [x0,x1]×[z0,z1] at y, slung from posts or edges. You can land in it and walk off. */
export function net(ps: PropSet, x0: number, x1: number, z0: number, z1: number, y: number, sag = 0.25): void {
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    sagRope(ps, [x0 + (x1 - x0) * t, y, z0], [x0 + (x1 - x0) * t, y, z1], sag, 0.035);
    sagRope(ps, [x0, y, z0 + (z1 - z0) * t], [x1, y, z0 + (z1 - z0) * t], sag, 0.035);
  }
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]] as const) rope(ps, [ax, y, az], [bx, y, bz], 0.07);
  ps.box((x0 + x1) / 2, y - 0.25, (z0 + z1) / 2, (x1 - x0) / 2, 0.2, (z1 - z0) / 2);
}

/** A rope-and-post fence from a to b following `ground` (frame coords), with a low collider. */
export function ropeFence(ps: PropSet, ax: number, az: number, bx: number, bz: number, ground: (x: number, z: number) => number, collide = true): void {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.4));
  let prev: V3 | null = null, prevLo: V3 | null = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ground(x, z);
    ps.wood.limb(x, y - 0.3, z, x + 0.02, y + 1.05, z, 0.09, 0.07, 5, { color: C.timber, colorTop: C.timberLight });
    ps.wood.cone(0.1, 0.14, 5, [x + 0.02, y + 1.03, z], { color: C.timberLight });
    const hi: V3 = [x, y + 0.95, z], lo: V3 = [x, y + 0.5, z];
    if (prev && prevLo) { sagRope(ps, prev, hi, 0.16); sagRope(ps, prevLo, lo, 0.12, 0.04); }
    prev = hi; prevLo = lo;
  }
  if (collide) {
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, y = Math.max(ground(x0, z0), ground(x1, z1), ground(mx, mz));
      ps.box(mx, y + 0.3, mz, Math.hypot(x1 - x0, z1 - z0) / 2 + 0.05, 0.75, 0.1, -Math.atan2(z1 - z0, x1 - x0));
    }
  }
}

// ------------------------------------------------------------------ small props
/** A lantern on a crooked post: unlit glass, the faintest glow. */
export function dimLantern(ps: PropSet, h = 2.8): void {
  const W = ps.wood;
  W.limb(0, -0.2, 0, 0.05, h, 0.02, 0.1, 0.07, 5, { color: C.timber, colorTop: C.timberLight });
  W.limb(0.05, h - 0.12, 0.02, 0.7, h + 0.1, 0.02, 0.05, 0.04, 4, { color: C.timber });
  W.limb(0.68, h + 0.08, 0.02, 0.68, h - 0.22, 0.02, 0.012, 0.012, 3, { color: C.iron });
  W.cone(0.19, 0.16, 6, [0.68, h - 0.27, 0.02], { color: C.iron });
  W.cyl(0.12, 0.14, 0.3, 6, [0.68, h - 0.57, 0.02], { color: 0xcfc5a0, colorTop: 0xe9dfb8, glow: FAINT });
  W.cyl(0.16, 0.16, 0.05, 6, [0.68, h - 0.6, 0.02], { color: C.iron });
  ps.cyl(0, h / 2, 0, 0.14, h / 2);
}

/** Height of a flame bowl's rim above its base. */
export const BOWL_FLAME_H = 1.25;

/** A cold stone flame bowl: the lead lights it. Origin on the floor. */
export function flameBowl(ps: PropSet, seed = 1): void {
  const S = ps.stone;
  S.cyl(0.55, 0.7, 0.35, 7, [0, -0.05, 0], { color: HS.roughLo, colorTop: HS.mid, lumpy: 0.03, flat: true, seed });
  S.cyl(0.26, 0.34, 0.6, 7, [0, 0.3, 0, 0, 0.3, 0], { color: HS.lo, colorTop: HS.mid, flat: true });
  S.lathe([[0.0, 0.86], [0.3, 0.88], [0.62, 1.05], [0.72, 1.25], [0.66, 1.28], [0.5, 1.12], [0.0, 1.06]], 9, [0, 0, 0], { color: HS.lo, colorTop: HS.hi, flat: true });
  ps.wood.cyl(0.5, 0.5, 0.05, 8, [0, 1.07, 0], { color: C.coal });
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + seed; ps.wood.limb(Math.cos(a) * 0.35, 1.1, Math.sin(a) * 0.35, -Math.cos(a) * 0.2, 1.18, -Math.sin(a) * 0.25, 0.05, 0.05, 4, { color: 0x4a3423 }); }
  ps.cyl(0, 0.62, 0, 0.62, 0.64);
}

/** Height of a warden plinth's top. */
export const PLINTH_H = 0.6;

/** An empty plinth where a dormant stone warden stands. Origin on the floor, front +z. */
export function wardenPlinth(ps: PropSet, seed = 1): void {
  const S = ps.stone;
  S.box(2.3, 0.3, 2.3, [0, 0.13, 0], { color: HS.roughLo, colorTop: HS.lo, lumpy: 0.04, seed });
  S.box(1.9, 0.32, 1.9, [0, 0.44, 0, 0, 0.06, 0], { color: HS.lo, colorTop: HS.hi, lumpy: 0.03, seed: seed + 1 });
  // a masons' mark on the front, faintly lit
  S.box(0.5, 0.06, 0.04, [0, 0.42, 0.97, 0, 0, 0.6], { color: HS.mark, glow: FAINT });
  S.box(0.5, 0.06, 0.04, [0, 0.42, 0.97, 0, 0, -0.6], { color: HS.mark, glow: FAINT });
  ps.box(0, PLINTH_H / 2, 0, 1.12, PLINTH_H / 2, 1.12);
}

/** A masons' mark: a little glyph of chisel strokes on a vertical face (facing +z), faintly lit. */
export function masonsMark(ps: PropSet, kind: number, s = 1): void {
  const S = ps.stone, o = { color: HS.mark, glow: FAINT };
  const st = (x: number, y: number, len: number, rz: number) => S.box(0.16 * s, len * s, 0.08, [x * s, y * s, 0.02, 0, 0, rz], o);
  switch (kind % 5) {
    case 0: st(0, 0, 1.6, 0); st(-0.35, 0.45, 0.8, 0.7); st(0.35, 0.45, 0.8, -0.7); break; // arrow
    case 1: st(0, 0, 1.6, 0.4); st(0, 0, 1.6, -0.4); break; // cross
    case 2: st(-0.3, 0, 1.4, 0.35); st(0.3, 0, 1.4, -0.35); st(0, -0.6, 0.9, Math.PI / 2); break; // A
    case 3: for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; st(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.62, a); } break; // ring
    default: st(-0.4, 0, 1.4, 0); st(0.4, 0, 1.4, 0); st(0, 0.35, 0.9, Math.PI / 2); st(0, -0.35, 0.9, Math.PI / 2); break; // hash
  }
}

/** Parallel chisel grooves over a rough face (facing +z), w × h. */
export function chiselLines(ps: PropSet, w: number, h: number, gap = 0.9, slant = 0.12, seed = 1): void {
  const r = mulberry32(seed);
  const n = Math.max(1, Math.floor(h / gap));
  for (let i = 0; i < n; i++) {
    const y = -h / 2 + (i + 0.5) * gap;
    ps.stone.box(w * (0.6 + r() * 0.35), 0.12, 0.12, [(r() - 0.5) * w * 0.2, y, 0.03, 0, 0, slant * (r() - 0.5) * 2], { color: HS.chisel });
  }
}

/** A birds' nest with eggs (and sometimes a bird). Origin where it sits. */
export function nest(ps: PropSet, seed = 1, bird = false): void {
  const r = mulberry32(seed);
  ps.wood.lathe([[0.0, 0.05], [0.42, 0.05], [0.6, 0.22], [0.62, 0.4], [0.5, 0.42], [0.38, 0.26], [0.0, 0.2]], 8, [0, 0, 0], { color: 0x7a5a36, colorTop: 0xa98552, lumpy: 0.04, flat: true, seed });
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); ps.leaf.ico(0.11, 0, [Math.cos(a) * 0.16, 0.3, Math.sin(a) * 0.16, 0, 0, 0, 1, 1.3, 1], { color: 0xbfe0e8, colorTop: 0xe6f4f2 }); }
  if (bird) {
    ps.leaf.ico(0.22, 0, [0.15, 0.62, 0, 0, 0, 0, 1.3, 1, 1], { color: 0x7d5a3c, colorTop: 0xc98b55 });
    ps.leaf.ico(0.13, 0, [0.38, 0.78, 0], { color: 0x8b6442, colorTop: 0xd29a63 });
    ps.wood.cone(0.05, 0.16, 4, [0.5, 0.78, 0, 0, 0, -Math.PI / 2], { color: 0xe8a33c });
  }
}

/** A little wind-bent tree (for his shoulders and the cliff ledges). Origin at its foot. */
export function littleTree(ps: PropSet, h: number, seed = 1): void {
  const r = mulberry32(seed);
  const lean = (r() - 0.5) * 0.5;
  const tx = Math.sin(lean) * h * 0.5, tz = (r() - 0.5) * 0.4;
  ps.wood.limb(0, -0.3, 0, tx, h * 0.7, tz, h * 0.07, h * 0.04, 5, { color: 0x5b4330, colorTop: 0x7a5a3c });
  const greens = [0x4f8f3a, 0x67a540, 0x80b84a];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2 + r() * 0.5, rr = h * (0.26 + r() * 0.12);
    ps.leaf.ico(rr, 1, [tx + Math.cos(a) * h * 0.16, h * (0.72 + i * 0.1), tz + Math.sin(a) * h * 0.16, 0, r() * 3, 0, 1, 0.8, 1], { color: greens[i % 3], colorTop: 0xa9d066, lumpy: rr * 0.12, seed: seed + i, flat: true });
  }
}

/** A scatter of moss lumps over a top surface around (0,0,0), radius rad. */
export function mossPatch(ps: PropSet, rad: number, count: number, seed = 1, sink = 0.15): void {
  const r = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad, s = 0.3 + r() * 0.7;
    ps.leaf.ico(s, 0, [Math.cos(a) * d, -sink, Math.sin(a) * d, 0, r() * 3, 0, 1.4, 0.55, 1.2], { color: HS.moss, colorTop: HS.mossHi, lumpy: 0.05, seed: i });
  }
}

/** A pennant: a pole with a swallow-tailed flag. Origin at its foot. */
export function pennantPole(ps: PropSet, h: number, color: number, seed = 1): void {
  ps.wood.limb(0, -0.3, 0, 0, h, 0, 0.08, 0.06, 5, { color: C.timber, colorTop: C.timberLight });
  ps.wood.ico(0.11, 0, [0, h + 0.05, 0], { color: C.brass });
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.3, -0.25, 0, 0.9, -0.45, 0, 1.3, -0.68, 0, 0, -0.7, 0], 3));
  flag.setIndex([0, 4, 2, 0, 2, 1, 4, 3, 2, 0, 1, 2, 0, 2, 4, 2, 3, 4]);
  flag.computeVertexNormals();
  const m = new THREE.Matrix4().compose(new THREE.Vector3(0.05, h - 0.1, 0), new THREE.Quaternion().setFromAxisAngle(up, (seed % 7) * 0.3), new THREE.Vector3(1, 1, 1));
  ps.leaf.add(flag, { color, colorTop: color, sway: [0.2, 0.7] }, m);
  ps.cyl(0, h / 2, 0, 0.12, h / 2);
}

/** Bunting: a sagging rope of little flags from a to b. */
export function bunting(ps: PropSet, a: V3, b: V3, colors: number[], sag = 0.5): void {
  sagRope(ps, a, b, sag, 0.03);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(3, Math.round(len / 0.7));
  const ry = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2;
  for (let i = 1; i < n; i++) {
    const t = i / n, y = a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag;
    ps.leaf.cone(0.16, 0.36, 3, [a[0] + (b[0] - a[0]) * t, y - 0.03, a[2] + (b[2] - a[2]) * t, Math.PI, ry, 0, 1, 1, 0.25], { color: colors[i % colors.length], sway: [0.4, 0.4] });
  }
}

export const C_BRACE = 0x5e4530;

/** A rope lift: a jib with a pulley over the top end, a winch post at the foot, and a guide rope. `a` and `b` are where you stand (bottom, top). */
export function liftGear(ps: PropSet, a: V3, b: V3, footY: number): void {
  const W = ps.wood;
  const dx = a[0] - b[0], dz = a[2] - b[2], h = Math.hypot(dx, dz) || 1;
  const ux = dx / h, uz = dz / h, sx = uz, sz = -ux;
  // top: two posts either side of the arrival, a beam and a jib reaching out over the drop
  for (const s of [-1, 1]) post(ps, b[0] + sx * s * 1.9, b[2] + sz * s * 1.9, b[1] - 0.5, b[1] + 3.6, 0.2);
  W.limb(b[0] - sx * 2.1, b[1] + 3.5, b[2] - sz * 2.1, b[0] + sx * 2.1, b[1] + 3.5, b[2] + sz * 2.1, 0.16, 0.16, 4, { color: 0x6a4d32 });
  W.limb(b[0], b[1] + 3.5, b[2], b[0] + ux * 1.6, b[1] + 3.9, b[2] + uz * 1.6, 0.15, 0.13, 4, { color: 0x6a4d32 });
  W.cyl(0.55, 0.55, 0.2, 10, [b[0] + ux * 1.5, b[1] + 3.3, b[2] + uz * 1.5, Math.PI / 2, Math.atan2(sx, sz), 0], { color: C_BRACE, flat: true });
  // foot: a winch to one side of where you stand, its drum running along the rope's line
  const cx = a[0] + sx * 1.7, cz = a[2] + sz * 1.7;
  for (const s of [-1, 1]) post(ps, cx + ux * s * 0.9, cz + uz * s * 0.9, footY - 0.3, footY + 2.2, 0.17);
  W.limb(cx - ux * 1.05, footY + 1.6, cz - uz * 1.05, cx + ux * 1.05, footY + 1.6, cz + uz * 1.05, 0.35, 0.35, 8, { color: 0x7a5a3c });
  for (const s of [-1, 1]) W.cyl(0.5, 0.5, 0.08, 8, [cx + ux * s * 0.75, footY + 1.6, cz + uz * s * 0.75, Math.PI / 2, Math.atan2(ux, uz) + Math.PI / 2, 0], { color: C_BRACE, flat: true });
  // the guide rope from the jib's pulley down to the drum
  rope(ps, [b[0] + ux * 1.5 + sx * 0.6, b[1] + 3.0, b[2] + uz * 1.5 + sz * 0.6], [cx, footY + 1.9, cz], 0.05);
  ps.box(cx, footY + 1.1, cz, 0.45, 1.1, 1.15, Math.atan2(ux, uz));
}


/** A hay cart heaped high: a soft place to land. Origin on the floor, shafts toward -z. Hay top at HAY_TOP. */
export const HAY_TOP = 1.9;
export function hayCart(ps: PropSet, seed = 1): void {
  const W = ps.wood, r = mulberry32(seed);
  W.box(2.2, 0.18, 3.2, [0, 0.82, 0], { color: C.plank, colorTop: C.plankLight });
  for (const s of [-1, 1]) {
    W.box(0.1, 0.55, 3.2, [s * 1.08, 1.15, 0], { color: C.timber, colorTop: C.timberLight });
    W.cyl(0.62, 0.62, 0.14, 10, [s * 1.2, 0.62, 0.3, 0, 0, Math.PI / 2], { color: 0x6e5236, colorTop: 0x8a6a46, flat: true });
    W.limb(s * 0.5, 0.82, -1.6, s * 0.45, 0.35, -3.2, 0.06, 0.05, 4, { color: C.timber });
  }
  W.limb(-1.25, 0.62, 0.3, 1.25, 0.62, 0.3, 0.07, 0.07, 4, { color: C.iron });
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + r() * 0.4, d = 0.3 + r() * 0.5;
    ps.leaf.ico(0.75 + r() * 0.25, 1, [Math.cos(a) * d * 0.8, 1.35, Math.sin(a) * d * 1.2, 0, r() * 3, 0, 1.1, 0.6, 1.25], { color: HS.hay, colorTop: HS.hayHi, flat: true, lumpy: 0.12, seed: seed * 7 + i });
  }
  ps.box(0, HAY_TOP / 2, 0, 1.15, HAY_TOP / 2, 1.6);
}

/** A loose haystack (no cart). Origin on the floor. */
export function hayStack(ps: PropSet, rad: number, seed = 1): void {
  const r = mulberry32(seed);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + r(), d = rad * 0.35 * r();
    ps.leaf.ico(rad * (0.55 + r() * 0.2), 1, [Math.cos(a) * d, rad * 0.25, Math.sin(a) * d, 0, r() * 3, 0, 1, 0.7, 1], { color: HS.hay, colorTop: HS.hayHi, flat: true, lumpy: 0.1, seed: seed + i });
  }
  ps.cyl(0, rad * 0.35, 0, rad * 0.7, rad * 0.35);
}
