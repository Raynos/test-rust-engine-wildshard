// The Boot Hill yard as the story leaves it, stage by stage (game/data/town-stages.ts): a place the Company
// charges for, one grave that somebody keeps, a chapel with timbers against it, and a roof, a bell and the
// eleven of the section crew. The hill itself, and all its other graves, are boothill.ts. Everything here
// stands on ground that boothill.ts already keeps clear of its rows (`CLEAR`).
import { shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { flowerBox, flowerTub, lanterns } from '../props/bunting.ts';
import { baulk, planks, slab, wire } from '../props/joinery.ts';
import { WOOD, lampPost, lanternBody } from '../props/town.ts';
import { brassBell, sawBench } from './furniture.ts';
import { CLOTH, hoarding } from './street-stages.ts';

type V3 = [number, number, number];
const E = Math.PI / 2;
const W = -Math.PI / 2;
const COMPANY = { bg: '#d9d2bf', ink: '#1c1614', border: '#7a1f18' } as const;
const PALE = 0xe6dcc6;
const NEW = 0xc99a5c;
const EARTH: Col = 0x8a6454;

/** Where each thing is: read by the test, too. */
export const AMOS = { x: 151.7, z: 231.2 } as const;
export const CREW = { x: 148.7, z: 226.3 } as const;
/** The chapel's open front, its middle (boothill.ts buildChapel), and the undertaker's door. */
const CHAPEL = { x: 140.8, z: 229.8 } as const;
const UNDERTAKER = { x: 159, z: 238 } as const;
/** Lamps beside the way from the arch down to the yard, clear of it, and of the robbers' haul at (137, 211) (game/data/roadside.ts). */
const LAMPS: readonly (readonly [number, number, number])[] = [[121.6, 198.9, 0], [130.6, 200.9, W], [137.9, 214.4, E], [141.0, 219.4, E], [149.6, 221.9, W], [155.4, 235.4, W]];

/** A headboard with a rounded top, its foot at the origin, facing +z. */
function headboard(m: MeshBuilder, w: number, h: number, col: Col): void {
  slab(m, 0, h * 0.4 - 0.1, 0, w, h * 0.8 + 0.2, 0.07, col, 'xXzZ');
  slab(m, 0, h * 0.87, 0, w * 0.74, h * 0.14, 0.07, shade(col, 1.03), 'xXzZY');
  slab(m, 0, h * 0.97, 0, w * 0.42, h * 0.07, 0.07, shade(col, 1.05), 'xXzZY');
}

/** Turned earth over somebody, running away along -z... from z0 to z1. */
function mound(m: MeshBuilder, z0: number, z1: number, w: number): void {
  m.blob(0, 0.02, (z0 + z1) / 2, w, 0.17, (z1 - z0) / 2, 9, 3, EARTH);
}

export function hillStages(d: Dresser): void {
  const g = (x: number, z: number): number => d.ground.heightAt(x, z);

  // ================================================================ 1. held
  d.staged('hill-held', () => {
    d.place(148.9, 237.4, Math.PI - 0.35, (m) => hoarding(d, m, 'Plots for cash', 'No credit · By order of the Company', 3.1, 1.2, 0.8, COMPANY));
    d.solid(148.9, 237.4, Math.PI - 0.35, g(148.9, 237.4), 0, 1.1, -0.05, 1.6, 1.2, 0.1);
    // the undertaker has been told to shut as well
    d.place(UNDERTAKER.x, UNDERTAKER.z, W, (m) => {
      for (const [y, a] of [[0.95, 0.05], [1.5, -0.07], [2.05, 0.03]] as const) baulk(m, [-0.95, y - a * 2, 0.1], [0.95, y + a * 2, 0.1], 0.2, 0.04, shade(WOOD.grey, 0.95 + a), { caps: 3, seed: y * 7, up: [0, 0, 1] });
    });
    for (const [x, z, n] of [[143.2, 226.2, 'weeds'], [150.4, 229.4, 'weeds'], [147.7, 225.4, 'tumbleweed'], [151.9, 232.4, 'weeds'], [141.9, 227.7, 'weeds'], [153.4, 236.9, 'tumbleweed'], [139.6, 210.2, 'tumbleweed']] as const) d.packs.place(n, x, z, x, undefined, 1, { solid: false });
  });

  // ================================================================ 2. somebody keeps one of them
  d.staged('hill-amos', () => {
    d.place(AMOS.x, AMOS.z, 0, (m) => {
      // (it looks south, at whoever comes up from the yard)
      m.push().translate(0, 0, -1.0);
      headboard(m, 0.95, 1.35, PALE);
      m.box(0, 0.83, 0.03, 0.84, 0.5, 0.03, PALE, 0);
      d.sign(m, 'Amos Clay', 0, 0.83, 0.05, 0.82, 0.46, { bg: '#e6dcc6', ink: '#2c2420', border: '#8a6a2c', sub: 'Deputy' });
      m.pop();
      mound(m, -0.75, 0.95, 0.42);
      flowerBox(m, 0, 0.06, 0.98, 0.9, 5);
      // white pickets round it, and a way in at the foot
      const post = (x: number, z: number): void => slab(m, x, 0.42, z, 0.1, 1.0, 0.1, 0xf0e8d8, 'xXzZY');
      const run = (ax: number, az: number, bx: number, bz: number): void => {
        const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.2);
        for (const y of [0.3, 0.68]) baulk(m, [ax, y, az], [bx, y, bz], 0.035, 0.07, 0xe0d6c2, { caps: 0, seed: 1 });
        for (let i = 1; i < n; i++) slab(m, ax + ((bx - ax) * i) / n, 0.42, az + ((bz - az) * i) / n, ax === bx ? 0.03 : 0.1, 0.84, ax === bx ? 0.1 : 0.03, shade(0xf0e8d8, 0.94 + 0.03 * (i % 3)), 'xXzZY');
      };
      const [hx, z0, z1] = [0.95, -1.35, 1.5];
      run(-hx, z0, hx, z0);
      run(-hx, z0, -hx, z1);
      run(hx, z0, hx, z1);
      for (const x of [-hx, hx]) for (const z of [z0, z1]) post(x, z);
      // the lamp somebody comes up to fill
      baulk(m, [0.72, -0.1, -1.1], [0.72, 1.5, -1.1], 0.08, 0.08, WOOD.dark, { caps: 2, seed: 3 });
      wire(m, [0.72, 1.44, -1.1], [0.46, 1.44, -1.02], 0.014, 0x2c2a29);
      lanternBody(m, 0.46, 1.16, -1.02, true, 0.1);
      d.lamps.push({ pos: m.xf(0.46, 1.2, -0.85), color: 0xffa040, radius: 9, flicker: 0.12 });
    });
    const y = g(AMOS.x, AMOS.z);
    d.solid(AMOS.x, AMOS.z, 0, y, 0, 0.5, -1.2, 1.0, 0.5, 0.22);
    for (const s of [-1, 1]) d.solid(AMOS.x, AMOS.z, 0, y, s * 0.95, 0.42, 0.05, 0.06, 0.42, 1.4);
    // the undertaker's door is open again, with a lamp by it
    d.place(UNDERTAKER.x, UNDERTAKER.z, W, (m) => {
      lanternBody(m, 1.0, 2.35, 0.2, true, 0.12);
      d.lamps.push({ pos: m.xf(1.0, 2.35, 0.45), color: 0xffa040, radius: 10, flicker: 0.1 });
      flowerTub(m, -1.35, 0.34, 0.6, 9);
    });
  });
  d.staged('hill-hands', () => {
    d.place(148.9, 237.4, Math.PI - 0.35, (m) => hoarding(d, m, 'Nobody pays here', 'Boot Hill is the town’s again', 3.1, 1.2, 0.8, CLOTH));
    d.solid(148.9, 237.4, Math.PI - 0.35, g(148.9, 237.4), 0, 1.1, -0.05, 1.6, 1.2, 0.1);
  });

  // ================================================================ 3. lamps up the path, and timbers against the chapel
  d.staged('hill-lamps', () => {
    for (const [x, z, yaw] of LAMPS) {
      d.place(x, z, yaw, (m) => lampPost(d, m, 0, 0, true, 11));
      d.post(x, g(x, z), z, 0.12, 3);
    }
  });
  /** In the chapel's frame: +z out of its open front (east), +x north. */
  const chapel = (fn: (m: MeshBuilder) => void): void => d.place(CHAPEL.x, CHAPEL.z, E, fn);
  // the roof stands on four posts of its own, outside the old walls: they carry nothing
  const [X, Z0, Z1, EAVE, RIDGE] = [2.95, -2.75, 0.75, 4.5, 6.9];
  const posts = (m: MeshBuilder, col: Col): void => {
    for (const x of [-X, X]) {
      for (const z of [Z0, Z1]) baulk(m, [x, -0.3, z], [x, EAVE, z], 0.2, 0.2, col, { caps: 0, seed: x + z });
      baulk(m, [x, EAVE, Z0 - 0.3], [x, EAVE, Z1 + 0.3], 0.18, 0.22, shade(col, 1.05), { caps: 3, seed: x });
    }
  };
  const rafters = (m: MeshBuilder, col: Col, n: number, of: number): void => {
    for (let i = 0; i < n; i++) {
      const z = Z1 + 0.2 - ((Z1 - Z0 + 0.4) * i) / (of - 1);
      for (const s of [-1, 1]) baulk(m, [s * (X + 0.35), EAVE - 0.16, z], [0, RIDGE, z], 0.1, 0.16, shade(col, 0.94 + 0.04 * (i % 3)), { caps: 1, seed: i });
      baulk(m, [-X, EAVE + 0.05, z], [X, EAVE + 0.05, z], 0.09, 0.14, shade(col, 0.9), { caps: 0, seed: i + 5 });
    }
  };
  const standing = (): void => {
    for (const x of [-X, X]) for (const z of [Z0, Z1]) d.solid(CHAPEL.x, CHAPEL.z, E, g(CHAPEL.x, CHAPEL.z), x, 2.2, z, 0.11, 2.3, 0.11);
  };
  d.staged('hill-chapel-frame', () => {
    chapel((m) => {
      posts(m, NEW);
      rafters(m, NEW, 4, 7);
      // a scaffold up the front of it: two poles more, a stage of planks, a ladder
      for (const x of [-X - 0.1, 0, X + 0.1]) baulk(m, [x, -0.2, 2.0], [x, 5.2, 2.0], 0.09, 0.09, 0xb98a52, { caps: 2, seed: x + 2 });
      for (const y of [3.3, 4.9]) baulk(m, [-X - 0.4, y, 2.0], [X + 0.4, y, 2.0], 0.08, 0.08, 0xa87a46, { caps: 3, seed: y });
      for (const x of [-X, X]) baulk(m, [x, 3.3, 0.7], [x, 3.3, 2.15], 0.08, 0.08, 0xa87a46, { caps: 3, seed: x });
      planks(m, [-X - 0.3, 3.4, 1.0], [0, 0, 1.0], [2 * X + 0.6, 0, 0], 0xb98a52, 6, { bw: 0.25, ends: 3, th: 0.05 });
      baulk(m, [-X, 0.1, 2.05], [-0.1, 3.2, 2.05], 0.07, 0.05, 0xb98a52, { caps: 0, seed: 3 });
    });
    standing();
    for (const x of [-X - 0.1, 0, X + 0.1]) d.solid(CHAPEL.x, CHAPEL.z, E, g(CHAPEL.x, CHAPEL.z), x, 2, 2.0, 0.07, 2.2, 0.07);
    d.packs.place('lumber', 146.2, 224.4, 0.2);
    d.packs.place('lumber', 146.2, 224.4, 0.26, g(146.2, 224.4) + 0.36, 1, { bare: true, solid: false, tint: [1.2, 1.1, 0.88] });
    d.place(148.6, 226.2, 0.3, (m) => sawBench(m));
    d.solid(148.6, 226.2, 0.3, g(148.6, 226.2), 0, 0.36, 0, 1.05, 0.36, 0.2);
  });

  // ================================================================ 4. home
  d.staged('hill-chapel', () => {
    chapel((m) => {
      posts(m, 0x8c5a38);
      rafters(m, 0x7a4e30, 7, 7);
      // shingles, course over course, on both slopes, with their undersides
      const n = 9;
      const slope = Math.hypot(X + 0.45, RIDGE - EAVE + 0.3);
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const at = (k: number, lift: number): [number, number] => [s * (X + 0.45) * (1 - k), EAVE - 0.24 + (RIDGE + 0.14 - EAVE + 0.24) * k + lift];
          const [[ax, ay], [bx, by]] = [at(i / n, 0.05), at((i + 1.15) / n > 1 ? 1 : (i + 1.15) / n, 0)];
          const c = shade(0x9c4a30, 0.86 + 0.07 * ((i * 5) % 4));
          m.poly([[ax, ay, Z0 - 0.4], [ax, ay, Z1 + 0.5], [bx, by, Z1 + 0.5], [bx, by, Z0 - 0.4]], c, 0, 0, true);
        }
        // its edge, white, on the front
        baulk(m, [s * (X + 0.5), EAVE - 0.3, Z1 + 0.52], [0, RIDGE + 0.12, Z1 + 0.52], 0.06, 0.24, PALE, { caps: 1, seed: slope + s });
      }
      // boarded over the open front, with the bell in the gable
      baulk(m, [-X, EAVE + 0.02, Z1 + 0.1], [X, EAVE + 0.02, Z1 + 0.1], 0.16, 0.26, PALE, { caps: 3, seed: 4 });
      m.push().translate(0, 6.25, Z1 + 0.32);
      brassBell(m, 0.34);
      m.pop();
      // the cross that hung crooked is up on the ridge
      slab(m, 0, RIDGE + 0.85, Z1 + 0.3, 0.14, 1.6, 0.14, PALE, 'xXzZY');
      slab(m, 0, RIDGE + 1.12, Z1 + 0.3, 0.86, 0.14, 0.14, PALE, 'xXyYzZ');
      for (const s of [-1, 1]) {
        lanternBody(m, s * 1.6, EAVE - 0.55, Z1 + 0.1, true, 0.4);
        flowerTub(m, s * 2.35, 0, Z1 + 0.75, 3 + s);
      }
      d.lamps.push({ pos: m.xf(0, 3.4, 0.6), color: 0xffb060, radius: 12, flicker: 0.08 });
    });
    standing();
    for (const s of [-1, 1]) d.solid(CHAPEL.x, CHAPEL.z, E, g(CHAPEL.x, CHAPEL.z), s * 2.35, 0.35, Z1 + 0.75, 0.3, 0.35, 0.3);
  });
  d.staged('hill-crew', () => {
    // eleven who had tags and now have names
    d.place(CREW.x, CREW.z, 0, (m) => {
      for (let i = 0; i < 11; i++) {
        const back = i < 6;
        const x = back ? -1.75 + 0.7 * i : -1.4 + 0.7 * (i - 6);
        const z = back ? -0.75 : 0.65;
        const y = g(CREW.x + x, CREW.z + z) - g(CREW.x, CREW.z);
        m.push().translate(x, y, z);
        headboard(m, 0.44, 0.86, shade(PALE, 0.96 + 0.02 * (i % 4)));
        slab(m, 0, 0.56, 0.045, 0.2, 0.12, 0.02, 0xc9973a, 'xXyYZ', 0.6);
        for (let k = 0; k < 2; k++) slab(m, 0, 0.4 - 0.09 * k, 0.038, 0.26 - 0.06 * k, 0.03, 0.008, 0x4a3a2c, 'Z');
        for (let k = 0; k < 3; k++) m.blob(-0.12 + 0.12 * k, 0.08, 0.17, 0.055, 0.05, 0.055, 6, 3, [0xe8b23c, 0xb8402c, 0xe6dcc6][(i + k) % 3]!);
        m.pop();
      }
      // (out of the way of both rows, at their end)
      m.push().translate(-0.1, g(CREW.x - 0.1, CREW.z - 1.5) - g(CREW.x, CREW.z), -1.5);
      hoarding(d, m, 'The section crew', 'All eleven, by name', 2.6, 0.7, 1.15, CLOTH);
      m.pop();
    });
    const y = g(CREW.x, CREW.z);
    d.solid(CREW.x, CREW.z, 0, y, 0, 0.45, -0.75, 2.0, 0.45, 0.08);
    d.solid(CREW.x, CREW.z, 0, y, 0, 0.45, 0.65, 1.65, 0.45, 0.08);
    // lanterns from the chapel over to the bell post
    d.place(0, 0, 0, (m) => {
      const a: V3 = [141.5, g(141.5, 226.9) + 4.4, 226.9];
      const b: V3 = [151.5, g(151.5, 227.5) + 3.9, 227.4];
      lanterns(m, a, b, 0.7, 1.8);
    }, 0);
    // and flowers up on the arch's stones
    d.place(125, 198.4, 0, (m) => {
      for (const s of [-1, 1]) flowerTub(m, s * 3.1, g(125 + s * 3.1, 199.2) - g(125, 198.4), 0.8, 7 + s);
    });
  });
}
