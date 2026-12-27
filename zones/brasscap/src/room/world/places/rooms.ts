// Rooms the player walks into: the Brass Bell, the sheriff's office, Fitch's,
// the mercantile and the telegraph. A building with a room is hollow: its
// front windows and its door are open holes, its walls are boxes with a way
// through them, and what is inside is one mesh drawn only from close by
// (dress.ts `room`). Behind that mesh, in the town's own cells, stands a bare
// shell of five panes, so a window down the street shows a lamplit wall and
// not the sky behind the house.
//
// The frame is the building's (frontier.ts): the front wall along x at z = 0,
// the room running back along -z, y from the ground.
import { rackGun, trayGun } from '../../chars/iron-far.ts';
import type * as THREE from 'three';
import type { Stage } from '../../game/data/town-stages.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1, Rng } from '../../core/noise.ts';
import type { Dresser, SignStyle } from '../dress.ts';
import { IRON_DARK, baulk, pane, quad, slab, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD, barrel, crate } from '../props/town.ts';
import { smallBase } from '../small.ts';
import { bellOpenings, ROOM_BOXES, TINT } from '../room-view.ts';
import { nameBoard } from './boards.ts';
import { DOOR, GLASS_DIM, casingIn, doorHole, doorIn, holeOf, openLeaf, sheath, wall } from './facade.ts';
import type { Hole } from './facade.ts';
import { BRASS, COUNTER_TOP, MAHOGANY, backBar, balustrade, bar, bars, batteries, books, bottle, brassBell, cards, chair, clock, coffeePot, cot, hungPan, counter, desk, goods, gunRack, hat, keyRing, ledger, mug, oilLamp, papers, pegs, piano, picture, pigeonholes, put, roundTable, sack, safe, scales, sconce, shadeLamp, shelves, spittoon, star, stool, stove, telegraphSet, tumbler, turned, wallMap, wheelLamp } from './furniture.ts';
import { ASSAY, BANK, HOTEL } from './held-looks.ts';
import { assay, bank, hotel } from './held-rooms.ts';
import { newel } from './porch.ts';
import { bedding, billsOnNail, chalkTally, climbers, crumpled, drunk, insulator, pencil, telegram, wallShelf } from './used.ts';
import { saloonKit } from './saloon.ts';
import { REACH, addMark, addSpot } from './spots.ts';
import type { JobName } from './spots.ts';

/** How thick the walls of a hollow building are. */
export const THICK = 0.16;

export type RoomKind = 'saloon' | 'sheriff' | 'guns' | 'store' | 'telegraph' | 'hotel' | 'bank' | 'assay';
/** The three that are held for debt when the story starts, and are lived in more at each stage of the town (street-stages.ts). */
export type LivingRoom = 'hotel' | 'bank' | 'assay';

export interface RoomCtx {
  d: Dresser;
  m: MeshBuilder;
  shadow?: MeshBuilder;
  /** Inside faces of the walls: x from -hx to hx, z from zb at the back to zf at the front. */
  hx: number;
  zb: number;
  zf: number;
  /** The floor, and the underside of the ceiling. */
  fl: number;
  top: number;
  /** Where the building's stovepipe goes through its roof. */
  flue: [x: number, z: number];
  /** The way the house faces. */
  yaw: number;
  /** The stage of the town this is the room of (game/data/town-stages.ts); 4 for a room that is always the same. */
  stage: Stage;
  /** A box a body meets: its middle and half its size. */
  solid(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void;
  /** An upright round one, from the floor (or `y`). */
  post(x: number, z: number, r: number, h: number, y?: number): void;
  light(x: number, y: number, z: number, radius: number, intensity?: number, haloScale?: number): void;
  sign(text: string, x: number, y: number, z: number, yaw: number, w: number, h: number, style?: SignStyle): void;
  /** Daylight from a window there, cool against the lamps: in the colours only, no lamp of its own. */
  day(x: number, y: number, z: number, radius: number, strength?: number): void;
  /** A place to work at what has just been built (spots.ts): the boots on the floor, the way they face, the height worked at, the free radius. */
  spot(id: string, job: JobName, x: number, z: number, yaw: number, surface: number, clearance: number): void;
}

/** A thing in the room the game knows by name (spots.ts ROOM_MARKS): (x, y, z) in the room's frame, `y` over its floor. */
export function mark(c: RoomCtx, id: string, x: number, y: number, z: number, yaw = 0): void {
  addMark(id, c.m.xf(x, c.fl + y, z), c.yaw + yaw, c.d.stagedNow ?? undefined);
}

export interface RoomDef {
  wall: Col;
  dado: Col;
  trim: Col;
  floor: Col;
  ceiling: Col;
  /** Height of the dado's rail over the floor. */
  rail: number;
  boards: 'clap' | 'batten';
  /** Curtains at the windows, and cool daylight in at them. */
  curtain?: Col | undefined;
  /** Which side windows are real: all, or only an upper floor's. */
  sides: 'all' | 'upper';
  /** Barred windows in the back wall, x and y of the middle, in the building's frame. */
  back?: { x: number; y: number; w: number; h: number }[];
  /** A way out through the back wall that is never shut: x of its middle. */
  way?: number;
  /** Its colours before anybody has put it right (stage 1), and while they do (stage 2). */
  worn?: Partial<Pick<RoomDef, 'wall' | 'dado' | 'trim' | 'floor' | 'ceiling' | 'fill' | 'curtain'>>;
  mending?: Partial<Pick<RoomDef, 'wall' | 'dado' | 'trim' | 'floor' | 'ceiling' | 'fill' | 'curtain'>>;
  /** Doors in the back wall that stay shut: x, and the floor they stand on. */
  shut?: { x: number; y: number }[];
  /** The beams under the ceiling, where they are not of its colour. */
  beams?: Col;
  /** No ceiling: the hall is open to the roof, whose trusses stand at these z. */
  open?: number[];
  /** Behind this z the lamps do not reach, and what is there is seen by the sky's light only: cooler. */
  cool?: number;
  /** Where its stovepipe goes up, where that is not right of the middle (frontier.ts stands the stack on the roof over it). */
  flue?: [x: number, z: number];
  /** How much of the sky's light comes in at the front, and at the back. */
  fill: [number, number];
  build(c: RoomCtx): void;
}

export { ROOM_BOXES, lightRooms } from '../room-view.ts';

/** How far the roof over a hall `w` wide rises from its walls to its ridge on the inside (frontier.ts lays the outside of it, and lets it sag). */
const roofRise = (w: number): number => (w / 2) * 0.4 - 0.34;

/** Where a building's stovepipe comes up through its roof. */
export const flueOf = (kind: RoomKind | undefined, w: number, dep: number): [x: number, z: number] => (kind && ROOMS[kind].flue) ?? [w * 0.22, -dep * 0.6];

// ------------------------------------------------------------------ the shell

export interface HollowSpec {
  kind: RoomKind;
  x: number;
  z: number;
  yaw: number;
  gy: number;
  w: number;
  dep: number;
  h: number;
  fl: number;
  /** Holes in the front, doors among them, and in the two sides (each in that wall's own frame, seen from outside). */
  front: Hole[];
  /** Those of the front that are ways through. */
  doors: Hole[];
  left: Hole[];
  right: Hole[];
  /** The street door's paint, and how many leaves of it stand open into the room. */
  leaf: Col;
  leaves: 0 | 1 | 2;
  flue: [number, number];
  seed: number;
  /** Its street door is nailed shut. */
  shut?: boolean;
}

export const flip = (h: Hole): Hole => ({ ...h, x0: -h.x1, x1: -h.x0 });

/** A room's windows in the back wall, in that wall's frame seen from outside. */
export const backHoles = (kind: RoomKind): Hole[] => (ROOMS[kind].back ?? []).map((b) => flip(holeOf(b)));
/** The way through its back wall, in the building's own frame, or null. */
export const backWay = (kind: RoomKind, fl: number): Hole | null => {
  const x = ROOMS[kind].way;
  return x === undefined ? null : doorHole('shop', x, fl, false);
};
export const realSides = (kind: RoomKind): 'all' | 'upper' => ROOMS[kind].sides;

/** The bare panes a window shows from down the street, in the town's own cells. */
export function shell(m: MeshBuilder, s: HollowSpec): void {
  // (close behind the outer skin, a hand from the room's own lining: these throw the walls' shadow into
  // the room, and nearer than the shadow's bias they let a thread of sun in at every corner)
  const T = 0.02;
  const { w, dep, h, fl } = s;
  const glass = s.kind === 'saloon' ? 0x57303a : GLASS_DIM;
  const lo = shade(glass, 0.14);
  const hi = shade(glass, 0.78);
  const def = ROOMS[s.kind];
  const side = (x: number, z: number, yaw: number, width: number, holes: Hole[]): void => {
    m.push().translate(x, 0, z).rotate(0, yaw, 0);
    sheath(m, width, fl, h, holes, 0, lo, hi);
    m.pop();
  };
  const way = backWay(s.kind, fl);
  side(0, -dep + T, 0, w - T * 2, [...(way ? [way] : []), ...(def.back ?? []).map(holeOf), ...(def.shut ?? []).map((o) => doorHole('single', o.x, o.y, false))]);
  side(w / 2 - T, -dep / 2, -Math.PI / 2, dep - T * 2, s.right.map(flip));
  side(-w / 2 + T, -dep / 2, Math.PI / 2, dep - T * 2, s.left.map(flip));
  const a = w / 2 - T;
  // (the floor and the ceiling: the last also keeps the sun out of the room from above)
  quad(m, [-a, fl - 0.03, -T], [a, fl - 0.03, -T], [a, fl - 0.03, -dep + T], [-a, fl - 0.03, -dep + T], lo);
  if (def.open) {
    // two slopes and the two gables between them
    const r = h + roofRise(w) + 0.05;
    const c = shade(GLASS_DIM, 0.2);
    quad(m, [-a, h - 0.02, -dep + T], [0, r, -dep + T], [0, r, -T], [-a, h - 0.02, -T], c);
    quad(m, [0, r, -dep + T], [a, h - 0.02, -dep + T], [a, h - 0.02, -T], [0, r, -T], c);
    m.tri(m.vert(-a, h - 0.02, -dep + T, c), m.vert(a, h - 0.02, -dep + T, c), m.vert(0, r, -dep + T, c));
    m.tri(m.vert(a, h - 0.02, -T, c), m.vert(-a, h - 0.02, -T, c), m.vert(0, r, -T, c));
  } else quad(m, [-a, h - 0.02, -dep + T], [a, h - 0.02, -dep + T], [a, h - 0.02, -T], [-a, h - 0.02, -T], shade(GLASS_DIM, 0.3));
}

/** A hollow building's walls and floor as boxes, with its doors left open, and its roof. */
export function hollowSolids(d: Dresser, s: HollowSpec): void {
  const { x, z, yaw, gy, w, dep, h, fl } = s;
  const t = THICK / 2;
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => d.solid(x, z, yaw, gy, cx, cy, cz, hx, hy, hz);
  // a wall with ways through it, in columns: a column a door stands in is solid under it and over it
  const pierced = (doors: readonly Hole[], z0: number): void => {
    const xs = [-w / 2, ...doors.flatMap((o) => [o.x0, o.x1]), w / 2].sort((p, q) => p - q);
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i]!;
      const b = xs[i + 1]!;
      if (b - a < 0.01) continue;
      const mid = (a + b) / 2;
      let y = -0.6;
      for (const o of doors.filter((q) => q.x0 < mid && q.x1 > mid).sort((p, q) => p.y0 - q.y0)) {
        if (o.y0 > y + 0.01) box(mid, (y + o.y0) / 2, z0, (b - a) / 2, (o.y0 - y) / 2, t);
        y = o.y1;
      }
      if (h > y) box(mid, (y + h) / 2, z0, (b - a) / 2, (h - y) / 2, t);
    }
  };
  pierced(s.shut ? s.doors.filter((o) => o.y0 > 2) : s.doors, -t);
  const hy = (h + 0.6) / 2;
  const way = backWay(s.kind, fl);
  for (const sx of [-1, 1]) box(sx * (w / 2 - t), h / 2 - 0.3, -dep / 2, t, hy, dep / 2);
  if (way) pierced([way], -dep + t);
  else box(0, h / 2 - 0.3, -dep + t, w / 2, hy, t);
  box(0, fl / 2 - 0.3, -dep / 2, w / 2, fl / 2 + 0.3, dep / 2);
  gableSolid(d, x, z, yaw, gy, w, dep, h, h - 0.06);
}

/** The roof of a town building as a body meets it: two slopes over its walls, as frontier.ts draws them, solid down to `from`. */
export function gableSolid(d: Dresser, x: number, z: number, yaw: number, gy: number, w: number, dep: number, h: number, from: number): void {
  const eave = h + 0.05;
  // (the drawn ridge sags between its gables, more the longer it is: half of that here)
  const ridge = eave + (w / 2) * 0.4 - 0.02 - 0.006 * dep;
  d.prism(x, z, yaw, gy, [[-w / 2, from], [w / 2, from], [w / 2, eave], [0, ridge], [-w / 2, eave]], -dep, 0);
}

