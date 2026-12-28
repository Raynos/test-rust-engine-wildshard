// Brasscap Halt as the story leaves it, stage by stage (game/data/town-stages.ts): fares doubled and weeds
// in the boards, the section gang's camp, a station on a railway of its own, and a platform to come home to.
// The station itself, its yard and its strip are canyon.ts and halt.ts. All of it in the Halt's own frame:
// x out from the rails (the platform is at minus), z the way the train runs, y from the top of the grade.
import { shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { PLATFORM } from '../place-data.ts';
import { RAIL_GOLD, RAIL_GREEN, flag, flowerBox, flowerTub, lanterns, pennants } from '../props/bunting.ts';
import { baulk, planks, slab, wire } from '../props/joinery.ts';
import { haltArm } from '../props/rolling-stops.ts';
import { WOOD, barrel, bench, campfire, crate, lampPost, tent } from '../props/town.ts';
import { nearestTrackS } from '../rail.ts';
import type { trackFrame } from '../rail.ts';
import { CLOTH, hoarding } from './street-stages.ts';
import { trunk } from './used.ts';

type Frame = ReturnType<typeof trackFrame>;
type V3 = [number, number, number];
const DECK = PLATFORM.floor;
const COMPANY = { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' } as const;

export function haltStages(d: Dresser, f: Frame): void {
  const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
  const at = (x: number, z: number): [number, number] => [f.x + x * c + z * s, f.z - x * s + z * c];
  const here = (fn: (m: MeshBuilder) => void): void => d.place(f.x, f.z, f.yaw, fn, f.y);
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void => d.solid(f.x, f.z, f.yaw, f.y, cx, cy, cz, hx, hy, hz);
  const post = (x: number, z: number, y = DECK, r = 0.07, h = 4): void => d.post(at(x, z)[0], f.y + y, at(x, z)[1], r, h);
  /** The ground's height in this frame. */
  const land = (x: number, z: number): number => d.ground.heightAt(...at(x, z)) - f.y;
  /** Built where it stands on the ground, turned `yaw` against the line. */
  const down = (x: number, z: number, yaw: number, fn: (m: MeshBuilder) => void): void => here((m) => {
    m.push().translate(x, land(x, z), z).rotate(0, yaw, 0);
    fn(m);
    m.pop();
  });

  // ---- the two end lamps of the strip: out, until there is somebody to light them
  const ends = (lit: boolean): void => here((m) => {
    for (const z of [-13, 14.5]) {
      m.push().translate(-6.1, DECK, z);
      lampPost(d, m, 0, 0, lit, 13);
      m.pop();
    }
  });
  d.staged('halt-lamps-dark', () => ends(false), 'none');
  d.staged('halt-lamps-lit', () => ends(true), 'none');

  // ---- the signal, and the roof a player sees from the river, the rails and the lift alike
  const s0 = nearestTrackS(f.x, f.z);
  d.staged('halt-signal-stop', () => haltArm(d, s0, false), 'none');
  d.staged('halt-signal-clear', () => haltArm(d, s0, true), 'none');
  /** In the station house's frame (canyon.ts): x along its front, z out to the rails, y from under its floor. */
  const house = (fn: (m: MeshBuilder) => void): void => here((m) => {
    m.push().translate(-8.3, DECK - 0.3, -0.8).rotate(0, Math.PI / 2, 0);
    fn(m);
    m.pop();
  });
  /** New red paint between the seams, from x a to b, front and back. */
  const tin = (m: MeshBuilder, a: number, b: number): void => {
    for (let x = a, i = 0; x < b - 0.1; x += 0.72, i++) {
      const [l, r] = [x + 0.03, Math.min(b, x + 0.69)];
      const c = shade(0xc8452c, 0.95 + 0.05 * (i % 3));
      m.poly([[l, 3.56, 0.12], [r, 3.56, 0.12], [r, 5.555, -3.18], [l, 5.555, -3.18]], c, 0.25);
      m.poly([[r, 3.56, -6.52], [l, 3.56, -6.52], [l, 5.555, -3.22], [r, 5.555, -3.22]], shade(c, 0.94), 0.25);
      m.poly([[l, 3.19, 2.05], [r, 3.19, 2.05], [r, 3.55, 0], [l, 3.55, 0]], c, 0.25);
    }
  };
  d.staged('halt-roof', () => house((m) => tin(m, -5.76, 5.8)), 'none');
  d.staged('halt-roof-half', () => house((m) => {
    tin(m, 0.72, 5.8);
    // a plank on brackets to stand on, a pot of paint, and the ladder up
    for (const x of [0.6, 3.4]) baulk(m, [x, 3.9, -0.45], [x, 4.36, -1.25], 0.07, 0.07, WOOD.raw, { caps: 3, seed: x });
    planks(m, [0.2, 4.36, -1.3], [0, 0, 0.62], [3.6, 0, 0], 0xb98a52, 6, { bw: 0.3, ends: 3, th: 0.05 });
    m.cyl(2.9, 4.38, 4.62, -1.0, 0.13, 0.12, 9, 0x8a3a26, 0.3);
    for (const s of [-0.23, 0.23]) baulk(m, [4.6 + s, 0.3, 3.0], [4.6 + s, 4.0, 1.85], 0.05, 0.08, 0xc99a5c, { caps: 3, seed: s });
    for (let i = 1; i < 11; i++) baulk(m, [4.37, 0.3 + 0.33 * i, 3.0 - 0.103 * i], [4.83, 0.3 + 0.33 * i, 3.0 - 0.103 * i], 0.03, 0.045, 0xb98a52, { caps: 0, seed: i });
  }), 'none');

  // ================================================================ 1. held
  d.staged('halt-held', () => {
    here((m) => {
      m.push().translate(-8.7, DECK, 10.1).rotate(0, Math.PI, 0);
      hoarding(d, m, 'Fares doubled', 'By order of the Company', 3.3, 1.2, 1.35, COMPANY);
      m.pop();
      // what the last train left: a crate stove in, a trunk nobody sent for
      trunk(m, -7.3, DECK, -9.9, 0.4, 0x6a4a30);
      m.push().translate(-5.7, DECK + 0.1, 11.6).rotate(0.3, 0.6, 0.24);
      crate(m, 0, 0, 0, 0.75, 0, WOOD.grey);
      m.pop();
      for (let i = 0; i < 6; i++) baulk(m, [-5.2 + 0.3 * i, DECK + 0.03, 10.6 + 0.25 * (i % 3)], [-4.6 + 0.34 * i, DECK + 0.05, 11.1 + 0.3 * ((i * 2) % 3)], 0.14, 0.025, shade(WOOD.grey, 0.8 + 0.06 * i), { caps: 3, seed: i });
    });
    for (const [x, z, n, y] of [[-6.4, -8.6, 'weeds', DECK], [-5.9, 7.6, 'weeds', DECK], [-6.3, 12.9, 'weeds', DECK], [-5.4, -14.4, 'tumbleweed', DECK], [-13.9, 8.9, 'tumbleweed', DECK], [-9.4, -9.7, 'weeds', DECK]] as const)
      d.packs.place(n, ...at(x, z), x * 3, f.y + y, 1, { solid: false, bare: true });
  });

  // ================================================================ 2. the section gang
  d.staged('halt-camp', () => {
    down(-21.6, 8.2, 1.2, (m) => tent(m, 0, 0, 0, 0xcfc3a4));
    down(-21.9, 12.9, 1.75, (m) => tent(m, 0, 0, 0, 0xb9a882));
    down(-18.4, 11.0, 0, (m) => campfire(d, m, 0, 0));
    here((m) => {
      // the board has changed hands
      m.push().translate(-8.7, DECK, 10.1).rotate(0, Math.PI, 0);
      hoarding(d, m, 'Hands wanted', 'Ask for Sato · Fair pay', 3.3, 1.2, 1.35, CLOTH);
      m.pop();
      // new ties, squared and stacked, and rails to lie on them
      for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - (k > 2 ? 2 : 0); i++) baulk(m, [-10.1, DECK + 0.12 + 0.23 * k, 9.02 + 0.27 * i], [-7.7, DECK + 0.12 + 0.23 * k, 9.02 + 0.27 * i], 0.24, 0.21, shade(0xb98a52, 0.8 + 0.07 * ((i + k * 2) % 4)), { caps: 3, seed: i + k });
      for (let i = 0; i < 5; i++) baulk(m, [-5.9 + 0.17 * i, DECK + 0.09, -14.2], [-5.9 + 0.17 * i, DECK + 0.09, -9.0], 0.09, 0.14, 0x6a5148, { caps: 3, seed: i });
      for (const z of [-13.2, -10]) baulk(m, [-6.1, DECK + 0.02, z], [-4.9, DECK + 0.02, z], 0.12, 0.05, WOOD.raw, { caps: 3, seed: 2 });
      barrel(m, -5.6, 11.3, DECK);
      barrel(m, -5.0, 11.6, DECK, WOOD.ochre);
      // sledges and bars on a rail against the house's end
      baulk(m, [-14.2, DECK + 1.0, 5.32], [-11.0, DECK + 1.0, 5.32], 0.07, 0.07, WOOD.raw, { caps: 3, seed: 3 });
      for (let i = 0; i < 7; i++) {
        const x = -13.9 + 0.42 * i;
        wire(m, [x, DECK + 0.04, 5.85], [x + 0.05, DECK + 1.28, 5.36], 0.022, i % 2 ? 0x8a6a42 : 0x4a4744);
        if (i % 2) slab(m, x, DECK + 0.12, 5.86, 0.13, 0.13, 0.3, 0x3a3634);
      }
      pennants(m, [-6.3, DECK + 3.1, 6.6], [-6.3, DECK + 3.1, 14.4], 0.4, [RAIL_GREEN, RAIL_GOLD, 0xe6dcc6], 0.55, 0.4);
    });
    box(-8.9, DECK + 0.45, 9.45, 1.25, 0.45, 0.6);
    box(-5.55, DECK + 0.08, -11.6, 0.5, 0.08, 2.6);
    // spare ties beside the grade, where the next length is to go
    for (const [x, z] of [[-9.6, 17.6], [-9.2, 20.2]] as const) {
      down(x, z, 0.2, (m) => {
        for (let k = 0; k < 3; k++) for (let i = 0; i < 4 - k; i++) baulk(m, [-1.2, 0.1 + 0.22 * k, -0.4 + 0.27 * i + 0.13 * k], [1.2, 0.1 + 0.22 * k, -0.4 + 0.27 * i + 0.13 * k], 0.24, 0.2, shade(0xa87a46, 0.84 + 0.06 * ((i + k) % 4)), { caps: 3, seed: i });
      });
      box(x, land(x, z) + 0.35, z, 1.25, 0.35, 0.7);
    }
  });

  // ================================================================ 3. the line
  const POLES: readonly (readonly [number, number, number])[] = [[-6.35, -14.7, 5.2], [-6.35, -10.9, 5.2], [-6.35, 8.9, 5.2], [-6.35, 12.8, 5.2], [-15.35, -10.2, 5], [-15.35, 10.1, 5]];
  /** Two poles over the strip, for cloth between them and lines from them. */
  const GATE = { z: -11.7, a: -6.35, b: -2.35, h: 4.9 } as const;
  d.staged('halt-line', () => {
    here((m) => {
      for (const [i, [x, z, h]] of POLES.entries()) {
        m.push().translate(0, DECK, 0);
        flag(m, x, z, h, -0.5 + 0.23 * i);
        m.pop();
      }
      for (const x of [GATE.a, GATE.b]) {
        m.cyl(x, DECK - 0.1, DECK + GATE.h, GATE.z, 0.075, 0.055, 8, RAIL_GREEN);
        m.blob(x, DECK + GATE.h + 0.06, GATE.z, 0.1, 0.12, 0.1, 6, 3, RAIL_GOLD);
      }
      // goods for the next train, on the yard's edge
      for (const [x, z, y, k, col] of [[-9.5, 9.6, 0, 1, WOOD.ochre], [-8.4, 9.65, 0, 0.95, WOOD.green], [-9.0, 9.6, 1, 0.85, WOOD.red]] as const) crate(m, x, z, DECK + y * 0.98, k, 0.05 * x, col);
      stall(d, m);
    });
    for (const [x, z] of POLES) post(x, z);
    for (const x of [GATE.a, GATE.b]) post(x, GATE.z);
    box(-8.95, DECK + 0.9, 9.62, 1.1, 0.9, 0.5);
    box(-11.7, DECK + 0.5, 6.35, 1.35, 0.5, 0.28);
  });
  const cloth = (text: string, sub: string): void => here((m) => {
    const [w, h] = [3.5, 1.05];
    const [x, y] = [(GATE.a + GATE.b) / 2, DECK + GATE.h - 0.75];
    for (const dy of [h / 2, -h / 2]) wire(m, [GATE.a, y + dy, GATE.z], [GATE.b, y + dy, GATE.z], 0.014, 0x3a2c20);
    m.box(x, y, GATE.z, w, h, 0.02, 0xcabd9c, 0);
    for (const turn of [0, Math.PI]) {
      m.push().translate(x, y, GATE.z).rotate(0, turn, 0);
      d.sign(m, text, 0, 0, 0.014, w, h, { ...CLOTH, sub });
      m.pop();
    }
  });
  d.staged('halt-cloth', () => cloth('Trains daily', 'Sorrow · Perdition · East'));

  // ================================================================ 4. home
  d.staged('halt-home', () => {
    cloth('Welcome home', 'Everybody off for Brasscap');
    const gay: readonly Col[] = [RAIL_GREEN, RAIL_GOLD, 0xb8402c, 0xe6dcc6, 0x3a6c96];
    here((m) => {
      const Y = DECK + 4.6;
      const far: V3 = [-6.35, Y + 0.3, 12.8];
      lanterns(m, [GATE.b, Y + 0.1, GATE.z], far, 1.1, 2.1);
      pennants(m, [-6.35, Y + 0.3, -14.7], [GATE.b, Y + 0.2, GATE.z], 0.5, gay);
      pennants(m, [-6.35, Y + 0.3, 8.9], far, 0.4, gay);
      lanterns(m, [-6.35, Y, 8.9], [-15.35, Y, 10.1], 0.9, 1.8);
      lanterns(m, [-15.35, Y, -10.2], [-6.35, Y, -10.9], 0.9, 1.8);
      bench(m, -6.0, 11.0, Math.PI / 2, DECK);
      trunk(m, -5.9, DECK, -8.7, 1.5, 0x7a3a2c);
      trunk(m, -5.9, DECK + 0.56, -8.7, 1.4, 0x39485a);
      trunk(m, -7.3, DECK, 13.7, 0.3, 0x5a6a5c);
      for (const [i, [x, z]] of ([[-6.15, -12.4], [-6.15, 9.7], [-2.75, 13.4], [-14.9, -4.2]] as const).entries()) flowerTub(m, x, DECK, z, i + 3);
      // (over the yard's rail, on its inner side)
      for (const [i, x] of [-13.4, -10.6, -7.9].entries()) flowerBox(m, x, DECK + 0.86, -10.12, 1.6, i + 11);
    });
    box(-6.0, DECK + 0.3, 11.0, 0.3, 0.3, 0.9);
    box(-5.9, DECK + 0.5, -8.7, 0.35, 0.5, 0.5);
    for (const [x, z] of [[-6.15, -12.4], [-6.15, 9.7], [-2.75, 13.4], [-14.9, -4.2]] as const) post(x, z, DECK, 0.32, 0.7);
  });
}

/** Coffee and pie, against the end of the station house: a counter under a striped awning. */
function stall(d: Dresser, m: MeshBuilder): void {
  m.push().translate(-11.7, DECK, 6.35);
  const [w, hw] = [2.7, 1.35];
  planks(m, [-hw, 0.05, 0.25], [w, 0, 0], [0, 0.88, 0], shade(RAIL_GREEN, 1.1), 41, { bw: 0.22 });
  for (const s of [-1, 1]) planks(m, [s * hw, 0.05, s * 0.25], [0, 0, -s * 0.5], [0, 0.88, 0], shade(RAIL_GREEN, 0.9), 43, { bw: 0.22 });
  slab(m, 0, 0.97, 0, w + 0.16, 0.06, 0.66, shade(WOOD.tan, 1.05), 'xXyYzZ');
  for (const x of [-hw, hw]) for (const z of [-0.95, 0.55]) baulk(m, [x, 0, z], [x, z < 0 ? 2.65 : 2.2, z], 0.08, 0.08, WOOD.raw, { caps: 2, seed: 5 });
  // the awning, green and gold by turns, its hem cut in tongues
  const n = 9;
  for (let i = 0; i < n; i++) {
    const [a, b] = [-hw - 0.15 + ((w + 0.3) * i) / n, -hw - 0.15 + ((w + 0.3) * (i + 1)) / n];
    const col = i % 2 ? 0xe6dcc6 : RAIL_GREEN;
    m.poly([[a, 2.68, -1.0], [a, 2.18, 0.8], [b, 2.18, 0.8], [b, 2.68, -1.0]], col, 0, 0, true);
    m.poly([[a, 2.18, 0.8], [(a + b) / 2, 1.9, 0.82], [b, 2.18, 0.8]], shade(col, 0.9), 0, 0, true);
  }
  // what there is
  m.cyl(-0.85, 1.0, 1.34, -0.02, 0.15, 0.11, 10, 0x5f6f78, 0.5);
  wire(m, [-0.72, 1.2, 0], [-0.58, 1.3, 0.03], 0.02, 0x5f6f78);
  for (let i = 0; i < 4; i++) m.cyl(-0.42 + 0.13 * i, 1.0, 1.09, 0.17, 0.045, 0.045, 7, i % 2 ? 0xd8ccb4 : 0x9a4935);
  for (let i = 0; i < 3; i++) m.cyl(0.32 + 0.36 * i, 1.0, 1.07, -0.02, 0.15, 0.17, 10, 0xb87a34);
  m.push().translate(0, 0.5, 0.29);
  d.sign(m, 'Coffee & pie', 0, 0, 0, 1.9, 0.5, CLOTH);
  m.pop();
  m.pop();
}
