// Brasscap: one wide street on the North Mesa, lamps coming on at dusk.
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { brasscapBacks } from '../props/backs.ts';
import { BALCONY_Y, building } from './frontier.ts';
import { JOINER_TOP, PUMP_HINGE, SAW_CUT, SAW_TOP, handPump, joinerBench, sawBench } from './furniture.ts';
import { STANDS } from '../../game/data/town-stages.ts';
import type { StandKey } from '../../game/data/town-stages.ts';
import { assay, bank, depot, docs, mesaHouse, streetLamps, streetStages, undertakers } from './street-stages.ts';
import { REACH, addSpot, clearSpots } from './spots.ts';
import type { JobName } from './spots.ts';
import { bountyBoard, dressMainStreet } from '../props/dressing.ts';
import { IRON_DARK, hoop, staves, wire } from '../props/joinery.ts';
import { PAINT, WOOD, barrel, bench, campfire, crate, fence, fenceBays, hitchingPost, telegraphPole, tent, trough, wagon, waterTower, well, windmill } from '../props/town.ts';

const E = Math.PI / 2; // facing east (+x)
const W = -Math.PI / 2; // facing west
const S = 0; // facing south (+z)
const N = Math.PI;

/** Front wall lines either side of main street. */
const WEST_X = 217.4;
const EAST_X = 238.6;

