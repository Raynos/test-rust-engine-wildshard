// Down in the Sorrow: Brasscap Halt on the line, and the Long Drop that
// hangs its cage off the rim above it.
import { baulk, tbox, trod } from '../props/joinery.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { trackPath } from '../layout.ts';
import { nearestTrackS, trackFrame } from '../rail.ts';
import type { Railroad } from '../rail.ts';
import type { KeepOut } from '../scatter.ts';
import { WOOD, barrel, bench, building, crate, lampPost, lanternBody, waterTower } from '../props/town.ts';

/** The Long Drop's shaft of air: where the cage hangs, and its two stops (floor heights). */
export const LONG_DROP = { x: 258, z: 187, top: 250.42, bottom: 22.6 };

/** Down in the canyon's shade a lamp is the brightest thing there is: it throws further than one on the mesa in the sun. */
const DEEP_LAMP = 20;

const IRON: Col = 0x2f2c2a;
const PLANK: Col = 0x58392f;
const TIMBER: Col = 0x3c2421;

type Frame = ReturnType<typeof trackFrame>;

/** World position of a point given in a frame's local space (x right of heading, z along it). */
function loc(f: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}

/**
 * A flight of steps from (x, z) at height yTop, going down along `yaw` until
 * it meets the ground. Solid, with stringers and a rail on one side.
 */
