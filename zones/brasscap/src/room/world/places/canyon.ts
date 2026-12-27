// Down in the Sorrow: Brasscap Halt on the line, and the Long Drop that
// hangs its cage off the rim above it.
import { haltStages } from './halt-stages.ts';
import { LONG_DROP, WINDING } from '../place-data.ts';
export { LONG_DROP, WINDING } from '../place-data.ts';
import * as THREE from 'three';
import { baulk, planks, plate, quad, tbox, trod } from '../props/joinery.ts';
import { stationEquipment } from '../props/rolling-stops.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { GROUPS_GUARD_FENCE } from '../../../cuts/solids.ts';
import type { GROUPS_WORLD } from '../../../cuts/types.ts';
import type { Dresser } from '../dress.ts';
import { haltWindows } from '../rail-fixtures.ts';
import { nameBoard } from './boards.ts';
import { longDropWay } from './halt-way.ts';
import { trackPath } from '../layout.ts';
import { nearestTrackS, trackFrame } from '../rail.ts';
import type { Railroad } from '../rail.ts';
import type { KeepOut } from '../scatter.ts';
import { PLATFORM, deckRail, luggageTruck, noticeBoard, platform, platformFloor, stationHouse, stationWire } from './halt.ts';
import { WOOD, barrel, bench, crate, lampPost, lanternBody, made, waterTower } from '../props/town.ts';

/** Down in the canyon's shade a lamp is the brightest thing there is: it throws further than one on the mesa in the sun. */
const DEEP_LAMP = 20;

const IRON: Col = 0x2f2c2a;
const PLANK: Col = 0x58392f;
const TIMBER: Col = 0x3c2421;
/** A flight of steps: its treads, and the timber either side of them. */
const TREAD: Col = 0x80624a;
const STRINGER: Col = 0x6d5540;

type Frame = ReturnType<typeof trackFrame>;

/** World position of a point given in a frame's local space (x right of heading, z along it). */
function loc(f: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}

/**
 * A flight of steps from (x, z) at height yTop, going down along `yaw` until
 * it meets the ground. Solid, between two stringers, with a hand rail either side
 * (`held`: the hand rails stop a body too, and nobody vaults them, for a stair one is led to along a rail; `cut`: the
 * one on the left, as one looks down, ends this far short of the foot, clear of what stands there).
 */