/** The room itself: its lining, then what is in it, and gives back where its lamps are. `stage`: as it is at that stage of the town, inside a `Dresser.staged` of its own. */
export function hollow(d: Dresser, s: HollowSpec, stage?: Stage): readonly Glow[] {
  const def: RoomDef = { ...ROOMS[s.kind], ...(stage === 1 ? ROOMS[s.kind].worn : stage === 2 ? ROOMS[s.kind].mending : undefined) };
  const back = backWay(s.kind, s.fl);
  const { w, dep, h, fl, x, z, yaw, gy } = s;
  const T = THICK;
  const top = h - 0.07;
  const glows: Glow[] = [];
  const days: Glow[] = [];
  d.room(`room:${s.kind}${stage ? `:${stage}` : ''}`, 14, x, z, yaw, gy, (m, cast) => {
    // The shell already casts the roof and floor; the packs cast the furniture.
    // Keep the window cuts and the gallery in the phone's moving shadow map.
    const shadow = s.kind === 'saloon' && smallBase.per <= 500 ? cast : undefined;
    const c: RoomCtx = {
      d,
      m,
      shadow,
      hx: w / 2 - T,
      zb: -dep + T,
      zf: -T,
      fl,
      top,
      flue: s.flue,
      yaw,
      stage: stage ?? 4,
      solid: (cx, cy, cz, hx, hy, hz) => d.solid(x, z, yaw, gy, cx, cy, cz, hx, hy, hz),
      post: (px, pz, r, ph, y = fl) => {
        const p = m.xf(px, y, pz);
        d.post(p.x, p.y, p.z, r, ph);
      },
      light: (px, py, pz, radius, intensity = 1, haloScale) => {
        d.lamps.push({ pos: m.xf(px, py, pz), color: 0xffa24a, radius, flicker: 0.1, intensity, haloScale });
        glows.push({ x: px, y: py, z: pz, r: radius, k: intensity });
      },
      day: (px, py, pz, radius, strength = 0.6) => void days.push({ x: px, y: py, z: pz, r: radius, k: strength }),
      sign: (text, sx, sy, sz, syaw, sw, sh, style) => {
        m.push().translate(sx, sy, sz).rotate(0, syaw, 0);
        d.sign(m, text, 0, 0, 0, sw, sh, style ?? {});
        m.pop();
      },
      spot: (id, job, px, pz, turn, surface, clearance) => addSpot(s.kind, id, job, m.xf(px, fl, pz), yaw + turn, surface, clearance, d.stagedNow ?? undefined),
    };
    const line = (px: number, pz: number, r: number, width: number, holes: Hole[], doors: Hole[], seed: number): void => {
      m.push().translate(px, 0, pz).rotate(0, r, 0);
      lining(m, def, { w: width, fl, top, holes, doors, seed });
      if (def.curtain !== undefined) for (const o of holes) {
        curtains(m, o, def.curtain, seed);
        // (where that is in the room, from the wall it is in)
        const [cx, out] = [(o.x0 + o.x1) / 2, 0.5];
        c.day(px + Math.cos(r) * cx + Math.sin(r) * out, (o.y0 + o.y1) / 2, pz - Math.sin(r) * cx + Math.cos(r) * out, 2.4, 0.75);
      }
      skin(m, width + T, fl - 0.12, top + 0.06, [...holes, ...doors]);
      if (shadow) {
        shadow.push().setMatrix(m.matrix());
        // The upper street windows project to the piano wall. Keep their
        // blinds and sashes or the panes merge into two white patches.
        const windows = holes.map(o => o.blind === undefined ? o : { ...o, y1: o.blind });
        skin(shadow, width + T, fl - 0.12, top + 0.06, [...windows, ...doors]);
        if (pz === -T) for (const o of holes) {
          if (o.y0 < 3.75) continue;
          const mid = (o.x0 + o.x1) / 2;
          const cross = o.y0 + (o.y1 - o.y0) * 0.52;
          pane(shadow, mid - 0.02, mid + 0.02, o.y0, o.y1, -0.06, def.trim);
          pane(shadow, o.x0, o.x1, cross - 0.07, cross + 0.07, -0.06, def.trim);
        }
        shadow.pop();
      }
      m.pop();
    };
    line(0, -T, Math.PI, w - T * 2, s.front.filter((o) => !s.doors.includes(o)).map(flip), s.doors.map(flip), s.seed + 1);
    line(w / 2 - T, -dep / 2, -Math.PI / 2, dep - T * 2, s.right.map(flip), [], s.seed + 2);
    line(-w / 2 + T, -dep / 2, Math.PI / 2, dep - T * 2, s.left.map(flip), [], s.seed + 3);
    const shut = (def.shut ?? []).map((o) => doorHole('single', o.x, o.y, false));
    line(0, -dep + T, 0, w - T * 2, (def.back ?? []).map(holeOf), back ? [...shut, back] : shut, s.seed + 4);
    for (const o of def.shut ?? []) {
      m.push().translate(0, 0, -dep + T);
      doorIn(m, { kind: 'single', x: o.x, y: o.y, trim: def.trim, col: shade(def.trim, 0.55), glow: null, finish: 'sawn', over: false }, (_, fn) => fn());
      m.pop();
    }
    boards(m, c, def.floor, s.seed, s.kind === 'saloon');
    if (def.open) trusses(m, c, def, roofRise(w));
    else {
      ceiling(m, c, def.ceiling, def.beams);
      // (a second skin over it, never seen: the sun came in a bright thread along the joists, where the boards are nearer than its map can tell)
      quad(m, [-w / 2, top + 0.06, -dep], [w / 2, top + 0.06, -dep], [w / 2, top + 0.06, 0], [-w / 2, top + 0.06, 0], 0x201814);
      const e = w / 2 - 0.45;
      quad(m, [-e, top + 0.17, -dep], [e, top + 0.17, -dep], [e, top + 0.17, 0], [-e, top + 0.17, 0], 0x201814);
    }
    // a strip in each corner, over the joint of the two walls
    m.grainPush(1, 0, 1, 0);
    for (const sx of [-1, 1]) for (const pz of [c.zf, c.zb]) slab(m, sx * (c.hx - 0.02), (fl + top) / 2, pz + (pz === c.zf ? -0.02 : 0.02), 0.07, top - fl, 0.07, shade(def.trim, 0.8), 'xXzZ', 0.1);
    m.grainPop();
    if (back) {
      // the door of it, pushed back against the wall
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      openLeaf(m, -back.x1, fl, back.x1 - back.x0, -1, 2.75, shade(def.trim, 0.7));
      m.pop();
      c.solid(back.x1 + 0.6, fl + 1.1, -dep + 0.13 + 0.25, 0.6, 1.1, 0.28);
    }
    // the street door stands open, back against what is beside it
    const way = s.doors[0]!;
    const lw = (way.x1 - way.x0) / Math.max(1, s.leaves);
    if (s.shut) {
      // nailed up: its two leaves from behind, and a bar across them
      m.push().translate(0, 0, -T).rotate(0, Math.PI, 0);
      doorIn(m, { kind: s.leaves === 2 ? 'double' : 'shop', x: 0, y: fl, trim: def.trim, col: shade(s.leaf, 0.6), glow: null, finish: 'sawn' }, (_, fn) => fn());
      m.pop();
      slab(m, 0, fl + 1.12, -T - 0.07, way.x1 - way.x0 + 0.5, 0.16, 0.07, WOOD.dark, 'xXyYzZ');
    }
    for (const sx of s.shut ? [] : s.leaves === 2 ? ([-1, 1] as const) : s.leaves === 1 ? ([-1] as const) : []) {
      const hx = sx < 0 ? way.x0 : way.x1;
      // (folded back near the wall: standing straight in, it hid half the room from whoever came through)
      openLeaf(m, hx, fl, lw, sx, 2.75, s.leaf);
      c.solid(hx + sx * lw * 0.46, fl + 1.1, -0.13 - lw * 0.19, lw * 0.46, 1.1, lw * 0.19 + 0.03);
    }
    def.build(c);
    settleLight(m, c, glows, days, def);
  });
  // where the light finds it: just inside the lining, so no outside face is ever in it
  const f = d.at(x, z, yaw, gy);
  // (and from under its floor: with the box's foot at the boards they were outdoors, the whole sky on them)
  const y0 = fl - 0.1;
  const mid = f.xf(0, (y0 + h) / 2, -dep / 2);
  const corner = f.xf(w / 2 - T * 0.55, h - 0.02, -T * 0.55);
  const front = f.xf(0, (y0 + h) / 2, 0).sub(mid);
  f.pop();
  corner.sub(mid);
  ROOM_BOXES.push({
    mid,
    half: corner.set(Math.abs(corner.x), Math.abs(corner.y), Math.abs(corner.z)),
    front: front.divideScalar(Math.max(0.01, front.lengthSq())),
    fill: def.fill,
    // The Bell's back doors are shut and its real side windows are upstairs.
    ...(d.stagedNow && { when: d.stagedNow }),
    portals: s.kind === 'saloon' ? bellOpenings(x, gy, z, w, dep, s.front, (def.back ?? []).map(holeOf), s.left, s.right) : undefined,
  });
  return glows;
}

const four = (c: Col): [Col, Col, Col, Col] => [c, c, c, c];

/**
 * What stops the sun inside a wall, never seen: the shadow maps draw only faces turned
 * from the sun, and a ledge of the lining stands too near the lining for them to tell
 * the two apart, so every rail and skirting on the sunward side had a bright thread on it.
 */
function skin(m: MeshBuilder, w: number, y0: number, y1: number, holes: readonly Hole[]): void {
  const xs = [-w / 2, ...holes.flatMap((o) => [o.x0, o.x1]), w / 2].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) {
    const [a, b] = [xs[i]!, xs[i + 1]!];
    if (b - a < 0.001) continue;
    let y = y0;
    for (const o of [...holes.filter((q) => q.x0 < b - 0.001 && q.x1 > a + 0.001).sort((p, q) => p.y0 - q.y0), null]) {
      const t = o ? o.y0 : y1;
      if (t > y + 0.001) quad(m, [a, y, -THICK * 0.94], [b, y, -THICK * 0.94], [b, t, -THICK * 0.94], [a, t, -THICK * 0.94], 0x201814);
      if (o) y = Math.max(y, o.y1);
    }
  }
}

/** One wall from the inside: a dado of upright boards, a rail, the wall over it, its skirting and its crown, and the frames of its holes. */
export function lining(m: MeshBuilder, def: RoomDef, s: { w: number; fl: number; top: number; holes: Hole[]; doors: Hole[]; seed: number }): void {
  const all = [...s.holes, ...s.doors];
  const yr = s.fl + def.rail;
  wall(m, { w: s.w, y0: s.fl, y1: yr, col: def.dado, style: 'batten', holes: all, seed: s.seed, inside: true });
  wall(m, { w: s.w, y0: yr, y1: s.top, col: def.wall, style: def.boards, holes: all, seed: s.seed + 9, inside: true });
  const run = (y: number, h: number, d: number, k: number): void => {
    let a = -s.w / 2;
    const cuts = all.filter((o) => o.y0 < y + h / 2 && o.y1 > y - h / 2).sort((p, q) => p.x0 - q.x0);
    m.grainPush(1, 1, 0, 0);
    for (const o of [...cuts, null]) {
      const b = o ? o.x0 - 0.1 : s.w / 2;
      if (b > a + 0.05) {
        slab(m, (a + b) / 2, y, d / 2, b - a, h, d, shade(def.trim, k), 'xXyZ', 0.15);
        // (its top is bevelled toward the room: a level ledge on the sunward wall caught a bright thread of sun that is not there)
        const yt = y + h / 2;
        quad(m, [a, yt, d], [b, yt, d], [b, yt + d * 0.9, 0.002], [a, yt + d * 0.9, 0.002], shade(def.trim, k * 1.08), undefined, undefined, undefined, 0.15);
      }
      if (o) a = o.x1 + 0.1;
    }
    m.grainPop();
  };
  run(yr, 0.08, 0.05, 1.06);
  run(s.fl + 0.09, 0.18, 0.035, 0.84);
  run(s.top - 0.07, 0.14, 0.06, 0.92);
  for (const o of all) casingIn(m, o, def.trim, s.doors.includes(o));
}

/**
 * The floor: wide boards laid across the room, so one looking in from the street
 * sees them lie level, worn a little paler down the middle where the boots go.
 * They are near one tone: the light through the windows is what is drawn on them.
 */
function boards(m: MeshBuilder, c: RoomCtx, col: Col, seed: number, worn: boolean): void {
  const rng = new Rng(seed * 401 + 3);
  const z0 = c.zf + 0.1;
  const n = Math.round((z0 - c.zb) / 0.29);
  const y = c.fl + 0.002;
  quad(m, [-c.hx, y - 0.012, z0], [c.hx, y - 0.012, z0], [c.hx, y - 0.012, c.zb], [-c.hx, y - 0.012, c.zb], shade(col, 0.3));
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = z0 - ((z0 - c.zb) * i) / n - 0.003;
    const b = z0 - ((z0 - c.zb) * (i + 1)) / n + 0.003;
    let x = -c.hx;
    while (x < c.hx - 0.01) {
      let q = x + 1.9 + rng.next() * 2.6;
      if (q > c.hx - 0.9) q = c.hx;
      const k = worn ? 0.75 + 0.43 * rng.next() : 0.92 + 0.16 * rng.next();
      const t = (at: number): Col => shade(mixCol(col, 0xb48c64, 0.3 * Math.exp((-at * at) / 2.6)), k);
      quad(m, [x, y, a], [q, y, a], [q, y, b], [x, y, b], t(x), t(q), t(q), t(x), worn ? 0.12 : 0.3);
      if (worn) {
        // A streak in the cut and a rubbed lip, even in the cheap material.
        const start = x + 0.1 * (q - x);
        const end = q - 0.25 * (q - x);
        const z = a - 0.042 - 0.17 * hash1(i * 29 + x);
        quad(m, [start, y + 0.003, z], [end, y + 0.003, z + 0.007],
          [end, y + 0.003, z - 0.003], [start, y + 0.003, z - 0.017], t(x), shade(col, 0.52), t(q), shade(col, 0.77));
        quad(m, [x, y + 0.002, a], [q, y + 0.002, a], [q, y + 0.002, a - 0.011], [x, y + 0.002, a - 0.006],
          shade(col, 1.67), t(q), t(q), t(x));
      }
      x = q + 0.004;
    }
  }
  m.grainPop();
}

/** The ceiling from below: boards across, on joists; with `beams`, two heavy ones of that colour across the room to carry them, kneed to the walls. */
function ceiling(m: MeshBuilder, c: RoomCtx, col: Col, beams?: Col): void {
  const n = Math.max(4, Math.round((c.zf - c.zb) / 0.4));
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = c.zb + ((c.zf - c.zb) * i) / n;
    const b = c.zb + ((c.zf - c.zb) * (i + 1)) / n;
    const k = (0.9 + 0.1 * hash1(i * 13 + 5)) * (i % 2 ? 1 : 0.95);
    quad(m, [-c.hx, c.top, a], [c.hx, c.top, a], [c.hx, c.top, b - 0.012], [-c.hx, c.top, b - 0.012], ...four(shade(col, k)), 0.28);
    quad(m, [-c.hx, c.top, b - 0.012], [c.hx, c.top, b - 0.012], [c.hx, c.top, b], [-c.hx, c.top, b], shade(col, 0.4));
  }
  m.grainPop();
  const j = beams ? Math.max(3, Math.round((c.hx * 2) / 2)) : Math.max(3, Math.round((c.hx * 2) / 1.3));
  const jc = beams ?? shade(col, 0.8);
  for (let i = 1; i < j; i++) baulk(m, [-c.hx + (c.hx * 2 * i) / j, c.top - 0.09, c.zb + 0.02], [-c.hx + (c.hx * 2 * i) / j, c.top - 0.09, c.zf - 0.02], 0.14, 0.18, jc, { caps: 0, arris: true, seed: i });
  if (!beams) return;
  for (const t of [0.29, 0.62]) {
    const z = c.zf + (c.zb - c.zf) * t;
    baulk(m, [-c.hx, c.top - 0.15, z], [c.hx, c.top - 0.15, z], 0.24, 0.38, beams, { caps: 0, arris: true, seed: 9 });
    for (const s of [-1, 1]) {
      slab(m, s * (c.hx - 0.05), (c.fl + c.top) / 2, z, 0.1, c.top - c.fl, 0.22, shade(beams, 1.1), 'xXzZ', 0.1);
      knee(m, s * (c.hx - 0.06), z, c.top - 0.33, -s, 0, beams, 0.52);
    }
  }
}

