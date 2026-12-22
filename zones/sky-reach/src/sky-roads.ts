// Builds the two sky roads of the travel version out of the room's own kit: a wide timber deck with one strong
// colour down the middle, low kerbs, and a pair of tall banner masts every 24 m, so the way shows from anywhere.
import { Group, Vector3 } from 'three';
import type { Zone } from './room/world/zone.ts';
import { C, type Kit } from './room/world/kit.ts';
import { windskiff } from './room/world/kitewick/windskiff.ts';
import { KIND } from './room/util/meshBuilder.ts';
import { line, ROADS, travel, WIDTH, type SkyRoad } from './travel.ts';

const HALF = WIDTH / 2, PLANK = 1.25, CHUNK = 48, MAST = 24, THICK = .34;
const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

interface Spot { p: Vector3; ahead: Vector3; right: Vector3; yaw: number; along: number }
/** Places along a road, `every` metres apart. */
function spots(road: SkyRoad, every: number): Spot[] {
  const pts = line(road), total = pts.reduce((s, p, i) => (i ? s + p.distanceTo(pts[i - 1]) : 0), 0), n = Math.round(total / every), out: Spot[] = [];
  let i = 0, passed = 0;
  for (let k = 0; k <= n; k++) {
    const want = (k / n) * total; while (i < pts.length - 2 && passed + pts[i].distanceTo(pts[i + 1]) < want) { passed += pts[i].distanceTo(pts[i + 1]); i++; }
    const a = pts[i], b = pts[i + 1], p = a.clone().lerp(b, Math.min(1, (want - passed) / a.distanceTo(b))), before = pts[Math.max(0, i - 1)], after = pts[Math.min(pts.length - 1, i + 2)];
    const ahead = after.clone().sub(before).normalize(), right = V(-ahead.z, 0, ahead.x).normalize();
    out.push({ p, ahead, right, yaw: Math.atan2(ahead.x, ahead.z), along: want });
  }
  return out;
}

/** Keeps trees, bushes and stones off the roads. Call it before the green grows. */
export function clearRoads(z: Zone): void {
  if (!travel.on) return;
  for (const isl of z.h.world.islands) for (const r of ROADS) for (const s of spots(r, 5)) {
    if (Math.abs(isl.def.y - s.p.y) < 20 && isl.topY(s.p.x, s.p.z) !== null) z.h.world.addClearing(isl.def.id, s.p.x, s.p.z, HALF + 3.5);
  }
}

