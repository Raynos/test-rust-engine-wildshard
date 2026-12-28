// Main Street as the story leaves it, stage by stage (game/data/town-stages.ts): held for debt, mending,
// on the railway, and home. Here is everything along the street that is not always there. What never
// changes is brasscap.ts and props/dressing.ts. Each thing is built once through `Dresser.staged`, and
// costs nothing at a stage it does not stand at.
import { shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import type { StandKey } from '../../game/data/town-stages.ts';
import { STANDS, WHOLE } from '../../game/data/town-stages.ts';
import type { Dresser } from '../dress.ts';
import { RAIL_GOLD, RAIL_GREEN, banner, flag, flowerBox, flowerTub, lanterns, pennants, washing } from '../props/bunting.ts';
import { baulk, planks, slab, wire } from '../props/joinery.ts';
import { PAINT, WOOD, barrel, bench, crate, fence, fenceBays, lampPost, telegraphPole } from '../props/town.ts';
import { semaphore } from '../rail-fixtures.ts';
import { building } from './frontier.ts';
import type { BuildingSpec } from './frontier.ts';
import { SAW_CUT, SAW_TOP, brassBell, chair, cot, desk, sawBench } from './furniture.ts';
import { REACH, addSpot } from './spots.ts';
import type { JobName } from './spots.ts';
import { hollow } from './rooms.ts';
import type { HollowSpec, LivingRoom } from './rooms.ts';
import { bedding, tiedSack, trunk } from './used.ts';

const E = Math.PI / 2;
const W = -Math.PI / 2;
const S = 0;
const N = Math.PI;
const WEST_X = 217.4;
const EAST_X = 238.6;
const WALK = 0.34;
const DECK = 2.6;
type V3 = [number, number, number];

/** What the Company nails on a door it has taken. */
const NOTICE = { sign: 'Held for debt', sub: 'By order of the Company' };
export const CLOTH = { bg: '#e6dabc', ink: '#17573f', border: '#17573f' } as const;

/** One house in two coats: what is solid is the first coat's, from the start. */
function coats(d: Dresser, before: StandKey, after: StandKey, x: number, z: number, yaw: number, s: BuildingSpec, was: Partial<BuildingSpec>): void {
  d.staged(before, () => building(d, x, z, yaw, { ...s, ...was }), 'always');
  d.staged(after, () => building(d, x, z, yaw, s), 'none');
}

/**
 * The same for a house one can walk into, with the room as it is at each of the four stages (rooms.ts). Its front door
 * is nailed up in the first coat; the way through its back wall never is, so that nobody is shut in, and the
 * room can be found before it is open.
 */
function lived(d: Dresser, room: LivingRoom, before: StandKey, after: StandKey, x: number, z: number, yaw: number, s: BuildingSpec, was: Partial<BuildingSpec>): void {
  if (!WHOLE.has(room)) {
    coats(d, before, after, x, z, yaw, s, was);
    for (const n of [1, 2, 3, 4] as const) d.staged(`${room}-${n}`, () => {});
    return;
  }
  let shut: HollowSpec | undefined;
  let open: HollowSpec | undefined;
  coats(d, before, after, x, z, yaw, { ...s, room, insides: (h) => (open = h) }, { ...was, insides: (h) => (shut = h) });
  for (const n of [1, 2, 3, 4] as const) d.staged(`${room}-${n}`, () => hollow(d, n <= STANDS[before].to ? shut! : open!, n));
}

// The six fronts that change, each called by brasscap.ts where the house has always stood in its order (the
// world's stamp is of its solids as they were put up: physics/stamp.ts).
export const mesaHouse = (d: Dresser) =>
  lived(d, 'hotel', 'hotel-shut', 'hotel-open', WEST_X, 78, E, { w: 11, d: 11, h: 6.5, wall: 0x2f7a55, trim: PAINT.pale, front: 1.5, frontStyle: 'stepped', porch: 'balcony', door: 'double', windows: 2, upper: 4, lit: 2, finish: 'scroll', sign: 'Mesa House', signSub: 'Rooms · Baths', signBg: '#5a1c16', doorCol: 0x7a2f24, seed: 2 }, { wall: PAINT.green, bleached: 1, flakes: 1, signBg: undefined, doorCol: undefined, shut: NOTICE });
export const docs = (d: Dresser) =>
  coats(d, 'doc-worn', 'doc-fresh', WEST_X, 107, E, { w: 8, d: 8, h: 3.5, wall: 0xdccfa8, trim: 0x35648c, front: 2.0, frontStyle: 'square', door: 'single', windows: 2, lit: 2, finish: 'scroll', cover: 'tin', sign: 'Doc Halloran', signSub: 'Physician & Surgeon', signBg: '#39485a', seed: 4 }, { wall: PAINT.cream, trim: PAINT.blue, bleached: 0.8, flakes: 1, lit: 1 });
export const undertakers = (d: Dresser) =>
  coats(d, 'undertaker', 'carpenter', WEST_X, 118.5, E, { w: 8.5, d: 9, h: 3.5, wall: 0xb5702e, trim: PAINT.pale, front: 1.9, frontStyle: 'stepped', door: 'single', windows: 2, lit: 2, finish: 'sawn', cover: 'board', sign: 'J. Whitlow', signSub: 'Carpenter & Joiner', signBg: '#24484a', seed: 5 }, { wall: WOOD.tan, trim: WOOD.dark, lit: 0, sign: 'Undertaker', signSub: undefined, signBg: '#221c1a' });
export const bank = (d: Dresser) =>
  lived(d, 'bank', 'bank-shut', 'bank-open', EAST_X, 61.8, W, { w: 9, d: 10, h: 3.8, wall: 0x3a6c96, trim: 0xe0d5b8, front: 1.9, frontStyle: 'peak', door: 'double', windows: 2, lit: 2, siding: 'clap', finish: 'scroll', cover: 'tin', sign: 'Cattlemens Bank', signBg: '#27323f', doorCol: 0x7a4a24, seed: 7 }, { wall: PAINT.blue, trim: PAINT.pale, bleached: 0.9, flakes: 1, doorCol: undefined, shut: NOTICE });
export const assay = (d: Dresser) =>
  lived(d, 'assay', 'assay-shut', 'assay-open', EAST_X, 109.6, W, { w: 8, d: 8, h: 3.5, wall: 0xa9793f, trim: 0x2f6b4c, front: 1.9, frontStyle: 'peak', door: 'single', windows: 2, lit: 2, finish: 'sawn', cover: 'tin', sign: 'Assay Office', signBg: '#1f4a3a', seed: 10 }, { wall: WOOD.grey, trim: PAINT.green, bleached: 1, signBg: undefined, shut: NOTICE });
export const depot = (d: Dresser) =>
  coats(d, 'depot-shut', 'depot-open', EAST_X, 121.6, W, { w: 12, d: 10, h: 4.2, wall: 0x9c3d28, trim: 0xe0d5b8, door: 'barn', windows: 2, lit: 2, finish: 'sawn', cover: 'board', sign: 'Brasscap Depot', signSub: 'Freight · The Long Drop', signBg: '#14513c', porch: 'roof', seed: 11 }, { wall: WOOD.raw, trim: WOOD.dark, bleached: 0.7, signBg: undefined, shut: NOTICE });

/** The street's lamps: four of the ten are out until the bell is down. */
const DARK = new Set([2, 5, 6, 7]);
export function streetLamps(d: Dresser, at: readonly (readonly [number, number])[]): void {
  const put = (some: (i: number) => boolean, lit: boolean) =>
    at.forEach(([x, z], i) => some(i) && d.place(x, z, x < 228 ? 0 : Math.PI, (m) => lampPost(d, m, 0, 0, lit)));
  put((i) => !DARK.has(i), true);
  d.staged('lamps-dark', () => put((i) => DARK.has(i), false), 'none');
  d.staged('lamps-lit', () => put((i) => DARK.has(i), true), 'none');
  for (const [x, z] of at) d.post(x, d.ground.heightAt(x, z), z, 0.12, 3);
}

/** A painted board on two posts, its foot on the ground at the frame's origin, facing +z. */
export function hoarding(d: Dresser, m: MeshBuilder, text: string, sub: string, w: number, h: number, up: number, style: { bg: string; ink: string; border: string }): void {
  for (const s of [-1, 1]) baulk(m, [s * w * 0.4, -0.2, -0.07], [s * w * 0.4, up + h + 0.12, -0.07], 0.13, 0.11, shade(WOOD.dark, 1.1), { caps: 2, seed: 3 });
  m.box(0, up + h / 2, 0, w + 0.1, h + 0.1, 0.05, shade(WOOD.grey, 0.75), 0);
  d.sign(m, text, 0, up + h / 2, 0.03, w, h, { ...style, sub });
}

/** Two sheets of cloth back to back on a rope from wall to wall, lettered both ways, `w` wide, across the street at z. */
function acrossTheStreet(d: Dresser, z: number, y: number, text: string, sub: string, w: number, h: number): void {
  d.place(228, z, 0, (m) => {
    const half = w / 2;
    wire(m, [WEST_X - 228, y + 0.75, 0], [-half, y, 0], 0.018, 0x3a2c20);
    wire(m, [half, y, 0], [EAST_X - 228, y + 0.75, 0], 0.018, 0x3a2c20);
    wire(m, [-half, y, 0], [half, y, 0], 0.018, 0x3a2c20);
    wire(m, [-half, y - h, 0], [WEST_X + 0.6 - 228, y - h - 0.4, 0], 0.012, 0x3a2c20);
    wire(m, [half, y - h, 0], [EAST_X - 0.6 - 228, y - h - 0.4, 0], 0.012, 0x3a2c20);
    m.box(0, y - h / 2, 0, w, h, 0.02, 0xcabd9c, 0);
    d.sign(m, text, 0, y - h / 2, 0.014, w, h, { ...CLOTH, sub });
    m.push().rotate(0, Math.PI, 0);
    d.sign(m, text, 0, y - h / 2, 0.014, w, h, { ...CLOTH, sub });
    m.pop();
  });
}

/** The frame of a house going up: `w` along its front (x), `dep` back along -z. */
function frameOf(m: MeshBuilder, w: number, dep: number, h: number): void {
  const col = 0xc99a5c;
  const t = (a: V3, b: V3, k = 1, s = 0.1): void => baulk(m, a, b, s, s, shade(col, k), { caps: 0, seed: 5 });
  for (const z of [0, -dep / 2, -dep]) t([-w / 2, 0.26, z], [w / 2, 0.26, z], 0.8, 0.16);
  planks(m, [w / 2, 0.36, -dep], [-w, 0, 0], [0, 0, dep * 0.72], shade(col, 0.95), 9, { bw: 0.24 });
  const n = Math.round(w / 0.9);
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (w * i) / n;
    // (a door's width left in the front)
    if (Math.abs(x) > 0.55) t([x, 0.34, 0], [x, h, 0], 0.92 + 0.12 * (i % 2));
    t([x, 0.34, -dep], [x, h, -dep], 0.86);
    // half its rafters are up
    if (i <= n * 0.6) {
      t([x, h, 0], [x, h + dep * 0.32, -dep / 2], 1.02);
      t([x, h, -dep], [x, h + dep * 0.32, -dep / 2], 0.9);
    }
  }
  for (let j = 1; j < Math.round(dep / 0.9); j++) {
    const z = -(dep * j) / Math.round(dep / 0.9);
    for (const x of [-w / 2, w / 2]) t([x, 0.34, z], [x, h, z], 0.9);
  }
  for (const y of [h, h + 0.1]) {
    for (const z of [0, -dep]) t([-w / 2 - 0.05, y, z], [w / 2 + 0.05, y, z], 1.04);
    for (const x of [-w / 2, w / 2]) t([x, y, 0], [x, y, -dep], 0.98);
  }
  t([-w / 2, h + dep * 0.32, -dep / 2], [w * 0.12, h + dep * 0.32, -dep / 2], 1);
  t([-w / 2 + 0.1, 0.4, 0.04], [-w / 2 + 1.7, h - 0.1, 0.04], 0.95);
  t([w / 2 - 0.1, 0.4, 0.04], [w / 2 - 1.7, h - 0.1, 0.04], 0.95);
  // the first boards of its back wall
  planks(m, [-w / 2, 0.36, -dep + 0.07], [0, 1.5, 0], [w, 0, 0], shade(col, 0.82), 12, { bw: 0.25 });
}