/**
 * The roof of a hall seen from its floor: boards on rafters and purlins, and at
 * each of `def.open` a truss: a tie from wall to wall, a post on it to the ridge,
 * a strut each way. The walls' two gables close the ends.
 */
function trusses(m: MeshBuilder, c: RoomCtx, def: RoomDef, rise: number): void {
  const { hx, zb, zf, top } = c;
  const beam = def.beams ?? shade(def.ceiling, 0.8);
  const dark = shade(beam, 0.8);
  const yAt = (x: number): number => top + rise * (1 - Math.abs(x) / hx);
  // the boards, running with the ridge
  const n = 12;
  m.grainPush(1, 0, 0, 1);
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const a = (hx * i) / n;
      const b = (hx * (i + 1)) / n;
      const col = shade(def.ceiling, (i % 2 ? 1 : 0.86) * (0.92 + 0.12 * hash1(i * 7 + s)));
      const P = (x: number, z: number): V3 => [s * x, yAt(x), z];
      if (s > 0) quad(m, P(a, zb), P(b, zb), P(b, zf), P(a, zf), col);
      else quad(m, P(b, zb), P(a, zb), P(a, zf), P(b, zf), col);
    }
  m.grainPop();
  // the gables, boarded as the wall under them
  m.grainPush(1, 0, 1, 0);
  for (const [z, s] of [[zb + 0.01, 1], [zf - 0.06, -1]] as const) {
    const k = 16;
    for (let i = 0; i < k; i++) {
      const a = -hx + (2 * hx * i) / k + 0.012;
      const b = -hx + (2 * hx * (i + 1)) / k;
      const col = shade(def.wall, 0.86 + 0.1 * hash1(i * 5));
      const [p, q] = s > 0 ? [a, b] : [b, a];
      quad(m, [p, top - 0.02, z], [q, top - 0.02, z], [q, yAt(q), z], [p, yAt(p), z], col);
    }
  }
  m.grainPop();
  for (let i = 0; i <= 9; i++) {
    const z = zb + 0.1 + ((zf - zb - 0.2) * i) / 9;
    for (const s of [-1, 1]) baulk(m, [s * hx, yAt(hx) - 0.05, z], [0, yAt(0) - 0.05, z], 0.08, 0.12, dark, { caps: 0, seed: i });
  }
  for (const x of [-hx * 0.5, 0, hx * 0.5]) baulk(m, [x, yAt(x) - 0.2, zb], [x, yAt(x) - 0.2, zf], 0.15, 0.2, beam, { caps: 0, arris: true, seed: 4 });
  for (const z of def.open!) {
    baulk(m, [-hx, top - 0.14, z], [hx, top - 0.14, z], 0.22, 0.28, beam, { caps: 0, arris: true, seed: 7 });
    baulk(m, [0, top + 0.03, z], [0, yAt(0) - 0.1, z], 0.2, 0.2, beam, { caps: 0, arris: true, seed: 8 });
    for (const s of [-1, 1]) {
      baulk(m, [s * hx, yAt(hx) + 0.02, z], [0, yAt(0) - 0.2, z], 0.18, 0.22, beam, { caps: 0, arris: true, seed: 9 });
      baulk(m, [s * 0.08, top + 0.2, z], [s * hx * 0.5, yAt(hx * 0.5) - 0.22, z], 0.13, 0.16, dark, { caps: 0, seed: 10 });
    }
  }
}

/** Two curtains on a rod, drawn back to the sides of a window: hung in folds, in the frame of the wall it is in. */
export function curtains(m: MeshBuilder, o: Hole, col: Col, seed: number): void {
  const w = o.x1 - o.x0;
  const [y1, y0] = [o.y1 + 0.16, Math.max(0.42, o.y0 - 0.2)];
  wire(m, [o.x0 - 0.2, y1, 0.1], [o.x1 + 0.2, y1, 0.1], 0.014, BRASS, 0.6);
  const n = 6;
  for (const s of [-1, 1]) {
    const edge = s < 0 ? o.x0 - 0.14 : o.x1 + 0.14;
    // (tied back at the sill: wide above, narrow where the tie is)
    const at = (i: number, k: 0 | 1 | 2): V3 => {
      const wide = [0.4, 0.17, 0.25][k]! * w;
      const fold = 0.028 * (i % 2 ? 1 : -1) + 0.008 * hash1(i * 3 + seed);
      return [edge - s * wide * (i / n), [y1, y0 + (y1 - y0) * 0.36, y0][k]!, 0.1 + fold];
    };
    for (let i = 0; i < n; i++) for (const k of [0, 1] as const) {
      const f = i % 2 ? 0.82 : 1.06;
      const [a, b, d, e] = [at(i, (k + 1) as 1 | 2), at(i + 1, (k + 1) as 1 | 2), at(i + 1, k), at(i, k)];
      const [lo, hi] = [shade(col, f * 0.86), shade(col, f)];
      if (s < 0) quad(m, a, b, d, e, lo, lo, hi, hi);
      else quad(m, b, a, e, d, lo, lo, hi, hi);
    }
    slab(m, edge - s * w * 0.085, y0 + (y1 - y0) * 0.36, 0.105, 0.19 * w, 0.045, 0.08, shade(col, 0.7), 'xXyYZ');
  }
}

/** A lamp of a room, in the room's frame. */
export interface Glow {
  x: number;
  y: number;
  z: number;
  r: number;
  k: number;
}

/**
 * Corners hold the dark: whatever stands within a pace of two walls, or under the
 * ceiling, is taken down a little. And where the fixed lamps are a map of floors
 * (the phone: base/pools.ts), a wall gets nothing from them, so there the lamps'
 * light on what stands upright is put in its colours here.
 */
export function settleLight(m: MeshBuilder, c: RoomCtx, glows: readonly Glow[], days: readonly Glow[], def: RoomDef): void {
  const PHONE = smallBase.per < 1000; // (base/gfx.ts sets it by tier before the world is built)
  const inv = m.xf(0, 0, 0);
  const ax = m.xf(1, 0, 0).sub(inv);
  const az = m.xf(0, 0, 1).sub(inv);
  const near = (d: number): number => {
    const t = Math.min(1, Math.max(0, d / 0.9));
    return 0.66 + 0.34 * t * (2 - t);
  };
  for (let i = 0; i < m.pos.length / 3; i++) {
    const k0 = i * 4;
    if (Math.max(m.col[k0]!, m.col[k0 + 1]!, m.col[k0 + 2]!) > 1.25) continue; // a flame
    const px = m.pos[i * 3]! - inv.x;
    const pz = m.pos[i * 3 + 2]! - inv.z;
    const lx = px * ax.x + pz * ax.z;
    const lz = px * az.x + pz * az.z;
    const ly = m.pos[i * 3 + 1]! - inv.y;
    const a = near(c.hx - Math.abs(lx));
    const b = near(Math.min(c.zf - lz, lz - c.zb));
    // (over the walls' heads the light no longer knows it is in a room, light.ts: what a hall's roof loses is taken here)
    const over = !!def.open && ly > c.top + 0.02;
    const e = def.open ? 1 : near(c.top - ly);
    const k = Math.min(a, b) * 0.4 + a * b * 0.6;
    // The gallery shades the stair and stock behind the Brass Bell's open door.
    const stair = def === ROOMS.saloon && ly < 3.6 ?
      Math.min(1, Math.max(0, -lx / 4), Math.max(0, -lz / 4), Math.max(0, (lz - c.zb) / 3.5)) : 0;
    const q = k * (0.7 + 0.3 * e) * (1 - stair * 0.52);
    if (over) {
      for (let j = 0; j < 3; j++) m.col[k0 + j] = m.col[k0 + j]! * q * 0.42 * TINT[j]!;
      continue;
    }
    if (def.cool !== undefined && lz < def.cool) {
      // the back that no lamp reaches: grey and violet, as the front is gold
      const g = (m.col[k0]! * 0.3 + m.col[k0 + 1]! * 0.5 + m.col[k0 + 2]! * 0.2) * q;
      m.col[k0] = g * 0.72;
      m.col[k0 + 1] = g * 0.7;
      m.col[k0 + 2] = Math.min(0.95, g * 1.3);
      continue;
    }
    let warm = 0;
    // (the floor has its light from the map)
    if (PHONE && ly > c.fl + 0.03) {
      for (const g of glows) {
        const dist = Math.hypot(lx - g.x, ly - g.y, lz - g.z);
        const t = Math.max(0, 1 - dist / g.r);
        // (less of it on what hangs by the flame itself: a green shade is dark outside, and was the brightest thing in the room)
        warm += 1.2 * g.k * t * t * Math.min(1, dist / 0.85) ** 2;
      }
      // (and so have a counter and a chair, which stand in the map's own band of light: this starts over them)
      warm = Math.min(1.1, warm) * Math.min(1, Math.max(0, (ly - c.fl - 0.9) / 1.1));
    }
    // The sconces return some amber from the plaster over the piano
    // and across the gallery. Keep it off the tables and the floor.
    if (def === ROOMS.saloon) {
      const end = Math.max(0, 1 - (lz - c.zb) / 5.5);
      const high = Math.min(1, Math.max(0, (ly - c.fl - 0.94) / 1.1));
      warm += high * (0.44 * end + 0.18 * Math.max(0, 1 - Math.abs(ly - 4.1) / 2.1));
    }
    // (kept under 1: brighter than that a colour is a light of its own, lit.ts)
    let cool = 0;
    for (const g of days) {
      const t = Math.max(0, 1 - Math.hypot(lx - g.x, ly - g.y, lz - g.z) / g.r);
      cool += g.k * t * t;
    }
    const lift = (i: number, tint: number, day: number): void => {
      m.col[k0 + i] = Math.min(Math.max(0.92, m.col[k0 + i]! * q), m.col[k0 + i]! * q * (1 + warm * tint) * (1 + Math.min(1, cool) * day));
    };
    lift(0, 1, 0.1);
    lift(1, 0.86, 0.5);
    lift(2, 0.7, 1.15);
    if (def === ROOMS.saloon) {
      const side = Math.max(0, 1 - (c.hx - Math.abs(lx)) / 3.6);
      const end = Math.max(0, 1 - Math.min(c.zf - lz, lz - c.zb) / 3.6);
      const shade = Math.min(1, 0.35 * (side + end) + 0.43 * side * end) / (1 + warm);
      m.col[k0] = m.col[k0]! * (1 - 0.91 * shade);
      m.col[k0 + 1] = m.col[k0 + 1]! * (1 - 0.88 * shade);
      m.col[k0 + 2] = m.col[k0 + 2]! * (1 - 0.59 * shade) + 0.009 * shade;
    }
  }
}

/** A square post from the floor to `top`, chamfered, with a base and a cap. */
export function pillar(m: MeshBuilder, x: number, z: number, y0: number, y1: number, col: Col, w = 0.19): void {
  baulk(m, [x, y0, z], [x, y1, z], w, w, col, { caps: 0, arris: true, seed: Math.round(x * 7 + z * 3) });
  slab(m, x, y0 + 0.14, z, w + 0.08, 0.28, w + 0.08, shade(col, 0.86), 'xXYzZ');
}

/** A knee from a post to the beam it carries, along (dx, dz). */
function knee(m: MeshBuilder, x: number, z: number, y: number, dx: number, dz: number, col: Col, r = 0.62): void {
  baulk(m, [x + dx * 0.06, y - r, z + dz * 0.06], [x + dx * r, y - 0.03, z + dz * r], 0.1, 0.12, col, { caps: 0, up: [dx, 1, dz], seed: 3 });
}

// ------------------------------------------------------------------ the rooms

/**
 * Where the cell's barred windows are, along the back wall. The sun comes in from behind on that
 * side, low: each throws its pane some three metres to the right and five to seven forward, past the
 * bars and onto the open floor.
 */
const SHERIFF_BARRED = [-3.5, -2.4, -1.3];

export const ROOMS: Record<RoomKind, RoomDef> = {
  saloon: {
    wall: 0x606e62, dado: 0x4b2428, trim: 0x633922, floor: 0x73513d, ceiling: 0x493132, beams: 0x5b3828, rail: 1.05, boards: 'batten', sides: 'upper', open: [-1.76, -6, -10.24],
    // three windows over the gallery at the back, a shut door either side of them, and one below
    back: [{ x: -2.6, y: 5.3, w: 1.0, h: 1.3 }, { x: 0, y: 5.3, w: 1.0, h: 1.3 }, { x: 2.6, y: 5.3, w: 1.0, h: 1.3 }],
    shut: [{ x: 1.4, y: 0.34 }, { x: -4.05, y: 3.75 }, { x: 5.85, y: 3.75 }],
    flue: [-5.3, -12.15],
    fill: [0.79, 0.61], build: saloon,
  },
  sheriff: {
    wall: 0xd4c0a6, dado: 0x7e5238, trim: 0x6a4028, floor: 0x966e54, ceiling: 0xa48c78, beams: 0x5e3826, rail: 0.95, boards: 'clap', sides: 'all', cool: -5.78,
    back: SHERIFF_BARRED.map((x) => ({ x, y: 2.25, w: 0.8, h: 0.95 })),
    flue: [1.77, -4.8],
    fill: [0.92, 0.78], build: sheriff,
  },
  guns: { wall: 0x9c7a56, dado: 0x6c4c36, trim: 0x54402e, floor: 0x5e4632, ceiling: 0x6a4e38, rail: 0.9, boards: 'clap', sides: 'all', fill: [0.6, 0.42], build: guns },
  store: { wall: 0xc0ac84, dado: 0x8a5038, trim: 0x8a4028, floor: 0x705236, ceiling: 0x76593e, rail: 0.9, boards: 'clap', sides: 'all', fill: [0.6, 0.42], build: store },
  hotel: { ...HOTEL, build: hotel },
  bank: { ...BANK, build: bank },
  assay: { ...ASSAY, build: assay },
  telegraph: { wall: 0xb4a272, dado: 0x745a3e, trim: 0x5e4230, floor: 0x6e5238, ceiling: 0x76593e, rail: 1.0, boards: 'clap', sides: 'all', fill: [0.6, 0.42], build: telegraph },
};

/**
 * The Brass Bell. A hall two storeys high with a gallery round it: the bar down
 * one side under the gallery, tables where the sun comes in, the shot piano at
 * the back, a stair up the other wall to the rooms, and on round the gallery to
 * the balcony over the street.
 */
