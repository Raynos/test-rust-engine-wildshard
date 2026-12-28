// What is set up about a contest, so that whoever comes to it sees what is to be done before a word is read: flags and
// a roped lane at the start of a race, the painted booth the tins come up in, a chalk ring round every keg; and a few
// people who have come to look on. One shape to a contest, in the extras' own material; the people are the town's bodies.
import * as THREE from 'three';
import { MeshBuilder, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { pennants } from '../../world/props/bunting.ts';
import { crate, WOOD } from '../../world/props/town.ts';
import type { ActivityDef } from '../data/activities.ts';
// (who looks on is one of the people, and stays behind)

type Ground = (x: number, z: number) => number;
type V3 = [number, number, number];
/** The colours of a contest: what has them on it is part of one. */
export const RED: Col = 0xb8402e;
export const CREAM: Col = 0xf0e4c8;
export const GOLD: Col = 0xefbb49;
export const TEAL: Col = 0x2f7a78;
const CHALK: Col = [1.25, 1.2, 1.05];
const FLAGS: readonly Col[] = [RED, CREAM, GOLD, TEAL];

/** A line of chalk over the ground, `w` wide. */
function chalk(m: MeshBuilder, h: Ground, a: [number, number], b: [number, number], w = 0.16): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(l / 0.7));
  const [px, pz] = [((b[1] - a[1]) / l) * (w / 2), (-(b[0] - a[0]) / l) * (w / 2)];
  const at = (t: number, s: number): V3 => {
    const x = a[0] + (b[0] - a[0]) * t + px * s;
    const z = a[1] + (b[1] - a[1]) * t + pz * s;
    return [x, h(x, z) + 0.035, z];
  };
  for (let i = 0; i < n; i++) m.poly([at(i / n, -1), at(i / n, 1), at((i + 1) / n, 1), at((i + 1) / n, -1)], CHALK, 0, 0, true);
}

/** The start of a race: a chalk line, two poles with flags between them, and a roped lane that points at the first gate. Tells where its poles are. */
export function raceStart(m: MeshBuilder, h: Ground, from: { x: number; z: number }, to: { x: number; z: number }, wide: number, lane: number): { x: number; z: number }[] {
  const poles: { x: number; z: number }[] = [];
  const l = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  const [dx, dz] = [(to.x - from.x) / l, (to.z - from.z) / l];
  /** `on` metres ahead of the start and `side` to the right. */
  const p = (on: number, side: number, up = 0): V3 => {
    const x = from.x + dx * on - dz * side;
    const z = from.z + dz * on + dx * side;
    return [x, h(x, z) + up, z];
  };
  const pole = (on: number, side: number, up: number, r: number, col: Col) => {
    m.rod(p(on, side, -0.3), p(on, side, up), r, r * 0.8, 6, col, 0);
    const [x, , z] = p(on, side);
    poles.push({ x, z });
  };
  const [a, b] = [p(1.6, -wide), p(1.6, wide)];
  chalk(m, h, [a[0], a[2]], [b[0], b[2]]);
  const high = 3.7 + Math.max(0, wide - 2.6) * 0.2;
  for (const s of [-1, 1]) {
    pole(1.6, s * wide, high, 0.075, WOOD.grey);
    const top = p(1.6, s * wide, high + 0.08);
    m.blob(top[0], top[1], top[2], 0.12, 0.14, 0.12, 6, 3, GOLD, 0.5);
    // the lane: short posts, a rope, and little flags along it
    const n = Math.max(1, Math.round(lane / 3.2));
    for (let i = 1; i <= n; i++) {
      const on = 1.6 + (i * lane) / n;
      pole(on, s * wide, 1.02, 0.05, i % 2 ? RED : CREAM);
      pennants(m, p(on - lane / n, s * wide, 0.98), p(on, s * wide, 0.98), 0.12, FLAGS, 0.55, 0.24);
    }
  }
  pennants(m, p(1.6, -wide, high - 0.1), p(1.6, wide, high - 0.1), 0.35, FLAGS, 0.6, 0.5);
  return poles;
}

/** Two rings of chalk where a stick should land. (Inside the small one is a bullseye: logic.ts `dynamitePoints`.) */
export function rings(m: MeshBuilder, h: Ground, x: number, z: number): void {
  for (const [r, n] of [[1.5, 14], [3, 22]] as const) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1.02) / n) * Math.PI * 2];
      chalk(m, h, [x + Math.cos(a) * r, z + Math.sin(a) * r], [x + Math.cos(b) * r, z + Math.sin(b) * r], 0.15);
    }
  }
}