/** New paint on the side of the gunsmith's that looks down the street, from its front corner back, so far. */
function sidePaint(d: Dresser, back: number): void {
  d.place(WEST_X, 89.5, E, (m) => {
    // (board by board, each stopped where the brush was: the last of them ragged)
    const n = 14;
    for (let i = 0; i < n; i++) {
      const y = 0.3 + (3.14 * i) / n;
      const to = back >= 8.9 ? 8.9 : back + 0.55 * Math.sin(i * 2.4) + 0.3 * Math.sin(i * 5.1);
      const c = shade(0xc7963a, 0.94 + 0.1 * ((i * 7) % 5) / 4);
      // (round the window in the middle of the wall)
      const window = y > 0.8 && y < 2.62;
      for (const [a, b] of window ? [[0.12, 3.34], [4.76, to]] as const : [[0.12, to]] as const)
        if (b > a + 0.1) planks(m, [-4.1, y, -a], [0, 3.14 / n - 0.012, 0], [0, 0, a - b], c, 30 + i, { bw: 0.3 });
    }
    for (const z of [-0.06, ...(back >= 8.9 ? [-8.96] : [])]) slab(m, -4.11, 1.88, z, 0.05, 3.26, 0.16, PAINT.pale, 'xzZ');
  });
}

/** Three spars lashed at the top, and the Company's board coming down off its posts on a rope. */
function sheerlegs(d: Dresser): void {
  const [x, z] = [234.0, 91.0];
  const top: V3 = [0, 7.1, 0];
  const feet: readonly V3[] = [[-2.2, -0.2, 1.9], [-1.9, -0.2, -2.7], [2.3, -0.2, -0.4]];
  d.place(x, z, 0, (m) => {
    feet.forEach((f, i) => baulk(m, f, [top[0] - f[0] * 0.07, top[1] + 0.45, top[2] - f[2] * 0.07], 0.2, 0.2, shade(0xc99a5c, 0.92 + 0.07 * i), { caps: 3, seed: i + 4 }));
    for (const y of [6.9, 7.0, 7.1]) m.cyl(0, y, y + 0.09, 0, 0.27, 0.27, 7, 0x7a6244, 0);
    m.cyl(0, 6.3, 6.55, 0, 0.17, 0.17, 8, 0x3a2c20, 0.2);
    // the board, by one corner, struck out
    const [w, h] = [3.5, 1.4];
    m.push().translate(0.1, 4.05, 0.05).rotate(0, -0.22, -0.42);
    m.box(0, 0, 0, w + 0.1, h + 0.1, 0.06, shade(WOOD.grey, 0.75), 0);
    d.sign(m, 'The Company', 0, 0, 0.036, w, h, { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18', sub: 'Holds the paper on this street' });
    baulk(m, [-w * 0.44, -h * 0.42, 0.07], [w * 0.44, h * 0.4, 0.07], 0.22, 0.03, 0x2f7a55, { caps: 3, seed: 1, up: [0, 0, 1] });
    baulk(m, [-w * 0.42, h * 0.4, 0.08], [w * 0.43, -h * 0.4, 0.09], 0.22, 0.03, 0x2f7a55, { caps: 3, seed: 2, up: [0, 0, 1] });
    // (one post came away with it)
    baulk(m, [w * 0.4, -h * 0.5 - 1.0, -0.09], [w * 0.4, h * 0.55, -0.09], 0.13, 0.11, shade(WOOD.dark, 1.1), { caps: 3, seed: 3 });
    m.pop();
    wire(m, [0, 6.3, 0], [-1.35, 5.3, 0.1], 0.022, 0x8a7350);
    wire(m, [0, 6.3, 0], [1.6, 4.0, 0.1], 0.022, 0x8a7350);
    // down to the hands that hold it
    wire(m, [0.05, 6.4, 0.05], [230.75 - x, 1.5, 95.0 - z], 0.022, 0x8a7350);
    wire(m, [230.75 - x, 1.5, 95.0 - z], [230.0 - x, 0.9, 96.7 - z], 0.022, 0x8a7350);
    // what is left of the other
    baulk(m, [-1.1, -0.1, 0.6], [-1.1, 0.5, 0.6], 0.13, 0.11, shade(WOOD.dark, 1.1), { caps: 3, seed: 6 });
  });
  for (const f of feet) d.post(x + f[0] * 0.93, d.ground.heightAt(x + f[0], z + f[2]), z + f[2] * 0.93, 0.14, 2);
}

/** Loaves in rows on a rack against the wall. */
function breadRack(m: MeshBuilder, x: number, z: number): void {
  m.push().translate(x, WALK, z);
  for (const s of [-0.62, 0.62]) for (const k of [0, 0.4]) baulk(m, [s, 0, k], [s, 1.35 - k * 0.7, k], 0.06, 0.06, WOOD.raw, { caps: 0, seed: 1 });
  [0.42, 0.8, 1.15].forEach((y, r) => {
    slab(m, 0, y, 0.2 - r * 0.03, 1.36, 0.03, 0.4, shade(WOOD.tan, 1.05), 'xXyYZ');
    for (let i = 0; i < 5; i++) m.blob(-0.5 + i * 0.25, y + 0.07, 0.2 - r * 0.03, 0.1, 0.075, 0.16, 6, 3, shade(0xb87a34, 0.85 + 0.08 * ((i * 3 + r) % 5)));
  });
  m.pop();
}

/** Everything of the street's that comes and goes and is not a house's coat. */
export function streetStages(d: Dresser): void {
  const g = (x: number, z: number) => d.ground.heightAt(x, z);
  const spot = (key: StandKey, id: string, job: JobName, x: number, z: number, facing: number, surface: number, clearance: number, up = 0) =>
    addSpot('street', id, job, { x, y: g(x, z) + up, z }, facing, surface, clearance, STANDS[key]);
  const box = (x: number, z: number, yaw: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => d.solid(x, z, yaw, g(x, z), cx, cy, cz, hx, hy, hz);

  // ================================================================ 1. held
  d.staged('held', () => {
    // what was in the Mesa House's rooms, out on its walk with a ticket on it
    d.place(WEST_X, 78, E, (m) => {
      const at = (x: number, y: number, z: number, yaw: number, fn: () => void) => {
        m.push().translate(x, WALK + y, z).rotate(0, yaw, 0);
        fn();
        m.pop();
      };
      at(3.5, 0, 0.75, 0.1, () => cot(m, () => bedding(m, 1.9, 0.8, 5, 0x7a4a3a)));
      at(2.6, 0, 1.75, 0.5, () => chair(m));
      at(4.0, 0, 1.8, -0.7, () => chair(m, 0x5a3420));
      at(-3.0, 0, 0.8, 0.08, () => desk(m, 1.4));
      trunk(m, -4.4, WALK, 0.7, 0.2);
      trunk(m, -4.35, WALK + 0.56, 0.7, 0.05, 0x7a3a2c);
      m.push().translate(-3.3, 0, DECK + 0.55).rotate(0, -0.12, 0);
      hoarding(d, m, 'Sale Saturday', 'All goods held for debt', 2.1, 0.86, 0.75, { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' });
      m.pop();
    });
    d.solid(WEST_X, 78, E, g(WEST_X, 78), 3.4, WALK + 0.45, 1.1, 1.15, 0.45, 0.85);
    d.solid(WEST_X, 78, E, g(WEST_X, 78), -3.6, WALK + 0.5, 0.75, 1.3, 0.5, 0.45);
  });
  d.staged('held', () => {
    // a household put out in the road by the wagon that is to take it (its people: game/data/town-people.ts `packs`)
    // (short of its tail and west of the road's middle: the well and the notice are seen past it from the lift)
    d.place(223.9, 107.5, -0.35, (m) => {
      trunk(m, 0.55, 0, 0.1, 0.25, 0x7a3a2c);
      trunk(m, 0.5, 0.6, 0.08, -0.12);
      tiedSack(m, -0.35, 0, 0.35, 0xa8906a, 1.1);
      m.push().translate(-0.45, 0, -0.45).rotate(0, 0.6, 0);
      chair(m);
      m.pop();
    });
    box(223.9, 107.5, -0.35, 0.2, 0.5, 0, 0.95, 0.5, 0.45);
  });
  d.staged('held', () => {
    // and the board one reads from the middle of the street, whichever end one came in at
    d.place(233.9, 90.4, -0.42, (m) => hoarding(d, m, 'The Company', 'Holds the paper on this street', 2.9, 1.15, 1.25, { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' }));
    box(233.9, 90.4, -0.42, 0, 1.2, -0.05, 1.5, 1.3, 0.1);
    for (const [x, z, n] of [[232.2, 91.6, 'weeds'], [226.4, 86.9, 'tumbleweed'], [235.3, 89.2, 'weeds'], [230.6, 107.4, 'tumbleweed']] as const) d.packs.place(n, x, z, x, undefined, 1, { solid: false });
  });
  d.staged('lot-held', () => {
    d.place(217.6, 45, E, (m) => hoarding(d, m, 'Lots for sale', 'Taken for debt · Apply to the Company', 4.6, 1.5, 0.9, { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' }));
    box(217.6, 45, E, 0, 1.2, -0.05, 2.35, 1.3, 0.1);
    for (const [x, z, n] of [[215.4, 42.2, 'weeds'], [216.2, 47.6, 'tumbleweed'], [213.4, 44.4, 'sage'], [218.2, 43.2, 'weeds']] as const) d.packs.place(n, x, z, x);
  });

  // ================================================================ 2. mending
  d.staged('lot-frame', () => {
    d.place(WEST_X, 45.5, E, (m) => frameOf(m, 8.6, 7, 3.3));
    // (one goes round it and not through it, and nobody whose save was made here is set down on top of it)
    box(WEST_X, 45.5, E, 0, 3.1, -3.5, 4.35, 3.1, 3.55);
    d.packs.place('lumber', 219.7, 42.6, 0.05);
    d.packs.place('lumber', 219.8, 42.6, 0.02, g(219.8, 42.6) + 0.36, 1, { bare: true });
    d.packs.place('ladder', WEST_X + 0.12, 48.6, E);
    d.packs.place('freight_wagon', 214.6, 37.2, E + 0.2);
    for (const k of [0, 1]) d.packs.place('lumber', 214.6, 37.2, 0.2, g(214.6, 37.2) + 1.05 + 0.36 * k, 1, { bare: true, solid: false });
    d.place(220.2, 47.2, E, (m) => sawBench(m));
    box(220.2, 47.2, E, 0, 0.36, 0, 1.05, 0.36, 0.2);
  });
  spot('lot-frame', 'lot-saw', 'saw', 220.2 + 0.19 + REACH.edge, 47.2 - SAW_CUT + 0.14, W, SAW_TOP, 0.3);
  spot('mending', 'street-saw', 'saw', 233.9 + SAW_CUT - 0.14, 90.4 + 0.19 + REACH.edge, N, SAW_TOP, 0.3);
  d.staged('guns-half', () => {
    sidePaint(d, 4.9);
    d.packs.place('ladder', 216.3, 93.5 + 0.12, S, undefined, 1.05);
  });
  d.staged('guns-fresh', () => sidePaint(d, 8.9));
  d.staged('mending', () => sheerlegs(d));
  d.staged('mending', () => {
    // the Mesa House's paint is not dry: a scaffold at its south end, and its first washing out behind the rail
    d.place(WEST_X, 78, E, (m) => {
      for (const x of [-3.3, -5.9]) for (const z of [DECK + 0.35, DECK + 1.35]) baulk(m, [x, -0.1, z], [x, 4.4, z], 0.09, 0.09, 0xb98a52, { caps: 2, seed: 2 });
      for (const x of [-3.3, -5.9]) baulk(m, [x, 2.98, DECK + 0.2], [x, 2.98, DECK + 1.5], 0.08, 0.08, 0xa87a46, { caps: 2, seed: 4 });
      planks(m, [-6.2, 3.06, DECK + 0.3], [0, 0, 1.1], [3.2, 0, 0], 0xb98a52, 6, { bw: 0.27, ends: 3, th: 0.05 });
      // (their undersides and edges, which are what the street sees: without them the painter stood on air)
      for (let i = 0; i < 4; i++) slab(m, -4.6, 3.032, DECK + 0.3 + 0.275 * (i + 0.5), 3.2, 0.05, 0.262, shade(0xb98a52, 0.8 + 0.07 * (i % 3)), 'xXyzZ');
      baulk(m, [-3.3, 0.2, DECK + 1.4], [-5.9, 2.9, DECK + 1.4], 0.07, 0.05, 0xb98a52, { caps: 0, seed: 3 });
      m.cyl(-3.7, 3.08, 3.32, DECK + 0.8, 0.13, 0.15, 8, 0x2f7a55, 0.3);
      m.cyl(-4.1, 3.08, 3.3, DECK + 0.7, 0.13, 0.15, 8, PAINT.pale, 0.3);
      // cloth over its balcony, while the news is new
      m.push().translate(1.6, 4.05, DECK + 0.1);
      m.box(0, 0, 0, 3.9, 0.9, 0.02, 0xcabd9c, 0);
      d.sign(m, 'Open again', 0, 0, 0.014, 3.9, 0.9, { ...CLOTH, sub: 'Beds · Hot water' });
      m.pop();
    });
    for (const x of [-3.3, -5.9]) for (const z of [DECK + 0.35, DECK + 1.35]) d.post(WEST_X + z, g(WEST_X, 78), 78 - x, 0.08, 4.4);
    // new boards for the whole street, sawn where everybody can see it done
    for (const [x, z, n, yaw] of [[234.6, 88.2, 4, 0.04], [234.5, 92.4, 3, -0.05]] as const) {
      for (let i = 0; i < n; i++) d.packs.place('lumber', x, z, yaw + 0.03 * (i % 2), i ? g(x, z) + 0.36 * i : undefined, 1, { solid: !i, bare: i > 0, tint: [1.25, 1.12, 0.86] });
      box(x, z, yaw, 0, 0.18 * n, 0, 1.45, 0.18 * n, 0.52);
    }
    d.place(233.9, 90.4, 0, (m) => sawBench(m));
    box(233.9, 90.4, 0, 0, 0.36, 0, 1.05, 0.36, 0.2);
    // and what the wagon in the lane has brought down: planks longer than its bed
    d.place(224.2, 100.5, 0.25, (m) => {
      for (let i = 0; i < 7; i++) baulk(m, [-0.62 + 0.13 * (i % 4), 1.42 + 0.07 * i, -3.1 - 0.2 * (i % 3)], [-0.6 + 0.12 * (i % 4), 1.5 + 0.07 * i, 2.0 + 0.25 * (i % 2)], 0.22, 0.05, shade(0xd2a462, 0.88 + 0.08 * (i % 3)), { caps: 3, seed: i });
    });
    // at the doctor's and the assay office, ladders and trestles
    d.packs.place('ladder', EAST_X - DECK - 0.3, 112.4, W, undefined, 1.1);
    d.packs.place('ladder', WEST_X + DECK + 0.3, 104.2, E, undefined, 1.1);
    d.packs.place('lumber', 235.1, 106.6, W);
    d.packs.place('lumber', 235.1, 106.6, W + 0.05, g(235.1, 106.6) + 0.36, 0.92, { bare: true });
    d.packs.place('barrow', 234.6, 113.6, 0.5);
    d.place(0, 0, 0, (m) => {
      washing(m, [211.5, g(211.5, 64.4) + 2.15, 64.4], [217.6, g(217.6, 64.4) + 2.15, 64.4], 4);
      pennants(m, [WEST_X + DECK, g(WEST_X, 78) + 3.72, 83.6], [WEST_X + DECK, g(WEST_X, 78) + 3.72, 72.4], 0.12, [0xe8b23c, 0xe6dcc6, 0x2f7a55], 0.5, 0.36);
    }, 0);
  });

  // ================================================================ 3. the line
  const railCols = [RAIL_GREEN, RAIL_GOLD] as const;
  d.staged('line-flags', () => {
    d.place(224.2, 100.5, 0.25, (m) => {
      m.push().translate(0, 1.0, 0);
      flag(m, -0.86, -1.7, 2.1, 1.2);
      m.pop();
    });
    // long banners out of the fronts, both sides, all the way down
    const fronts: readonly (readonly [number, number, number, number])[] = [
      [WEST_X, 58, 3.6 + 2.1, 3.9], [WEST_X, 89.5, 3.5 + 1.6, 3.2], [WEST_X, 107, 3.5 + 1.9, 3.4], [WEST_X, 118.5, 3.5 + 1.8, 3.6],
      [EAST_X, 52, 3.5 + 1.9, 3.4], [EAST_X, 61.8, 3.8 + 1.7, 3.9], [EAST_X, 98, 3.8 + 1.9, 4.8], [EAST_X, 109.6, 3.5 + 1.7, 3.4],
    ];
    fronts.forEach(([x, z, y, along], i) => {
      const yaw = x < 228 ? E : W;
      d.place(x, z, yaw, (m) => {
        for (const s of [-1, 1]) banner(m, s * along, y, 0.35, 0.95, 2.1, railCols, i * 2 + s);
      });
    });
    for (const [x, z, w] of [[WEST_X, 78, 11], [EAST_X, 75.2, 14]] as const)
      d.place(x, z, x < 228 ? E : W, (m) => {
        for (const s of [-1, 1]) banner(m, s * (w / 2 - 0.5), 7.1, 0.35, 1.15, 2.7, railCols, w + s);
      });
    d.place(0, 0, 0, (m) => {
      for (const [x, z, h] of [[222.4, 93.9, 6.2], [234.0, 90.6, 6.2], [222.6, 66.4, 6.2], [234.2, 47.4, 6.4], [222.6, 52.2, 6.4], [234.2, 114.9, 6.2]] as const) {
        m.push().translate(0, g(x, z), 0);
        // (the one beside the cloth over the street hangs away from it: it blew over the W)
        flag(m, x, z, h, 0.5 + z + (z === 93.9 ? Math.PI : 0));
        m.pop();
      }
    }, 0);
    for (const [x, z] of [[222.4, 93.9], [234.0, 90.6], [222.6, 66.4], [234.2, 47.4], [222.6, 52.2], [234.2, 114.9]] as const) d.post(x, g(x, z), z, 0.07, 4);
  });
  d.staged('line-cloth', () => acrossTheStreet(d, 93.4, 5.7, 'The line is open', 'Brasscap & Sorrow Railroad', 9, 1.5));
  d.staged('freight', () => {
    // the line's own signal at the street's foot, its arm down: a train is due
    d.place(231.6, 131.6, 0, (m) => {
      telegraphPole(m, 0, 0, 0);
      m.push().scale(1.12, 1.12, 1.12);
      semaphore(m, true);
      m.pop();
    });
    d.post(231.6, g(231.6, 131.6), 131.6, 0.15, 4);
    // what has come up on it, before the depot
    d.packs.place('freight_wagon', 234.1, 125.4, 0.06);
    d.place(234.1, 125.4, 0.06, (m) => {
      crate(m, 0.1, 1.2, 1.06, 0.9, 0.1, WOOD.ochre);
      crate(m, -0.1, 0.1, 1.06, 0.95, -0.08, WOOD.red);
      crate(m, 0.05, -1.1, 1.06, 0.85, 0.05, WOOD.green);
      crate(m, 0, 0.6, 1.98, 0.7, 0.3, WOOD.tan);
    });
    d.packs.place('baggage_cart', 234.3, 119.9, 0.3);
    d.place(236.9, 131.0, 0.2, (m) => {
      for (const [x, z, y, s, c] of [[0, 0, 0, 1, WOOD.tan], [1.1, 0.1, 0, 1, WOOD.ochre], [2.1, 0, 0, 0.9, WOOD.raw], [0.5, 0, 1, 0.9, WOOD.green], [1.5, 0.05, 1, 0.85, WOOD.red]] as const) crate(m, x, z, y, s, 0.06 * y, c);
      barrel(m, -0.95, 0.1);
      barrel(m, -0.95, 0.9);
    });
    box(236.9, 131.0, 0.2, 0.6, 0.95, 0.1, 2.0, 0.95, 0.55);
  });
  d.staged('lot-house', () => {
    building(d, WEST_X, 45.5, E, { w: 8.6, d: 8, h: 6.4, wall: 0xc9a24a, trim: 0xe0d5b8, front: 1.4, frontStyle: 'square', porch: 'balcony', door: 'double', windows: 2, upper: 3, lit: 2, finish: 'scroll', sign: 'Railroad House', signSub: 'Beds · Meals', signBg: '#14513c', doorCol: 0x7a2f24, chimney: true, seed: 21 });
    d.place(WEST_X, 45.5, E, (m) => {
      bench(m, 2.8, 0.7, 0, WALK);
      trunk(m, -2.6, WALK, 0.6, 0.1);
    });
  });
  spot('lot-house', 'railroad-house-porch', 'sweep', WEST_X + 1.4, 47.4, S, 0, 0.6, WALK);
  d.staged('bakery-lot', () => {
    d.place(WEST_X + 0.6, 34.6, E, (m) => {
      hoarding(d, m, 'A bakery here', 'S. Petrakis', 2.4, 0.9, 0.8, CLOTH);
      for (const [x, z] of [[-3, -0.5], [3, -0.5], [-3, -6], [3, -6]] as const) baulk(m, [x, -0.1, z], [x, 0.7, z], 0.08, 0.08, 0xc99a5c, { caps: 2, seed: 1 });
      for (const [a, b] of [[[-3, 0.6, -0.5], [3, 0.6, -0.5]], [[-3, 0.6, -6], [3, 0.6, -6]], [[-3, 0.6, -0.5], [-3, 0.6, -6]], [[3, 0.6, -0.5], [3, 0.6, -6]]] as [V3, V3][]) wire(m, a, b, 0.01, 0xe6dcc6);
    });
    d.packs.place('lumber', 214.4, 32.8, E);
  });
  d.staged('school-lot', () => {
    d.place(221, 146.6, N, (m) => {
      hoarding(d, m, 'A school here', 'J. Pell', 2.8, 1.05, 1.0, CLOTH);
      m.push().translate(0, 0, -1.6);
      frameOf(m, 7.4, 7, 3.4);
      m.pop();
    });
    box(221, 146.6, N, 0, 3.1, -5.1, 3.75, 3.1, 3.55);
    d.packs.place('lumber', 226.4, 147.6, 0.4);
  });

  // ================================================================ 4. home
  d.staged('home', () => {
    // what the fiddler stands up on
    d.place(229.9, 94.6, 0.12, (m) => {
      crate(m, 0, 0, 0, 0.62, 0, WOOD.ochre);
      crate(m, 0.66, 0.1, 0, 0.5, 0.5, WOOD.green);
    });
    d.solid(229.9, 94.6, 0.12, d.ground.heightAt(229.9, 94.6), 0.18, 0.31, 0, 0.52, 0.31, 0.34);
    acrossTheStreet(d, 93.4, 5.7, 'Welcome home', 'We kept your names', 9, 1.5);
    const gay: readonly Col[] = [RAIL_GREEN, RAIL_GOLD, 0xb8402c, 0xe6dcc6, 0x3a6c96];
    d.place(0, 0, 0, (m) => {
      const Y = g(228, 90);
      const line = (za: number, zb: number, ya: number, yb: number, lamps: boolean, sag = 1.0): void => {
        const a: V3 = [WEST_X + 0.1, Y + ya, za];
        const b: V3 = [EAST_X - 0.1, Y + yb, zb];
        if (lamps) lanterns(m, a, b, sag);
        else pennants(m, a, b, sag, gay);
      };
      line(55, 53, 5.3, 5.2, false);
      line(59, 61, 5.4, 6.2, true);
      line(75, 71, 7.4, 7.6, false, 1.4);
      line(80.5, 79.5, 7.4, 7.6, true, 1.5);
      line(104.6, 101.5, 5.2, 5.4, true);
      line(109, 109.4, 5.2, 6.0, false);
      line(117.5, 116.6, 5.2, 4.3, true, 0.8);
      line(44, 49.6, 7.2, 5.2, false);
    }, 0);
    // flowers at every door that is open
    const F: readonly (readonly [number, number, number])[] = [[WEST_X, 58, 9], [WEST_X, 78, 11], [WEST_X, 89.5, 8], [WEST_X, 107, 8], [WEST_X, 118.5, 8.5], [EAST_X, 52, 8], [EAST_X, 61.8, 9], [EAST_X, 98, 11], [EAST_X, 109.6, 8], [WEST_X, 45.5, 8.6]];
    F.forEach(([x, z, w], i) =>
      d.place(x, z, x < 228 ? E : W, (m) => {
        // (hung on the walk's outer edge, clear of the steps in the middle of it)
        for (const s of [-1, 1]) flowerBox(m, s * (w * 0.36), WALK - 0.12, DECK + 0.02, w * 0.2, i * 2 + (s > 0 ? 1 : 0));
      }),
    );
    d.place(0, 0, 0, (m) => {
      [[226.5, 90.2], [229.5, 90.2], [226.5, 85.8], [229.5, 85.8]].forEach(([x, z], i) => flowerTub(m, x!, g(x!, z!), z!, i));
      washing(m, [211.5, g(211.5, 64.4) + 2.15, 64.4], [217.6, g(217.6, 64.4) + 2.15, 64.4], 9);
      flowerTub(m, 222.7, g(222.7, 94.6), 94.6, 5);
      flowerTub(m, 234.4, g(234.4, 90.2), 90.2, 6);
    }, 0);
    for (const [x, z] of [[226.5, 90.2], [229.5, 90.2], [226.5, 85.8], [229.5, 85.8], [222.7, 94.6], [234.4, 90.2]] as const) d.post(x, g(x, z), z, 0.32, 0.7);
  });
  d.staged('bakery', () => {
    building(d, WEST_X, 34.6, E, { w: 6.6, d: 7.5, h: 3.5, wall: 0xb8552e, trim: 0xe6dcc6, front: 2.0, frontStyle: 'stepped', door: 'single', windows: 2, lit: 2, siding: 'clap', finish: 'scroll', cover: 'shingle', sign: 'Petrakis Bakery', signSub: 'Bread at six', signBg: '#5a1c16', chimney: true, seed: 22 });
    d.place(WEST_X, 34.6, E, (m) => {
      breadRack(m, 2.35, 0.25);
      flowerBox(m, -2.3, WALK - 0.12, DECK + 0.02, 1.5, 7);
    });
    d.solid(WEST_X, 34.6, E, g(WEST_X, 34.6), 2.35, WALK + 0.65, 0.42, 0.68, 0.65, 0.25);
  });
  d.staged('school', () => {
    const [x, z] = [221, 147.4];
    building(d, x, z, N, { w: 8.4, d: 9.5, h: 3.9, wall: 0xe0d5b8, trim: 0x8c2f24, door: 'double', windows: 2, lit: 2, siding: 'clap', finish: 'scroll', porch: 'none', deck: 1.8, sign: 'School', signSub: 'All ages', signBg: '#14513c', doorCol: 0x8c2f24, seed: 23 });
    d.place(x, z, N, (m) => {
      // its belfry, over the door: four posts, a cap, and a bell that counts nobody
      m.push().translate(0, 5.05, -1.4);
      slab(m, 0, 0.45, 0, 1.9, 1.3, 1.9, 0xe0d5b8, 'xXzZY');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) baulk(m, [sx * 0.78, 1.0, sz * 0.78], [sx * 0.78, 2.7, sz * 0.78], 0.17, 0.17, 0x8c2f24, { caps: 0, seed: 1 });
      slab(m, 0, 2.76, 0, 2.2, 0.14, 2.2, 0xe0d5b8, 'xXyYzZ');
      m.taper(0, 3.55, 0, 2.2, 1.45, 2.2, 0.06, 0.06, 0x6a3324, 0);
      m.push().translate(0, 2.7, 0);
      brassBell(m, 0.42);
      m.pop();
      m.pop();
      m.push();
      flag(m, 5.6, 1.4, 7, 0.4);
      m.pop();
      bench(m, -3.0, 0.5, 0, WALK);
      flowerBox(m, 3.0, WALK - 0.12, 1.8, 1.7, 5);
    });
    d.post(x - 5.6, g(x - 5.6, z - 1.4), z - 1.4, 0.07, 4);
    // its yard: a fence with a way in, and two benches for lessons out of doors
    const run = (x0: number, z0: number, x1: number, z1: number): void => {
      d.place(0, 0, 0, (m) => fence(m, x0, z0, x1, z1, g, 0, 0xd8ccb4), 0);
      for (const bay of fenceBays(x0, z0, x1, z1, g)) {
        const [ax, , az] = bay.a;
        const [bx, , bz] = bay.b;
        const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
        d.solid(mx, mz, Math.atan2(bx - ax, bz - az), g(mx, mz), 0, 0.6, 0, 0.09, 0.7, Math.hypot(bx - ax, bz - az) / 2 + 0.07, bay);
      }
    };
    run(213.4, 142.4, 218.6, 142.4);
    run(213.4, 142.4, 213.4, 149);
  });
  spot('bakery', 'bakery-porch', 'sweep', WEST_X + 1.5, 32.6, N, 0, 0.6, WALK);
}