export function stairs(d: Dresser, x: number, z: number, yaw: number, yTop: number, width = 2, maxSteps = 40): void {
  const RISE = 0.24;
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
      for (let i = 0; i < n; i++) {
        const y = -(i + 1) * RISE;
        tbox(m, 0, y - 0.04, (i + 0.5) * RUN, width, 0.08, RUN + 0.04, shade(PLANK, 0.8 + 0.3 * hash1(i * 3.1 + x)));
      }
      const zEnd = n * RUN;
      const yEnd = -n * RISE;
      for (const sx of [-1, 1]) {
        baulk(m, [(sx * width) / 2, -0.2, 0], [(sx * width) / 2, yEnd - 0.2, zEnd], 0.09, 0.26, TIMBER);
        tbox(m, (sx * width) / 2, yEnd / 2 - 1.2, zEnd * 0.5, 0.12, Math.abs(yEnd) + 0.6, 0.12, TIMBER);
      }
      // hand rail
      const rx = width / 2;
      baulk(m, [rx, 0.95, 0], [rx, yEnd + 0.95, zEnd], 0.1, 0.07, shade(TIMBER, 1.2));
      for (let i = 0; i <= n; i += 4) tbox(m, rx, -i * RISE + 0.45, i * RUN, 0.08, 1.0, 0.08, TIMBER);
    },
    yTop,
  );
  for (let i = 0; i < n; i++) d.solid(x, z, yaw, yTop, 0, -(i + 1) * RISE - 0.3, (i + 0.5) * RUN, width / 2, 0.3, RUN / 2 + 0.02);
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
  const f = trackFrame(s0);
  const DECK = 1.15; // above the rail: level with the cars' end platforms
  const top = f.y + DECK;

  // ---- the trackside strip follows the curve of the line, a hand's width off the cars
  for (let i = -3; i <= 3; i++) {
    const fs: Frame = trackFrame(s0 + i * 4.4);
    d.place(
      fs.x,
      fs.z,
      fs.yaw,
      (m) => {
        for (let k = 0; k < 15; k++) {
          const z = -2.2 + (k + 0.5) * (4.4 / 15);
          tbox(m, -4.25, DECK - 0.05, z, 4.7, 0.1, 4.4 / 15 - 0.02, shade(PLANK, 0.78 + 0.3 * hash1(i * 17.3 + k * 3.7)));
        }
        // edge timber with a worn white line, and the joists
        tbox(m, -2.0, DECK - 0.2, 0, 0.24, 0.3, 4.5, shade(TIMBER, 0.9));
        m.box(-2.02, DECK + 0.005, 0, 0.16, 0.012, 4.5, 0xcfc3a4, 0);
        for (const lx of [-2.3, -4.3, -6.3]) {
          const [wx, wz] = loc(fs, lx, 0);
          const gy = Math.min(g.heightAt(wx, wz) - fs.y, DECK - 0.6);
          tbox(m, lx, (DECK - 0.15 + gy) / 2 - 0.15, 0, 0.2, DECK - 0.15 - gy + 0.3, 0.2, TIMBER);
        }
        tbox(m, -4.3, DECK - 0.24, 0, 4.2, 0.22, 0.2, TIMBER);
        trod(m, [-2.3, DECK - 0.4, 0], [-4.3, -1.2, 0], 0.05, 0.05, shade(TIMBER, 0.85));
        trod(m, [-6.3, DECK - 0.4, 0], [-4.3, -1.2, 0], 0.05, 0.05, shade(TIMBER, 0.85));
      },
      fs.y,
    );
    d.solid(fs.x, fs.z, fs.yaw, fs.y, -4.25, DECK - 0.15, 0, 2.35, 0.15, 2.4);
  }

  // ---- the yard deck behind it, square to the station house
  const X0 = -15.6;
  const X1 = -6.0;
  const Z0 = -10.5;
  const Z1 = 10.5;
  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      const nb = Math.round((X1 - X0) / 0.44);
      for (let k = 0; k < nb; k++) {
        const x = X0 + (k + 0.5) * ((X1 - X0) / nb);
        tbox(m, x, DECK - 0.05, 0, (X1 - X0) / nb - 0.02, 0.1, Z1 - Z0, shade(PLANK, 0.76 + 0.3 * hash1(k * 5.9)));
      }
      // the frame underneath: posts to the ground, girts and braces
      for (let ix = 0; ix < 4; ix++) {
        const x = X0 + 0.3 + (ix * (X1 - X0 - 0.6)) / 3;
        for (let iz = 0; iz < 6; iz++) {
          const z = Z0 + 0.3 + (iz * (Z1 - Z0 - 0.6)) / 5;
          const [wx, wz] = loc(f, x, z);
          const gy = Math.min(g.heightAt(wx, wz) - f.y, DECK - 0.8);
          tbox(m, x, (DECK - 0.15 + gy) / 2 - 0.2, z, 0.22, DECK - 0.15 - gy + 0.4, 0.22, shade(TIMBER, 0.85 + 0.2 * hash1(ix * 3 + iz)));
          if (iz < 5 && (ix === 0 || ix === 3)) {
            const z2 = Z0 + 0.3 + ((iz + 1) * (Z1 - Z0 - 0.6)) / 5;
            trod(m, [x, DECK - 0.4, z], [x, gy + 0.2, z2], 0.05, 0.05, shade(TIMBER, 0.8));
            trod(m, [x, gy + 0.2, z], [x, DECK - 0.4, z2], 0.05, 0.05, shade(TIMBER, 0.8));
          }
        }
        tbox(m, x, DECK - 0.26, 0, 0.2, 0.26, Z1 - Z0, TIMBER);
      }
      for (const z of [Z0 + 0.3, Z1 - 0.3]) tbox(m, (X0 + X1) / 2, -1.0, z, X1 - X0, 0.16, 0.12, shade(TIMBER, 0.9));
      // rails round the open sides (gaps for the two stairs)
      railing(m, X0 + 0.08, DECK, Z0, -7.2);
      railing(m, X0 + 0.08, DECK, -4.8, Z1);
      m.push().rotate(0, Math.PI / 2, 0);
      // (after the turn, local z runs along the old x)
      railing(m, -Z0 - 0.08, DECK, X0, X1 - 0.2);
      railing(m, -Z1 + 0.08, DECK, X0, -12.2);
      railing(m, -Z1 + 0.08, DECK, -9.8, X1 - 0.2);
      m.pop();

      // ---- furniture
      bench(m, -7.6, -6.6, Math.PI / 2, DECK);
      bench(m, -7.6, 4.6, Math.PI / 2, DECK);
      crate(m, -13.8, 8.6, DECK, 0.9, 0.2);
      crate(m, -12.7, 9.0, DECK, 0.7, -0.3);
      crate(m, -13.6, 8.7, DECK + 0.9, 0.6, 0.5);
      barrel(m, -11.6, 9.2, DECK);
      barrel(m, -14.6, 7.4, DECK);
      barrel(m, -7.0, 9.4, DECK);
      crate(m, -4.9, 12.6, DECK, 0.8, 0.1, WOOD.raw);
      crate(m, -5.4, 13.6, DECK, 0.6, 0.7);
      barrel(m, -4.4, -13.2, DECK);
      // a baggage barrow
      m.push().translate(-5.2, DECK, -9.2).rotate(0, 0.3, 0);
      tbox(m, 0, 0.62, 0, 1.0, 0.08, 1.9, PLANK);
      tbox(m, 0, 0.95, -0.92, 1.0, 0.7, 0.06, shade(PLANK, 0.9));
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 0.56, 0.34, 0.1).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.03, 0.03, 0, 0.34, 0.34, 8, WOOD.dark, 0);
        m.pop();
        m.rod([sx * 0.4, 0.62, 0.9], [sx * 0.42, 0.85, 1.7], 0.03, 0.03, 4, WOOD.dark, 0);
      }
      m.box(0, 0.86, 0, 0.7, 0.4, 0.5, 0x5a3a2a, 0.1);
      m.box(0.1, 1.15, 0.3, 0.5, 0.2, 0.36, 0x7a6a4a, 0);
      m.pop();
      // lamps along the back of the strip
      for (const z of [-13, -4.2, 6.6, 14.5]) lampPost(d, m.push().translate(-6.1, DECK, z), 0, 0, true, DEEP_LAMP), m.pop();
      // name boards at both ends, lettered for the driver and for the platform
      for (const [z, turn] of [
        [-15.2, Math.PI],
        [15.2, 0],
      ] as [number, number][]) {
        m.push().translate(-4.2, DECK, z).rotate(0, turn, 0);
        for (const sx of [-1, 1]) tbox(m, sx * 1.5, 1.25, 0, 0.12, 2.5, 0.12, WOOD.dark);
        d.sign(m, 'BRASSCAP HALT', 0, 2.05, 0.08, 3.2, 0.7, { bg: '#e8dcc0', ink: '#2c2420', border: '#2c2420' });
        m.push().rotate(0, Math.PI, 0);
        d.sign(m, 'BRASSCAP HALT', 0, 2.05, 0.08, 3.2, 0.7, { bg: '#e8dcc0', ink: '#2c2420', border: '#2c2420' });
        m.pop();
        m.pop();
      }
    },
    f.y,
  );
  d.solid(f.x, f.z, f.yaw, f.y, (X0 + X1) / 2, DECK - 0.15, 0, (X1 - X0) / 2, 0.15, (Z1 - Z0) / 2);
  // rails are solid too
  d.solid(f.x, f.z, f.yaw, f.y, X0 + 0.08, DECK + 0.55, (Z0 - 7.2) / 2, 0.07, 0.55, (-7.2 - Z0) / 2);
  d.solid(f.x, f.z, f.yaw, f.y, X0 + 0.08, DECK + 0.55, (Z1 - 4.8) / 2, 0.07, 0.55, (Z1 + 4.8) / 2);
  d.solid(f.x, f.z, f.yaw, f.y, (X0 + X1) / 2, DECK + 0.55, Z0 + 0.08, (X1 - X0) / 2, 0.55, 0.07);
  d.solid(f.x, f.z, f.yaw, f.y, (X0 - 12.2) / 2, DECK + 0.55, Z1 - 0.08, (-12.2 - X0) / 2, 0.55, 0.07);
  d.solid(f.x, f.z, f.yaw, f.y, (-9.8 + X1) / 2, DECK + 0.55, Z1 - 0.08, (X1 + 9.8) / 2, 0.55, 0.07);

  // ---- the station house, facing the line
  const [bx, bz] = loc(f, -8.3, -0.8);
  building(
    d,
    bx,
    bz,
    f.yaw + Math.PI / 2,
    { w: 11.5, d: 6.4, h: 3.6, wall: WOOD.white, trim: WOOD.green, roof: 0x6a3a2c, porch: 'roof', door: 'single', windows: 2, lit: 2, sign: 'Brasscap Halt', signSub: 'Brasscap & Sorrow R.R.', signBg: '#2c2420', chimney: true, deck: 0, seed: 31 },
    top - 0.3,
  );

  // ---- ways down: off the back toward the Long Drop, and off the south end
  let [sx, sz] = loc(f, X0, -6);
  stairs(d, sx, sz, f.yaw - Math.PI / 2, top, 2.2);
  [sx, sz] = loc(f, -11, Z1);
  stairs(d, sx, sz, f.yaw, top, 2.2);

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
      for (const sx of [-1, 1]) {
        tbox(m, sx * 1.55, DT + HH / 2, TIP - 0.2, 0.3, HH, 0.3, TIMBER);
        tbox(m, sx * 1.55, DT + HH / 2, TIP - 2.6, 0.26, HH, 0.26, TIMBER);
        // the jib reaching out over the cage, and its brace
        tbox(m, sx * 1.2, DT + HH, CAGE - 1.2, 0.3, 0.36, 6.2, shade(TIMBER, 1.1));
        trod(m, [sx * 1.55, DT + 2.8, TIP - 0.2], [sx * 1.2, DT + HH - 0.2, CAGE + 1.5], 0.12, 0.12, shade(TIMBER, 0.85));
        trod(m, [sx * 1.55, DT + 3.4, TIP - 2.6], [sx * 1.55, DT + HH - 0.3, TIP - 0.2], 0.09, 0.09, shade(TIMBER, 0.85));
        // stays from the mast to the jib's nose
        m.rod([sx * 0.2, MH, 0.6], [sx * 1.2, DT + HH + 0.2, CAGE + 1.7], 0.03, 0.03, 4, IRON, 0.4);
        // guide wires all the way to the canyon floor
        m.rod([sx * 1.32, DT + HH - 0.2, CAGE], [sx * 1.32, LONG_DROP.bottom - ry - 0.5, CAGE], 0.03, 0.03, 4, IRON, 0.4);
      }
      tbox(m, 0, DT + HH, TIP - 0.2, 3.4, 0.3, 0.3, TIMBER);
      tbox(m, 0, DT + HH, TIP - 2.6, 3.4, 0.26, 0.26, TIMBER);
      tbox(m, 0, DT + HH + 0.05, CAGE + 1.7, 2.7, 0.3, 0.3, TIMBER);
      // the sheave
      m.push().translate(0, DT + HH + 0.55, CAGE).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.1, 0.1, 0, 1.0, 1.0, 14, IRON, 0.5);
      m.cyl(0, -0.16, 0.16, 0, 0.82, 0.82, 14, 0x4a2a22, 0.2);
      m.cyl(0, -0.5, 0.5, 0, 0.12, 0.12, 6, IRON, 0.5);
      m.pop();
      for (const sx of [-1, 1]) m.box(sx * 0.5, DT + HH + 0.4, CAGE, 0.14, 0.7, 0.5, IRON, 0.3);
      // the hoist rope running back along the jib to the winding drum on the rim
      m.rod([0, DT + HH + 1.5, CAGE - 0.3], [0, 1.6, -5.2], 0.03, 0.03, 4, 0x8a7a5a, 0);
      // lamps at the root and under the headframe
      lampPost(d, m.push().translate(-1.9, 0, -2.4), 0, 0, true, DEEP_LAMP), m.pop();
      lanternBody(m, 0, DT + HH - 0.6, TIP - 1.4, true, 0.06, 1.5);
      d.lamps.push({ pos: m.xf(0, DT + HH - 0.8, TIP - 1.4), color: 0xffa040, radius: 14, flicker: 0.1 });
      // a painted board over the way in
      m.push().translate(0, DT + 3.4, -2.6);
      for (const sx of [-1, 1]) tbox(m, sx * 1.75, -1.5, 0, 0.2, 3.9, 0.2, TIMBER);
      m.push().rotate(0, Math.PI, 0);
      d.sign(m, 'THE LONG DROP', 0, 0, 0.08, 3.5, 0.8, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'Brasscap Halt · 750 ft down' });
      m.pop();
      m.pop();

      // ---- the winding engine: a drum on a timber bed, a boiler beside it
      m.push().translate(0, 0, -6.2);
      m.box(0, 0.25, 0, 3.6, 0.5, 2.6, 0x6b5a4c, 0);
      m.push().translate(0, 1.45, 0).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -1.0, 1.0, 0, 0.75, 0.75, 12, 0x8a7a5a, 0);
      m.cyl(0, -1.12, -1.0, 0, 1.05, 1.05, 12, IRON, 0.4);
      m.cyl(0, 1.0, 1.12, 0, 1.05, 1.05, 12, IRON, 0.4);
      m.pop();
      for (const sx of [-1, 1]) tbox(m, sx * 1.3, 1.0, 0, 0.3, 1.2, 0.9, TIMBER);
      m.push().translate(3.2, 0, 0.2);
      m.cyl(0, 0.4, 2.6, 0, 0.8, 0.8, 10, IRON, 0.5);
      m.cyl(0, 2.6, 2.95, 0, 0.8, 0.5, 10, IRON, 0.5);
      m.cyl(0, 2.9, 5.2, 0, 0.2, 0.18, 6, IRON, 0.4);
      m.box(0, 1.0, 0.82, 0.5, 0.4, 0.06, [5, 2.2, 0.6], 0);
      m.cyl(0, 1.3, 1.36, 0, 0.83, 0.83, 10, 0xb8893a, 0.55);
      m.cyl(0, 2.2, 2.26, 0, 0.83, 0.83, 10, 0xb8893a, 0.55);
      m.pop();
      m.pop();
    },
    ry,
  );
  // the deck, its rails, the frame posts, the engine
  d.solid(X, ZR, 0, ry, 0, DT - 0.15, (TIP - 3) / 2, 1.65, 0.15, (TIP + 3) / 2);
  for (const sx of [-1, 1]) {
    d.solid(X, ZR, 0, ry, sx * 1.6, DT + 0.55, (TIP - 3) / 2, 0.07, 0.55, (TIP + 3) / 2);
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
      // rails on three sides; open to the south, toward the station
      railing(m, -HW + 0.06, 0, -HW, HW);
      railing(m, HW - 0.06, 0, -HW, HW);
      m.push().rotate(0, Math.PI / 2, 0);
      railing(m, HW - 0.06, 0, -HW, HW);
      m.pop();
      lampPost(d, m.push().translate(HW + 0.4, -0.4, HW + 0.2), 0, 0, true, DEEP_LAMP), m.pop();
      m.push().translate(-HW - 0.2, 0, HW + 0.4).rotate(0, 0.35, 0);
      for (const sx of [-1, 1]) tbox(m, sx * 1.2, 0.9, 0, 0.14, 2.6, 0.14, TIMBER);
      d.sign(m, 'THE LONG DROP', 0, 1.75, 0.08, 2.7, 0.7, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'To Brasscap · Ring for the cage' });
      m.pop();
    },
    by,
  );
  d.solid(X, LONG_DROP.z, 0, by, 0, -0.15, 0, 2.3, 0.15, 2.3);
  d.solid(X, LONG_DROP.z, 0, by, -2.24, 0.55, 0, 0.07, 0.55, 2.3);
  d.solid(X, LONG_DROP.z, 0, by, 2.24, 0.55, 0, 0.07, 0.55, 2.3);
  d.solid(X, LONG_DROP.z, 0, by, 0, 0.55, -2.24, 2.3, 0.55, 0.07);
  stairs(d, X, LONG_DROP.z + 2.3, 0, by, 2.4);
  keep.push({ x: X, z: LONG_DROP.z + 2, r: 7 });
}