export function stairs(d: Dresser, x: number, z: number, yaw: number, yTop: number, width = 2, maxSteps = 40, { held = false, rise: RISE = 0.24, cut = 0 } = {}): void {
  const RUN = 0.34;
  const g = d.ground;
  const fr = { x, z, yaw };
  let n = 0;
  for (; n < maxSteps; n++) {
    const [wx, wz] = loc(fr, 0, (n + 0.5) * RUN);
    if (yTop - (n + 1) * RISE <= g.heightAt(wx, wz) + 0.05) break;
  }
  n = Math.max(1, n);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // treads with a nose to them, hollowed pale down the middle by the boots
      for (let i = 0; i < n; i++) {
        const y = -(i + 1) * RISE;
        const z0 = i * RUN - 0.03;
        const z1 = (i + 1) * RUN + 0.03;
        const c = shade(TREAD, 0.82 + 0.3 * hash1(i * 3.1 + x));
        const worn = shade(mixCol(c, WOOD.grey, 0.3), 1.14);
        const w = width / 2 - 0.04;
        m.grainPush(1, 1, 0, 0);
        for (const [a, b, ca, cb] of [
          [-w, 0, c, worn],
          [0, w, worn, c],
        ] as const) {
          quad(m, [a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0], ca, cb, shade(cb, 0.86), shade(ca, 0.86));
          quad(m, [a, y - 0.06, z1], [b, y - 0.06, z1], [b, y, z1], [a, y, z1], shade(ca, 0.62), shade(cb, 0.62), shade(cb, 1.02), shade(ca, 1.02));
        }
        quad(m, [-w, y - 0.06, z0], [w, y - 0.06, z0], [w, y - 0.06, z1], [-w, y - 0.06, z1], shade(c, 0.4));
        m.grainPop();
      }
      const zEnd = n * RUN;
      const yEnd = -n * RISE;
      const slope = yEnd / zEnd;
      for (const sx of [-1, 1]) {
        const rx = (sx * width) / 2;
        baulk(m, [rx, -0.16, -0.05], [rx, yEnd - 0.16, zEnd], 0.08, 0.3, shade(STRINGER, 0.96), { seed: 5 + sx, caps: 3 });
        baulk(m, [rx, yEnd - 0.5, zEnd * 0.5], [rx, yEnd / 2 - 0.28, zEnd * 0.5], 0.12, 0.12, shade(STRINGER, 0.8), { seed: 8 + sx, caps: 0 });
        // a hand rail each side, its newels bolted to the stringer
        const far = zEnd - (sx < 0 ? cut : 0);
        const posts = Math.max(1, Math.round(far / 1.5));
        for (let i = 0; i <= posts; i++) {
          const z = 0.1 + ((far - 0.2) * i) / posts;
          baulk(m, [rx, z * slope - 0.24, z], [rx, z * slope + 1.02, z], 0.1, 0.1, STRINGER, { seed: 11 + i, up: [0, 0, 1], arris: true, caps: 2, k0: 0.76, k1: 1.1 });
          plate(m, [rx + sx * 0.052, z * slope - 0.14, z], [sx, 0, 0], [0, 0, 1], 0.08, 0.14, 2);
        }
        baulk(m, [rx, 0.94, 0.02], [rx, far * slope + 0.94, far + 0.02], 0.07, 0.11, shade(STRINGER, 1.14), { seed: 17 + sx, caps: 3 });
        baulk(m, [rx, 0.44, 0.1], [rx, far * slope + 0.44, far - 0.1], 0.045, 0.1, shade(STRINGER, 0.96), { seed: 19 + sx, caps: 0 });
      }
    },
    yTop,
  );
  for (let i = 0; i < n; i++) d.solid(x, z, yaw, yTop, 0, -(i + 1) * RISE - 0.3, (i + 0.5) * RUN, width / 2, 0.3, RUN / 2 + 0.02);
  if (!held) return;
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan2(RISE, RUN), yaw, 0, 'YXZ'));
  for (const sx of [-1, 1]) {
    const at = (z: number): [number, number] => loc(fr, (sx * width) / 2, z);
    const far = n * RUN - (sx < 0 ? cut : 0);
    const low = (far * RISE) / RUN;
    const [[ax, az], [rx, rz], [ex, ez]] = [at(0), at(far / 2), at(far)];
    d.physics.addBox(new THREE.Vector3(rx, yTop - low / 2 + 0.48, rz), new THREE.Vector3(0.05, 0.42, Math.hypot(far, low) / 2), turn, GROUPS_GUARD_FENCE, {
      a: [ax, yTop, az],
      b: [ex, yTop - low, ez],
      rails: [[0.5, 0.38, 0.05], [0.95, 0.95, 0.055]],
      stakes: [],
    });
  }
}

/** A run of post-and-rail along local z at x, from z0 to z1, standing on y. */
function railing(m: MeshBuilder, x: number, y: number, z0: number, z1: number, col: Col = TIMBER, h = 1.05): void {
  const n = Math.max(1, Math.round(Math.abs(z1 - z0) / 2.3));
  for (let i = 0; i <= n; i++) m.box(x, y + h / 2, z0 + ((z1 - z0) * i) / n, 0.1, h, 0.1, col, 0);
  m.box(x, y + h, (z0 + z1) / 2, 0.08, 0.08, Math.abs(z1 - z0) + 0.1, shade(col, 1.15), 0);
  m.box(x, y + h * 0.5, (z0 + z1) / 2, 0.05, 0.07, Math.abs(z1 - z0), shade(col, 0.9), 0);
}

// ====================================================================== Brasscap Halt