/** A thin pole behind a keg, with a red cloth on it that is seen over the brush. */
function keep(m: MeshBuilder, h: Ground, x: number, z: number, from: { x: number; z: number }): void {
  const l = Math.hypot(x - from.x, z - from.z) || 1;
  const [dx, dz] = [(x - from.x) / l, (z - from.z) / l];
  const [px, pz] = [x + dx * 0.8, z + dz * 0.8];
  const y = h(px, pz);
  m.rod([px, y - 0.3, pz], [px, y + 2.7, pz], 0.045, 0.035, 6, CREAM, 0);
  const on = (s: number, up: number): V3 => [px - dz * s, y + up, pz + dx * s];
  m.poly([on(0.03, 2.62), on(0.03, 1.96), on(1.0, 2.16), on(0.8, 2.36), on(1.0, 2.56)], RED, 0, 0, true);
}

/** Flags strung high over a row of bottles, from one end of it to the other: what is under them is what is to be hit. */
function overRow(m: MeshBuilder, h: Ground, row: readonly { x: number; z: number }[]): void {
  const [a, b] = [row[0]!, row.at(-1)!];
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const [dx, dz] = [(b.x - a.x) / l, (b.z - a.z) / l];
  const end = (p: { x: number; z: number }, out: number): V3 => {
    const [x, z] = [p.x + dx * out - dz * -0.5, p.z + dz * out + dx * -0.5];
    const y = h(x, z);
    m.rod([x, y - 0.3, z], [x, y + 3.1, z], 0.07, 0.055, 6, RED, 0);
    m.blob(x, y + 3.16, z, 0.11, 0.13, 0.11, 6, 3, GOLD, 0.5);
    return [x, y + 3.0, z];
  };
  pennants(m, end(a, -1.1), end(b, 1.1), 0.4, FLAGS, 0.6, 0.5);
}

/** Behind the tins, m from the nearest and furthest of them; the counter is this far before the shooter. */
const BACK = 2.2;
const COUNTER = 1.7;

/** Where the booth's painted wall stands: its middle, its turn and half its width. */
export function boothWall(def: ActivityDef): { x: number; z: number; yaw: number; half: number } {
  const { x, z, yaw } = def.start;
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  let far = 0;
  let half = 0;
  for (const t of def.targets!) {
    far = Math.max(far, (t.x - x) * fx + (t.z - z) * fz);
    half = Math.max(half, Math.abs((t.x - x) * fz - (t.z - z) * fx));
  }
  return { x: x + fx * (far + BACK), z: z + fz * (far + BACK), yaw: yaw + Math.PI, half: half + 1.8 };
}