function saloon(c: RoomCtx): void {
  const { m, shadow, fl, hx, zb, zf, top } = c;
  const house = saloonKit(c);
  const { fit } = house;
  const G = 3.75; // the gallery's floor: the balcony's too
  // Its edge over the bar. The bar stands well in from the wall, with the store room behind it: a
  // phone held upright sees seventeen degrees either side, and against the wall the bar, its bell
  // and its lamps were all out of the first picture.
  const X = 2.4;
  const PX = X + 1.95; // the boards the bar's shelves are on
  const PZ = -2.55; // and where they turn to the wall, at the door's end
  const ZB = -10.24; // and along the back
  const ZF = -1.76; // and along the front
  const XL = -5.6; // the landing at the head of the stair
  const ZL = -8.2;
  const wood = 0x603725;
  const dark = shade(wood, 0.78);
  const turnings = 0x38221e; // the balusters: near black against the green
  const boardsUp = 0x694330;

  // ---- the gallery: joists, boards over and under, a deep beam at its edge
  const deck = (x0: number, x1: number, z0: number, z1: number, along: 'x' | 'z'): void => {
    shadow?.box((x0 + x1) / 2, G - 0.1, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0);
    const L = along === 'x' ? x1 - x0 : z1 - z0;
    const W = along === 'x' ? z1 - z0 : x1 - x0;
    const n = Math.max(2, Math.round(W / 0.26));
    m.grainPush(1, along === 'x' ? 1 : 0, 0, along === 'x' ? 0 : 1);
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const q = (i + 1) / n;
      const k = 0.9 + 0.16 * hash1(i * 7 + Math.round(x0 * 3 + z0));
      const [ax, bx, az, bz] = along === 'x' ? [x0, x1, z0 + (z1 - z0) * p, z0 + (z1 - z0) * q] : [x0 + (x1 - x0) * p, x0 + (x1 - x0) * q, z0, z1];
      quad(m, [ax, G, bz], [bx, G, bz], [bx, G, az], [ax, G, az], shade(boardsUp, k));
      quad(m, [ax, G - 0.05, az], [bx, G - 0.05, az], [bx, G - 0.05, bz], [ax, G - 0.05, bz], shade(0x845a3e, k));
    }
    m.grainPop();
    const j = Math.max(2, Math.round(L / 1.1));
    for (let i = 0; i <= j; i++) {
      const t = i / j;
      if (along === 'x') baulk(m, [x0 + L * t, G - 0.13, z0], [x0 + L * t, G - 0.13, z1], 0.09, 0.15, dark, { caps: 0, seed: i });
      else baulk(m, [x0, G - 0.13, z0 + L * t], [x1, G - 0.13, z0 + L * t], 0.09, 0.15, dark, { caps: 0, seed: i });
    }
    c.solid((x0 + x1) / 2, G - 0.1, (z0 + z1) / 2, (x1 - x0) / 2, 0.1, (z1 - z0) / 2);
  };
  deck(-hx, hx, zb, ZB, 'x');
  deck(-hx, hx, ZF, zf, 'x');
  deck(X, hx, ZB, ZF, 'z');
  deck(-hx, XL, ZB, ZL, 'z');
  const edge = (a: V3, b: V3): void => baulk(m, a, b, 0.16, 0.3, wood, { caps: 0, arris: true, seed: 6 });
  edge([-hx, G - 0.15, ZB], [hx, G - 0.15, ZB]);
  edge([-hx, G - 0.15, ZF], [hx, G - 0.15, ZF]);
  edge([X, G - 0.15, ZB], [X, G - 0.15, ZF]);
  edge([XL, G - 0.15, ZB], [XL, G - 0.15, ZL]);
  // the balustrade round the drop
  const rails: [V3, V3][] = [
    [[XL, G, ZB], [-1.0, G, ZB]],
    [[-1.0, G, ZB], [X, G, ZB]],
    [[X, G, ZB], [X, G, -6]],
    [[X, G, -6], [X, G, ZF]],
    [[-2.2, G, ZF], [X, G, ZF]],
    [[-hx + 0.05, G, ZF], [-2.2, G, ZF]],
    [[XL, G, ZL], [XL, G, ZB]],
  ];
  for (const [a, b] of rails) {
    balustrade(m, a, b, wood, turnings);
    const cx = (a[0] + b[0]) / 2;
    const cz = (a[2] + b[2]) / 2;
    if (shadow) {
      const w = Math.max(0.1, Math.abs(b[0] - a[0]));
      const depth = Math.max(0.1, Math.abs(b[2] - a[2]));
      shadow.box(cx, G + 0.95, cz, w, 0.1, depth);
      if (cx === X || cz === ZF) {
        // The lower rail cuts the same shaft just above the boards.
        shadow.box(cx, G + 0.09, cz, w, 0.08, depth);
      }
    }
    c.solid(cx, G + 0.5, cz, Math.max(0.06, Math.abs(b[0] - a[0]) / 2), 0.5, Math.max(0.06, Math.abs(b[2] - a[2]) / 2));
  }
  // posts from the floor to the roof, a knee each way under the gallery and under the ceiling
  for (const [x, z, dirs] of [
    [X, ZB, [[-1, 0], [0, 1]]],
    [X, -6, [[0, 1], [0, -1]]],
    [X, ZF, [[0, -1], [-1, 0]]],
    [-1.0, ZB, [[1, 0], [-1, 0]]],
    [XL, ZB, [[1, 0]]],
    [-2.2, ZF, [[-1, 0], [1, 0]]],
  ] as const) {
    pillar(m, x, z, fl, top, wood);
    shadow?.box(x, (fl + top) / 2, z, 0.19, top - fl, 0.19);
    for (const [dx, dz] of dirs) {
      knee(m, x, z, G - 0.3, dx, dz, dark);
      knee(m, x, z, top - 0.2, dx, dz, dark, 0.8);
    }
    c.solid(x, (fl + G) / 2, z, 0.11, (G - fl) / 2, 0.11);
  }
  newel(m, XL, ZL, G, wood);

  // ---- the stair up the left wall, going back
  {
    const N = 17;
    const rise = (G - fl) / N;
    const run = 0.27;
    const z0 = ZL + N * run; // its foot
    const xa = -hx;
    const xb = XL;
    if (shadow) {
      quad(shadow, [xa, fl, z0], [xa, G, ZL], [xb, G, ZL], [xb, fl, z0], wood);
      face3(shadow, [xb, fl, z0], [xb, fl, ZL], [xb, G, ZL], wood);
    }
    for (let i = 0; i < N; i++) {
      const y = fl + (i + 1) * rise;
      const za = z0 - i * run;
      m.grainPush(1, 1, 0, 0);
      const k = 0.86 + 0.24 * hash1(i * 5 + 2);
      slab(m, (xa + xb) / 2, y - 0.018, za - run / 2 + 0.02, xb - xa, 0.036, run + 0.04, shade(boardsUp, k), 'XyYZ');
      pane(m, xa, xb, y - rise, y - 0.03, za - 0.01, shade(wood, 0.6), shade(wood, 0.76));
      m.grainPop();
      c.solid((xa + xb) / 2, y - rise * 1.2, za - run / 2, (xb - xa) / 2, rise * 1.2, run / 2 + 0.01);
    }
    const foot: V3 = [xb, fl + 0.02, z0];
    const head: V3 = [xb, G, ZL];
    baulk(m, [xb, foot[1] - 0.02, foot[2] + 0.05], [xb, head[1] - 0.2, head[2]], 0.07, 0.34, wood, { caps: 1, seed: 2 });
    // boarded in under it
    face3(m, [xb, fl, z0 - 0.4], [xb, fl, ZL], [xb, G - 0.35, ZL], 0x7a482e);
    newel(m, xb, z0 + 0.06, fl, wood);
    balustrade(m, [xb, fl + 0.08, z0 + 0.06], [xb, G + 0.04, ZL], wood, turnings);
    // (the rail, and the boards under the stair)
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      c.solid(xb, fl + (G - fl) * t + 0.15, z0 + (ZL - z0) * t, 0.05, 0.95, (N * run) / 8);
    }
  }

  // ---- the bar, under the gallery on the right
  const BX = X - 0.22; // its face
  const BL = 7.2;
  const BZ = -6.5;
  put(m, BX, fl, BZ, -Math.PI / 2, () => {
    if (!house.counter()) bar(m, BL, 0x542d20);
  });
  c.solid(BX + 0.3, fl + 0.55, BZ, 0.36, 0.55, BL / 2 + 0.05);
  // (its top runs 0.65 back from its face; whoever wipes it stands between that and the shelves, left of the till)
  c.spot('saloon-bar', 'wipe', BX + 0.65 + REACH.edge, BZ - 0.55, -Math.PI / 2, 1.09, 0.3);
  // the boards behind it, from the floor to the gallery, and a door in them that says it is private
  {
    const def = ROOMS.saloon;
    const under = G - 0.06;
    const L = PZ - zb;
    shadow?.box(PX + 0.06, (fl + G) / 2, (PZ + zb) / 2, 0.12, G - fl, L);
    shadow?.box((PX + hx) / 2, (fl + G) / 2, PZ - 0.06, hx - PX, G - fl, 0.12);
    put(m, PX, 0, (PZ + zb) / 2, -Math.PI / 2, () => lining(m, def, { w: L, fl, top: under, holes: [], doors: [], seed: 71 }));
    put(m, (PX + hx) / 2, 0, PZ, 0, () => {
      lining(m, def, { w: hx - PX, fl, top: under, holes: [], doors: [doorHole('single', 0.1, fl, false)], seed: 72 });
      doorIn(m, { kind: 'single', x: 0.1, y: fl, trim: def.trim, col: shade(def.trim, 0.55), glow: null, finish: 'sawn', over: false }, (_, fn) => fn());
    });
    slab(m, PX + 0.01, (fl + under) / 2, PZ + 0.01, 0.12, under - fl, 0.12, wood, 'xXzZ', 0.1);
    c.solid(PX + 0.06, (fl + G) / 2, (PZ + zb) / 2, 0.06, (G - fl) / 2, L / 2);
    c.solid((PX + hx) / 2, (fl + G) / 2, PZ - 0.06, (hx - PX) / 2, (G - fl) / 2, 0.06);
  }
  put(m, PX, fl, BZ, -Math.PI / 2, () => {
    if (!house.cabinet()) backBar(m, 6.6, 0x7e4630);
  });
  c.solid(PX - 0.22, fl + 1.3, BZ, 0.24, 1.3, 3.35);
  const tp = fl + 1.09; // the bar's top
  oilLamp(m, BX + 0.3, tp, BZ - 3.0, 1.15);
  for (const [dx, dz, full] of [[0.12, 1.9, true], [0.14, 0.4, true], [0.2, 0.55, false], [0.12, -1.1, true], [0.5, -2.2, false], [0.42, -2.3, false], [0.5, -2.42, false]] as const) tumbler(m, BX + dx, tp, BZ + dz, full);
  if (!fit('whisky', BX + 0.26, tp, BZ + 0.2, -1.6)) bottle(m, BX + 0.26, tp, BZ + 0.2, 3, 1.05);
  if (!fit('whisky', BX + 0.34, tp, BZ - 1.3, -0.9)) bottle(m, BX + 0.34, tp, BZ - 1.3, 5, 1.05);
  // a cloth left on the bar, and the till under the bell
  m.push().translate(BX + 0.25, tp + 0.006, BZ + 1.63).rotate(0, 0.5, 0);
  slab(m, 0, 0, 0, 0.3, 0.012, 0.2, 0xbab09a, 'xXYzZ');
  slab(m, 0, 0.007, 0.05, 0.3, 0.002, 0.02, 0x8a3028, 'Y');
  m.pop();
  put(m, BX + 0.34, tp, -5.35, -Math.PI / 2, () => {
    if (fit('brass_till')) return;
    slab(m, 0, 0.13, 0, 0.42, 0.26, 0.36, BRASS, 'xXyYzZ', 0.7);
    slab(m, 0, 0.33, -0.05, 0.36, 0.16, 0.2, shade(BRASS, 1.1), 'xXyYzZ', 0.75);
    pane(m, -0.12, 0.12, 0.29, 0.37, 0.051, 0xd8ccac);
    for (let i = 0; i < 5; i++) slab(m, -0.14 + i * 0.07, 0.18, 0.19, 0.03, 0.03, 0.03, 0xd8ccac, 'xXyYZ', 0.5);
  });
  for (const dz of [2.2, 0.9, -0.5, -1.9]) {
    if (!fit('red_stool', BX - 0.62, fl, BZ + dz, dz)) put(m, BX - 0.62, fl, BZ + dz, dz, () => stool(m, 0.74, 0x6a3c28));
    c.post(BX - 0.62, BZ + dz, 0.17, 0.74);
  }
  if (!fit('spittoon', BX - 0.38, fl, BZ + 3.1)) put(m, BX - 0.38, fl, BZ + 3.1, 0, () => spittoon(m));
  // the bell, on a long brass bracket off the post over the till, where whoever comes in sees it first
  put(m, X - 0.1, 0, -6, 0, () => {
    const y = fl + 2.86;
    const bronze = 0x7c4d23;
    slab(m, 0.0, y - 0.16, 0, 0.03, 0.5, 0.09, bronze, 'xXyYzZ', 0.8);
    slab(m, -0.36, y + 0.02, 0, 0.72, 0.05, 0.045, bronze, 'xXyYzZ', 0.8);
    for (let i = 0; i < 5; i++) {
      // the brace under the arm, a quarter round
      const p = (k: number): V3 => [-0.4 * Math.sin((k / 5) * (Math.PI / 2)), y - 0.36 * Math.cos((k / 5) * (Math.PI / 2)), 0];
      wire(m, p(i), p(i + 1), 0.016, bronze, 0.8);
    }
    put(m, -0.62, y, 0, 0, () => brassBell(m, 0.2, true));
  });
  const wick = 1 / 3;
  for (const dz of [1.6, -1.8]) {
    shadeLamp(m, BX + 0.35, fl + 2.45, BZ + dz, G - 0.05);
    c.light(BX + 0.35, fl + 2.38, BZ + dz, 5.5, 0.95, wick);
  }

  // ---- the piano against the back wall, its stool, a picture either side
  put(m, -3.0, fl, zb, 0, () => {
    if (!house.upright()) piano(m);
  });
  c.solid(-3.0, fl + 0.68, zb + 0.3, 0.8, 0.68, 0.32);
  if (!fit('red_stool', -2.9, fl, zb + 1.05, 0, 1, 0.5 / 0.74)) put(m, -2.9, fl, zb + 1.05, 0, () => stool(m, 0.5));
  c.post(-2.9, zb + 1.05, 0.16, 0.5);
  m.push().translate(0, 0, zb + 0.02);
  picture(m, -0.5, fl + 2.0, 0.9, 0.62, 8);
  mark(c, 'saloon:find', -0.5, 1.6, 0.2);
  sconce(m, -4.2, fl + 2.0);
  sconce(m, -1.7, fl + 2.0);
  sconce(m, 1.3, G + 1.6);
  sconce(m, -1.3, G + 1.6);
  m.pop();
  // Back wall sconces above the piano. The gallery's bounce has no wick.
  for (const x of [-4.2, -1.7]) c.light(x, fl + 2.122, zb + 0.18, 5.2, 0.32, wick);
  c.light(0, G + 1.7, zb + 1.1, 7, 0.64, 0);

  // ---- the stove in the corner by the piano, its pipe going up through both storeys and the roof
  put(m, c.flue[0], fl, c.flue[1], 0.5, () => stove(m, top + roofRise(14) * (1 - Math.abs(c.flue[0]) / hx) - fl));
  c.post(c.flue[0], c.flue[1], 0.33, 1.1);
  c.post(c.flue[0], c.flue[1], 0.09, 3, fl + 1);

  // ---- tables: each says who has just left it
  const seat = (x: number, z: number, yaw: number): void => {
    if (!fit('spindle_chair', x, fl, z, yaw)) put(m, x, fl, z, yaw, () => chair(m));
    c.post(x, z, 0.19, 0.95);
  };
  const table = (x: number, z: number, seats: number[], fn: () => void, green = false): void => {
    put(m, x, fl, z, 0, () => {
      if (!house.table(green)) roundTable(m, 0.55);
      fn();
    });
    c.post(x, z, 0.5, 0.78);
    for (const a of seats) {
      const r = 0.8 + 0.16 * hash1(Math.round(a * 100 + x * 10));
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      seat(px, pz, a + Math.PI + (hash1(Math.round(a * 37 + z * 9)) - 0.5) * 0.7);
    }
  };
  // (the first of them where the eye falls, left of the way in; the way itself is 1.6 m between its chairs and the stools)
  const dealer = 3.6; // across the table from the door, so his face is what one sees
  const [tx, tz] = [-1.3, -5.1];
  {
    const px = tx + Math.sin(dealer) * REACH.table;
    const pz = tz + Math.cos(dealer) * REACH.table;
    seat(px, pz, dealer + Math.PI);
    c.spot('saloon-cards', 'cards', px, pz, dealer + Math.PI, 0.768, 0.3);
  }
  // A small flame below the dealer's chin. A broad pool at head height
  // flattens both sides of his hat, especially on the phone's light map.
  c.light(tx + 0.05, fl + 0.983, tz - 0.02, 2.2, 0.12, wick);
  table(tx, tz, [0.4, 2.0, 5.1], () => {
    oilLamp(m, 0.05, 0.768, -0.02);
    cards(m, -0.05, 0.771, 0.22, 4);
    tumbler(m, 0.3, 0.768, -0.2);
    tumbler(m, -0.3, 0.768, 0.26, false);
    if (!fit('whisky', 0.36, 0.771, 0.14, 0.4)) bottle(m, 0.36, 0.768, 0.14, 11);
  }, true);
  // Reflected light reaches the chair backs under the stair.
  c.light(-4.58, fl + 1.52, -6.4, 4.7, 0.31, 0);
  table(-3.7, -6.4, [0.9, 3.0, 4.7], () => {
    if (!fit('enamel_cup', 0.2, 0.768, 0.1, -0.3)) mug(m, 0.2, 0.768, 0.1);
    fit('coffee_pot', 0.19, 0.768, -0.19, -0.26);
    papers(m, -0.1, 0.768, 0.05, 2, 5, 0.3, 0.42);
    tumbler(m, -0.3, 0.768, -0.2);
  });
  c.light(-1.37, fl + 0.983, -8.57, 2.2, 0.12, wick);
  table(-1.35, -8.6, [0.2, 2.2, 4.2], () => {
    oilLamp(m, -0.02, 0.768, 0.03);
    if (!fit('whisky', 0.2, 0.768, 0.12, -0.2)) bottle(m, 0.2, 0.768, 0.12, 21);
    tumbler(m, 0.28, 0.768, -0.1);
    tumbler(m, -0.24, 0.768, 0.2);
    if (fit('bean_plate', -0.23, 0.768, -0.21, 1.04)) {
      fit('cut_loaf', 0.064, 0.768, -0.215, 2.12);
      return;
    }
    m.push().translate(-0.22, 0.768, -0.2);
    turned(m, [[0.09, 0], [0.13, 0.016]], 12, 0x8a8c88, 0.5, false, 3);
    turned(m, [[0.08, 0.014], [0.05, 0.034]], 9, 0x5a2414);
    m.pop();
  });
  table(5.3, -1.3, [1.4, 4.6], () => {
    if (!fit('enamel_cup', 0.1, 0.768, 0.1, 0.5)) mug(m, 0.1, 0.768, 0.1);
    fit('apples_cheese', 0.22, 0.768, -0.19, 0.2);
    books(m, -0.15, 0.768, 0, 2, 9);
  });
  // the wheel, from the middle truss
  wheelLamp(m, -0.6, G + 0.5, -6, top - 0.28, 1.05);
  c.light(-0.6, G + 0.5, -6, 6.5, 0.24, 0);
  // barrels and a crate under the stair's head, where the stock is waiting to be carried in
  barrel(m, -6.3, -9.0, fl, WOOD.raw);
  barrel(m, -6.25, -9.75, fl, WOOD.raw);
  c.post(-6.3, -9.0, 0.36, 0.95);
  c.post(-6.25, -9.75, 0.36, 0.95);
  crate(m, -5.4, -9.6, fl, 0.6, 0.3);
  c.solid(-5.4, fl + 0.3, -9.6, 0.36, 0.3, 0.36);
  c.spot('saloon-stock', 'crate', -5.4 + 0.86, -9.5, -Math.PI / 2, 0, 0.4);
  // (the floor by the front windows, out of the way through)
  c.spot('saloon-floor', 'sweep', -3.3, -2.9, 2.4, 0, 0.8);
  put(m, 0, 0, zf - 0.02, Math.PI, () => pegs(m, 4.0, fl + 1.72, 4, 2));
}