export function buildHalt(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const s0 = nearestTrackS(264, 206);
  stationEquipment(d, s0, -1);
  const f = trackFrame(s0);
  const { floor: DECK, x0: X0, x1: X1, z0: Z0, z1: Z1 } = PLATFORM;
  const top = f.y + DECK;

  // ---- the platform: a strip that follows the curve of the line, a hand's width off the cars, and a square yard behind it
  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      platform(m, f, s0, (x, z) => g.heightAt(...loc(f, x, z)) - f.y);
      // rails round the open sides (gaps for the two stairs)
      deckRail(m, [X0 + 0.08, Z0 + 0.08], [X0 + 0.08, -7.2], DECK);
      deckRail(m, [X0 + 0.08, -4.8], [X0 + 0.08, Z1 - 0.08], DECK);
      deckRail(m, [X0 + 0.08, Z0 + 0.08], [X1 - 0.2, Z0 + 0.08], DECK);
      // (the south stair goes down from the very corner: the west rail leads to it. It stood 3 m along,
      // and whoever crossed the yard ended in the corner, behind a rail to the waist)
      deckRail(m, [-13.22, Z1 - 0.08], [X1 - 0.2, Z1 - 0.08], DECK);

      // ---- furniture
      // Leave a walking lane past the near leg of the notice board.
      bench(m, -7.6, -6.05, Math.PI / 2, DECK);
      bench(m, -7.6, 4.6, Math.PI / 2, DECK);
      crate(m, -11.3, 9.5, DECK, 0.9, 0.2);
      // (small, and close by its neighbours: the gang's ties and the line's goods are stacked from -10.1 on)
      crate(m, -10.45, 9.7, DECK, 0.5, 0.1);
      crate(m, -11.1, 9.6, DECK + 0.9, 0.6, 0.5);
      barrel(m, -12.4, 9.7, DECK);
      barrel(m, -12.3, 8.9, DECK);
      barrel(m, -7.0, 9.4, DECK);
      crate(m, -4.9, 12.6, DECK, 0.8, 0.1, WOOD.raw);
      crate(m, -5.4, 13.6, DECK, 0.6, 0.7);
      barrel(m, -4.4, -13.2, DECK);
      m.push().translate(-3.9, DECK, -11.2).rotate(0, -0.25, 0);
      luggageTruck(m);
      m.pop();
      m.push().translate(-7.9, DECK, -9.2).rotate(0, Math.PI / 2, 0);
      noticeBoard(d, m);
      m.pop();
      longDropWay(d, m.push().translate(0, DECK, 0));
      m.pop();
      stationWire(d, m, f);
      // lamps along the back of the strip
      for (const z of [-4.2, 6.6]) lampPost(d, m.push().translate(-6.1, DECK, z), 0, 0, false, DEEP_LAMP), m.pop();
      // name boards at both ends, lettered for the driver and for the platform. The board itself, 14 cm
      // thick, is in rolling-stops.ts: the lettering stands clear of it, both sides
      for (const z of [-15.2, 15.2]) {
        m.push().translate(-4.2, DECK, z);
        for (const sx of [-1, 1]) baulk(m, [sx * 1.5, -0.1, 0], [sx * 1.5, 2.5, 0], 0.12, 0.12, WOOD.dark, { up: [0, 0, 1], arris: true, k0: 0.7, k1: 1.1 });
        for (const turn of [0, Math.PI]) {
          m.push().rotate(0, turn, 0);
          d.sign(m, 'BRASSCAP HALT', 0, 2.05, 0.08, 3.2, 0.7, { bg: '#e8dcc0', ink: '#2c2420', border: '#2c2420' });
          m.pop();
        }
        m.pop();
      }
    },
    f.y,
  );
  platformFloor(d, f, s0);
  haltStages(d, f);
  // rails are solid too; the back ones stand over near four metres of air, so there they are guards: a horse does not try to jump them
  d.rails(f.x, f.z, f.yaw, f.y, X0 + 0.08, DECK + 0.55, (Z0 - 7.2) / 2, 0.07, 0.55, (-7.2 - Z0) / 2, [0.52, 0.99], 0.065, GROUPS_GUARD_FENCE);
  d.rails(f.x, f.z, f.yaw, f.y, X0 + 0.08, DECK + 0.55, (Z1 - 4.8) / 2, 0.07, 0.55, (Z1 + 4.8) / 2, [0.52, 0.99], 0.065, GROUPS_GUARD_FENCE);
  d.rails(f.x, f.z, f.yaw, f.y, (X0 + X1) / 2, DECK + 0.55, Z0 + 0.08, (X1 - X0) / 2, 0.55, 0.07, [0.52, 0.99], 0.065);
  d.rails(f.x, f.z, f.yaw, f.y, (-13.22 + X1) / 2, DECK + 0.55, Z1 - 0.08, (X1 + 13.22) / 2, 0.55, 0.07, [0.52, 0.99], 0.065);

  // ---- the station house, facing the line
  const [bx, bz] = loc(f, -8.3, -0.8);
  stationHouse(d, bx, bz, f.yaw + Math.PI / 2, top - 0.3);
  d.place(bx, bz, f.yaw + Math.PI / 2, (m) => d.retire.record('brasscap_halt', m, () => haltWindows(m, false)), top - 0.3);

  // ---- ways down: off the back toward the Long Drop, and off the south end
  let [sx, sz] = loc(f, X0, -6);
  // (to the landing of the lift's own stair, LIFT_LANDING, and no further: the two ran through each other)
  stairs(d, sx, sz, f.yaw - Math.PI / 2, top, 2.2, 5, { held: true, rise: (top - LONG_DROP.bottom - LIFT_LANDING.y) / 6, cut: 0.4 });
  // (nearly four metres down: two easy flights, and a landing between them)
  const down = { held: true, rise: 0.21 };
  const [N1, LAND, W] = [9, 1.2, 2.2];
  const ly = top - N1 * down.rise;
  const lz = Z1 + N1 * 0.34;
  [sx, sz] = loc(f, -14.4, Z1);
  stairs(d, sx, sz, f.yaw, top, W, N1, down);
  [sx, sz] = loc(f, -14.4, lz);
  const foot = [-1, 1].map((s) => g.heightAt(...loc(f, -14.4 + s, lz + LAND / 2)) - ly);
  d.place(
    sx,
    sz,
    f.yaw,
    (m) => {
      planks(m, [-W / 2, 0, 0], [0, 0, LAND], [W, 0, 0], TREAD, 31, { bw: 0.24, gap: 0.015, th: 0.06, ends: 3, edges: true, under: true });
      for (const [i, sgn] of [-1, 1].entries()) {
        deckRail(m, [(sgn * W) / 2, 0.06], [(sgn * W) / 2, LAND - 0.06], 0);
        baulk(m, [(sgn * W) / 2, -0.15, 0], [(sgn * W) / 2, -0.15, LAND], 0.09, 0.2, STRINGER, { seed: 41 + i, caps: 3 });
        for (const z of [0.12, LAND - 0.12]) baulk(m, [sgn * 0.95, foot[i]! - 0.3, z], [sgn * 0.95, -0.06, z], 0.16, 0.16, shade(STRINGER, 0.9), { seed: 43 + i, up: [0, 0, 1], arris: true, caps: 0 });
      }
    },
    ly,
  );
  d.solid(sx, sz, f.yaw, ly, 0, -0.3, LAND / 2, W / 2, 0.3, LAND / 2);
  for (const sgn of [-1, 1]) d.rails(sx, sz, f.yaw, ly, (sgn * W) / 2, 0.55, LAND / 2, 0.07, 0.55, LAND / 2, [0.52, 0.99], 0.065);
  [sx, sz] = loc(f, -14.4, lz + LAND);
  stairs(d, sx, sz, f.yaw, ly, W, 40, down);

  // ---- water for the engine, and a signal to say the line is hers
  const [wx, wz] = loc(f, -7.2, 27);
  waterTower(d, wx, wz);
  keep.push({ x: wx, z: wz, r: 5 });
  const fsig = trackFrame(s0 - 26);
  d.place(
    fsig.x,
    fsig.z,
    fsig.yaw,
    (m) => {
      const x = -3.4;
      m.rod([x, -2.5, 0], [x, 6.6, 0], 0.13, 0.09, 5, 0xd8ccb4, 0);
      m.box(x, 6.75, 0, 0.2, 0.12, 0.2, IRON, 0.3);
      // the arm, dropped to "clear"
      m.push().translate(x, 5.9, 0.12).rotate(0, 0, -0.6);
      m.box(0.75, 0, 0, 1.5, 0.26, 0.05, 0xb53a2a, 0.1);
      m.box(1.3, 0, 0.005, 0.14, 0.26, 0.05, 0xe8dcc0, 0);
      m.pop();
      m.box(x - 0.22, 5.9, 0.12, 0.2, 0.3, 0.14, IRON, 0.3);
      m.box(x - 0.22, 5.9, 0.2, 0.12, 0.12, 0.04, [0.6, 4.5, 1.6], 0);
      // ladder up the post
      for (let y = -0.5; y < 5.4; y += 0.4) m.box(x, y, -0.16, 0.36, 0.04, 0.04, IRON, 0.2);
    },
    fsig.y,
  );
  keep.push({ x: f.x - Math.cos(f.yaw) * 9, z: f.z + Math.sin(f.yaw) * 9, r: 20 });
}

