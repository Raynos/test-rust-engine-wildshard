// Where the Sorrow leaves the map. Both mouths of the canyon are shut, each its
// own way, so the wall a traveller meets there has a reason he can see from far
// off: down-river a rockfall the river sieves through, up-river a slide of mud
// and timber it has cut a throat under.
import { shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { RIVER_Y } from '../layout.ts';
import type { KeepOut } from '../scatter.ts';
import { hang } from './workings.ts';

const IRON: Col = 0x2f2c2a;
const WEATHER: Col = 0x6e6258;
const DRIFT: Col = 0x8a7c6c;
const MUD: Col = 0x54301f;

/** How tall each boulder kind stands for a scale of one (see props/nature). */
const RY: Record<string, number> = { boulder_a: 0.8, boulder_b: 0.6, boulder_c: 1.1 };
const RXZ: Record<string, number> = { boulder_a: 0.8, boulder_b: 1.05, boulder_c: 0.72 };

/** A warning board on a post with a lantern on an arm, facing `yaw`. */
function warning(d: Dresser, x: number, z: number, yaw: number, title: string, sub: string): void {
  d.place(x, z, yaw, (m) => {
    m.rod([0, -0.5, 0], [0.06, 3.3, 0], 0.1, 0.08, 5, WEATHER, 0);
    for (let k = 0; k < 5; k++) m.blob(Math.cos(k * 1.3) * 0.34, 0.08, Math.sin(k * 1.3) * 0.34, 0.24, 0.17, 0.2, 5, 2, shade(0x9b5a3a, 0.75 + 0.25 * hash1(k + x)), 0);
    m.push().translate(0.04, 2.25, 0.1).rotate(0, 0, 0.04);
    m.box(0, 0, -0.03, 2.5, 0.86, 0.05, 0x2c2420, 0);
    d.sign(m, title, 0, 0, 0.002, 2.42, 0.78, { bg: '#7a2a1c', ink: '#f0e2c0', border: '#f0e2c0', sub });
    m.pop();
    m.box(0.55, 3.2, 0, 1.1, 0.06, 0.06, IRON, 0.4);
    hang(d, m, 1.05, 2.9, 0, 19);
  });
  d.post(x, d.ground.heightAt(x, z), z, 0.16, 3);
}

// ====================================================================== down-river: the Shut

/**
 * The west mouth: half the north wall came down across the floor. House-size
 * blocks stand wall to wall, paler than the rock they left, the river running
 * out between three of them under a jammed slab.
 */
function rockfall(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const R = (k: number): number => hash1(k * 7.31 + 91.7);
  const Z0 = 364;
  const Z1 = 461;
  // how high the fall stands: highest under the walls it came off, lowest where the river has kept its way
  const crest = (z: number): number => 28 + 7 * Math.abs((z - Z0) / (Z1 - Z0) - 0.47) + 1.6 * Math.sin(z * 0.37);
  const giants: { x: number; z: number; top: number; s: number; gy: number }[] = [];
  // ground that is spoken for: where things happen at the foot of the fall, and the tin men's picket
  const clear = (x: number, z: number): boolean => Math.hypot(x - 6, z - 444) < 6.5 || (x > 16 && z > 427 && z < 441);
  const row = (X: number, lift: number, seed: number, hard: boolean): void => {
    let i = seed;
    for (let z = Z0 + 1 + 3 * R(seed); z < Z1; i++) {
      const x = X + 4 * (R(i) - 0.5);
      const gy = Math.max(g.heightAt(x, z), RIVER_Y - 4.5);
      const wet = g.heightAt(x, z) < RIVER_Y + 1.5;
      const kind = wet ? 'boulder_c' : i % 3 ? 'boulder_a' : 'boulder_b';
      const top = crest(z) + lift + 3.5 * (R(i + 50) - 0.5);
      // (under the walls the ground is already higher than the fall: nothing to stand there)
      if (top - gy < 5) {
        z += 4;
        continue;
      }
      const sy = (top - gy) / (1.3 * RY[kind]!);
      const s = Math.min(9.5, Math.max(4, ((sy * RY[kind]!) / 0.8) * (0.62 + 0.3 * R(i + 70))));
      d.put(kind, x, gy + 0.3 * RY[kind]! * sy, z, R(i + 90) * 6.28, s, 1.12 + 0.3 * R(i + 110), sy, (R(i + 130) - 0.5) * 0.35);
      if (hard) {
        giants.push({ x, z, top, s, gy });
        d.post(x, gy - 1, z, RXZ[kind]! * s * 0.8, top - gy);
      }
      // in the water the blocks stand apart and the river goes between them; on the banks they lie shoulder to shoulder
      // (the row behind stands close all the way across, so no gap shows sky down to the water)
      z += RXZ[kind]! * s * (!hard ? 1.2 : wet ? 1.9 : 1.45);
    }
  };
  // (the fall lies across the map's edge, so the ground a traveller can reach in front of it stays as it was)
  row(-2.5, 0, 0, true);
  row(-10.5, 4.5, 400, false);
  // what rides on them: lesser blocks come to rest on the giants' shoulders, and slabs jammed across the gaps
  giants.forEach((b, k) => {
    const s = 1.6 + 1.7 * R(k + 800);
    d.put(k % 2 ? 'boulder_a' : 'boulder_c', b.x + 1.2 * (R(k + 810) - 0.3), b.top - 0.25 * s, b.z + 1.5 * (R(k + 820) - 0.5), R(k) * 6, s, 1.2 + 0.25 * R(k + 830), s, (R(k + 840) - 0.5) * 0.6);
    const n = giants[k + 1];
    if (n && k % 2 === 0) {
      const sl = Math.max(3.2, Math.hypot(n.z - b.z, n.x - b.x) / 2.6);
      d.put('slab', (b.x + n.x) / 2 + 2.2, Math.min(b.top, n.top) - 3.2, (b.z + n.z) / 2, Math.PI / 2 + (R(k + 850) - 0.5) * 0.5, sl, 1.25, sl * 1.3, 0.35 + 0.4 * R(k + 860));
    }
  });
  // the talus run out toward whoever comes down the canyon, thinning as it goes
  for (let i = 0; i < 64; i++) {
    const z = Z0 + 3 + (Z1 - Z0 - 6) * R(i + 1000);
    const out = R(i + 1100) ** 1.8;
    const x = 4.5 + 15 * out;
    const gy = g.heightAt(x, z);
    if (gy < RIVER_Y + 1.5 && out > 0.25) continue;
    if (clear(x, z)) continue;
    const s = (3.3 - 2.3 * out) * (0.6 + 0.6 * R(i + 1200));
    const kind = i % 4 === 3 ? 'slab' : i % 3 === 0 ? 'boulder_b' : i % 3 === 1 ? 'boulder_a' : 'boulder_c';
    d.put(kind, x, Math.max(gy, RIVER_Y - 1) + 0.22 * s, z, R(i + 1300) * 6.28, s, 1.05 + 0.3 * R(i + 1400), s * (0.8 + 0.5 * R(i + 1500)), (R(i + 1600) - 0.5) * 0.7);
    if (s > 2.2) d.post(x, gy - 0.5, z, s * 0.6, s * 1.1);
  }
  // cottonwoods it took with it, snapped and thrown down among the blocks
  for (let i = 0; i < 6; i++) {
    const z = Z0 + 8 + (Z1 - Z0 - 16) * R(i + 2000);
    const x = 6 + 7 * R(i + 2100);
    const gy = g.heightAt(x, z);
    if (gy < RIVER_Y + 1.5 || clear(x, z)) continue;
    d.put(i % 2 ? 'dead_a' : 'dead_b', x, gy + 0.9, z, R(i + 2200) * 6.28, 1.7 + 0.8 * R(i + 2300), 0.9, undefined, 1.15 + 0.3 * R(i + 2400));
  }
  for (let z = Z0; z <= Z1; z += 8) keep.push({ x: 4, z, r: 9 });
  warning(d, 27, 381.5, Math.PI / 2 + 0.25, 'The Shut', "Slide of '79 · No way down river");
  warning(d, 33, 437, Math.PI / 2 - 0.3, 'No Road', 'The wall came down · Turn back');
}

// ====================================================================== up-river: the Wash

/** A heap of slid earth: dark and wet at the foot, cracked pale on top. */
function mound(m: MeshBuilder, x: number, y: number, z: number, rx: number, h: number, rz: number, seed: number): void {
  const q = (k: number): number => hash1(seed * 3.7 + k * 1.31) - 0.5;
  const F = [1, 0.9, 0.62, 0.3, 0.05];
  const T = [0, 0.3, 0.66, 0.9, 1];
  const SH = [0.62, 0.8, 1.0, 1.18, 1.3];
  m.loft(
    F.map((f, k) => ({ p: [x + q(k) * rx * 0.3 * T[k]!, y + h * T[k]!, z + q(k + 9) * rz * 0.3 * T[k]!] as [number, number, number], rx: rx * f, rz: rz * f, col: shade(MUD, SH[k]!), gloss: k < 2 ? 0.3 : 0, twist: q(k + 20) * 0.5 })),
    8,
    false,
    true,
    q(40),
  );
}

/**
 * The east mouth: a side gulch let go in a wet year and put its whole bed
 * across the Sorrow: red mud wall to wall with the gulch's trees and the old
 * Fort Mercy road bridge in it. The river has cut one throat under the logs.
 */
function washout(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const R = (k: number): number => hash1(k * 5.17 + 33.3);
  const X = 501; // (across the map's edge, like the Shut)
  const Z0 = 97;
  const Z1 = 187;
  const TH0 = 123.5; // the throat the river keeps open
  const TH1 = 133.5;
  const ZC = (Z0 + Z1) / 2;
  const tops: { x: number; z: number; top: number; r: number }[] = [];
  d.place(
    X,
    ZC,
    0,
    (m) => {
      const P = (x: number, y: number, z: number): [number, number, number] => [x - X, y, z - ZC];
      // ---- the slide itself: two courses of heaped earth, the back one higher
      for (const [X1, lift, step, seed] of [
        [X, 0, 7.4, 0],
        [X + 7.5, 4, 9.5, 300],
      ] as [number, number, number, number][]) {
        let i = seed;
        for (let z = Z0 + 2; z < Z1; z += step, i++) {
          if (seed === 0 && z > TH0 - 2.5 && z < TH1 + 2.5) continue;
          const x = X1 + 4 * (R(i) - 0.5);
          const gy = Math.max(g.heightAt(x, z), RIVER_Y - 4.2);
          const top = 24.5 + lift + 3.5 * R(i + 20) + 5 * Math.abs((z - ZC) / (Z1 - Z0));
          const rx = 8.5 + 3.5 * R(i + 40);
          const rz = 5.6 + 2.2 * R(i + 60);
          mound(m, x - X, gy - 1, z - ZC, rx, top - gy + 1, rz, i);
          if (seed === 0) tops.push({ x, z, top, r: Math.min(rx, rz) });
        }
      }
      // low tongues of it run out over the banks toward the canyon
      for (let i = 0; i < 9; i++) {
        const z = Z0 + 6 + (Z1 - Z0 - 12) * R(i + 500);
        const x = X - 10 - 6 * R(i + 520);
        const gy = g.heightAt(x, z);
        if (gy < RIVER_Y + 1.5 || Math.hypot(x - 492, z - 156) < 8) continue;
        mound(m, x - X, gy - 0.6, z - ZC, 5 + 3 * R(i + 540), 1.5 + 1.2 * R(i + 560), 4 + 2.5 * R(i + 580), i + 700);
      }
      // ---- the throat: the gulch's timber jammed across the gap from the water up, the river going on under it
      const log = (a: [number, number, number], b: [number, number, number], r: number, k: number): void => {
        const c = shade(k % 3 ? DRIFT : 0x4f4038, 0.8 + 0.4 * R(k + 900));
        m.rod(P(...a), P(...b), r, r * (0.55 + 0.3 * R(k + 910)), 5, c, 0);
      };
      for (let k = 0; k < 17; k++) {
        const y = RIVER_Y + 0.6 + k * 0.92;
        const x = X - 3 + 7 * R(k + 920) + (k < 6 ? -2.5 : 0);
        const skew = (R(k + 930) - 0.5) * 5;
        log([x - skew, y + (R(k + 940) - 0.5) * 1.6, TH0 - 2.6 - 2 * R(k + 950)], [x + skew, y + (R(k + 960) - 0.5) * 1.6, TH1 + 2.6 + 2 * R(k + 970)], 0.3 + 0.22 * R(k + 980), k);
      }
      // butts thrown every way out of the jam, some down into the water
      for (let k = 0; k < 11; k++) {
        const z = TH0 - 3 + (TH1 - TH0 + 6) * R(k + 1000);
        const y = RIVER_Y + 1 + 11 * R(k + 1010);
        const x = X - 2 + 4 * R(k + 1020);
        log([x, y, z], [x - 6 - 4 * R(k + 1030), y + (R(k + 1040) - 0.62) * 7, z + (R(k + 1050) - 0.5) * 6], 0.24 + 0.16 * R(k + 1060), k + 40);
      }
      // ---- and all along its face: trunks and fence rails and bridge timber, bone-pale against the mud, every one pointing down the way it came
      for (let k = 0; k < 44; k++) {
        const z = Z0 + 4 + (Z1 - Z0 - 8) * R(k + 1500);
        if (z > TH0 - 4 && z < TH1 + 4) continue;
        const x = X - 6.5 - 3.5 * R(k + 1510);
        const gy = Math.max(g.heightAt(x, z), RIVER_Y);
        const y = gy + 1 + 7 * R(k + 1520);
        const len = 4 + 5 * R(k + 1530);
        log([x + 2.5, y + 0.8, z], [x - len * (0.5 + 0.5 * R(k + 1540)), y - len * (0.25 + 0.5 * R(k + 1550)), z + (R(k + 1560) - 0.5) * len * 1.3], 0.2 + 0.2 * R(k + 1570), k + 3);
      }
      // ---- the Fort Mercy road bridge: two bents still standing in the river, the deck hanging off the south bank
      for (const [bz, lean] of [
        [TH0 + 2.2, 0.16],
        [TH1 - 1.6, -0.1],
      ] as [number, number][]) {
        const bx = X - 11.5;
        for (const sx of [-1.3, 1.3]) m.rod(P(bx + sx, RIVER_Y - 3, bz), P(bx + sx * 0.8 + lean * 9, RIVER_Y + 9.5, bz + lean * 4), 0.24, 0.2, 5, shade(WEATHER, 0.85), 0);
        m.rod(P(bx - 1.2 + lean * 6, RIVER_Y + 6.2, bz + lean * 2.6), P(bx + 1.2 + lean * 3, RIVER_Y + 2.2, bz + lean * 1.2), 0.1, 0.1, 4, WEATHER, 0);
        m.rod(P(bx - 1.5 + lean * 8.6, RIVER_Y + 9.1, bz + lean * 3.8), P(bx + 1.5 + lean * 8.6, RIVER_Y + 9.1, bz + lean * 3.8), 0.2, 0.2, 5, shade(WEATHER, 1.1), 0);
      }
      {
        const sy = g.heightAt(X - 11.5, TH1 + 9);
        m.push()
          .translate(X - 11.5 - X, sy - 2.4, TH1 + 4.6 - ZC)
          .rotate(0.52, 0, 0.07);
        for (let k = 0; k < 9; k++) if (k !== 3 && k !== 6) m.box(-1.5 + (k % 2) * 0.1, 0, -4.2 + k * 1.05, 3.4, 0.12, 0.95, shade(0x8a6a48, 0.75 + 0.35 * R(k + 1100)), 0);
        for (const sx of [-1.45, 1.45]) m.box(sx - 1.5, -0.22, 0, 0.22, 0.34, 9.6, shade(WEATHER, 0.9), 0);
        m.box(0.2, 0.55, 1.6, 0.1, 1.0, 0.1, WEATHER, 0);
        m.box(0.2, 0.55, -1.8, 0.1, 1.0, 0.1, WEATHER, 0);
        m.box(0.2, 1.0, -0.1, 0.08, 0.1, 3.6, WEATHER, 0);
        m.pop();
      }
      // ---- a freight wagon it caught on the south bank: the box on its side in the mud, one wheel in the air
      {
        const wx = X - 12.5;
        const wz = 167;
        const wy = g.heightAt(wx, wz);
        m.push()
          .translate(wx - X, wy + 0.9, wz - ZC)
          .rotate(0.3, 0.7, 1.15);
        m.box(0, 0, 0, 1.5, 0.9, 3.3, shade(0x6a5038, 0.9), 0);
        m.box(0, 0.5, 0, 1.6, 0.08, 3.4, shade(0x8a6a48, 0.9), 0);
        for (const sz of [-1.1, 1.1]) {
          m.cyl(0.95, -0.5, -0.38, sz, 0.75, 0.75, 10, shade(WEATHER, 0.8), 0);
          m.cyl(1.0, -0.56, -0.3, sz, 0.14, 0.14, 6, IRON, 0.4);
        }
        m.rod([0, -0.3, 1.6], [0.2, -0.5, 4.4], 0.06, 0.05, 4, WEATHER, 0);
        m.pop();
      }
    },
    0,
  );
  // what the mud carried: the gulch's rock, half sunk in it, and its cottonwoods, roots in the air
  tops.forEach((b, k) => {
    {
      const a = R(k * 2 + 1200) * 6.28;
      const out = b.r * (0.35 + 0.5 * R(k * 2 + 1220));
      const s = 1.0 + 1.3 * R(k * 2 + 1240);
      const hgt = b.top - 2 - (out / b.r) * (b.top - 19) * 0.75;
      d.put(k % 2 ? 'boulder_a' : 'boulder_b', b.x - Math.abs(Math.cos(a)) * out - 2, hgt, b.z + Math.sin(a) * out, a, s, 0.55 + 0.15 * R(k + 1260), s, (R(k + 1280) - 0.5) * 0.5);
    }
    if (k % 2 === 0) d.put(k % 4 ? 'dead_a' : 'dead_b', b.x - b.r * 0.7, b.top - 5.5, b.z + 1.5, R(k + 1300) * 6.28, 1.8 + 0.9 * R(k + 1320), 0.8, undefined, 0.75 + 0.6 * R(k + 1340));
    d.post(b.x, RIVER_Y - 2, b.z, b.r * 0.95, b.top - RIVER_Y);
  });
  for (let z = Z0; z <= Z1; z += 8) keep.push({ x: X - 4, z, r: 11 });
  warning(d, 482, 149.5, -Math.PI / 2 + 0.3, 'Road Washed Out', 'Fort Mercy 40 miles · Not this way');
  warning(d, 478, 111.5, -Math.PI / 2 - 0.3, 'The Wash', 'Bridge gone · No crossing');
}

export function buildCanyonMouths(d: Dresser, keep: KeepOut[]): void {
  rockfall(d, keep);
  washout(d, keep);
}