export function buildSkyRoads(z: Zone): void {
  if (!travel.on) return;
  clearRoads(z);
  ROADS.forEach((road, which) => {
    const all = spots(road, PLANK), per = Math.round(CHUNK / PLANK), under = (x: number, y: number, zz: number): number => { let best = -Infinity; for (const isl of z.h.world.islands) { if (Math.abs(isl.def.y - y) > 20) continue; const t = isl.topY(x, zz); if (t !== null && t > best) best = t; } return y - best; };
    for (let from = 0; from < all.length - 1; from += per) {
      const part = all.slice(from, Math.min(all.length, from + per + 1));
      z.piece((k) => {
        part.slice(0, -1).forEach((s, i) => plank(k, road, s, part[i + 1], from + i, which, all[from + i - 1], all[from + i + 2]));
        for (const s of part.slice(0, -1)) {
          const n = Math.round(s.along / PLANK);
          if (n % 4 === 0 && under(s.p.x, s.p.y, s.p.z) > 3) rib(k, s);
          if (n % Math.round(MAST / PLANK) === 9 && !nearGate(s) && !crossing(road, s.p, WIDTH + 4)) mast(k, road, s, under);
        }
      }).name = `${road.name} ${from / per + 1}`;
    }
    // What you stand on: one smooth ribbon, a little wider than the deck.
    const verts: number[] = [], index: number[] = [];
    line(road).forEach((p, i, l) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = V(b.x - a.x, 0, b.z - a.z).normalize(); for (const s of [-1, 1]) for (const y of [0]) { const out = i === 0 ? -1.5 : i === l.length - 1 ? 1.5 : 0; verts.push(p.x - d.z * s * (HALF + .1) + d.x * out, p.y + y, p.z + d.x * s * (HALF + .1) + d.z * out); } if (i) { const k = i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    z.h.physics.addTrimesh(new Float32Array(verts), new Uint32Array(index), { surface: 'wood' });
    gate(z, road, all[0]); gate(z, road, all[all.length - 1]);
  });
  beacon(z);
}
const nearGate = (s: Spot): boolean => Math.max(Math.abs(s.p.x), Math.abs(s.p.z)) > 236;
/** Whether the other road passes within `far` metres. */
const crossing = (road: SkyRoad, at: Vector3, far: number): boolean => ROADS.some((r) => r !== road && line(r).some((p) => Math.hypot(p.x - at.x, p.z - at.z) < far));

/** One course of the deck: two outer boards, a coloured one down the middle, and the kerbs. */
function plank(k: Kit, road: SkyRoad, s: Spot, next: Spot, n: number, which: number, before?: Spot, after?: Spot): void {
  const b = k.b, long = s.p.distanceTo(next.p), mid = s.p.clone().lerp(next.p, .5), tilt = Math.asin(Math.max(-1, Math.min(1, (next.p.y - s.p.y) / long)));
  const yaw = Math.atan2(next.p.x - s.p.x, next.p.z - s.p.z), wear = [0xe6cda2, 0xefd9b2, 0xdcc294, 0xead3aa][(n * 7 + (n >> 2)) & 3], lane = WIDTH * .2, edge = 1.1, side = (WIDTH - lane) / 2 - edge;
  k.at(mid.x, mid.y - which * .012, mid.z, yaw); b.push().rotateX(-tilt);
  // Where the road turns, boards open on the outside. Each one reaches as far as the sharper of its two joints asks, in steps of 4 cm so that courses still repeat.
  const heading = (a: Spot, c: Spot): number => Math.atan2(c.p.x - a.p.x, c.p.z - a.p.z), turn = (a: Spot | undefined, c: Spot | undefined): number => { if (!a || !c) return 0; const d = Math.abs(heading(a, c) - yaw) % (Math.PI * 2); return Math.min(d, Math.PI * 2 - d); };
  const bend = Math.tan(Math.max(turn(before, s), turn(next, after)) / 2), deck = (out: number): number => Math.ceil((long * 1.01 + 2 * out * bend) / .04) * .04;
  // The first and last course end at the zone's edge, so what they gain goes inward.
  const inward = (length: number): number => (!before ? (length - long) / 2 : !after ? (long - length) / 2 : 0);
  b.translate(0, (n & 1) * .004, 0);     // neighbours overlap a little, so they never share a plane
  for (const e of [-1, 1]) {
    b.box(side, THICK, deck(lane / 2 + side), { color: wear, grain: 'x', ao: 1 }, e * (lane + side) / 2, -THICK / 2, inward(deck(lane / 2 + side)));
    b.box(edge, THICK, deck(HALF), { color: road.colour, grain: 'x', ao: 1 }, e * (HALF - edge / 2), -THICK / 2, inward(deck(HALF)));
  }
  b.box(lane, THICK, deck(lane / 2), { color: road.colour, grain: 'x', ao: 1 }, 0, -THICK / 2 + .015, inward(deck(lane / 2)));
  for (const e of [-1, 1]) if (!crossing(road, k.world(e * HALF, 0, 0), HALF + .8)) b.box(.42, .34, deck(HALF + .33), { color: 0x6b4630, grain: 'z', ao: 1 }, e * (HALF + .12), .02, inward(deck(HALF + .33)));
  b.pop();
}
/** A cross beam under the deck, with two braces: seen from below the road reads as a bridge. */
function rib(k: Kit, s: Spot): void {
  k.at(s.p.x, s.p.y, s.p.z, s.yaw);
  k.b.box(WIDTH + 1.6, .5, .42, { color: 0x5e3d2a, grain: 'x', ao: .8 }, 0, -THICK - .25, 0);
  for (const e of [-1, 1]) k.b.beam(V(e * (HALF + .5), -.5, 0), V(e * 1.2, -2.6, 0), .3, { color: 0x5e3d2a, grain: true, ao: .7 });
  k.b.box(3, .4, PLANK * 4 + .1, { color: 0x4e3323, grain: 'z', ao: .7 }, 0, -2.7, PLANK * 2);
}
/** A pair of masts with a long banner and a lamp; over open air a kite holds each one up. */
function mast(k: Kit, road: SkyRoad, s: Spot, under: (x: number, y: number, z: number) => number): void {
  k.at(s.p.x, s.p.y, s.p.z, s.yaw);
  for (const e of [-1, 1]) {
    const x = e * (HALF + .95);
    k.b.cyl(.13, .2, 8.4, 7, { color: [0x5e3d2a, 0x8a5c3c] }, x, -.7, 0);
    k.b.beam(V(x, 7.2, 0), V(x - e * 1.7, 7.2, 0), .13, { color: 0x6b4630 });
    k.banner(x - e * .95, 7.1, 0, 1.25, 3.1, road.colour, 0xfff0d0, 0);
    k.lantern(x, 7.9, 0, 1.5, C.glowWarm);
    const p = k.world(x, 0, 0); if (under(p.x, p.y, p.z) > 6) k.kite(x, 7.7, 0, x + e * 5, 17, 3, road.colour, 0xfff0d0, 2.1);
  }
}
/** The arch at the end of a road, wide and high enough to fly through. */
function gate(z: Zone, road: SkyRoad, s: Spot): void {
  const inward = s.along === 0 ? 1 : -1;
  z.piece((k) => {
    k.at(s.p.x + s.ahead.x * inward * 6, s.p.y, s.p.z + s.ahead.z * inward * 6, s.yaw);
    for (const e of [-1, 1]) {
      const x = e * (HALF + 1.5);
      k.b.boxOn(1.9, 3.2, 1.9, { color: C.stone, kind: KIND.rock }, x, -1.4, 0);
      k.b.boxOn(1.05, 12.6, 1.05, { color: [0x7a3226, 0xa8452e], grain: 'y' }, x, 1.4, 0);
      k.lantern(x - e * 1.4, 8.3, 0, 2.2, C.glowWarm);
      k.banner(x - e * 1.6, 12, .1, 1.9, 5.4, road.colour, 0xfff0d0, 0);
    }
    k.b.box(WIDTH + 7.5, 1.1, 1.3, { color: road.colour, grain: 'x' }, 0, 13, 0);
    k.b.box(WIDTH + 10.5, .5, 2.4, { color: 0x3c2a26, grain: 'x' }, 0, 14.4, 0);
    k.b.box(WIDTH + 6.5, .34, 3.2, { color: 0x5a3a30, grain: 'x' }, 0, 14.8, 0);
  }).name = `${road.name} • gate`;
  for (const e of [-1, 1]) { const c = s.p.clone().addScaledVector(s.ahead, inward * 6).addScaledVector(s.right, e * (HALF + 1.5)); z.h.physics.addBox(c.x, c.y + 6, c.z, .95, 7.4, .95, s.yaw, { surface: 'stone' }); }
}

/** A tall kite tower where the roads meet: the one thing to steer by from every gate. */
export const BEACON = { x: 51, z: 23 };
function beacon(z: Zone): void {
  const y = z.isl('anchorhold').topY(BEACON.x, BEACON.z) ?? 250, high = 46;
  z.h.world.addClearing('anchorhold', BEACON.x, BEACON.z, 7);
  z.piece((k) => {
    k.at(BEACON.x, y - .5, BEACON.z, .4);
    k.b.cyl(2.6, 3.3, 2.4, 10, { color: C.stone, kind: KIND.rock });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + .785; k.b.beam(V(Math.cos(a) * 2.1, 2, Math.sin(a) * 2.1), V(Math.cos(a) * .55, high - 5, Math.sin(a) * .55), .5, { color: [0x7a3226, 0xb04a30], grain: true }); }
    for (let i = 1; i < 6; i++) { const h = 2 + i * 7, r = 2.1 - (i * 7 / (high - 7)) * 1.55; k.b.ring(r * 1.05, .16, 4, 8, { color: 0xe8b83a, kind: KIND.metal }, 0, h, 0); }
    k.b.blob(2.3, 2.9, 2.3, 1, { color: [0xffb050, 0xfff0c0], kind: KIND.glow, emissive: 3.2 }, 0, high - 3, 0);
    k.b.cone(3.6, 3.2, 8, { color: 0xa8452e }, 0, high - .4, 0);
    k.light(0, high - 3, 0, 7, C.glowWarm);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + .785; k.banner(Math.cos(a) * 2.6, high - 6, Math.sin(a) * 2.6, 2.6, 12, ROADS[i % 2].colour, 0xfff0d0, a); }
    k.kite(0, high + 2, 0, 9, high + 16, 5, 0xc8382a, 0xe8b83a, 6);
  }).name = 'Anchorhold • road beacon';
  z.h.physics.addCylinder(BEACON.x, y - .5, BEACON.z, 2.9, high);
}