// ====================================================================== The Long Drop

/**
 * Lamps along the line where it runs in the open: a switchman's lantern on a
 * post every forty yards of grade and trestle, left burning for the night
 * freight. They are what the canyon floor is lit by once the sun is off it.
 */
export function buildLineLamps(d: Dresser, rail: Railroad): void {
  const L = trackPath().length;
  const halt = nearestTrackS(264, 206);
  let n = 0;
  for (let s = 6; s < L; s += 34) {
    const k = rail.kindAt(s);
    if (k === 'tunnel' || rail.kindAt(s - 7) === 'tunnel' || rail.kindAt(s + 7) === 'tunnel') continue;
    // the Halt has its own
    if (Math.abs(s - halt) < 30) continue;
    const f = trackFrame(s);
    const side = n++ % 2 ? 1 : -1;
    const [x, z] = loc(f, side * (k === 'trestle' ? 2.5 : 3.0), 0);
    const y = k === 'trestle' ? f.y - 0.2 : d.ground.heightAt(x, z);
    // on the grade the arm reaches in over the ballast; on a trestle it lies along the walk, clear of the cars
    const yaw = k === 'trestle' ? f.yaw + Math.PI / 2 : f.yaw + (side > 0 ? Math.PI : 0);
    d.place(
      x,
      z,
      yaw,
      (m) => {
        lampPost(d, m, 0, 0, true, DEEP_LAMP);
        m.box(0, 1.45, 0.085, 0.46, 0.28, 0.03, 0xd8ccb4, 0);
        tbox(m, 0, 0.25, 0, 0.3, 0.5, 0.3, shade(TIMBER, 0.8));
      },
      y,
    );
    if (k !== 'trestle') d.post(x, y, z, 0.14, 3);
  }
}