/** One triangle, both ways round: a boarded side seen from the room and from behind. */
function face3(m: MeshBuilder, a: V3, b: V3, c: V3, col: Col): void {
  m.grainPush(1, 0, 1, 0);
  const k = shade(col, 0.8);
  m.tri(m.vert(...a, k), m.vert(...b, k), m.vert(...c, col));
  m.tri(m.vert(...a, k), m.vert(...c, col), m.vert(...b, k));
  m.grainPop();
}

/** Ada Larkin's office: her desk under the green lamp, the stove Amos keeps his coffee on, and one cell across the back with a barred window in it. */
function sheriff(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top } = c;
  const def = ROOMS.sheriff;
  const CZ = zb + 3.1; // the front of the cell
  // The right wall is boarded off well in from the building's own, with a locked closet behind it:
  // at nine metres wide, the desk, the safe and the rifles were none of them in one picture.
  const RX = 2.35;
  {
    const L = zf - zb;
    const zc = (zf + zb) / 2;
    put(m, RX, 0, zc, -Math.PI / 2, () => lining(m, def, { w: L, fl, top, holes: [], doors: [], seed: 81 }));
    c.solid(RX + 0.06, (fl + top) / 2, zc, 0.06, (top - fl) / 2, L / 2);
    // its other side, for whoever looks in at the closet's window: raw boards, two shelves, boxes of paper
    put(m, RX + 0.12, fl, zc, Math.PI / 2, () => {
      wall(m, { w: L, y0: 0, y1: top - fl, col: shade(def.wall, 0.5), style: 'batten', holes: [], seed: 82, inside: true });
      for (const y of [0.95, 1.6]) {
        slab(m, 2.2, y, 0.17, 3.0, 0.04, 0.34, WOOD.dark, 'xXyYZ');
        goods(m, 0.8, 3.6, y + 0.02, 0.17, y > 1 ? 'boxes' : 'books', 83 + y, 0.4);
      }
    });
  }
  // ---- the cell: bars from wall to wall, a door in them that stays shut
  const H = top - fl;
  const [d0, d1] = [0.5, 1.47];
  put(m, 0, fl, CZ, 0, () => {
    bars(m, -hx + 0.03, d0, H);
    bars(m, d1, RX - 0.03, H);
    m.push().translate(0, 2.16, 0);
    bars(m, d0, d1, H - 2.16, [H * 0.8 - 2.16]);
    m.pop();
    // its frame and its straps are heavier than the bars', and it is hung on their near side
    const iron: Col = 0x5c5966;
    slab(m, (d0 + d1) / 2, 2.14, 0, d1 - d0, 0.08, 0.07, iron, 'xXyYzZ', 0.45);
    m.push().translate(0, 0, 0.03);
    bars(m, d0 + 0.05, d1 - 0.05, 2.08, [0.06, 1.0, 1.26, 2.04]);
    slab(m, d0 + 0.19, 1.13, 0.012, 0.24, 0.26, 0.05, shade(iron, 0.9), 'xXyYzZ', 0.5);
    slab(m, d0 + 0.19, 1.12, 0.04, 0.03, 0.06, 0.012, 0x0c0a0c, 'Z');
    for (const y of [0.35, 1.75]) slab(m, d1 - 0.02, y, 0.01, 0.12, 0.09, 0.06, shade(iron, 1.15), 'xXyYzZ', 0.5);
    m.pop();
  });
  c.solid((RX - hx) / 2, (fl + top) / 2, CZ, (RX + hx) / 2, H / 2, 0.06);
  // (its side walls in boards of their own, cut at the bars: they are in the back's cool light, the room's are not)
  const yr = fl + 0.95;
  for (const s of [-1, 1]) {
    const n = 8;
    m.grainPush(1, 0, 0, 1);
    for (let i = 0; i < n; i++) {
      const y0 = yr + 0.04 + ((top - yr - 0.04) * i) / n;
      const y1 = yr + 0.04 + ((top - yr - 0.04) * (i + 1)) / n - 0.012;
      const k = 0.94 + 0.1 * hash1(i * 7 + s);
      const x = s > 0 ? RX - 0.06 : 0.06 - hx;
      if (s < 0) quad(m, [x, y0, CZ - 0.02], [x, y0, zb], [x, y1, zb], [x, y1, CZ - 0.02], shade(0xd4c0a6, k));
      else quad(m, [x, y0, zb], [x, y0, CZ - 0.02], [x, y1, CZ - 0.02], [x, y1, zb], shade(0xd4c0a6, k));
    }
    slab(m, s > 0 ? RX - 0.05 : 0.05 - hx, yr, (CZ - 0.02 + zb) / 2, 0.075, 0.09, CZ - 0.02 - zb, 0x6a4028, 'xXyY', 0.1);
    m.grainPop();
  }
  put(m, -(hx - 1.05), fl, zb + 0.42, 0, () => cot(m, () => bedding(m, 1.8, 0.68, 71, 0x5a5854)));
  c.solid(-(hx - 1.05), fl + 0.28, zb + 0.42, 0.95, 0.28, 0.36);
  // the bars in the window, close to the glass
  for (const x of SHERIFF_BARRED) for (const u of [-0.3, -0.15, 0, 0.15, 0.3]) m.rod([x + u, 1.77, zb - 0.05], [x + u, 2.73, zb - 0.05], 0.015, 0.015, 6, 0x4c4a56, 0.45);
  put(m, 0.35, fl, zb + 0.35, 0, () => turned(m, [[0.12, 0], [0.15, 0.26], [0.155, 0.28]], 9, 0x7a7a74, 0.4, false, 2));
  // somebody has been counting days
  m.push().translate(-0.45, 1.75, zb + 0.045);
  for (let g = 0; g < 4; g++) {
    for (let i = 0; i < 4; i++) pane(m, g * 0.24 + i * 0.04, g * 0.24 + i * 0.04 + 0.009, -0.07, 0.06 + 0.02 * hash1(g * 9 + i), 0, 0x2a2018);
    if (g < 3) quad(m, [g * 0.24 - 0.02, -0.05, 0.001], [g * 0.24 - 0.012, -0.06, 0.001], [g * 0.24 + 0.15, 0.05, 0.001], [g * 0.24 + 0.142, 0.06, 0.001], 0x2a2018);
  }
  m.pop();

  // ---- the desk, its panelled face to the door: the star, the ledger, the pen, and room at the near edge for forty dollars
  const DX = -0.85;
  const DZ = -3.75;
  put(m, DX, fl, DZ, 0, () => {
    desk(m, 1.6, 0x8a4e30);
    star(m, -0.36, 0.79, 0.16, 0.1);
    ledger(m, 0.08, 0.79, -0.06, 0.05);
    // the pen in its well
    turned2(m, 0.52, 0.788, -0.02, [[0.05, 0], [0.052, 0.03], [0.034, 0.055], [0.026, 0.075], [0.032, 0.082]], 0x2c3444);
    wire(m, [0.52, 0.85, -0.02], [0.565, 0.95, -0.05], 0.004, 0xd8ccac);
    for (const s of [-1, 1]) quad(m, [0.55, 0.92, -0.04], [0.59 + s * 0.022, 0.97, -0.06], [0.625, 1.09, -0.085], [0.57, 0.99, -0.055], s > 0 ? 0xe0d4b4 : 0xc8bc9c);
  });
  c.solid(DX, fl + 0.4, DZ, 0.8, 0.4, 0.42);
  put(m, DX + 0.05, fl, DZ - 0.82, 0.12, () => chair(m));
  c.post(DX + 0.05, DZ - 0.82, 0.2, 0.95);
  c.spot('sheriff-desk', 'paper', DX + 1.25, DZ - 0.85, -0.25, 0, 0.5);
  c.spot('sheriff-floor', 'sweep', DX - 1.75, DZ + 1.35, 0.5, 0, 0.65);
  put(m, DX - 0.85, fl, DZ + 0.95, 2.6, () => chair(m));
  c.post(DX - 0.85, DZ + 0.95, 0.2, 0.95);
  // the lamp, hung low over the ledger: the one bright thing in the room
  shadeLamp(m, DX + 0.05, fl + 1.98, DZ, top);
  c.light(DX + 0.05, fl + 1.72, DZ + 0.02, 5, 1.6);

  // ---- the stove and the coffee
  const [sx, sz] = c.flue;
  put(m, sx, fl, sz, 0, () => {
    stove(m, top - fl);
    if (!piece(c, 'coffee_pot', 0.03, 0.995, 0.06, 0.3)) coffeePot(m, 0.03, 0.995, 0.06);
  });
  c.post(sx, sz, 0.33, 1.1);
  mark(c, 'sheriff:find', sx, 1.1, sz);
  put(m, -hx + 0.45, fl, -0.95, 1.9, () => chair(m));
  c.post(-hx + 0.45, -0.95, 0.2, 0.95);
  // split wood in a box, across the room where there is space for it
  put(m, -hx + 0.32, fl, CZ + 0.55, Math.PI / 2, () => {
    slab(m, 0, 0.2, 0, 0.8, 0.4, 0.5, WOOD.dark, 'xXzZ');
    for (let i = 0; i < 9; i++) m.rod([-0.34, 0.36 + 0.06 * (i % 3), -0.18 + (i % 5) * 0.09], [0.34, 0.38 + 0.05 * (i % 2), -0.2 + ((i * 3) % 5) * 0.1], 0.05, 0.045, 5, shade(0x8a6844, 0.7 + 0.4 * hash1(i)));
  });
  c.solid(-hx + 0.32, fl + 0.25, CZ + 0.55, 0.27, 0.25, 0.42);

  // ---- right of the door: the safe, then the rifles over a cupboard; left: the mesa, and who is wanted on it
  put(m, RX - 0.38, fl, -1.95, -Math.PI / 2, () => safe(m, 0.8, 1.05));
  c.solid(RX - 0.38, fl + 0.58, -1.95, 0.35, 0.58, 0.42);
  put(m, RX, fl, -3.1, -Math.PI / 2, () => {
    const col = 0x8a4e30;
    slab(m, 0, 0.36, 0.19, 1.2, 0.72, 0.38, col, 'xXZ', 0.15);
    slab(m, 0, 0.735, 0.2, 1.26, 0.04, 0.43, shade(col, 1.2), 'xXyYZ', 0.3);
    for (const s of [-1, 1]) {
      slab(m, s * 0.29, 0.37, 0.39, 0.5, 0.56, 0.02, shade(col, 1.08), 'xXyYZ', 0.2);
      slab(m, s * 0.06, 0.4, 0.405, 0.03, 0.05, 0.02, BRASS, 'xXyYZ', 0.7);
    }
    put(m, 0, 0.755, 0.02, 0, () => gunRack(m, 6, col, 4));
  });
  c.solid(RX - 0.2, fl + 1.05, -3.1, 0.22, 1.05, 0.63);
  put(m, -hx, fl, 0, Math.PI / 2, () => {
    // (this wall's x runs back from the street)
    wallMap(m, 1.85, 1.72, 1.9, 1.25);
    for (let i = 0; i < 6; i++) {
      const x = 4.86 + (i % 2) * 0.43;
      const y = 2.36 - Math.floor(i / 2) * 0.55;
      m.push().translate(x, y, 0.04).rotate(0, 0, (hash1(i * 7) - 0.5) * 0.05);
      slab(m, 0, 0, 0, 0.36, 0.5, 0.006, shade(0xe0d2ae, 0.92 + 0.1 * hash1(i * 3)), 'xXyYZ');
      slab(m, 0, 0.2, 0.004, 0.27, 0.045, 0.002, 0x3a2a24, 'Z');
      // a hat, a face in its shade, a pair of shoulders: nobody anybody could swear to
      const ink = 0x3a2e30;
      slab(m, 0, 0.055, 0.005, 0.2, 0.018, 0.002, ink, 'Z');
      quad(m, [-0.06, 0.06, 0.0065], [0.06, 0.06, 0.0065], [0.045, 0.135, 0.0065], [-0.045, 0.135, 0.0065], ink);
      slab(m, 0, 0.012, 0.005, 0.085, 0.075, 0.002, shade(ink, 1.25), 'Z');
      quad(m, [-0.12, -0.12, 0.0065], [0.12, -0.12, 0.0065], [0.055, -0.025, 0.0065], [-0.055, -0.025, 0.0065], ink);
      slab(m, 0, -0.185, 0.004, 0.22, 0.03, 0.002, 0x9a3a28, 'Z');
      for (const px of [-0.15, 0.15]) slab(m, px, 0.225, 0.008, 0.016, 0.016, 0.012, BRASS, 'xXyYZ', 0.7);
      m.pop();
    }
  });
  put(m, 0, 0, zf - 0.02, Math.PI, () => pegs(m, -1.15, fl + 1.72, 3, 5));
  // the keys, on the wall by the cell
  put(m, RX, fl, 0, -Math.PI / 2, () => {
    slab(m, CZ + 0.3, 1.62, 0.02, 0.2, 0.2, 0.03, 0x6a4028, 'xXyYZ');
    keyRing(m, CZ + 0.3, 1.6);
  });
}