/** The street lamps. */
export const LAMPS: readonly [number, number][] = [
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

export function buildBrasscap(d: Dresser, keep: KeepOut[]): void {
  const rng = new Rng(1881);
  clearSpots();
  // a place to work out of doors (spots.ts): on the ground, or `up` over the ground a building stands on
  const mark = (id: string, job: JobName, x: number, z: number, facing: number, surface: number, clearance: number, on?: { x: number; z: number; up: number }, key?: StandKey) =>
    addSpot('street', id, job, { x, y: on ? d.ground.heightAt(on.x, on.z) + on.up : d.ground.heightAt(x, z), z }, facing, surface, clearance, key && STANDS[key]);
  const WALK = 0.34; // a boardwalk over its building's ground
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
  building(d, WEST_X, 58, E, { w: 9, d: 9, h: 3.6, wall: WOOD.grey, trim: WOOD.dark, front: 2.1, frontStyle: 'square', door: 'single', windows: 2, lit: 2, finish: 'sawn', cover: 'shingle', sign: 'Sheriff', chimney: true, seed: 1, room: 'sheriff' });
  mesaHouse(d);
  building(d, WEST_X, 89.5, E, { w: 8, d: 9, h: 3.5, wall: WOOD.raw, trim: WOOD.black, front: 2.0, frontStyle: 'peak', door: 'single', windows: 2, lit: 2, finish: 'sawn', cover: 'board', sign: "Fitch's Guns", signBg: '#2c2420', chimney: true, seed: 3, room: 'guns', shutters: 'guns-shutters' });
  docs(d);
  undertakers(d);

  // ------------------------------------------------ east side
  building(d, EAST_X, 52, W, { w: 8, d: 8, h: 3.5, wall: PAINT.mustard, trim: WOOD.dark, front: 2.0, frontStyle: 'square', door: 'single', windows: 2, lit: 2, finish: 'scroll', cover: 'shingle', sign: 'Telegraph', signSub: 'Western Territorial', flakes: 0.6, seed: 6, room: 'telegraph' });
  bank(d);
  building(d, EAST_X, 75.2, W, { w: 14, d: 13, h: 6.6, wall: PAINT.red, trim: 0xb08234, front: 1.9, frontStyle: 'stepped', porch: 'balcony', door: 'batwing', windows: 4, upper: 5, lit: 2, siding: 'batten', finish: 'scroll', porchCol: 0x7a2f24, sign: 'The Brass Bell', signSub: 'Saloon', signBg: '#5a1c16', chimney: true, flakes: 0.8, seed: 8, room: 'saloon' });
  building(d, EAST_X, 98, W, { w: 11, d: 11, h: 3.8, wall: WOOD.tan, trim: WOOD.red, front: 2.0, frontStyle: 'square', door: 'double', windows: 2, lit: 1, finish: 'scroll', cover: 'shingle', sign: 'Quint Mercantile', signSub: 'Dry Goods · Provisions', seed: 9, room: 'store' });
  assay(d);
  depot(d);

  // ------------------------------------------------ off the street
  // Reed Livery: a big barn and corral west of town
  building(d, 203, 110, E, { w: 12, d: 14, h: 5.6, wall: PAINT.red, trim: PAINT.pale, door: 'barn', windows: 0, upper: 1, lit: 0, sign: 'Reed Livery', flakes: 0.5, porch: 'none', deck: 0, seed: 12 });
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
    for (const bay of fenceBays(x0, z0, x1, z1, (x, z) => d.ground.heightAt(x, z))) {
      const [ax, , az] = bay.a;
      const [bx, , bz] = bay.b;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      d.solid(mx, mz, Math.atan2(bx - ax, bz - az), d.ground.heightAt(mx, mz), 0, 0.6, 0, 0.09, 0.7, Math.hypot(bx - ax, bz - az) / 2 + 0.07, bay);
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
  building(d, 248.5, 37.5, STAGE, { w: 7, d: 6, h: 3.2, wall: PAINT.mustard, trim: WOOD.dark, front: 2.0, frontStyle: 'square', door: 'single', windows: 2, lit: 2, finish: 'sawn', cover: 'shingle', sign: 'Overland Stage', signSub: 'Fort Mercy · Mail · Express', signBg: '#2c2420', deck: 1.6, chimney: true, seed: 19 });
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
  d.prism(228, 88, 0, d.ground.heightAt(228, 88), [[-1.02, 2.62], [1.02, 2.62], [1.02, 2.7], [0, 3.33], [-1.02, 2.7]], -1.45, 1.45, true);
  streetLamps(d, LAMPS);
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
  // under the lamp by the saloon's trough: the pail somebody filled it with, and a coil of line
  d.place(234.75, 65.8, 0.5, (m) => {
    staves(m, 0, 0, 0.02, 0.33, 0.13, 0.17, 9, WOOD.raw, 7, { k0: 0.7, k1: 1.05 });
    for (const [y, r] of [[0.06, 0.137], [0.25, 0.161]] as const) hoop(m, 0, 0, y, r, 9, 0.03);
    m.cyl(0, 0.25, 0.262, 0, 0.152, 0.152, 9, 0x35464c, 0.9);
    // (its bail fallen to one side)
    for (let i = 0; i < 6; i++) {
      const p = (k: number): [number, number, number] => [0.172 * Math.cos((k / 6) * Math.PI), 0.32 - 0.05 * Math.sin((k / 6) * Math.PI), 0.02 + 0.19 * Math.sin((k / 6) * Math.PI)];
      wire(m, p(i), p(i + 1), 0.008, IRON_DARK, 0.4);
    }
  });
  d.packs.place('coil', 234.0, 65.45, 2.2, undefined, 1.35);
  // and across the way a crate set down against the Mesa House's walk, short of its rail
  d.place(220.42, 74.6, 0.12, (m) => crate(m, 0, 0, 0, 0.6, 0, WOOD.tan));
  d.solid(220.42, 74.6, 0.12, d.ground.heightAt(220.42, 74.6), 0, 0.3, 0, 0.3, 0.3, 0.3);
  // two of them have somebody leaning on them, on the houses' side, looking at the street
  const lean = (id: string, [x, z]: [number, number, number], along: number) => {
    const out = x < 228 ? E : W;
    mark(id, 'smoke', x - Math.sin(out) * REACH.rail, z + along, out, 1.1, 0.3);
  };
  lean('sheriff-rail', rails[0]!, 0.8);
  lean('saloon-rail', rails[3]!, 0.7);
  // and one on the saloon's balcony (its rail stands 6 cm in from the edge of the deck, which is 2.6 deep)
  mark('saloon-balcony', 'smoke', EAST_X - (2.54 - REACH.rail), 76.9, W, 0.94, 0.3, { x: EAST_X, z: 75.2, up: BALCONY_Y });
  // the porches that get swept
  mark('bank-porch', 'sweep', EAST_X - 1.3, 64.1, N, 0, 0.7, { x: EAST_X, z: 61.8, up: WALK }, 'bank-open');
  mark('mesa-porch', 'sweep', WEST_X + 1.3, 79.6, S, 0, 0.7, { x: WEST_X, z: 78, up: WALK }, 'hotel-open');
  d.place(234.2, 68.5, E, (m) => trough(m, 0, 0, 0));
  d.place(221.8, 84.5, E, (m) => trough(m, 0, 0, 0));
  troughSolid(234.2, 68.5, E);
  troughSolid(221.8, 84.5, E);
  // the pump that fills the trough outside Fitch's
  {
    const [x, z] = [221.8, 86.05];
    d.place(x, z, 0, (m) => handPump(m));
    d.post(x, d.ground.heightAt(x, z), z, 0.14, 1.2);
    mark('fitch-pump', 'pump', x, z + REACH.pump, N, PUMP_HINGE, 0.5);
  }
  // the undertaker's joiner works in the open, south of it: a bench, and a board on two trestles
  {
    // (out from the wall: his lumber is stacked along it, props/dressing.ts)
    const b = { x: 213.0, z: 125.1 };
    const t = { x: 216.5, z: 125.7 };
    d.place(b.x, b.z, 0, (m) => joinerBench(m));
    d.solid(b.x, b.z, 0, d.ground.heightAt(b.x, b.z), 0, 0.5, 0, 0.95, 0.5, 0.31);
    d.place(t.x, t.z, 0, (m) => sawBench(m));
    d.solid(t.x, t.z, 0, d.ground.heightAt(t.x, t.z), 0, 0.36, 0, 1.05, 0.36, 0.2);
    // (he strikes 0.18 to the right of his middle, and saws 0.14)
    mark('joiner-bench', 'hammer', b.x + 0.1, b.z + 0.31 + REACH.edge, N, JOINER_TOP, 0.3);
    mark('joiner-trestles', 'saw', t.x + SAW_CUT - 0.14, t.z + 0.19 + REACH.edge, N, SAW_TOP, 0.3);
    keep.push({ x: 214.8, z: 125.6, r: 3.4 });
  }
  // wagons
  // Two cases already carried over from Fitch's walk. They sit on the
  // packing case in the bed, clear of the keg and the flour at the tail.
  const loaded = d.packs.ready;
  const caseZ = loaded ? 0.02 : -0.6;
  const caseTop = loaded ? 1.5 : 1.64;
  d.place(224.2, 100.5, 0.25, (m) => {
    wagon(m, 0, 0, 0, false);
    crate(m, 0.22, caseZ, caseTop, 0.6, 0.06, WOOD.ochre);
    crate(m, 0.2, caseZ + 0.01, caseTop + 0.6, 0.55, -0.08, WOOD.dark);
  });
  const cartGround = d.ground.heightAt(224.2, 100.5);
  d.solid(224.2, 100.5, 0.25, cartGround, 0, 0.9, 0, 0.9, 0.9, 1.8);
  d.solid(224.2, 100.5, 0.25, cartGround, 0.21, caseTop + 0.575, caseZ, 0.3, 0.575, 0.3);
  // (it is being loaded from the street side: who is seen first, up Main Street from the lift)
  mark('street-wagon', 'crate', 224.2 + 1.5, 100.1, W + 0.25, 0, 0.45);
  // (and a second hand at its tail, where the flour is)
  mark('street-wagon-tail', 'crate', 223.68, 98.05, S + 0.25, 0, 0.45);
  d.place(232.6, 117, Math.PI - 0.15, (m) => wagon(m, 0, 0, 0, true));
  // the bed and its sides, and the canvas over them, round on its bows
  d.solid(232.6, 117, Math.PI - 0.15, d.ground.heightAt(232.6, 117), 0, 0.78, 0, 0.95, 0.78, 1.8);
  d.prism(232.6, 117, Math.PI - 0.15, d.ground.heightAt(232.6, 117), [[-0.87, 1.5], [0.87, 1.5], [0.75, 2.06], [0.44, 2.5], [0, 2.67], [-0.44, 2.5], [-0.75, 2.06]], -1.8, 1.8);
  // its freight goes from the tail of it to the crates on the depot's porch, and back for more
  mark('depot-wagon', 'crate', 232.6 + 1.55, 117.6, W, 0, 0.45, undefined, 'depot-open');
  mark('depot-porch', 'crate', EAST_X - 1.75, 118.4, E, 0, 0.45, { x: EAST_X, z: 121.6, up: WALK }, 'depot-open');
  // a horse is brushed before the livery's doors: it stands across him, 0.8 m ahead
  mark('livery-yard', 'horse', 203 + 3.9, 112.4, W, 0, 0.45);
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
  // Last case waiting on the walk.
  d.place(WEST_X + 0.8, 92.4, E, (m) => crate(m, 0, 0, FL, 0.8, 0.2));
  d.solid(WEST_X + 0.8, 92.4, E + 0.2, d.ground.heightAt(WEST_X + 0.8, 92.4), 0, FL + 0.4, 0, 0.4, 0.4, 0.4);
  clutter(WEST_X + 0.7, 104.4, E, 2);
  clutter(WEST_X + 0.8, 121, E, 1);
  clutter(EAST_X - 0.7, 49.5, W, 2);
  mark('telegraph-porch', 'paper', EAST_X - 0.7 - 0.56, 49.5, W, 0.485, 0.3, { x: EAST_X, z: 52, up: WALK });
  clutter(EAST_X - 0.8, 70.2, W, 0);
  clutter(EAST_X - 0.7, 80.6, W, 2);
  clutter(EAST_X - 0.9, 94.2, W, 1);
  clutter(EAST_X - 0.8, 102, W, 0);
  clutter(EAST_X - 0.8, 118, W, 1);
  clutter(EAST_X - 0.8, 125.6, W, 3);

  // the bounty board outside the sheriff's
  bountyBoard(d, 221.2, 64.2, E);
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
  dressMainStreet(d);
  streetStages(d);
  void rng;
}