/**
 * Where the stair from the platform's back and the stair up to the cage meet, from the middle of the lift's foot: a
 * landing with a rail round it, and a third flight from it down to the ground. The two flights crossed in the air,
 * each with its hand rails drawn across the other, and one walked through them all: a newcomer stepped off the side
 * and was half a minute under the platform finding the way up.
 */
const LIFT_LANDING = { x0: -1.95, x1: 1.25, z0: 2.3 + 8 * 0.34, z1: 6.62, y: -9 * 0.24, down: -1.15, width: 1.6 } as const;

export function buildLongDrop(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const X = LONG_DROP.x;
  const ZR = 160; // the pier's root, on the rim
  const ry = g.heightAt(X, ZR - 1);
  const DT = 0.42; // deck top above the rim
  LONG_DROP.top = ry + DT;
  const TIP = LONG_DROP.z - ZR - 1.4; // the deck stops at the cage's edge
  const CAGE = LONG_DROP.z - ZR;

  d.place(
    X,
    ZR,
    0,
    (m) => {
      // ---- the pier: two great stringers and a plank deck out over nothing
      for (const sx of [-1, 1]) tbox(m, sx * 1.25, DT - 0.34, (TIP - 3) / 2, 0.34, 0.5, TIP + 3, shade(TIMBER, 0.9));
      const np = Math.round((TIP + 3) / 0.36);
      for (let k = 0; k < np; k++) {
        const z = -3 + (k + 0.5) * ((TIP + 3) / np);
        tbox(m, 0, DT - 0.05, z, 3.3, 0.1, (TIP + 3) / np - 0.02, shade(PLANK, 0.76 + 0.32 * hash1(k * 4.3)));
      }
      for (let z = 1.5; z < TIP; z += 3.0) tbox(m, 0, DT - 0.62, z, 3.6, 0.2, 0.24, TIMBER);
      railing(m, -1.6, DT, -3, TIP - 0.1, TIMBER, 1.1);
      railing(m, 1.6, DT, -3, TIP - 0.1, TIMBER, 1.1);

      // ---- the mast on the rim, and the iron stays that hold the pier up
      const MH = 17;
      for (const sx of [-1, 1]) {
        trod(m, [sx * 3.4, -0.6, 0.6], [sx * 0.25, MH, 0.6], 0.28, 0.2, TIMBER);
        trod(m, [sx * 3.4, -0.4, 0.6], [sx * 5.2, -0.4, -6], 0.1, 0.1, TIMBER);
      }
      tbox(m, 0, MH * 0.52, 0.6, 3.3, 0.3, 0.3, shade(TIMBER, 1.1));
      m.box(0, MH + 0.1, 0.6, 1.0, 0.5, 0.6, IRON, 0.3);
      for (const z of [8, 14, 20, TIP - 0.6]) {
        for (const sx of [-1, 1]) m.rod([sx * 0.2, MH, 0.6], [sx * 1.55, DT - 0.2, z], 0.035, 0.035, 4, IRON, 0.4);
      }
      // back stays to deadmen buried inland
      for (const sx of [-1, 1]) {
        m.rod([sx * 0.2, MH, 0.6], [sx * 4.5, -0.3, -13], 0.04, 0.04, 4, IRON, 0.4);
        m.box(sx * 4.5, 0, -13, 0.7, 0.6, 0.7, 0x6b5a4c, 0);
      }

      // ---- raking struts down to the first ledge of the wall
      for (const [zt, zf] of [
        [7.5, 4.6],
        [13.5, 5.6],
      ] as [number, number][]) {
        for (const sx of [-1, 1]) {
          const fy = g.heightAt(X + sx * 1.3, ZR + zf) - ry;
          trod(m, [sx * 1.3, DT - 0.6, zt], [sx * 1.5, fy - 0.5, zf], 0.2, 0.24, shade(TIMBER, 0.85));
        }
        const fy = g.heightAt(X, ZR + zf) - ry;
        for (let k = 1; k < 4; k++) {
          const u = k / 4;
          const y = DT - 0.6 + (fy - 0.5 - (DT - 0.6)) * u;
          tbox(m, 0, y, zt + (zf - zt) * u, 2.9, 0.16, 0.16, TIMBER);
        }
      }

      // ---- the headframe at the tip: a gallows over the cage, the sheave in its jaws
      const HH = 6.2;
      // (dark, as the pier is: seen from town it has the red wall behind it, and red timber was lost there)
      const gallows = made(m, 'lift_gallows', 0, DT, CAGE, 0, undefined, [0.5, 0.46, 0.5]);
      for (const sx of [-1, 1]) {
        // stays from the mast to the jib's nose
        m.rod([sx * 0.2, MH, 0.6], [sx * 1.2, DT + HH + 0.24, CAGE + 1.7], 0.03, 0.03, 4, IRON, 0.4);
        // guide wires all the way to the canyon floor
        m.rod([sx * 1.32, DT + HH - 0.2, CAGE], [sx * 1.32, LONG_DROP.bottom - ry - 0.5, CAGE], 0.03, 0.03, 4, IRON, 0.4);
        if (gallows) continue;
        tbox(m, sx * 1.55, DT + HH / 2, TIP - 0.2, 0.3, HH, 0.3, TIMBER);
        tbox(m, sx * 1.55, DT + HH / 2, TIP - 2.6, 0.26, HH, 0.26, TIMBER);
        tbox(m, sx * 1.2, DT + HH, CAGE - 1.2, 0.3, 0.36, 6.2, shade(TIMBER, 1.1));
        trod(m, [sx * 1.55, DT + 2.8, TIP - 0.2], [sx * 1.2, DT + HH - 0.2, CAGE + 1.5], 0.12, 0.12, shade(TIMBER, 0.85));
      }
      if (!gallows) for (const z of [TIP - 0.2, TIP - 2.6, CAGE + 1.7]) tbox(m, 0, DT + HH, z, 3.0, 0.28, 0.28, TIMBER);
      // the hoist rope: over the wheel (game/rides.ts turns it, and the drum), then back to the drum on the rim
      const { wheel, drum } = WINDING;
      const R = wheel.r + 0.02;
      const at = (y: number, z: number): [number, number, number] => [0, DT + y, CAGE + z];
      const run: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) run.push(at(wheel.y + R * Math.sin((i / 8) * 1.76), wheel.z + R * Math.cos((i / 8) * 1.76)));
      const [y0, z0] = [run[8]![1] - DT, run[8]![2] - CAGE];
      for (let i = 1; i <= 6; i++) run.push(at(y0 + ((drum.y + 0.98 * drum.r - y0) * i) / 6 - 0.3 * 4 * (i / 6) * (1 - i / 6), z0 + ((drum.z - 0.19 * drum.r - z0) * i) / 6));
      for (let i = 1; i < run.length; i++) m.rod(run[i - 1]!, run[i]!, 0.022, 0.022, 4, 0x6e5a3e, 0);
      // lamps at the root and under the headframe
      lampPost(d, m.push().translate(-1.9, 0, -2.4), 0, 0, true, DEEP_LAMP), m.pop();
      lanternBody(m, 0, DT + HH - 0.6, TIP - 1.4, true, 0.06, 1.5);
      d.lamps.push({ pos: m.xf(0, DT + HH - 0.8, TIP - 1.4), color: 0xffa040, radius: 14, flicker: 0.1 });
      // a painted board over the way in
      m.push().translate(0, DT + 3.4, -2.6);
      for (const sx of [-1, 1]) tbox(m, sx * 1.75, -1.5, 0, 0.2, 3.9, 0.2, TIMBER);
      m.push().rotate(0, Math.PI, 0);
      nameBoard(d, m, 'THE LONG DROP', 0, 0, 0.03, 3.5, 0.8, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'Brasscap Halt · 750 ft down' }, true);
      m.pop();
      m.pop();

      // ---- the winding engine: a drum on a timber bed, a boiler beside it
      m.push().translate(0, 0, -6.2);
      if (!made(m, 'lift_engine', 0, 0, 0, 0)) {
        m.box(0, 0.25, 0, 3.6, 0.5, 2.6, 0x6b5a4c, 0);
        for (const sx of [-1, 1]) tbox(m, sx * 1.3, 1.0, 0, 0.3, 1.2, 0.9, TIMBER);
      }
      if (!made(m, 'lift_boiler', 3.2, 0, 0.2, 0)) {
        m.cyl(3.2, 0.4, 2.6, 0.2, 0.8, 0.8, 10, IRON, 0.5);
        m.cyl(3.2, 2.6, 5.2, 0.2, 0.3, 0.18, 6, IRON, 0.4);
      }
      m.pop();
    },
    ry,
  );
  // the deck, its rails, the frame posts, the engine
  d.solid(X, ZR, 0, ry, 0, DT - 0.15, (TIP - 3) / 2, 1.65, 0.15, (TIP + 3) / 2);
  for (const sx of [-1, 1]) {
    d.rails(X, ZR, 0, ry, sx * 1.6, DT + 0.55, (TIP - 3) / 2, 0.07, 0.55, (TIP + 3) / 2, [0.55, 1.1], 0.04);
    d.solid(X, ZR, 0, ry, sx * 1.55, DT + 3.1, TIP - 0.2, 0.16, 3.1, 0.16);
    d.solid(X, ZR, 0, ry, sx * 1.55, DT + 3.1, TIP - 2.6, 0.14, 3.1, 0.14);
    d.post(X + sx * 3.4, ry - 0.6, ZR + 0.6, 0.3, 4);
  }
  d.solid(X, ZR, 0, ry, 0, 1.1, -6.2, 1.9, 1.1, 1.3);
  d.post(X + 3.2, ry, ZR - 6.0, 0.85, 3);
  keep.push({ x: X, z: ZR - 4, r: 11 });

  // ---- the foot: a landing stage on the canyon floor
  const by = LONG_DROP.bottom;
  d.place(
    X,
    LONG_DROP.z,
    0,
    (m) => {
      const HW = 2.3;
      const np = 12;
      for (let k = 0; k < np; k++) tbox(m, 0, -0.05, -HW + (k + 0.5) * ((2 * HW) / np), 2 * HW, 0.1, (2 * HW) / np - 0.02, shade(PLANK, 0.76 + 0.3 * hash1(k * 7.7 + 2)));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const gy = g.heightAt(X + sx * (HW - 0.2), LONG_DROP.z + sz * (HW - 0.2)) - by;
          tbox(m, sx * (HW - 0.2), (gy - 0.1) / 2 - 0.3, sz * (HW - 0.2), 0.26, Math.abs(gy) + 0.8, 0.26, TIMBER);
        }
        tbox(m, sx * (HW - 0.1), -0.22, 0, 0.2, 0.26, 2 * HW, TIMBER);
      }
      // buffers the cage settles onto
      for (const sx of [-1, 1]) m.box(sx * 0.7, 0.1, 0, 0.3, 0.2, 2.2, 0x3b2a20, 0);
      // rails all round but for the stair on the south, toward the station
      railing(m, -HW + 0.06, 0, -HW, HW);
      railing(m, HW - 0.06, 0, -HW, HW);
      m.push().rotate(0, Math.PI / 2, 0);
      railing(m, HW - 0.06, 0, -HW, HW);
      // (and on either side of the head of the stair)
      for (const s of [-1, 1]) railing(m, 0.06 - HW, 0, s * 1.25, s * HW);
      m.pop();
      lampPost(d, m.push().translate(HW + 0.4, -0.4, HW + 0.2), 0, 0, true, DEEP_LAMP), m.pop();
      m.push().translate(-HW - 0.2, 0, HW + 0.4).rotate(0, 0.35, 0);
      // Both faces carry words. Seat the lower edge of the board on the
      // posts instead of running them through the T and P on either side.
      for (const sx of [-1, 1]) tbox(m, sx * 1.2, 0.475, 0, 0.14, 1.75, 0.14, TIMBER);
      nameBoard(d, m, 'THE LONG DROP', 0, 1.75, 0.03, 2.7, 0.7, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'To Brasscap · Ring for the cage' }, true);
      m.pop();
    },
    by,
  );
  d.solid(X, LONG_DROP.z, 0, by, 0, -0.15, 0, 2.3, 0.15, 2.3);
  d.rails(X, LONG_DROP.z, 0, by, -2.24, 0.55, 0, 0.07, 0.55, 2.3, [0.525, 1.05], 0.04, GROUPS_GUARD_FENCE);
  d.rails(X, LONG_DROP.z, 0, by, 2.24, 0.55, 0, 0.07, 0.55, 2.3, [0.525, 1.05], 0.04, GROUPS_GUARD_FENCE);
  d.rails(X, LONG_DROP.z, 0, by, 0, 0.55, -2.24, 2.3, 0.55, 0.07, [0.525, 1.05], 0.04, GROUPS_GUARD_FENCE);
  for (const s of [-1, 1]) d.rails(X, LONG_DROP.z, 0, by, s * 1.775, 0.55, 2.24, 0.525, 0.55, 0.07, [0.525, 1.05], 0.04, GROUPS_GUARD_FENCE);
  stairs(d, X, LONG_DROP.z + 2.3, 0, by, 2.4, 8, { held: true });
  // ---- the landing half way down, where the stair from the platform comes in, and the flight on to the ground
  const L = LIFT_LANDING;
  const ly = by + L.y;
  const legs = [[L.x0 + 0.12, L.z0 + 0.12], [L.x0 + 0.12, L.z1 - 0.12], [L.x1 - 0.12, L.z0 + 0.12], [L.x1 - 0.12, L.z1 - 0.12]] as const;
  d.place(
    X,
    LONG_DROP.z,
    0,
    (m) => {
      planks(m, [L.x0, 0, L.z0], [0, 0, L.z1 - L.z0], [L.x1 - L.x0, 0, 0], TREAD, 37, { bw: 0.24, gap: 0.015, th: 0.06, ends: 3, edges: true, under: true });
      for (const [i, z] of [L.z0 + 0.05, L.z1 - 0.05].entries()) baulk(m, [L.x0, -0.15, z], [L.x1, -0.15, z], 0.09, 0.2, STRINGER, { seed: 51 + i, caps: 3 });
      for (const [i, [x, z]] of legs.entries()) baulk(m, [x, g.heightAt(X + x, LONG_DROP.z + z) - ly - 0.3, z], [x, -0.06, z], 0.16, 0.16, shade(STRINGER, 0.9), { seed: 53 + i, up: [0, 0, 1], arris: true, caps: 0 });
      deckRail(m, [L.x0 + 0.06, L.z0], [L.x0 + 0.06, L.z1], 0);
      deckRail(m, [L.x0 + 0.06, L.z0 + 0.04], [-1.2, L.z0 + 0.04], 0);
    },
    ly,
  );
  d.solid(X, LONG_DROP.z, 0, ly, (L.x0 + L.x1) / 2, -0.15, (L.z0 + L.z1) / 2, (L.x1 - L.x0) / 2, 0.15, (L.z1 - L.z0) / 2);
  d.rails(X, LONG_DROP.z, 0, ly, L.x0 + 0.06, 0.55, (L.z0 + L.z1) / 2, 0.07, 0.55, (L.z1 - L.z0) / 2, [0.52, 0.99], 0.065, GROUPS_GUARD_FENCE);
  d.rails(X, LONG_DROP.z, 0, ly, (L.x0 - 1.2) / 2, 0.55, L.z0 + 0.04, (-1.2 - L.x0) / 2, 0.55, 0.07, [0.52, 0.99], 0.065, GROUPS_GUARD_FENCE);
  stairs(d, X + L.down, LONG_DROP.z + L.z1, 0, ly, L.width, 40, { held: true });
  keep.push({ x: X, z: LONG_DROP.z + 2, r: 7 });
}
