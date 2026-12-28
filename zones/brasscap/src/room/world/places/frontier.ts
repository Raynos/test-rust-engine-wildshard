// The buildings of the frontier: false-front stores, houses and stations, each modelled whole into
// the Dresser's cell meshes. (The loose things that stand about them are in props/town.ts.)
//
// Local frame of a building: origin on the ground at the middle of the front
// wall, front facing +z, the body running back along -z.
import { MeshBuilder, mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { SHINGLE, TIN_ROOF, baulk, quad, roofPlane, slab } from '../props/joinery.ts';
import { CASING, DOOR, GLASS_DIM, GLASS_LIT, STEP, batwings, blindFoot, cornice, doorHole, doorIn, drift, eave, falseBack, holeOf, patch, plinth, raking, wall as boardUp, windowIn } from './facade.ts';
import type { DoorKind, Hole, WindowSpec } from './facade.ts';
import { WOOD, lanternBody, wallLamp } from '../props/town.ts';
import { oldRoom } from './old-rooms.ts';
import { boardwalk, porch as raisePorch, settle, treads } from './porch.ts';
import type { Cover, Finish, PorchMade } from './porch.ts';
import { backHoles, backWay, flueOf, gableSolid, hollow, hollowSolids, realSides, shell } from './rooms.ts';
import type { HollowSpec, RoomKind } from './rooms.ts';
import { bellFront, porchShade } from './bell-front.ts';

const IRON = 0x33302e;
/** The floor of a two-storey porch's balcony (porch.ts `porch`, with its beam at 2.98 over the walk). */
export const BALCONY_Y = 3.75;

export interface BuildingSpec {
  w: number;
  d: number;
  /** Wall height to the eave. One storey ~3.5, two ~6.4. */
  h: number;
  wall: number;
  trim: number;
  roof?: number;
  /** False front: how far it rises above the eave (0 = none). */
  front?: number;
  frontStyle?: 'square' | 'stepped' | 'peak';
  porch?: 'roof' | 'balcony' | 'none';
  /** Its posts, beam and rail, where they are not painted as the trim is. */
  porchCol?: number;
  /** Its door, where that is not plain dark wood. */
  doorCol?: number;
  /** How its porch and trim are finished, and what its roof is laid in; left out, the seed picks. */
  finish?: Finish;
  cover?: Cover;
  door?: DoorKind;
  /** A real room behind the front (rooms.ts), its door a way in. */
  room?: RoomKind;
  /**
   * The room is not the same at every stage of the town (street-stages.ts): it is handed over here and not put in.
   * The house was solid all through when V3's saves were made, and is still when the world's stamp is taken.
   */
  insides?: (s: HollowSpec) => void;
  /** Windows on the front, ground floor (split either side of the door). */
  windows?: number;
  /** The name of a pair of shutters that works (dress.ts `hinges`), on the first window to the right of the door. */
  shutters?: string;
  /** Windows on the front, upper floor. */
  upper?: number;
  /** 0 dark, 1 some lit, 2 all lit. */
  lit?: 0 | 1 | 2;
  sign?: string;
  signSub?: string;
  signBg?: string;
  chimney?: boolean;
  /** Boardwalk depth in front (0 = none). */
  deck?: number;
  /** How the walls are boarded; left out, the seed picks (barns are always board and batten). */
  siding?: 'clap' | 'batten';
  seed?: number;
  /** Shut up: boards nailed over its windows and its door, no lamp out, and this notice across the door. */
  shut?: { sign: string; sub?: string };
  /** How far sun and dust have bleached its paint, 0 to 1. */
  bleached?: number;
  /** Clapboard: how much of the paint has come off in flakes, 0 to 1 (facade.ts). */
  flakes?: number;
}

function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit = true, radius = 9): void {
  lanternBody(m, x, y - 0.1, z, lit, 0.11);
  if (lit) d.lamps.push({ pos: m.xf(x, y - 0.1, z), color: 0xffa040, radius, flicker: 0.12 });
}