/** Free windskiffs: where each waits. They hover beside the deck, bow to the road. */
export interface Berth { name: string; x: number; y: number; z: number; facing: number }
export function berths(): Berth[] {
  const out: Berth[] = [];
  for (const r of ROADS) for (const end of [0, 1]) {
    const all = spots(r, PLANK), s = end ? all[all.length - 1 - 22] : all[22], side = 1, p = s.p.clone().addScaledVector(s.right, (end ? -1 : 1) * side * 4.4);
    out.push({ name: `Windskiff • ${end ? r.to : r.from} gate`, x: p.x, y: p.y + 1, z: p.z, facing: Math.atan2(-s.ahead.x, -s.ahead.z) + (end ? Math.PI : 0) });
  }
  const mid = spots(ROADS[0], PLANK).reduce((a, b) => (Math.hypot(b.p.x - 16, b.p.z - 4) < Math.hypot(a.p.x - 16, a.p.z - 4) ? b : a)), m = mid.p.clone().addScaledVector(mid.right, -4.4);
  out.push({ name: 'Windskiff • Anchorhold', x: m.x, y: m.y + 1, z: m.z, facing: Math.atan2(-mid.ahead.x, -mid.ahead.z) });
  return out;
}
/** The boats themselves: the room's own windskiff, five copies of one model, each looking to -z round its origin. */
export function boats(z: Zone): { berth: Berth; craft: Group }[] {
  const { node } = windskiff(z, false); node.removeFromParent(); node.rotation.y = Math.PI;
  return berths().map((berth) => { const craft = new Group(), copy = node.clone(); copy.name = 'windskiff'; craft.name = berth.name; craft.add(copy); return { berth, craft }; });
}