function turned2(m: MeshBuilder, x: number, y: number, z: number, rings: [number, number][], col: Col): void {
  m.push().translate(x, y, z);
  turned(m, rings, 7, col, 0.4);
  m.pop();
}

/** Gideon Fitch's: a counter with the good revolvers under its light, rifles on the wall, and his bench behind. */
function guns(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top } = c;
  const CZ = -4.0;
  const L = 5.6;
  const cx = -hx + L / 2 + 0.05;
  const clear = 1.85; // the end of the counter kept clear for the cloth
  put(m, cx, fl, CZ, 0, () => {
    counter(m, L, 0x5a3a26, 3);
    const y = COUNTER_TOP;
    // a tray lined with green cloth, and five revolvers on it
    slab(m, 0.6, y + 0.01, -0.22, 1.5, 0.05, 0.42, 0x3a2418, 'xXYzZ', 0.3);
    slab(m, 0.6, y + 0.037, -0.22, 1.42, 0.004, 0.34, 0x2a4a34, 'Y');
    for (let i = 0; i < 5; i++) trayGun(m, 0.06 + i * 0.27, y + 0.052, -0.22, 0.5 + 0.2 * hash1(i));
    oilLamp(m, -0.7, y, -0.3, 1.15);
    goods(m, -2.3, -1.2, y, -0.12, 'ammo', 7, 0.3);
    papers(m, 2.55, y, -0.2, 2, 8, 0.14, 0.2);
  });
  c.solid(cx, fl + 0.5, CZ - 0.27, L / 2 + 0.05, 0.52, 0.36);
  c.spot('guns-counter', 'wipe', cx + clear, CZ - 0.63 - REACH.edge, 0, COUNTER_TOP, 0.3);
  c.spot('guns-floor', 'sweep', 0.95, -2.1, 2.6, 0, 0.8);
  // the back wall: his stock, two rows of it
  m.push().translate(0, fl, zb);
  slab(m, -0.7, 1.75, 0.02, 5.6, 1.5, 0.03, 0x8a6a4a, 'xXyYZ');
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 4; i++) {
      if (r === 3 && i > 2) continue;
      const x = -2.75 + i * 1.36 + (r % 2) * 0.12;
      const y = 2.3 - r * 0.34;
      rackGun(m, x, y, 0.09, r * 7 + i);
    }
  m.pop();
  // the bench under them: a vice, a barrel in it, tools, tins of oil
  put(m, -0.9, fl, zb + 0.36, 0, () => {
    const col = 0x6a4a30;
    slab(m, 0, 0.88, 0, 4.4, 0.08, 0.66, shade(col, 1.1), 'xXyYzZ', 0.15);
    for (const x of [-2.1, -0.7, 0.7, 2.1]) for (const z of [-0.26, 0.26]) baulk(m, [x, 0, z], [x, 0.84, z], 0.1, 0.1, shade(col, 0.84), { caps: 0, seed: 3 });
    slab(m, 0, 0.22, 0, 4.2, 0.04, 0.56, shade(col, 0.8), 'xXyYZ');
    goods(m, -2.0, -0.3, 0.24, 0.24, 'boxes', 12, 0.5);
    slab(m, 1.2, 1.0, 0.2, 0.1, 0.18, 0.2, 0x3a3836, 'xXyYzZ', 0.5);
    slab(m, 1.2, 1.12, 0.12, 0.2, 0.08, 0.05, 0x46423e, 'xXyYzZ', 0.5);
    slab(m, 1.2, 1.12, 0.24, 0.2, 0.08, 0.05, 0x46423e, 'xXyYzZ', 0.5);
    m.rod([0.75, 1.14, 0.18], [1.75, 1.14, 0.18], 0.016, 0.014, 7, 0x2c2c32, 0.7);
    goods(m, -2.1, -1.35, 0.92, 0.0, 'tins', 9, 0.2);
    for (let i = 0; i < 4; i++) m.rod([-0.18 + i * 0.13, 0.93, 0.02], [-0.12 + i * 0.13, 0.935, 0.22], 0.012, 0.008, 5, i % 2 ? 0x6a4a2a : 0x4a4844, 0.3);
    oilLamp(m, 0.35, 0.92, -0.12, 1.1);
  });
  c.solid(-0.9, fl + 0.45, zb + 0.36, 2.2, 0.46, 0.34);
  // (between the tins and the files)
  c.spot('guns-bench', 'hammer', -0.9 - 0.78, zb + 0.36 + 0.33 + REACH.edge, Math.PI, 0.92, 0.3);
  c.light(-0.6, fl + 1.9, zb + 1.3, 6, 1.1);
  // the stove by the bench
  put(m, c.flue[0] + 0.6, fl, c.flue[1], 0, () => stove(m, 1.25));
  void 0;
  wire(m, [c.flue[0] + 0.6, fl + 1.2, c.flue[1]], [c.flue[0], fl + 1.75, c.flue[1]], 0.075, 0x34302e, 0.4);
  m.push().translate(c.flue[0], 0, c.flue[1]);
  turned(m, [[0.075, fl + 1.7], [0.075, top]], 9, 0x34302e, 0.4, false, 0);
  m.pop();
  c.post(c.flue[0] + 0.6, c.flue[1], 0.33, 1.1);
  // the walls out front: shelves of cartridges, a stand of the cheaper guns, a target he is proud of
  put(m, -hx, fl, -1.75, Math.PI / 2, () => shelves(m, 1.9, 1.9, ['boxes', 'ammo', 'ammo', 'ammo', 'tins'], 0x5a3e2a, 5));
  c.solid(-hx + 0.19, fl + 0.95, -1.75, 0.2, 0.95, 0.98);
  put(m, hx, fl, -1.7, -Math.PI / 2, () => gunRack(m, 8, 0x3a281c, 9));
  mark(c, 'guns:find', hx - 0.3, 1.2, -1.7);
  c.solid(hx - 0.12, fl + 0.7, -1.7, 0.13, 0.7, 0.7);
  // (past the rack, all of it on the wall: the pistols he will not lend out, what he shot, belts for the ones he sells)
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    // (clear of the side window, which ends 4.7 m back)
    pistolCase(m, -5.6, 1.62);
    antlers(m, -7.1, 2.32);
    slab(m, -7.1, 1.78, 0.014, 1.3, 0.1, 0.028, WOOD.dark, 'xXyYZ', 0.2);
    for (let i = 0; i < 4; i++) gunBelt(m, -7.58 + i * 0.32, 1.78, [0x6a3a22, 0x3a2620, 0x8a5a34, 0x5a3426][i]!, i);
  });
  // (in the corner: whoever pulls the shutters to stands at the window, brasscap.ts `shutters`)
  put(m, 3.42, fl, -0.5, 0.3, () => {
    barrelOfRods(m);
  });
  c.post(3.42, -0.5, 0.28, 0.8);
  shadeLamp(m, -0.9, fl + 2.1, CZ - 0.2, top, 0x2a3a34);
  c.light(-0.9, fl + 1.95, CZ, 7, 1.25);
  put(m, 0, 0, zf - 0.02, Math.PI, () => targetSheet(m, -1.15, fl + 1.8));
}

function barrelOfRods(m: MeshBuilder): void {
  turned(m, [[0.2, 0], [0.24, 0.2], [0.245, 0.4], [0.21, 0.62]], 10, WOOD.raw, 0, false, 0);
  turned(m, [[0.2, 0.52, 0x1c1410], [0.205, 0.62, shade(WOOD.raw, 0.6)]], 10, WOOD.raw, 0, true);
  for (const y of [0.08, 0.5]) {
    m.push().translate(0, y, 0);
    turned(m, [[0.236, 0], [0.24, 0.05]], 10, IRON_DARK, 0.4, false, 0);
    m.pop();
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    m.rod([Math.sin(a) * 0.06, 0.3, Math.cos(a) * 0.06], [Math.sin(a) * 0.17, 1.15 + 0.12 * hash1(i), Math.cos(a) * 0.17], 0.014, 0.012, 5, i % 2 ? 0x2c2c32 : 0x6a4a2a, i % 2 ? 0.6 : 0.1);
  }
}

/** Rings on a sheet of paper, five holes in the middle of them. */
/** Six pistols on green cloth in a shallow case on the wall, its two doors open against it, a price on a string under each. */
function pistolCase(m: MeshBuilder, x: number, y: number): void {
  const [W, H, D] = [0.96, 0.74, 0.1];
  const col: Col = 0x6a3e26;
  m.push().translate(x, y, 0);
  slab(m, 0, 0, 0.008, W, H, 0.012, 0x24422e, 'Z');
  for (const s of [-1, 1]) {
    slab(m, (s * W) / 2, 0, D / 2, 0.035, H + 0.035, D, col, 'xXyYZ', 0.3);
    slab(m, 0, (s * H) / 2, D / 2, W, 0.035, D, shade(col, s > 0 ? 0.8 : 1.15), 'yYZ', 0.3);
    // the door on its hinges, its panes and its bars
    m.push().translate(s * (W / 2 + 0.018), 0, D).rotate(0, s * 1.18, 0);
    const q = (s * W) / 4;
    for (const [px, py, w, h] of [[q, H / 2 - 0.02, W / 2, 0.045], [q, -H / 2 + 0.02, W / 2, 0.045], [0.02 * s, 0, 0.045, H], [(s * W) / 2 - 0.02 * s, 0, 0.045, H], [q, 0, W / 2, 0.018]] as const) slab(m, px, py, 0, w, h, 0.022, shade(col, 1.1), 'xXyYzZ', 0.3);
    slab(m, (s * W) / 2 - 0.045 * s, 0, 0.02, 0.014, 0.05, 0.02, BRASS, 'xXyYZ', 0.7);
    m.pop();
  }
  slab(m, 0, 0, 0.045, W, 0.022, 0.07, col, 'yYZ', 0.3);
  m.push().rotate(Math.PI / 2, 0, 0);
  for (let i = 0; i < 6; i++) trayGun(m, -0.31 + (i % 3) * 0.31, 0.03, -0.2 + Math.floor(i / 3) * 0.37, 0.16 * (hash1(i * 3.1) - 0.5));
  m.pop();
  for (let i = 0; i < 6; i++) {
    const [px, py] = [-0.25 + (i % 3) * 0.31, 0.075 - Math.floor(i / 3) * 0.37];
    wire(m, [px - 0.02, py + 0.07, 0.03], [px, py + 0.018, 0.034], 0.0016, 0xb8a67c);
    m.push().translate(px, py, 0.034).rotate(0, 0, (hash1(i * 5.3) - 0.5) * 0.4);
    slab(m, 0, 0, 0, 0.055, 0.034, 0.002, 0xd8c8a0, 'Z');
    slab(m, 0, 0.002, 0.002, 0.03, 0.006, 0.001, 0x3a2a24, 'Z');
    m.pop();
  }
  m.pop();
}