/** The Company's notices: black on tin white, a red rule. */
export const HELD = { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' } as const;

/** Boards nailed over a window, or (`cross`) two over a door and one along its foot; (x, y) is its middle, in the front's frame. */
function boardedUp(m: MeshBuilder, x: number, y: number, w: number, h: number, seed: number, cross = false, gap = false): void {
  const rng = new Rng(seed);
  const board = (cy: number, len: number, tilt: number, z: number): void => {
    m.push().translate(x + (rng.next() - 0.5) * 0.08, cy, z).rotate(0, 0, tilt);
    m.grainPush(1, 1, 0, 0);
    slab(m, 0, 0, 0, len, 0.2 + rng.next() * 0.07, 0.035, shade(rng.chance(0.4) ? WOOD.grey : WOOD.tan, 0.72 + 0.36 * rng.next()), 'xXyYZ');
    m.grainPop();
    m.pop();
  };
  if (cross) {
    const a = Math.atan2(h * 0.62, w);
    board(y, Math.hypot(w, h * 0.62) + 0.3, a, 0.13);
    board(y, Math.hypot(w, h * 0.62) + 0.3, -a, 0.165);
    board(y - h * 0.36, w + 0.34, 0.03, 0.13);
    return;
  }
  const n = Math.max(3, Math.round(h / 0.34));
  for (let i = 0; i < n; i++) if (i !== n - 2 || (!gap && rng.chance(0.5))) board(y - h / 2 + ((i + 0.5) * h) / n, w + 0.26 + rng.next() * 0.2, (rng.next() - 0.5) * 0.09, 0.13);
}

/** A whole building. Adds its collision and returns nothing: it is part of the town now. */
export function building(d: Dresser, x: number, z: number, yaw: number, s: BuildingSpec, y?: number): void {
  const rng = new Rng((s.seed ?? 1) * 977 + Math.round(x * 13 + z * 7));
  const gy = y ?? d.ground.heightAt(x, z);
  const w = s.w;
  const dep = s.d;
  const h = s.h;
  const deck = s.deck ?? 2.6;
  const fl = 0.34; // floor / boardwalk height
  const two = h > 5;
  const doorKind = s.room && (s.door ?? 'single') === 'single' ? 'shop' : (s.door ?? 'single');
  const doorHalf = doorKind === 'none' ? 0 : DOOR[doorKind].w / 2 + CASING + 0.08;
  // a front with any pride has two treads down to the street, wider than its door; a shack has a step
  const flight = s.front ? 2 : 1;
  // (its treads are in the world's stamp: a house that was given a room keeps those of the door it had)
  const stepHalf = s.insides ? DOOR[s.door ?? 'single'].w / 2 + CASING + 0.08 : doorHalf;
  const stepW = Math.min(w, stepHalf * 2 + (flight === 2 ? 1.2 : 0.9));
  const lit = s.shut ? 0 : (s.lit ?? 1);
  const roofCol = s.roof ?? SHINGLE;
  const tinRoof = roofCol === TIN_ROOF;
  /** The ground at a spot in the building's frame, over the building's own level. */
  const lie = (lx: number, lz: number): number => d.ground.heightAt(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)) - gy;
  // paint that has stood years of this sun: every colour a little toward dust
  const aged = (c: Col, k: number): [number, number, number] => {
    const [r, g, b] = shade(c, 1);
    const l = r * 0.3 + g * 0.5 + b * 0.2;
    return mixCol(mixCol(c, [l, l, l], k), 0x9c8468, k * 0.4);
  };
  /** What a building one can walk into needs to know of its own walls (filled in as they are built). */
  const inside: HollowSpec | null = s.room ? { kind: s.room, x, z, yaw, gy, w, dep, h, fl, front: [], doors: [], left: [], right: [], leaf: 0, leaves: doorKind === 'double' ? 2 : doorKind === 'shop' ? 1 : 0, flue: flueOf(s.room, w, dep), seed: (s.seed ?? 1) * 7, shut: !!s.shut } : null;
  const bleach = (c: Col): [number, number, number] => mixCol(aged(c, 0.1 + 0.42 * (s.bleached ?? 0)), 0xb09a7c, 0.34 * (s.bleached ?? 0));
  const trim = bleach(s.trim);
  const wall = bleach(s.wall);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // ---- boardwalk
      if (deck > 0) boardwalk(m, { w, deck, fl, seed: s.seed ?? 1, lie, step: [0, stepW, flight] });
      const seed = s.seed ?? 1;
      const near = (dist: number, fn: () => void): void => d.far(dist, fn);
      const top = h + (s.front ?? 0);
      const k = 0.4; // how steep the roof is
      const ridge = h + (w / 2) * k;
      const roofY = (px: number): number => ridge - Math.abs(px) * k;
      const stepped = !!s.front && s.frontStyle === 'stepped';
      const peak = !!s.front && s.frontStyle === 'peak';
      const crownH = stepped ? 0.8 : peak ? 1.3 : ridge - h;
      const fin: Finish = s.finish ?? (rng.chance(0.5) ? 'scroll' : 'sawn');
      const clad = s.siding ?? (doorKind === 'barn' || rng.chance(0.35) ? 'batten' : 'clap');
      const glassFor = (): Col | null => (lit === 2 || (lit === 1 && rng.chance(0.6)) ? (rng.chance(0.5) ? GLASS_LIT : GLASS_DIM) : null);

      // ---- what goes in the front: a door, windows either side of it, a row of them over the balcony
      const porch = s.porch ?? (deck > 0 ? 'roof' : 'none');
      const balcony = porch === 'balcony' && two && deck > 0;
      const overDoor = h >= 3.45 && DOOR[doorKind].over > 0;
      const wins: WindowSpec[] = [];
      const nw = s.windows ?? 2;
      const span = w / 2 - doorHalf - 0.3;
      const perSide = Math.ceil(nw / 2);
      const shutters = rng.chance(0.45);
      const shutterCol = shade(trim, 0.9);
      for (let i = 0; i < nw; i++) {
        const cx = (i % 2 ? 1 : -1) * (doorHalf + 0.1 + (span * (Math.floor(i / 2) + 0.5)) / perSide);
        // (a pair that shuts needs the width of the whole window beside it to hang open on)
        const works = s.shutters && i === 1 ? s.shutters : null;
        const ww = Math.min(works ? 1.2 : 1.4, (span / perSide) * 0.6);
        const win: WindowSpec = { x: cx, y: fl + 1.52, w: ww, h: 1.45, trim, glow: glassFor(), finish: fin, shutter: works || (shutters && span / perSide > ww * 1.92 + 0.3) ? shutterCol : undefined, seed: seed * 11 + i };
        if (works) win.hang = (side, pin, hand, leaf) => d.hinges.record(works, m, { pin, sweep: -side * Math.PI, hand, stand: { at: [cx, fl, -0.62], facing: yaw } }, leaf);
        wins.push(win);
      }
      if (two) {
        const nu = s.upper ?? 3;
        for (let i = 0; i < nu; i++) {
          const cx = -w / 2 + (w * (i + 0.5)) / nu;
          if (balcony && Math.abs(cx) < 0.9) continue; // the way out onto the balcony
          wins.push({ x: cx, y: fl + 4.45, w: Math.min(1.05, (w / nu) * 0.5), h: 1.4, trim, glow: glassFor(), finish: fin, seed: seed * 17 + i });
        }
      }
      const holes: Hole[] = wins.map(holeOf);
      const ways: Hole[] = [];
      if (doorKind !== 'none') ways.push(doorHole(doorKind, 0, fl, overDoor));
      if (balcony) ways.push(doorHole(inside ? 'shop' : 'single', 0, BALCONY_Y, false));
      holes.push(...ways);
      if (inside) {
        inside.front = holes;
        inside.doors = ways;
        wins.forEach((o, i) => {
          o.open = true;
          if (o.glow) holes[i]!.blind = blindFoot(o);
        });
      }

      // ---- the front
      const start = m.count;
      boardUp(m, { w, y0: fl, y1: top, crown: stepped ? 'stepped' : peak || !s.front ? 'peak' : undefined, rise: crownH, col: wall, style: clad, holes, seed, flakes: (s.flakes ?? 0) * 0.6 });
      for (const o of wins) windowIn(m, o, near);
      if (s.shut) wins.forEach((o, i) => (o.y < 3 || i % 2 ? boardedUp(m, o.x, o.y, o.w, o.h, seed * 7 + i, false, !!inside) : 0));
      const leafCol = aged(s.doorCol ?? (doorKind === 'barn' ? s.wall : WOOD.dark), 0.1);
      doorIn(m, { kind: doorKind, x: 0, y: fl, trim, col: leafCol, glow: lit > 0 ? GLASS_DIM : null, finish: fin, over: overDoor, open: !!inside && !s.shut }, near);
      if (s.shut && doorKind !== 'none') {
        const { w: dw, h: dh } = DOOR[doorKind];
        boardedUp(m, 0, fl + dh * 0.5, dw, dh, seed * 7 + 91, true);
        const sw = Math.max(1.7, dw * 0.95);
        d.sign(m, s.shut.sign, 0, fl + dh * 0.62, 0.23, sw, sw * 0.42, { ...HELD, sub: s.shut.sub });
        m.box(0, fl + dh * 0.62, 0.205, sw + 0.08, sw * 0.42 + 0.08, 0.035, shade(WOOD.dark, 0.7), 0);
      }
      if (inside) inside.leaf = leafCol;
      if (inside && doorKind === 'batwing') batwings(m, 0, fl, -0.05, DOOR.batwing.w, leafCol, 1.25);
      if (s.room === 'saloon') {
        porchShade(m, start, gy);
        bellFront(d, m, wins, w, deck, fl, stepW, treads(fl, deck, flight));
      }
      if (balcony) doorIn(m, { kind: inside ? 'shop' : 'single', open: !!inside, x: 0, y: BALCONY_Y, trim, col: leafCol, glow: lit > 0 ? GLASS_DIM : null, finish: 'sawn', over: false }, near);
      // a skirting along the foot of the wall, up to the door and on from it
      for (const sx of [-1, 1]) {
        const a = doorKind === 'none' ? 0 : DOOR[doorKind].w / 2 + CASING;
        slab(m, (sx * (a + w / 2)) / 2, fl + 0.1, 0.035, w / 2 - a, 0.2, 0.07, shade(trim, 0.84), 'xXYZ');
      }
      if (s.front) {
        falseBack(m, { w, h, top, from: inside ? h + 0.02 : h - 0.5, crown: stepped ? 'stepped' : peak ? 'peak' : undefined, rise: crownH, col: wall, roofY, seed });
        if (peak) raking(m, w, top, crownH, trim, -0.2);
        else {
          cornice(m, -w / 2 - 0.02, w / 2 + 0.02, top + 0.1, trim, fin);
          if (stepped) cornice(m, (-w / 2) * STEP - 0.04, (w / 2) * STEP + 0.04, top + crownH + 0.08, trim, fin);
        }
      }
      // corner boards, round both faces of the corner
      const ct = s.front ? top : h;
      m.grainPush(1, 0, 1, 0);
      for (const sx of [-1, 1]) {
        slab(m, sx * (w / 2 - 0.07), (fl + ct) / 2, 0.028, 0.22, ct - fl, 0.056, trim, 'xXZ');
        slab(m, sx * (w / 2 + 0.028), (fl + (s.front ? top : h)) / 2, -0.09, 0.056, ct - fl, 0.18, shade(trim, 0.94), sx > 0 ? 'Xz' : 'xz');
      }
      m.grainPop();

      // ---- sides and back
      const ov = 0.5;
      const ey = h + 0.02 - k * ov; // the roof's own plane at the eave
      const zf = s.front ? -0.18 : 0.42; // where the roof starts, behind a false front or out over a gable
      const zb = -dep - 0.42;
      const sideWins = dep > 10 ? 2 : 1;
      for (const sx of [-1, 1] as const) {
        // (along this wall x runs to the front on the west side and to the back on the east)
        m.push().translate((sx * w) / 2, 0, -dep / 2).rotate(0, (sx * Math.PI) / 2, 0);
        const ws: WindowSpec[] = [];
        for (let i = 0; i < sideWins; i++) {
          const x0 = -sx * (dep / 2 - dep * (sideWins > 1 ? 0.28 + 0.44 * i : 0.45));
          ws.push({ x: x0, y: fl + 1.52, w: 1.0, h: 1.35, trim, glow: glassFor(), finish: 'sawn', seed: seed * 23 + i * 5 + (sx > 0 ? 2 : 0) });
          if (two) ws.push({ x: x0, y: fl + 4.45, w: 1.0, h: 1.3, trim, glow: glassFor(), finish: 'sawn', seed: seed * 31 + i * 5 + (sx > 0 ? 2 : 0) });
        }
        if (inside) {
          // (one that is not real is dark: there is no depth behind it for a lamp to stand in)
          for (const o of ws) {
            o.open = realSides(inside.kind) === 'all' || o.y > 3;
            if (!o.open) {
              o.glow = null;
              o.shallow = true;
            }
          }
          inside[sx < 0 ? 'left' : 'right'] = ws.filter((o) => o.open).map((o) => ({ ...holeOf(o), blind: o.glow ? blindFoot(o) : undefined }));
        }
        const sv = seed * 3 + (sx > 0 ? 1 : 0);
        boardUp(m, { w: dep, y0: fl, y1: h, col: shade(wall, 0.94), style: clad, holes: ws.map(holeOf), seed: sv + 40, flakes: s.flakes });
        for (const o of ws) windowIn(m, o, near);
        // the back corner's board on this face
        slab(m, sx * (dep / 2 - 0.07), (fl + h) / 2, 0.028, 0.2, h - fl, 0.056, trim, 'xXZ');
        // places that were mended with what lay to hand
        for (let i = 0; i < 3; i++) {
          const px = (rng.next() - 0.5) * (dep - 1.6);
          const py = fl + 0.35 + rng.next() * (h - 1.1);
          if (rng.chance(0.55) && ws.every((o) => Math.abs(px - o.x) > 1.35 || Math.abs(py - o.y) > 1.2)) patch(m, px, py, 0.7 + rng.next() * 0.7, (rng.next() - 0.5) * 0.12, sv * 7 + i, shade(wall, 0.94));
        }
        const xa = sx < 0 ? -dep / 2 - 0.42 : -dep / 2 - zf;
        const xb = sx < 0 ? dep / 2 + zf : dep / 2 + 0.42;
        eave(m, xa, xb, ov, ey - 0.06 + k * ov, ey - 0.06, trim, sv, near);
        const at = (lx: number): number => lie((sx * w) / 2, -dep / 2 - sx * lx);
        plinth(m, -dep / 2 - 0.03, dep / 2 + 0.03, fl, at, sv);
        m.pop();
      }
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      const hb = inside ? backHoles(inside.kind) : [];
      const way = inside ? backWay(inside.kind, fl) : null;
      boardUp(m, { w, y0: fl, y1: h, crown: 'peak', rise: ridge - h, col: shade(wall, 0.86), style: clad, holes: way ? [...hb, { ...way, x0: -way.x1, x1: -way.x0 }] : hb, rough: true, seed: seed + 60, flakes: s.flakes });
      if (way) doorIn(m, { kind: 'shop', open: true, x: -(way.x0 + way.x1) / 2, y: fl, trim, col: WOOD.dark, glow: null, finish: 'sawn', over: false }, near);
      for (const o of hb) windowIn(m, { x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2, w: o.x1 - o.x0, h: o.y1 - o.y0, trim, glow: null, finish: 'sawn', open: true, seed: 1 }, near);
      plinth(m, -w / 2 - 0.03, w / 2 + 0.03, fl, (lx) => lie(-lx, -dep), seed + 5);
      m.pop();
      if (inside) shell(m, inside);
      if (deck <= 0) plinth(m, -w / 2, w / 2, fl, (lx) => lie(lx, 0), seed + 6);
      // dust banked along the feet of the walls the street does not sweep
      drift(m, -w / 2 - 0.04, -dep - 0.3, -w / 2 - 0.04, 0.1, (lx, lz) => lie(lx, lz), seed + 1);
      drift(m, w / 2 + 0.04, 0.1, w / 2 + 0.04, -dep - 0.3, (lx, lz) => lie(lx, lz), seed + 2);
      drift(m, w / 2 + 0.2, -dep - 0.04, -w / 2 - 0.2, -dep - 0.04, (lx, lz) => lie(lx, lz), seed + 3);
      if (deck > 0) {
        // and here and there against the walk itself, clear of the step
        for (const sx of [-1, 1]) {
          const a = sx * (w / 2 + 0.5);
          const b = sx * (stepW / 2 + 0.3 + rng.next() * 0.8);
          drift(m, Math.min(a, b), deck - 0.1, Math.max(a, b), deck - 0.1, (lx, lz) => lie(lx, lz), seed + 4 + sx, 0.17);
        }
      } else drift(m, -w / 2, 0.04, -doorHalf - 0.2, 0.04, (lx, lz) => lie(lx, lz), seed + 7);

      // ---- roof: two slopes let sag along the ridge, shingled or in tin
      {
        const r = new MeshBuilder();
        const ex = w / 2 + ov;
        const ry = ridge + 0.02;
        // (east slope: eave runs back along -z; west slope: forward, so each plane faces out)
        roofPlane(r, [ex, ey, zf], [0, 0, zb - zf], [-ex, ry - ey, 0], roofCol, rng, tinRoof);
        roofPlane(r, [-ex, ey, zb], [0, 0, zf - zb], [ex, ry - ey, 0], roofCol, rng, tinRoof);
        // the ridge: boards lapped over it both ways, a length at a time
        const nr = Math.max(3, Math.round((zf - zb) / 1.9));
        const cap = tinRoof ? shade(roofCol, 0.8) : shade(roofCol, 0.62);
        for (let i = 0; i < nr; i++) {
          const z0 = zb + ((zf - zb) * i) / nr;
          const z1 = zb + ((zf - zb) * (i + 1)) / nr;
          const c = shade(cap, 0.86 + 0.3 * rng.next());
          quad(r, [0.2, ry - 0.03, z1], [0.2, ry - 0.03, z0], [0, ry + 0.09, z0], [0, ry + 0.09, z1], shade(c, 0.94));
          quad(r, [-0.2, ry - 0.03, z0], [-0.2, ry - 0.03, z1], [0, ry + 0.09, z1], [0, ry + 0.09, z0], c);
          quad(r, [0.2, ry - 0.08, z1], [0.2, ry - 0.08, z0], [0.2, ry - 0.03, z0], [0.2, ry - 0.03, z1], shade(c, 0.6));
          quad(r, [-0.2, ry - 0.08, z0], [-0.2, ry - 0.08, z1], [-0.2, ry - 0.03, z1], [-0.2, ry - 0.03, z0], shade(c, 0.6));
        }
        // bargeboards on the gables, over the ends of the purlins that carry the overhang
        const rise = ry - ey;
        const ang = Math.atan2(rise, ex);
        const bl = Math.hypot(rise, ex);
        const barge = mixCol(trim, WOOD.grey, 0.2);
        for (const [z, out] of s.front ? ([[zb, -1]] as const) : ([[zb, -1], [zf, 1]] as const)) {
          for (const sx of [-1, 1]) {
            r.push().translate((sx * ex) / 2, ey + rise / 2 - 0.055, z + out * 0.02).rotate(0, 0, -sx * ang);
            r.grainPush(1, 1, 0, 0);
            slab(r, 0, 0, 0, bl + 0.03, 0.24, 0.05, barge, out > 0 ? 'xXyYzZ' : 'xXyYzZ');
            r.grainPop();
            r.pop();
          }
          for (const t of [-0.62, 0, 0.62]) {
            const px = (t * w) / 2;
            slab(r, px, roofY(px) - 0.24, z - out * 0.22, 0.11, 0.16, 0.5, shade(WOOD.dark, 1.1), 'xXyzZ');
          }
          // under the overhang
          for (const sx of [-1, 1]) {
            const za = z;
            const zc = z - out * 0.42;
            const lo = Math.min(za, zc);
            const hi = Math.max(za, zc);
            const u = shade(WOOD.raw, 0.5);
            if (sx > 0) quad(r, [0, ry - 0.06, lo], [ex, ey - 0.06, lo], [ex, ey - 0.06, hi], [0, ry - 0.06, hi], u);
            else quad(r, [-ex, ey - 0.06, lo], [0, ry - 0.06, lo], [0, ry - 0.06, hi], [-ex, ey - 0.06, hi], u);
          }
        }
        const sag = 0.05 + 0.011 * dep * (0.6 + 0.8 * rng.next());
        for (let i = 0; i < r.pos.length; i += 3) {
          const up = Math.min(1, Math.max(0, (r.pos[i + 1]! - ey) / rise));
          const t = Math.min(1, Math.max(0, (r.pos[i + 2]! - zb) / (zf - zb)));
          r.pos[i + 1] = r.pos[i + 1]! - sag * up * Math.sin(t * Math.PI);
        }
        m.merge(r);
      }
      if (s.chimney) {
        const [cx, cz] = flueOf(s.room, w, dep);
        const cy = roofY(cx);
        slab(m, cx, cy + 0.02, cz, 0.42, 0.24, 0.42, IRON, 'xXYzZ', 0.3);
        m.cyl(cx, cy, ridge + 1.3, cz, 0.12, 0.12, 7, IRON, 0.4);
        m.cyl(cx, ridge + 0.55, ridge + 0.6, cz, 0.15, 0.15, 7, shade(IRON, 1.3), 0.4);
        m.cyl(cx, ridge + 1.36, ridge + 1.52, cz, 0.23, 0.05, 7, IRON, 0.4);
      }

      // ---- porch: raised in a builder of its own, let settle, then set against the wall
      let made: PorchMade | null = null;
      if (porch !== 'none' && deck > 0) {
        const pr = new Rng((s.seed ?? 1) * 419 + 3);
        const b = new MeshBuilder();
        const kind = balcony ? 'balcony' : 'roof';
        const head = two ? 2.98 : Math.min(2.52, h - 0.8);
        const cover = s.cover ?? (tinRoof ? 'tin' : pr.pick(['shingle', 'shingle', 'board', 'tin'] as const));
        made = raisePorch(b, { w, deck, fl, head, kind, post: s.porchCol === undefined ? trim : aged(s.porchCol, 0.1), finish: fin, cover, roof: cover === 'shingle' ? roofCol : undefined, seed: s.seed ?? 1, bays: s.insides ? 3 : undefined });
        const [l, r, top] = [-w / 2 - 0.34, w / 2 + 0.34, kind === 'balcony' ? made.edgeY : made.wallY - 0.1];
        d.awning(x, z, yaw, gy, [l, r, top], [l, r, made.edgeY], made.edgeZ);
        settle(b, -w / 2, w / 2, fl + 0.4, fl + head, kind === 'balcony' ? 0.03 : 0.035 + 0.05 * pr.next(), (pr.next() - 0.5) * 0.012);
        if (s.room === 'saloon') porchShade(b, 0, 0);
        m.merge(b);
        const by = rng.chance(0.5) ? -1 : 1;
        if (!lit || !wallLamp(d, m, by * (doorHalf + 0.12), fl + 2.15, 0.05)) lantern(d, m, by * (doorHalf + 0.5), made.hookY - 0.35, made.beamZ - 0.32, lit > 0);
      }

      // ---- sign
      if (s.sign) {
        // over the porch roof, where the street can read it, and no taller than the front that carries it
        const foot = s.front && made && !two ? made.wallY + 0.12 : 0;
        const room = s.front ? h + s.front - 0.42 - foot : Infinity;
        // (a gable front with no porch, the livery's: a smaller one up in the gable, over the loft's window.
        // At 3 m it hung across the head of a barn door.)
        const bare = !s.front && two && !made;
        const sw = Math.min(w * 0.82, Math.max(3.2, s.sign.length * 0.42), room * 4, bare ? 3.6 : Infinity);
        const sh = sw / 4;
        const up = fl + 5.45 + sh / 2;
        const gable = bare && (w / 2) * (1 - (up + sh / 2 + 0.1 - h) / (ridge - h)) > sw / 2 + 0.2;
        const sy = s.front ? (foot ? foot + (room > sh ? (room - sh) / 2 : 0) + sh / 2 : h + (s.front - sh) / 2 + 0.06) : gable ? up : two ? fl + 3.0 : made ? made.edgeY + 0.16 + sh / 2 : h - sh / 2 - 0.2;
        const sz = s.front ? 0.1 : made && !two ? made.edgeZ - 0.22 : 0.12;
        m.box(0, sy, sz - 0.04, sw + 0.16, sh + 0.16, 0.07, shade(trim, 0.6), 0);
        if (!s.front && made && !two)
          // stood on the edge of the porch roof on two legs, each braced back to the slope behind it
          for (const sx of [-1, 1]) {
            const lx = sx * sw * 0.36;
            baulk(m, [lx, made.edgeY - 0.06, sz - 0.11], [lx, sy + sh / 2, sz - 0.11], 0.09, 0.07, shade(trim, 0.8), { caps: 2, seed: 2 });
            baulk(m, [lx, sy + sh * 0.3, sz - 0.14], [lx, made.edgeY + 0.12, sz - 0.95], 0.07, 0.07, shade(trim, 0.74), { caps: 0, seed: 3 });
          }
        d.sign(m, s.sign, 0, sy, sz + 0.005, sw, sh, { bg: s.signBg, sub: s.signSub });
      }
    },
    gy,
  );
  // ---- collision: the body (or its walls, and the room in them), the boardwalk
  const body = (): void => {
    d.solid(x, z, yaw, gy, 0, (h - 1) / 2, -dep / 2, w / 2, (h + 1) / 2, dep / 2);
    gableSolid(d, x, z, yaw, gy, w, dep, h, h - 0.3);
  };
  const hollowed = (): void => {
    if (!inside) return;
    hollowSolids(d, inside);
    if (two && s.porch === 'balcony') {
      // its balcony can be walked out on: a floor, and the rail round it
      d.solid(x, z, yaw, gy, 0, BALCONY_Y - 0.09, deck / 2, w / 2 + 0.3, 0.09, deck / 2);
      d.rails(x, z, yaw, gy, 0, BALCONY_Y + 0.5, deck - 0.05, w / 2 + 0.3, 0.5, 0.06, [0.14, 0.94], 0.04);
      for (const sx of [-1, 1]) d.rails(x, z, yaw, gy, sx * (w / 2 + 0.24), BALCONY_Y + 0.5, deck / 2, 0.06, 0.5, deck / 2, [0.14, 0.94], 0.04);
    }
  };
  if (inside && s.insides) {
    d.stampOnly(body);
    d.withCoat(hollowed);
    s.insides(inside);
  } else if (inside) {
    hollowed();
    oldRoom(d, inside, hollow(d, inside));
  } else body();
  if (s.front) {
    // the false front stands up past the roof: a wall to its top, and its crown
    const top = h + s.front;
    d.solid(x, z, yaw, gy, 0, (h + top) / 2, -0.09, w / 2, s.front / 2, 0.09);
    if (s.frontStyle === 'stepped') d.solid(x, z, yaw, gy, 0, top + 0.4, -0.09, (w / 2) * STEP, 0.4, 0.09);
    if (s.frontStyle === 'peak') d.prism(x, z, yaw, gy, [[-w / 2, top], [w / 2, top], [0, top + 1.3]], -0.18, 0);
  }
  if (deck > 0) {
    d.solid(x, z, yaw, gy, 0, fl / 2 - 0.3, deck / 2, w / 2 + 0.45, fl / 2 + 0.3, deck / 2);
    // the treads, so a boot lands on them and not in them
    for (const { y: ty, from, to } of treads(fl, deck, flight)) d.solid(x, z, yaw, gy, 0, ty / 2 - 0.2, (from + to) / 2, stepW / 2, ty / 2 + 0.2, (to - from) / 2);
  }
}
