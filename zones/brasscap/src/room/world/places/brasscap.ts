// Brasscap: one wide street on the North Mesa, lamps coming on at dusk.
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { brasscapBacks } from '../props/backs.ts';
import { PAINT, WOOD, barrel, bench, building, campfire, crate, fence, hitchingPost, lampPost, telegraphPole, tent, trough, wagon, waterTower, well, windmill } from '../props/town.ts';

const E = Math.PI / 2; // facing east (+x)
const W = -Math.PI / 2; // facing west
const S = 0; // facing south (+z)
const N = Math.PI;

/** Front wall lines either side of main street. */
const WEST_X = 217.4;
const EAST_X = 238.6;

export function buildBrasscap(d: Dresser, keep: KeepOut[]): void {
  const rng = new Rng(1881);
  // what the street furniture stops: a trough (2.2 x 0.7, 0.6 high, local x along it), an A tent
  // (3.2 long, 3 wide at the foot, 1.9 to the ridge: a wide low box and a narrow high one)
  const troughSolid = (x: number, z: number, yaw: number) => d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.3, 0, 1.15, 0.3, 0.38);
  const tentSolid = (x: number, z: number, yaw: number) => {
    const gy = d.ground.heightAt(x, z);
    d.solid(x, z, yaw, gy, 0, 0.4, 0, 1.15, 0.4, 1.6);
    d.solid(x, z, yaw, gy, 0, 1.25, 0, 0.5, 0.5, 1.6);
  };
  keep.push({ x: 228, z: 88, r: 50 });

  // ------------------------------------------------ west side, north to south
  building(d, WEST_X, 58, E, { w: 9, d: 9, h: 3.6, wall: WOOD.grey, trim: WOOD.dark, front: 1.7, frontStyle: 'square', door: 'single', windows: 2, lit: 2, sign: 'Sheriff', chimney: true, seed: 1 });
  building(d, WEST_X, 78, E, { w: 11, d: 11, h: 6.5, wall: PAINT.green, trim: PAINT.pale, front: 1.5, frontStyle: 'stepped', porch: 'balcony', door: 'double', windows: 2, upper: 4, lit: 1, sign: 'Mesa House', signSub: 'Rooms · Baths', seed: 2 });
  building(d, WEST_X, 89.5, E, { w: 8, d: 9, h: 3.5, wall: WOOD.raw, trim: WOOD.black, front: 2.0, frontStyle: 'peak', door: 'single', windows: 2, lit: 2, sign: "Fitch's Guns", signBg: '#2c2420', chimney: true, seed: 3 });
  building(d, WEST_X, 107, E, { w: 8, d: 8, h: 3.5, wall: PAINT.cream, trim: PAINT.blue, front: 1.6, frontStyle: 'square', door: 'single', windows: 2, lit: 1, sign: 'Doc Halloran', signSub: 'Physician & Surgeon', signBg: '#39485a', seed: 4 });
  building(d, WEST_X, 118.5, E, { w: 8.5, d: 9, h: 3.5, wall: WOOD.tan, trim: WOOD.dark, front: 1.6, frontStyle: 'stepped', door: 'single', windows: 2, lit: 0, sign: 'Undertaker', signBg: '#221c1a', seed: 5 });

  // ------------------------------------------------ east side
  building(d, EAST_X, 52, W, { w: 8, d: 8, h: 3.5, wall: PAINT.mustard, trim: WOOD.dark, front: 1.6, frontStyle: 'square', door: 'single', windows: 2, lit: 2, sign: 'Telegraph', signSub: 'Western Territorial', seed: 6 });
  building(d, EAST_X, 61.8, W, { w: 9, d: 10, h: 3.8, wall: PAINT.blue, trim: PAINT.pale, front: 1.9, frontStyle: 'peak', door: 'double', windows: 2, lit: 0, sign: 'Cattlemens Bank', signBg: '#27323f', seed: 7 });
  building(d, EAST_X, 75.2, W, { w: 14, d: 13, h: 6.6, wall: PAINT.red, trim: 0xc89a3c, front: 1.9, frontStyle: 'stepped', porch: 'balcony', door: 'batwing', windows: 4, upper: 5, lit: 2, sign: 'The Brass Bell', signSub: 'Saloon', signBg: '#5a1c16', chimney: true, seed: 8 });
  building(d, EAST_X, 98, W, { w: 11, d: 11, h: 3.8, wall: WOOD.tan, trim: WOOD.red, front: 2.0, frontStyle: 'square', door: 'double', windows: 2, lit: 1, sign: 'Quint Mercantile', signSub: 'Dry Goods · Provisions', seed: 9 });
  building(d, EAST_X, 109.6, W, { w: 8, d: 8, h: 3.5, wall: WOOD.grey, trim: PAINT.green, front: 1.6, frontStyle: 'peak', door: 'single', windows: 2, lit: 1, sign: 'Assay Office', seed: 10 });
  building(d, EAST_X, 121.6, W, { w: 12, d: 10, h: 4.2, wall: WOOD.raw, trim: WOOD.dark, door: 'barn', windows: 2, lit: 1, sign: 'Brasscap Depot', signSub: 'Freight · The Long Drop', porch: 'roof', seed: 11 });

  // ------------------------------------------------ off the street
  // Reed Livery: a big barn and corral west of town
  building(d, 203, 110, E, { w: 12, d: 14, h: 5.6, wall: PAINT.red, trim: PAINT.pale, door: 'barn', windows: 0, upper: 1, lit: 0, sign: 'Reed Livery', porch: 'none', deck: 0, seed: 12 });
  keep.push({ x: 196, z: 112, r: 0, hx: 16, hz: 17, yaw: 0 });
  d.place(0, 0, 0, (m) => {
    const g = (x: number, z: number) => d.ground.heightAt(x, z);
    fence(m, 206, 119, 206, 132, g, 0);
    fence(m, 206, 132, 184, 132, g, 0);
    fence(m, 184, 132, 184, 119, g, 0);
    fence(m, 184, 119, 189, 119, g, 0);
  }, 0);
  // the rails stop a body, panel by panel as the ground goes
  const fenceSolid = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.4));
    for (let i = 0; i < n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n;
      const az = z0 + ((z1 - z0) * i) / n;
      const bx = x0 + ((x1 - x0) * (i + 1)) / n;
      const bz = z0 + ((z1 - z0) * (i + 1)) / n;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      d.solid(mx, mz, Math.atan2(bx - ax, bz - az), d.ground.heightAt(mx, mz), 0, 0.6, 0, 0.09, 0.7, Math.hypot(bx - ax, bz - az) / 2 + 0.07);
    }
  };
  fenceSolid(206, 119, 206, 132);
  fenceSolid(206, 132, 184, 132);
  fenceSolid(184, 132, 184, 119);
  fenceSolid(184, 119, 189, 119);
  windmill(d, 188, 122);
  d.place(193, 124, 0.4, (m) => trough(m, 0, 0, 0));
  troughSolid(193, 124, 0.4);
  // houses and shacks behind the fronts
  const shacks: [number, number, number, number, number][] = [
    [200, 56, S, WOOD.grey, 13],
    [198, 80, E, WOOD.raw, 14],
    [262, 62, W, WOOD.tan, 15],
    [264, 104, N, WOOD.grey, 16],
    [256, 124, W, WOOD.raw, 17],
    [208, 132, S, WOOD.tan, 18],
  ];
  for (const [x, z, yaw, col, seed] of shacks) {
    building(d, x, z, yaw, { w: 6 + (seed % 3), d: 6, h: 3.1, wall: col, trim: WOOD.dark, door: 'single', windows: 1, lit: seed % 2 ? 1 : 2, deck: 1.6, chimney: true, roof: seed % 3 === 0 ? 0x7f8388 : undefined, seed });
    keep.push({ x, z, r: 9 });
  }
  // the first house a traveller comes to: the stage office, its front and its lamp turned up the road to meet him
  const STAGE = Math.atan2(250 - 248.5, 8 - 37.5);
  building(d, 248.5, 37.5, STAGE, { w: 7, d: 6, h: 3.2, wall: PAINT.mustard, trim: WOOD.dark, front: 1.5, frontStyle: 'square', door: 'single', windows: 2, lit: 2, sign: 'Overland Stage', signSub: 'Fort Mercy · Mail · Express', signBg: '#2c2420', deck: 1.6, chimney: true, seed: 19 });
  keep.push({ x: 248.5, z: 37.5, r: 9 });
  d.place(248.5, 37.5, STAGE, (m) => {
    // trunks off the last coach, a mail sack, the bench the driver waits on
    crate(m, -2.6, 4.2, 0, 0.8, 0.3, WOOD.dark);
    crate(m, -2.5, 4.1, 0.8, 0.55, -0.2, WOOD.red);
    barrel(m, 3.0, 4.3);
    bench(m, 2.2, 3.5, Math.PI, 0.34);
  });
  {
    const gy = d.ground.heightAt(248.5, 37.5);
    d.solid(248.5, 37.5, STAGE, gy, -2.55, 0.68, 4.15, 0.45, 0.68, 0.45);
    d.solid(248.5, 37.5, STAGE, gy, 3.0, 0.45, 4.3, 0.36, 0.45, 0.36);
    // (the bench stands on the deck; turned half round in the frame, so its box is too)
    d.solid(248.5, 37.5, STAGE, gy, 2.2, 0.34 + 0.3, 3.5, 0.85, 0.3, 0.25);
  }
  // the tank is lettered toward the stage road in, and back down the street
  waterTower(d, 240, 41, Math.atan2(250 - 240, 8 - 41));
  keep.push({ x: 240, z: 41, r: 5 });

  // ------------------------------------------------ the street
  d.place(228, 88, 0, (m) => well(m, 0, 0));
  // round, as the stones are: a box's flat face stopped a walker dead and its corners caught.
  // Up to the roof: a lid at 1.2 m (over a 0.9 m rim) was a step a jump landed on, in the shaft
  d.post(228, d.ground.heightAt(228, 88) - 0.1, 88, 1.12, 2.7);
  // and its roof, past the posts' tops and out to the eaves, so a camera craned over a hat stays out of it
  d.solid(228, 88, 0, d.ground.heightAt(228, 88), 0, 2.98, 0, 1.45, 0.34, 1.02);
  const lampsAt: [number, number][] = [
    [221.6, 50],
    [234.4, 66.5],
    [221.6, 71.5],
    [234.4, 85],
    [221.6, 96],
    [234.4, 104.5],
    [221.6, 113],
    [234.4, 128],
    [226, 140],
    [243, 148],
  ];
  for (const [x, z] of lampsAt) {
    d.place(x, z, x < 228 ? 0 : Math.PI, (m) => lampPost(d, m, 0, 0));
    d.post(x, d.ground.heightAt(x, z), z, 0.12, 3);
  }
  // hitching rails and troughs out front
  const rails: [number, number, number][] = [
    [221.7, 56, 0],
    [221.7, 79, 0],
    [234.3, 72, 0],
    [234.3, 78.5, 0],
    [234.3, 97, 0],
    [221.7, 107, 0],
  ];
  for (const [x, z] of rails) {
    d.place(x, z, E, (m) => hitchingPost(m, 0, 0, 0, 3.2));
    d.solid(x, z, E, d.ground.heightAt(x, z), 0, 0.6, 0, 1.7, 0.6, 0.1);
  }
  d.place(234.2, 68.5, E, (m) => trough(m, 0, 0, 0));
  d.place(221.8, 84.5, E, (m) => trough(m, 0, 0, 0));
  troughSolid(234.2, 68.5, E);
  troughSolid(221.8, 84.5, E);
  // wagons
  d.place(224.2, 100.5, 0.25, (m) => wagon(m, 0, 0, 0, false));
  d.solid(224.2, 100.5, 0.25, d.ground.heightAt(224.2, 100.5), 0, 0.9, 0, 0.9, 0.9, 1.8);
  d.place(232.6, 117, Math.PI - 0.15, (m) => wagon(m, 0, 0, 0, true));
  d.solid(232.6, 117, Math.PI - 0.15, d.ground.heightAt(232.6, 117), 0, 1.3, 0, 0.95, 1.3, 1.8);
  d.place(243, 132, 1.9, (m) => wagon(m, 0, 0, 0, false));
  d.solid(243, 132, 1.9, d.ground.heightAt(243, 132), 0, 0.9, 0, 0.9, 0.9, 1.8);

  // clutter on the boardwalks: barrels, crates, benches
  const FL = 0.34;
  const clutter = (x: number, z: number, yaw: number, kind: number) => {
    d.place(x, z, yaw, (m) => {
      if (kind === 0) {
        barrel(m, 0, 0, FL);
        barrel(m, 0.8, 0.15, FL);
        barrel(m, 0.4, 0.05, FL + 0.92, WOOD.grey);
      } else if (kind === 1) {
        crate(m, 0, 0, FL, 0.8, 0.2);
        crate(m, 0.9, 0.1, FL, 0.6, -0.3, WOOD.raw);
        crate(m, 0.1, 0, FL + 0.8, 0.55, 0.5, WOOD.grey);
      } else if (kind === 2) bench(m, 0, 0, 0, FL);
      else {
        barrel(m, 0, 0, FL);
        crate(m, 0.85, 0, FL, 0.7, 0.1);
      }
    });
    // what is stacked on the boardwalk is solid: one box over each group (local x along the wall)
    const gy = d.ground.heightAt(x, z);
    if (kind === 0) d.solid(x, z, yaw, gy, 0.4, FL + 0.9, 0.07, 0.75, 0.9, 0.42);
    else if (kind === 1) d.solid(x, z, yaw, gy, 0.4, FL + 0.68, 0.02, 0.8, 0.68, 0.42);
    else if (kind === 2) d.solid(x, z, yaw, gy, 0, FL + 0.53, -0.03, 0.86, 0.53, 0.28);
    else d.solid(x, z, yaw, gy, 0.42, FL + 0.44, 0, 0.78, 0.44, 0.37);
  };
  // (x just inside the porch, facing the street)
  clutter(WEST_X + 0.7, 54.6, E, 2);
  clutter(WEST_X + 0.8, 61.2, E, 0);
  clutter(WEST_X + 0.7, 74.4, E, 2);
  clutter(WEST_X + 0.9, 82.4, E, 3);
  clutter(WEST_X + 0.8, 92.4, E, 1);
  clutter(WEST_X + 0.7, 104.4, E, 2);
  clutter(WEST_X + 0.8, 121, E, 1);
  clutter(EAST_X - 0.7, 49.5, W, 2);
  clutter(EAST_X - 0.8, 70.2, W, 0);
  clutter(EAST_X - 0.7, 80.6, W, 2);
  clutter(EAST_X - 0.9, 94.2, W, 1);
  clutter(EAST_X - 0.8, 102, W, 0);
  clutter(EAST_X - 0.8, 118, W, 1);
  clutter(EAST_X - 0.8, 125.6, W, 3);

  // the bounty board outside the sheriff's
  d.place(221.2, 64.2, E, (m) => {
    m.box(-0.9, 1.2, 0, 0.12, 2.4, 0.12, WOOD.dark, 0);
    m.box(0.9, 1.2, 0, 0.12, 2.4, 0.12, WOOD.dark, 0);
    m.box(0, 1.55, 0, 2.0, 1.3, 0.08, WOOD.raw, 0);
    m.taper(0, 2.4, 0, 2.3, 0.3, 0.5, 0.9, 0.2, 0x5a4334, 0);
    // Five wanted posters, each a printed sheet: WANTED across the head, a likeness cut in black
    // (hat, head and shoulders), the name and the price. The names are the board's own bounties
    // (src/game/data/quests.ts). Each sheet's shape is written out here: nothing is drawn by lot.
    const INK = 0x2e2018;
    const posters: { at: [number, number, number]; name: string; pay: string; paper: number; brim: number; crown: number; top: number; head: number; back: number }[] = [
      { at: [-0.56, 1.86, 0.03], name: 'Dandy Jim', pay: '$40 Reward', paper: 0xe2d4b0, brim: 0.15, crown: 0.06, top: 0.95, head: 0.07, back: 0.22 },
      { at: [0, 1.85, -0.04], name: 'Coyote Kate', pay: '$55 Reward', paper: 0xdccba2, brim: 0.21, crown: 0.045, top: 0.7, head: 0.065, back: 0.19 },
      { at: [0.56, 1.87, 0.045], name: 'The Deacon', pay: '$75 Reward', paper: 0xe8dcbc, brim: 0.17, crown: 0.075, top: 0.85, head: 0.068, back: 0.21 },
      { at: [-0.3, 1.22, -0.035], name: 'One-Eyed Ezra', pay: '$90 Reward', paper: 0xe6d8b4, brim: 0, crown: 0, top: 1, head: 0.078, back: 0.25 },
      { at: [0.31, 1.21, 0.04], name: 'Three-Finger Hale', pay: '$55 Reward', paper: 0xdfd0a8, brim: 0.19, crown: 0.05, top: 0.6, head: 0.07, back: 0.23 },
    ];
    for (const o of posters) {
      m.push().translate(o.at[0], o.at[1], 0.05).rotate(0, 0, o.at[2]).scale(0.92);
      // the sheet and the tack that holds it
      m.box(0, 0, 0, 0.5, 0.62, 0.01, o.paper, 0);
      m.box(0, 0.285, 0.012, 0.022, 0.022, 0.014, 0x3a2a20, 0);
      d.sign(m, 'Wanted', 0, 0.2, 0.012, 0.44, 0.11, { bg: '#2e2018', ink: '#f1e2b8', border: '#2e2018' });
      // the likeness: a tan ground, the wanted man in black on it
      const cy = 0.03;
      m.box(0, cy, 0.008, 0.44, 0.22, 0.008, 0xc7b288, 0);
      m.taper(0, cy - 0.075, 0.015, o.back, 0.07, 0.008, 0.5, 1, INK, 0);
      m.box(0, cy - 0.005, 0.015, o.head, 0.085, 0.008, INK, 0);
      if (o.brim) {
        m.box(0, cy + 0.036, 0.016, o.brim, 0.016, 0.008, INK, 0);
        m.taper(0, cy + 0.044 + o.crown / 2, 0.016, 0.1, o.crown, 0.008, o.top, 1, INK, 0);
      } else {
        // bare-headed, with a patch over one eye
        m.box(0, cy + 0.044, 0.015, o.head + 0.012, 0.022, 0.008, INK, 0);
        m.box(0.012, cy + 0.012, 0.02, 0.03, 0.022, 0.004, o.paper, 0);
      }
      d.sign(m, o.name, 0, -0.135, 0.012, 0.44, 0.11, { bg: '#f6ead0', ink: '#2a1a10', border: '#f6ead0' });
      d.sign(m, o.pay, 0, -0.24, 0.012, 0.36, 0.09, { bg: '#f6ead0', ink: '#8a2a1a', border: '#f6ead0' });
      m.pop();
    }
    d.sign(m, 'Wanted', 0, 2.42, 0.27, 1.5, 0.375, { bg: '#3a2418' });
  });
  d.solid(221.2, 64.2, E, d.ground.heightAt(221.2, 64.2), 0, 1.2, 0, 1.0, 1.2, 0.12);

  // telegraph wire running north out of town along the stage road
  const poles: [number, number][] = [
    [243.5, 47],
    [241, 30],
    [254.5, 14],
    [256, -6],
    [256.5, -28],
  ];
  d.place(0, 0, 0, (m) => {
    let prev: [number, number, number] | null = null;
    for (const [x, z] of poles) {
      const y = d.ground.heightAt(x, z);
      telegraphPole(m, x, z, 0.2, y);
      const top: [number, number, number] = [x, y + 6.6, z];
      if (prev) {
        for (const off of [-0.8, 0.8]) {
          // a sagging wire in three straight pieces
          let a: [number, number, number] = [prev[0] + off, prev[1] + 0.2, prev[2]];
          for (let k = 1; k <= 4; k++) {
            const t = k / 4;
            const b: [number, number, number] = [prev[0] + (top[0] - prev[0]) * t + off, prev[1] + (top[1] - prev[1]) * t + 0.2 - Math.sin(t * Math.PI) * 0.7, prev[2] + (top[2] - prev[2]) * t];
            m.rod(a, b, 0.012, 0.012, 3, 0x1c1814, 0);
            a = b;
          }
        }
      }
      prev = top;
    }
  }, 0);
  for (const [x, z] of poles) d.post(x, d.ground.heightAt(x, z), z, 0.14, 4);

  // a drover's camp by the north road, and miners' tents toward the head frame
  d.place(262, 26, 0, (m) => {
    tent(m, 0, 0, 0.5);
    tent(m, 4.2, 1.5, -0.4, 0xbfae8a);
    campfire(d, m, 2.2, 4.2);
    crate(m, -1.8, 3.2, 0, 0.6, 0.4);
    barrel(m, 5.6, 4.6);
  });
  tentSolid(262, 26, 0.5);
  tentSolid(266.2, 27.5, -0.4);
  d.solid(260.2, 29.2, 0.4, d.ground.heightAt(260.2, 29.2), 0, 0.3, 0, 0.3, 0.3, 0.3);
  d.post(267.6, d.ground.heightAt(267.6, 30.6), 30.6, 0.36, 0.9);
  keep.push({ x: 264, z: 28, r: 8 });
  d.place(192, 90, 0, (m) => {
    tent(m, 0, 0, 1.3, 0xc8bb98);
    tent(m, -1, 5, 1.6);
    campfire(d, m, 3.6, 2.6);
  });
  tentSolid(192, 90, 1.3);
  tentSolid(191, 95, 1.6);
  keep.push({ x: 192, z: 92, r: 8 });
  // what stands behind the fronts: back doors, lean-tos, the saloon's outside stair, woodpiles, privies
  brasscapBacks(d);
  void rng;
}