/** A mule deer's horns on a board. */
function antlers(m: MeshBuilder, x: number, y: number): void {
  m.push().translate(x, y, 0);
  const shield: [number, number][] = [[-0.13, 0.17], [-0.15, 0.02], [-0.09, -0.13], [0, -0.2], [0.09, -0.13], [0.15, 0.02], [0.13, 0.17]];
  m.poly(shield.map(([a, b]): V3 => [a, b, 0.03]), 0x5a3422, 0.3);
  for (let i = 0; i < shield.length; i++) {
    const [a, b] = [shield[i]!, shield[(i + 1) % shield.length]!];
    quad(m, [b[0], b[1], 0.03], [a[0], a[1], 0.03], [a[0] * 1.06, a[1] * 1.06, 0], [b[0] * 1.06, b[1] * 1.06, 0], 0x7a4a30);
  }
  const bone: Col = 0xc8b48c;
  m.blob(0, 0.04, 0.06, 0.055, 0.075, 0.045, 8, 4, bone, 0.15);
  m.rod([0, 0.02, 0.07], [0, -0.12, 0.085], 0.04, 0.022, 7, shade(bone, 0.94), 0.15);
  for (const s of [-1, 1]) {
    const beam: V3[] = [[s * 0.035, 0.09, 0.07], [s * 0.12, 0.16, 0.12], [s * 0.25, 0.2, 0.2], [s * 0.34, 0.31, 0.24], [s * 0.35, 0.46, 0.23], [s * 0.3, 0.58, 0.21]];
    for (let i = 0; i + 1 < beam.length; i++) m.rod(beam[i]!, beam[i + 1]!, 0.019 - i * 0.0027, 0.019 - (i + 1) * 0.0027, 6, shade(0x8a6442, 0.86 + i * 0.09), 0.2);
    for (const [k, to] of [[1, [0.13, 0.27, 0.17]], [2, [0.27, 0.42, 0.24]], [3, [0.45, 0.45, 0.27]], [4, [0.42, 0.6, 0.24]]] as const) m.rod(beam[k]!, [s * to[0], to[1], to[2]], 0.012, 0.0025, 5, shade(0xa8845c, 0.95), 0.2);
  }
  slab(m, 0, -0.155, 0.032, 0.075, 0.022, 0.003, BRASS, 'xXyYZ', 0.6);
  m.pop();
}

/** A cartridge belt over a peg at (x, y), its holster hanging in the loop. */
function gunBelt(m: MeshBuilder, x: number, y: number, col: Col, seed: number): void {
  m.push().translate(x, y, 0.028);
  wire(m, [0, 0, 0], [0, 0.02, 0.09], 0.013, shade(WOOD.dark, 1.3));
  const L = 0.5 + 0.08 * hash1(seed * 3.1);
  const at = (t: number): V3 => {
    // down one side and up the other, the two hanging nearly together
    const a = t * Math.PI * 2;
    return [Math.sin(a) * (0.05 + 0.045 * (1 - Math.cos(a)) / 2), 0.03 - (L * (1 - Math.cos(a))) / 2, 0.05 + 0.014 * Math.sin(a)];
  };
  const n = 14;
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i / n), at((i + 1) / n)];
    const [z0, z1] = [-0.026, 0.026];
    const c = shade(col, 0.84 + 0.3 * hash1(seed + i));
    // the strap stands edge on to the wall at the peg and lies flatter as it falls
    quad(m, [a[0], a[1], a[2] + z1], [b[0], b[1], b[2] + z1], [b[0], b[1], b[2] + z0], [a[0], a[1], a[2] + z0], shade(c, 1.1), shade(c, 1.1), shade(c, 0.7), shade(c, 0.7), 0.2);
    quad(m, [b[0], b[1], b[2] + z1], [a[0], a[1], a[2] + z1], [a[0], a[1], a[2] + z0], [b[0], b[1], b[2] + z0], shade(c, 0.8), shade(c, 0.8), shade(c, 0.5), shade(c, 0.5), 0.2);
    quad(m, [a[0] - 0.006, a[1], a[2] + z1], [b[0] - 0.006, b[1], b[2] + z1], [b[0] + 0.006, b[1], b[2] + z1], [a[0] + 0.006, a[1], a[2] + z1], shade(c, 1.25), shade(c, 1.25), shade(c, 1.25), shade(c, 1.25), 0.2);
    if (i > 7 && i < 13) for (let k = 0; k < 2; k++) {
      const p = at((i + 0.25 + k * 0.5) / n);
      m.rod([p[0] - 0.012, p[1], p[2] - 0.02], [p[0] - 0.012, p[1], p[2] + 0.034], 0.0055, 0.0055, 5, 0xc89a48, 0.7);
    }
  }
  slab(m, 0.0, 0.03 - L, 0.06, 0.05, 0.045, 0.012, BRASS, 'xXyYZ', 0.7);
  // the holster, a butt standing out of it
  const [hx, hy] = [0.075, 0.03 - L * 0.62];
  m.push().translate(hx, hy, 0.075).rotate(0, 0, -0.12);
  const edge: [number, number][] = [[-0.055, 0.06], [0.06, 0.02], [0.045, -0.12], [0.022, -0.2], [-0.02, -0.2], [-0.04, -0.1]];
  m.poly(edge.map(([a, b]): V3 => [a, b, 0.02]).reverse(), shade(col, 1.12), 0.25);
  for (let i = 0; i < edge.length; i++) {
    const [a, b] = [edge[i]!, edge[(i + 1) % edge.length]!];
    quad(m, [a[0], a[1], 0.02], [b[0], b[1], 0.02], [b[0] * 1.1, b[1] * 1.02, -0.03], [a[0] * 1.1, a[1] * 1.02, -0.03], shade(col, 0.8), shade(col, 0.8), shade(col, 0.5), shade(col, 0.5), 0.2);
  }
  slab(m, 0.002, -0.05, 0.023, 0.1, 0.022, 0.004, shade(col, 0.66), 'xXyYZ', 0.3);
  m.rod([0.0, 0.03, 0.0], [0.012, 0.085, 0.004], 0.017, 0.015, 6, 0x34343c, 0.6);
  m.rod([0.012, 0.08, 0.004], [0.062, 0.125, 0.004], 0.015, 0.019, 6, seed % 2 ? 0xd0c0a0 : 0x5a3020, 0.35);
  m.pop();
  m.pop();
}

function targetSheet(m: MeshBuilder, x: number, y: number): void {
  m.push().translate(x, y, 0.03);
  slab(m, 0, 0, 0, 0.5, 0.56, 0.004, 0xd0c098, 'Z');
  const disc = (r: number, z: number, col: Col): void => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283;
      const b = ((i + 1) / 16) * 6.283;
      m.tri(m.vert(0, 0, z, col), m.vert(Math.cos(a) * r, Math.sin(a) * r, z, col), m.vert(Math.cos(b) * r, Math.sin(b) * r, z, col));
    }
  };
  disc(0.21, 0.004, 0x2a2018);
  disc(0.165, 0.006, 0xd0c098);
  disc(0.115, 0.008, 0x2a2018);
  disc(0.065, 0.01, 0x8a2a1c);
  for (const [hx, hy] of [[0.01, 0.02], [-0.02, 0.0], [0.03, -0.015], [0.0, -0.03], [-0.012, 0.035]] as const) pane(m, hx - 0.007, hx + 0.007, hy - 0.007, hy + 0.007, 0.012, 0x0c0808);
  m.pop();
}

/** A made piece in a room, whose builder has no field of its own (saloon.ts has the same for its fittings). */
export function piece({ m, d }: RoomCtx, name: string, x: number, y: number, z: number, yaw = 0, scale: readonly [number, number, number] = [1, 1, 1], tint?: readonly [number, number, number]): boolean {
  if (!d.packs.ready) return false;
  m.push().translate(x, y, z).rotate(0, yaw, 0).scale(...scale);
  d.packs.add(name, m.matrix(), { tint, bare: true });
  m.pop();
  return true;
}

/** A price on a string, hung from (x, y) on the wall's plane. */
function priceTag(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  wire(m, [x, y, z], [x + 0.012, y - 0.07, z + 0.004], 0.0016, 0xb8a67c);
  m.push().translate(x + 0.012, y - 0.1, z + 0.006).rotate(0, 0, (hash1(seed * 5.3) - 0.5) * 0.5);
  slab(m, 0, 0, 0, 0.05, 0.066, 0.002, 0xd8c8a0, 'Z');
  slab(m, 0, 0.004, 0.002, 0.026, 0.008, 0.001, 0x3a2a24, 'Z');
  m.pop();
}

/** What hangs on the store's side walls between the shelves and the street: harness and hats to the left, tools, seed and lamps to the right. */
function storeWalls(c: RoomCtx): void {
  const { m, fl, hx } = c;
  const board = (x: number, y: number, w: number): void => slab(m, x, y, 0.014, w, 0.1, 0.028, WOOD.dark, 'xXyYZ', 0.2);
  const peg = (x: number, y: number): void => wire(m, [x, y, 0.02], [x, y + 0.02, 0.12], 0.012, shade(WOOD.dark, 1.35));
  // (this wall's x runs back from the street)
  put(m, -hx, fl, 0, Math.PI / 2, () => {
    board(5.0, 1.98, 2.0);
    for (const [i, x] of [4.28, 4.78, 5.24, 5.74].entries()) {
      peg(x, 1.98);
      piece(c, i % 2 ? 'bridle' : 'horse_collar', x, 1.99, 0.03, 0, [1, 1, 1], i === 2 ? [0.8, 0.7, 0.66] : undefined);
      priceTag(m, x + 0.05, 1.96, 0.13, i);
    }
    wallShelf(m, 1.35, 1.78, 1.5, 0.34);
    for (const [i, k] of ([0x6a4a30, 0x2c2420, 0xb09468, 0x7a3a24] as const).entries()) {
      m.push().translate(0.82 + i * 0.36, 1.78, 0.18).rotate(0, 0.5 * hash1(i * 3.3), 0);
      hat(m, k, i);
      m.pop();
      priceTag(m, 0.86 + i * 0.36, 1.75, 0.342, i + 9);
    }
  });
  // (and this one's toward it)
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    board(-5.0, 1.52, 1.9);
    for (const [i, [name, x]] of ([['shovel', -5.72], ['pitchfork', -5.36], ['broom', -5.0], ['pick', -4.6], ['shovel', -4.22]] as const).entries()) {
      piece(c, name, x, 0, 0.01, 0.12 * (hash1(i * 7.1) - 0.5));
      priceTag(m, x + 0.06, 1.5, 0.05, i + 20);
    }
    slab(m, -1.52, 1.18, 0.09, 0.74, 0.03, 0.2, WOOD.dark, 'xXyYZ', 0.2);
    piece(c, 'seed_rack', -1.52, 1.195, 0.05);
    for (const x of [-2.18, -0.86]) {
      wire(m, [x, 2.2, 0], [x, 2.22, 0.2], 0.009, IRON_DARK, 0.4);
      wire(m, [x, 2.02, 0], [x, 2.22, 0.16], 0.007, IRON_DARK, 0.4);
      piece(c, 'lantern', x, 1.88, 0.19, x);
      priceTag(m, x, 1.7, 0.27, x);
    }
  });
  c.solid(hx - 0.17, fl + 0.7, -4.98, 0.17, 0.7, 0.95);
  c.sign('Tools & Harness', hx - 0.03, fl + 2.28, -5.0, -Math.PI / 2, 1.8, 0.42, { bg: '#2c4038', sub: 'Mended while you wait' });
}