/** A shooting booth: a painted wall of mesas and sky behind, striped water before every tin, and a counter to lean on. */
export function booth(m: MeshBuilder, h: Ground, def: ActivityDef): void {
  const w = boothWall(def);
  const n = Math.round((w.half * 2) / 2.8);
  const wide = (w.half * 2) / n;
  const [rx, rz] = [Math.cos(w.yaw), -Math.sin(w.yaw)];
  const TOP = 4.1;
  // one height for all of it, from the highest ground it stands on: a stage, and not a fence
  let base = -Infinity;
  for (let i = 0; i <= n; i++) base = Math.max(base, h(w.x + rx * (i * wide - w.half), w.z + rz * (i * wide - w.half)));
  m.push().translate(w.x, base, w.z).rotate(0, w.yaw, 0);
  const flat = (pts: [number, number][], z: number, col: Col) => m.poly(pts.map(([x, y]) => [x, y, z] as V3), col, 0, 0, true);
  for (let i = 0; i < n; i++) {
    const [a, b] = [i * wide - w.half, (i + 1) * wide - w.half];
    m.box((a + b) / 2, TOP / 2 - 0.4, -0.06, wide, TOP + 0.8, 0.08, WOOD.dark, 0);
    // its back, as Pruitt's farm has it: planks of three ages, two rails and a prop
    for (let k = 0; k < 5; k++) m.box(a + (k + 0.5) * (wide / 5), TOP / 2 - 0.4, -0.11, wide / 5 - 0.03, TOP + 0.76, 0.03, [WOOD.grey, WOOD.tan, WOOD.raw][(i * 2 + k) % 3]!, 0);
    for (const y of [0.9, 3.2]) m.box((a + b) / 2, y, -0.17, wide, 0.16, 0.09, WOOD.dark, 0);
    m.rod([b - 0.1, 3.1, -0.2], [b - 0.1, -0.4, -1.5], 0.07, 0.07, 5, WOOD.grey, 0);
    // evening on canvas, in three bands
    flat([[a, 2.6], [b, 2.6], [b, TOP], [a, TOP]], 0, 0x5d8f9c);
    flat([[a, 1.6], [b, 1.6], [b, 2.6], [a, 2.6]], 0, 0xe6b27c);
    flat([[a, 0], [b, 0], [b, 1.6], [a, 1.6]], 0, 0xc06a40);
  }
  // mesas, a sun and their shadow sides, painted flat
  const sun = 1.0;
  m.push().translate(-w.half * 0.36, 2.75, 0.012);
  m.poly(Array.from({ length: 14 }, (_, i) => [Math.cos((i / 14) * 6.283) * sun, Math.sin((i / 14) * 6.283) * sun, 0] as V3), 0xf4d489, 0, 0, true);
  m.pop();
  for (const [x, half, top, col] of [[-0.78, 1.7, 3.0, 0xa24a32], [0.12, 2.3, 3.35, 0x9a4430], [0.74, 1.5, 2.7, 0xa8543a], [-0.3, 0.8, 2.2, 0x8c3c2c]] as const) {
    const at = x * w.half;
    flat([[at - half, 1.2], [at + half, 1.2], [at + half * 0.72, top], [at - half * 0.7, top]], 0.02, col);
    flat([[at + half * 0.2, 1.2], [at + half, 1.2], [at + half * 0.72, top], [at + half * 0.3, top]], 0.03, shade(col, 0.72));
  }
  // its frame, and flags over all of it
  for (const s of [-1, 1]) m.box(s * w.half, TOP / 2 - 0.3, 0.04, 0.24, TOP + 1.4, 0.24, RED, 0);
  m.box(0, TOP + 0.05, 0.04, w.half * 2 + 0.3, 0.3, 0.26, RED, 0);
  m.box(0, TOP + 0.05, 0.18, w.half * 2 - 0.3, 0.1, 0.02, GOLD, 0.3);
  for (let i = 0; i < n; i++) pennants(m, [i * wide - w.half, TOP - 0.08, 0.3], [(i + 1) * wide - w.half, TOP - 0.08, 0.3], 0.22, FLAGS, 0.5, 0.34);
  m.pop();
  // the water they swim in: a scalloped board before each, over the stick and under the tin
  const [fx, fz] = [Math.sin(w.yaw), Math.cos(w.yaw)];
  for (const t of def.targets!) {
    const g = h(t.x, t.z);
    const lip = t.h - 0.34;
    m.push().translate(t.x + fx * 0.3, g, t.z + fz * 0.3).rotate(0, w.yaw, 0);
    m.box(0, lip / 2 - 0.35, 0, 1.9, lip + 0.3, 0.05, TEAL, 0);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.475;
      m.poly([[x - 0.237, lip - 0.21, 0.027], [x + 0.237, lip - 0.21, 0.027], [x + 0.17, lip - 0.05, 0.027], [x, lip + 0.01, 0.027], [x - 0.17, lip - 0.05, 0.027]], i % 2 ? CREAM : 0x4fa3a0, 0, 0, true);
    }
    m.box(0, lip * 0.42, 0.03, 1.9, 0.1, 0.02, CREAM, 0);
    m.pop();
  }
  // the counter, with a striped cloth and a crate to put a gun down on
  const [cx, cz] = [def.start.x - fx * COUNTER, def.start.z - fz * COUNTER];
  m.push().translate(cx, h(cx, cz), cz).rotate(0, w.yaw + Math.PI, 0);
  m.box(0, 0.93, 0, 4.4, 0.07, 0.5, WOOD.grey, 0);
  for (const s of [-1, 1]) m.box(s * 2, 0.4, 0, 0.12, 1.1, 0.4, WOOD.dark, 0);
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * 0.4;
    m.poly([[x - 0.2, 0.96, -0.262], [x + 0.2, 0.96, -0.262], [x + 0.2, 0.46, -0.275], [x, 0.36, -0.275], [x - 0.2, 0.46, -0.275]], i % 2 ? CREAM : RED, 0, 0, true);
  }
  crate(m, 2.9, 0.1, 0, 0.55, 0.3);
  m.pop();
}

/** No rope beyond this at the Lazy K, m: the stampede comes by there. */
export const RIDERS_LANE = 4;

/** All that stands about a contest, or null. */
export function standFor(def: ActivityDef, h: Ground): THREE.BufferGeometry | null {
  const m = new MeshBuilder();
  if (def.kind === 'gallery') booth(m, h, def);
  else if (def.kind === 'dynamite') {
    for (const t of def.targets!) {
      rings(m, h, t.x, t.z);
      keep(m, h, t.x, t.z, def.start);
    }
  } else if (def.kind === 'bottles') overRow(m, h, def.targets!);
  else if (def.kind === 'course' && (!def.needs || def.needs === 'horse')) raceStart(m, h, def.start, def.checkpoints![0]!, def.needs ? 4.2 : 2.6, def.needs ? RIDERS_LANE : 9.6);
  else return null;
  return m.geometry();
}