/** Odalys Quint's: shelves to the ceiling on three sides, a long counter, and a table of cloth in the light from the street. */
function store(c: RoomCtx): void {
  const { m, fl, hx, zb, top } = c;
  const col = 0x7a5a3a;
  // ---- shelves: the back wall and both sides, a ladder leaning on them
  put(m, 0, fl, zb, 0, () => shelves(m, hx * 2 - 0.9, 2.75, ['sacks', 'boxes', 'tins', 'jars', 'tins', 'boxes'], col, 3, 0.12));
  c.solid(0, fl + 1.4, zb + 0.19, hx - 0.45, 1.4, 0.2);
  put(m, -hx, fl, -7.9, Math.PI / 2, () => shelves(m, 3.4, 2.4, ['boxes', 'cloth', 'cloth', 'boxes', 'tins'], col, 7, 0.12));
  c.solid(-hx + 0.19, fl + 1.2, -7.9, 0.2, 1.2, 1.72);
  put(m, hx, fl, -7.9, -Math.PI / 2, () => shelves(m, 3.4, 2.4, ['sacks', 'jars', 'tins', 'jars', 'bottles'], col, 11, 0.12));
  c.solid(hx - 0.19, fl + 1.2, -7.9, 0.2, 1.2, 1.72);
  put(m, -1.6, fl, zb + 0.75, 0, () => {
    for (const s of [-1, 1]) baulk(m, [s * 0.22, 0, 0.35], [s * 0.19, 2.85, -0.3], 0.05, 0.08, WOOD.tan, { caps: 2, seed: 4 });
    for (let i = 1; i < 9; i++) wire(m, [-0.21, i * 0.31, 0.35 - i * 0.071], [0.21, i * 0.31, 0.35 - i * 0.071], 0.018, WOOD.raw);
  });
  // ---- the counter, along the left, and what is on it
  const CZ = -5.7;
  mark(c, 'store:find', -1.0, 1.0, CZ - 0.6);
  put(m, -0.9, fl, CZ - 0.6, 0, () => {
    counter(m, 6.4, 0x8a5a34, 8);
    const y = COUNTER_TOP;
    scales(m, 2.0, y, -0.26);
    papers(m, 0.36, y, -0.2, 3, 12, 0.14, 0.2);
    // the book you sign for dynamite
    slab(m, -0.1, y + 0.02, -0.22, 0.42, 0.03, 0.3, 0x3a1c16, 'xXyYzZ', 0.2);
    slab(m, -0.2, y + 0.037, -0.22, 0.19, 0.006, 0.27, 0xd8c8a0, 'Y');
    slab(m, 0.0, y + 0.037, -0.22, 0.19, 0.006, 0.27, 0xe0d2ac, 'Y');
    // sweets in jars, the coffee mill
    goods(m, -1.7, -0.7, y, -0.12, 'jars', 21, 0.4);
    put(m, 2.6, y, -0.26, 0.3, () => {
      slab(m, 0, 0.09, 0, 0.2, 0.18, 0.2, 0x7a2a1c, 'xXyYzZ', 0.3);
      turned(m, [[0.04, 0.18], [0.1, 0.27], [0.1, 0.29]], 9, 0x3a3a3c, 0.6);
      wire(m, [0, 0.29, 0], [0.12, 0.33, 0], 0.008, 0x3a3a3c, 0.6);
      wire(m, [0.12, 0.33, 0], [0.12, 0.38, 0], 0.014, WOOD.raw);
      m.push().translate(-0.105, 0.09, 0);
      m.pop();
    });
    oilLamp(m, -2.4, y, -0.3, 1.2);
  });
  c.solid(-0.9, fl + 0.5, CZ - 0.87, 3.27, 0.52, 0.36);
  // (between the papers and the scales)
  c.spot('store-counter', 'wipe', -0.9 + 1.13, CZ - 0.6 - 0.63 - REACH.edge, 0, COUNTER_TOP, 0.3);
  c.spot('store-floor', 'sweep', 2.3, -3.6, -2.7, 0, 0.8);
  shadeLamp(m, -2.0, fl + 2.25, CZ - 0.6, top, 0x3a3a34);
  shadeLamp(m, 1.0, fl + 2.25, CZ - 0.6, top, 0x3a3a34);
  c.light(-0.6, fl + 2.0, CZ - 0.2, 8.5, 1.35);
  // ---- cloth on a table where the sun gets at it, a dress form beside it
  put(m, -2.7, fl, -2.5, 0, () => {
    slab(m, 0, 0.76, 0, 1.9, 0.05, 0.95, shade(col, 1.2), 'xXyYzZ', 0.15);
    for (const x of [-0.86, 0.86]) for (const z of [-0.4, 0.4]) baulk(m, [x, 0, z], [x, 0.74, z], 0.08, 0.08, shade(col, 0.9), { caps: 0, seed: 2 });
    goods(m, -0.92, 0.92, 0.785, 0.42, 'cloth', 33, 0.24);
    goods(m, -0.92, 0.92, 0.785, -0.06, 'cloth', 35, 0.16);
  });
  c.solid(-2.7, fl + 0.4, -2.5, 0.96, 0.4, 0.5);
  put(m, -4.7, fl, -1.5, 0.7, () => {
    turned(m, [[0.2, 0], [0.03, 0.04], [0.025, 0.7]], 7, WOOD.dark, 0.2);
    turned(m, [[0.34, 0.5, 0x3a5060], [0.28, 0.8, 0x44606f], [0.15, 1.02, 0x4a6878], [0.19, 1.28, 0x4a6878], [0.17, 1.44, 0x44606f], [0.06, 1.5, 0xb8a880], [0.05, 1.58, 0xb8a880]], 10, 0x44606f);
  });
  c.post(-4.7, -1.5, 0.3, 1.5);
  // ---- barrels, sacks and a keg on the other side of the door
  for (const [x, z] of [[4.55, -1.1], [4.5, -1.95]] as const) {
    barrel(m, x, z, fl, WOOD.raw);
    c.post(x, z, 0.36, 0.95);
  }
  put(m, 4.55, fl + 0.92, -1.1, 0, () => {
    // crackers
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const r = 0.05 + 0.017 * i;
      m.push().translate(Math.sin(a) * r, 0.01 + 0.03 * hash1(i), Math.cos(a) * r).rotate(0.3 * hash1(i * 3), a, 0.25);
      slab(m, 0, 0, 0, 0.1, 0.012, 0.1, 0xb8925a, 'xXYzZ');
      m.pop();
    }
  });
  for (const [x, z, s] of [[3.5, -0.75, 1], [3.05, -0.6, 2], [3.3, -1.2, 3]] as const) {
    sack(m, x, fl, z, s);
    c.post(x, z, 0.22, 0.55);
  }
  crate(m, 3.0, -8.9, fl, 0.7, 0.2);
  crate(m, 3.0, -8.9, fl + 0.7, 0.5, 0.6);
  c.solid(3.0, fl + 0.6, -8.9, 0.38, 0.6, 0.38);
  c.spot('store-stock', 'crate', 3.0 - 0.9, -8.9, Math.PI / 2, 0, 0.45);
  // ---- hung from the joists: pans, a coil of rope, lanterns nobody has bought
  for (let i = 0; i < 6; i++) {
    const x = -4.2 + i * 0.42;
    wire(m, [x, top - 0.2, -4.3], [x, top - 0.42, -4.3], 0.006, IRON_DARK, 0.4);
    m.push().translate(x, top - 0.42, -4.3).rotate(0, 0.3 * i - 0.7, 0);
    hungPan(m, 0, 0, 0, 0.7 + 0.1 * (i % 3), i % 2 === 0, (...at) => piece(c, ...at));
    m.pop();
  }
  for (let i = 0; i < 3; i++) {
    m.push().translate(2.2 + i * 0.7, top - 0.5, -4.2).rotate(Math.PI / 2, 0, 0);
    for (let k = 0; k < 3; k++) {
      m.push().translate(0, k * 0.035, 0);
      const n = 10;
      for (let q = 0; q < n; q++) {
        const a = (q / n) * 6.283;
        const b = ((q + 1) / n) * 6.283;
        wire(m, [Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17], [Math.sin(b) * 0.17, 0, Math.cos(b) * 0.17], 0.017, 0x9a7e50);
      }
      m.pop();
    }
    m.pop();
    wire(m, [2.2 + i * 0.7, top - 0.2, -4.18], [2.2 + i * 0.7, top - 0.34, -4.18], 0.006, IRON_DARK, 0.4);
  }
  storeWalls(c);
  c.sign('Cash on the counter', 0, fl + 2.94, zb + 0.46, 0, 2.6, 0.65, { bg: '#4a2a1a', sub: 'Credit died with my husband' });
}

/** Emmett Wicks's: the public side with its bench and its forms, a counter with a grille, and the key under the lamp behind it. */
function telegraph(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top } = c;
  const CZ = -3.3;
  const L = 5.4;
  const cx = -hx + L / 2 + 0.03;
  mark(c, 'telegraph:find', cx - 1.4, 1.1, CZ + 0.1);
  put(m, cx, fl, CZ, 0, () => {
    counter(m, L, 0x6a4428, 5, 1.05);
    const y = COUNTER_TOP + 0.07;
    // the grille: posts, a rail, brass bars, with a window to talk through
    slab(m, 0, y + 0.86, -0.3, L, 0.07, 0.08, 0x5a3420, 'xXyYzZ', 0.3);
    for (let i = 0; i <= 4; i++) slab(m, -L / 2 + 0.04 + ((L - 0.08) * i) / 4, y + 0.42, -0.3, 0.07, 0.84, 0.07, 0x5a3420, 'xXzZ', 0.3);
    const n = 52;
    for (let i = 1; i < n; i++) {
      const x = -L / 2 + 0.04 + ((L - 0.08) * i) / n;
      const open = i > 27 && i < 38;
      wire(m, [x, y + (open ? 0.42 : 0), -0.3], [x, y + 0.83, -0.3], 0.006, BRASS, 0.8);
    }
    slab(m, 0.68, y + 0.42, -0.3, 1.15, 0.03, 0.05, BRASS, 'xXyYzZ', 0.8);
    papers(m, -1.6, y, 0.0, 4, 6, 0.14, 0.2);
    papers(m, 0.7, y, -0.02, 2, 7, 0.14, 0.2);
    turned2(m, -1.15, y, 0.02, [[0.03, 0], [0.032, 0.04], [0.016, 0.05]], 0x1c2430);
  });
  c.solid(cx, fl + 1.0, CZ - 0.28, L / 2 + 0.03, 1.0, 0.36);
  nameBoard(c.d, m, 'Telegrams', cx - 1.6, fl + 2.16, CZ - 0.24, 1.4, 0.35, { bg: '#2c2a2e', sub: 'Ten words, forty cents' });
  // ---- the key, on a bench under the back wall, the wires going up from it
  put(m, -1.0, fl, zb + 0.38, 0, () => {
    const col = 0x6a4a30;
    slab(m, 0, 0.76, 0, 3.6, 0.05, 0.74, shade(col, 1.15), 'xXyYzZ', 0.25);
    for (const x of [-1.7, 0, 1.7]) for (const z of [-0.3, 0.3]) baulk(m, [x, 0, z], [x, 0.74, z], 0.08, 0.08, shade(col, 0.86), { caps: 0, seed: 2 });
    telegraphSet(m, 0.1, 0.788, 0.12);
    telegraphSet(m, -1.1, 0.788, 0.1);
    // the message he was in the middle of, the two before it that would not do, and the coffee
    telegram(m, -0.4, 0.797, 0.17, 0.16, 4);
    pencil(m, -0.36, 0.801, 0.12, 2.1);
    crumpled(m, -0.7, 0.785, 0.22, 3);
    drunk(m, 1.06, 0.785, 0.16, shade(col, 1.15), 0.5);
    oilLamp(m, 0.75, 0.785, -0.15, 1.2);
    books(m, 1.4, 0.785, -0.1, 3, 7);
    pigeonholes(m, -0.4, 1.35, 9, 6, 4);
    slab(m, 0, 0.3, -0.12, 3.4, 0.035, 0.4, shade(col, 0.8), 'xXyYZ');
    batteries(m, -1.65, 1.65, 0.318, -0.1);
    for (let i = 0; i < 4; i++) {
      const x = 1.0 + i * 0.12;
      wire(m, [x, 0.79, -0.3], [x, 2.4, -0.36], 0.006, 0x2a5a44, 0.3);
      m.push().translate(x, 2.4, -0.3);
      turned(m, [[0.028, 0], [0.036, 0.03], [0.022, 0.05], [0.03, 0.07]], 7, 0xb8b2a0, 0.7);
      m.pop();
    }
  });
  c.solid(-1.0, fl + 0.4, zb + 0.38, 1.8, 0.4, 0.38);
  put(m, -0.9, fl, zb + 1.15, Math.PI + 0.2, () => chair(m));
  c.post(-0.9, zb + 1.15, 0.2, 0.95);
  shadeLamp(m, -0.9, fl + 2.05, zb + 1.0, top, 0x1c4a3a);
  c.light(-0.9, fl + 1.8, zb + 1.2, 7, 1.25);
  // ---- the clock the town sets itself by, and the map with the line on it
  put(m, 0, fl, zb, 0, () => clock(m, 1.9, 2.25));
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    wallMap(m, -1.6, 1.75, 1.25, 0.88);
    // behind the counter: his coat and hat, a shelf of what the line eats, the wire it is mended with
    pegs(m, -7.0, 1.66, 4, 11);
    put(m, -5.55, 1.36, 0, 0, () => {
      wallShelf(m, 0, 0, 1.15, 0.25, shade(0x6a4a30, 0.9));
      for (let i = 0; i < 5; i++) insulator(m, -0.47 + i * 0.125, 0, 0.09 + 0.05 * (i % 2), i === 3 ? 0x8a9a94 : 0x3f8f86);
      books(m, 0.28, 0, 0.12, 2, 31);
      oilLamp(m, 0.46, 0, 0.12, 0.8);
    });
    billsOnNail(m, -5.95, 2.06, 0.02, 4, 5);
    billsOnNail(m, -5.62, 2.04, 0.02, 8, 3);
    telegram(m.push().translate(-5.24, 1.92, 0.02).rotate(Math.PI / 2, 0, 0.05), 0, 0, 0, 0, 7, 1.05);
    m.pop();
  });
  // and across from it the board the line is kept on, with a lineman's irons beside it
  put(m, -hx, fl, 0, Math.PI / 2, () => {
    climbers(m, 5.2, 1.82);
    put(m, 6.5, 1.72, 0, 0, () => {
      slab(m, 0, 0, 0.012, 1.3, 0.92, 0.024, 0x24282a, 'Z', 0.06);
      for (const s of [-1, 1]) {
        slab(m, 0, s * 0.475, 0.018, 1.4, 0.05, 0.036, 0x6a4a30, 'xXyYZ', 0.15);
        slab(m, s * 0.675, 0, 0.018, 0.05, 1.0, 0.036, 0x6a4a30, 'xXyYZ', 0.15);
      }
      slab(m, 0, -0.52, 0.045, 1.1, 0.018, 0.07, 0x6a4a30, 'xXyYZ', 0.15);
      slab(m, 0.3, -0.5, 0.05, 0.07, 0.022, 0.018, 0xd8d2c4, 'xXYZ');
      chalkTally(m, 0.12, -0.02, 0.026, 13, 0.8);
      chalkTally(m, 0.12, -0.17, 0.026, 4, 0.8);
      chalkTally(m, 0.12, -0.32, 0.026, 19, 0.8);
    });
  });
  c.sign('Line open', -hx + 0.029, fl + 2.0, -6.5, Math.PI / 2, 1.16, 0.26, { bg: '#24282a', ink: '#d8d2c4', border: '#24282a' });
  for (const [t, y] of [['Halt', 1.7], ['Underhalt', 1.55], ['Perdition', 1.4]] as const) c.sign(t, -hx + 0.029, fl + y, -6.18, Math.PI / 2, 0.52, 0.13, { bg: '#24282a', ink: '#c8c2b4', border: '#24282a' });
  for (const [x, z, s] of [[-0.35, zb + 0.95, 5], [0.1, zb + 1.3, 8], [-1.6, zb + 1.2, 13]] as const) crumpled(m, x, fl, z, s, 0.05);
  // ---- out front: a bench, notices, a sack of mail
  put(m, -hx + 0.3, fl, -1.7, Math.PI / 2, () => {
    slab(m, 0, 0.45, 0, 1.6, 0.05, 0.4, 0x6a4a30, 'xXyYzZ', 0.15);
    for (const x of [-0.7, 0.7]) slab(m, x, 0.21, 0, 0.06, 0.43, 0.36, 0x5a3c26, 'xXzZ');
    slab(m, 0, 0.78, -0.2, 1.6, 0.26, 0.04, 0x6a4a30, 'xXyYzZ', 0.15);
    for (const x of [-0.7, 0.7]) slab(m, x, 0.66, -0.2, 0.06, 0.5, 0.05, 0x5a3c26, 'xXzZ');
  });
  c.solid(-hx + 0.3, fl + 0.24, -1.7, 0.21, 0.24, 0.8);
  c.spot('telegraph-bench', 'paper', -hx + 0.3 + 0.56, -1.9, Math.PI / 2, 0.475, 0.3);
  c.spot('telegraph-floor', 'sweep', 2.3, -2.6, -0.6, 0, 0.7);
  put(m, hx - 0.45, fl, -0.7, 0, () => {
    sack(m, 0, 0, 0, 8, 1.1);
    sack(m, -0.45, 0, 0.12, 5, 0.9);
  });
  c.post(hx - 0.45, -0.7, 0.26, 0.55);
  put(m, 0, fl, zf, Math.PI, () => {
    slab(m, -1.2, 1.6, 0.02, 0.7, 0.8, 0.03, 0x5a3c26, 'xXyYZ');
    papers2(m, -1.2, 1.6, 6);
  });
  void sconce;
}

/** Notices pinned to a board. */
function papers2(m: MeshBuilder, x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    m.push().translate(x - 0.2 + (i % 3) * 0.2, y + 0.18 - Math.floor(i / 3) * 0.36, 0.038 + i * 0.001).rotate(0, 0, (hash1(i * 9 + 4) - 0.5) * 0.2);
    slab(m, 0, 0, 0, 0.17, 0.26, 0.002, shade(0xd8c8a0, 0.76 + 0.3 * hash1(i * 5)), 'Z');
    for (let k = 0; k < 4; k++) pane(m, -0.06, 0.02 + 0.04 * hash1(i + k), 0.07 - k * 0.04, 0.078 - k * 0.04, 0.002, 0x4a3a2a);
    m.pop();
  }
}

export { DOOR, MAHOGANY };
