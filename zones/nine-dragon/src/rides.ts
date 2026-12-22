// What moves: the Rail City monorail, the Throat cable car, the vein lift to the Crown, the travel version's lifts,
// and the hoverboards. The shapes are the original's; it drove them frame by frame, and here each is a loop.
import * as THREE from 'three';
import { solid, type Space, type Zone } from '@engine2/sdk';
import { GeoBuilder, mul, rgb, type RGB } from './room/world/geo.ts';
import { NEON } from './room/world/theme.ts';
import { CABLE, PAGODA, RAIL, RAIL_LEN, RAIL_STATIONS, railAt, type RailPt } from './room/world/rail.ts';
import { floorY, LEVEL_COUNT } from './room/core/constants.ts';
import type { BoxCol } from './room/world/ctx.ts';
import { LIFT } from '../shaders/common.ts';
import { LIFT_LOOP, LIFT_R, LIFTS, liftY } from './travel.ts';

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CAR_L = 12, CAR_W = 2.9, FLOOR = 0.3, ROOF = 3.3, PITCH = CAR_L + 0.9, CARS = 3, HATCH_X = 3.6, V_MAX = 23, DWELL = 9;

function buildCar(i: number): { group: THREE.Group; cols: BoxCol[] } {
  const b = new GeoBuilder(0);
  const red = rgb(0x7a1c1c), dark = rgb(0x15171d), gold = rgb(0xc9a24e), warm: RGB = [1.0, 0.72, 0.4], cream = rgb(0xd8ccb0);
  const cols: BoxCol[] = [];
  const col = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => cols.push({ x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, rotY: 0 });
  const hw = CAR_W / 2, hl = CAR_L / 2;
  // underframe + skirt light
  b.box('solid', 0, 0.02, 0, CAR_L - 0.6, 0.36, CAR_W - 0.5, dark);
  for (const s of [-1, 1]) b.box('neon', 0, 0.16, s * (hw - 0.02), CAR_L - 0.4, 0.05, 0.04, NEON.cyan, { params: [2.6, 0, 0, 0.2] });
  // floor
  b.box('solid', 0, FLOOR - 0.06, 0, CAR_L, 0.12, CAR_W, mul(cream, 0.5));
  col(0, FLOOR - 0.1, 0, CAR_L, 0.2, CAR_W);
  // roof, with a skylight hatch over the cargo stack
  const roofTop = ROOF, rt = 0.16, ry = roofTop - rt / 2;
  const piece = (x0: number, x1: number, z0: number, z1: number) => {
    b.box('solid', (x0 + x1) / 2, ry, (z0 + z1) / 2, x1 - x0, rt, z1 - z0, dark);
    col((x0 + x1) / 2, ry, (z0 + z1) / 2, x1 - x0, rt, z1 - z0);
  };
  piece(-hl, HATCH_X - 1, -hw, hw);
  piece(HATCH_X + 1, hl, -hw, hw);
  piece(HATCH_X - 1, HATCH_X + 1, -hw, -0.7);
  piece(HATCH_X - 1, HATCH_X + 1, 0.7, hw);
  for (const s of [-1, 1]) {
    b.box('solid', 0, roofTop + 0.07, s * (hw - 0.05), CAR_L, 0.14, 0.1, gold, { params: [0.3, 0, 0, 0] });
    b.box('neon', 0, roofTop + 0.02, s * (hw - 0.16), CAR_L - 0.5, 0.03, 0.05, NEON.red, { params: [2.2, 0, 0, 0.3] });
  }
  for (const x of [HATCH_X - 1.05, HATCH_X + 1.05]) b.box('solid', x, roofTop + 0.05, 0, 0.1, 0.1, 1.5, gold, { params: [0.3, 0, 0, 0] });
  // roof furniture: ribs and low vents (nothing to trip on)
  for (let k = -4; k <= 4; k++) if (Math.abs(k * 1.25 - HATCH_X) > 1.3) b.box('solid', k * 1.25, roofTop + 0.02, 0, 0.08, 0.05, CAR_W - 0.5, mul(dark, 1.8));
  for (const x of [-4.4, -1.2]) { b.box('solid', x, roofTop + 0.09, 0, 1.1, 0.16, 0.9, mul(dark, 2.2), { grad: 0.3 }); b.box('neon', x, roofTop + 0.18, 0, 0.7, 0.02, 0.5, NEON.cyan, { params: [1.2, 0, 0, 0.6] }); }
  // gangway lips so the roof run is one street
  for (const s of [-1, 1]) {
    b.box('solid', s * (hl + 0.35), roofTop - 0.05, 0, 0.9, 0.08, 2.2, mul(dark, 1.4));
    col(s * (hl + 0.35), roofTop - 0.06, 0, 0.9, 0.1, 2.2);
  }
  // walls: lacquer below, lit windows, gold band; the middle stands open as the doorway
  for (const s of [-1, 1]) {
    const z = s * (hw - 0.06);
    for (const [x0, x1] of [[-hl, -1.6], [1.6, hl]]) {
      const cx = (x0 + x1) / 2, w = x1 - x0;
      b.box('solid', cx, FLOOR + 0.5, z, w, 1.0, 0.1, red, { grad: 0.25 });
      b.box('solid', cx, FLOOR + 1.02, z, w, 0.07, 0.14, gold, { params: [0.3, 0, 0, 0] });
      b.box('neon', cx, FLOOR + 1.62, z, w - 0.2, 1.1, 0.04, warm, { params: [0.85, 0, 0, 0.6] });
      for (let k = 0; k <= 4; k++) b.box('solid', x0 + (w * k) / 4, FLOOR + 1.62, z, 0.09, 1.16, 0.12, dark);
      b.box('solid', cx, FLOOR + 2.52, z, w, 0.66, 0.1, red);
      col(cx, (FLOOR + roofTop) / 2, z, w, roofTop - FLOOR, 0.12);
    }
    // doorway frame
    for (const x of [-1.6, 1.6]) b.box('neon', x, FLOOR + 1.4, z, 0.06, 2.7, 0.06, NEON.cyan, { params: [2.2, 0, 0, 0.2] });
    b.box('neon', 0, roofTop - 0.2, z, 3.2, 0.05, 0.06, NEON.cyan, { params: [2.2, 0, 0, 0.2] });
  }
  for (const s of [-1, 1]) {
    const x = s * (hl - 0.06);
    b.box('solid', x, FLOOR + 0.5, 0, 0.1, 1.0, CAR_W, red, { grad: 0.25 });
    b.box('neon', x, FLOOR + 1.62, 0, 0.04, 1.1, CAR_W - 0.5, warm, { params: [0.85, 0, 0, 0.6] });
    b.box('solid', x, FLOOR + 2.52, 0, 0.1, 0.66, CAR_W, red);
    for (const z of [-hw + 0.1, 0, hw - 0.1]) b.box('solid', x, FLOOR + 1.62, z, 0.12, 1.16, 0.1, dark);
    col(x, (FLOOR + roofTop) / 2, 0, 0.12, roofTop - FLOOR, CAR_W);
  }
  // inside: benches, a cargo stack under the hatch, two paper lanterns
  for (const s of [-1, 1]) for (const [x0, x1] of [[-hl + 0.4, -2], [-0.6 + HATCH_X + 1.8, hl - 0.4]]) if (x1 > x0) b.box('solid', (x0 + x1) / 2, FLOOR + 0.42, s * (hw - 0.4), x1 - x0, 0.1, 0.5, mul(cream, 0.7));
  b.box('solid', HATCH_X, FLOOR + 0.5, 0, 1.3, 1.0, 1.2, rgb(0x5a4630), { grad: 0.3 });
  b.box('solid', HATCH_X, FLOOR + 0.5, 0, 1.34, 0.1, 1.24, red);
  col(HATCH_X, FLOOR + 0.5, 0, 1.3, 1.0, 1.2);
  b.box('solid', HATCH_X - 1.1, FLOOR + 0.25, 0.2, 0.7, 0.5, 0.7, rgb(0x4a3a2a), { rotY: 0.3 });
  col(HATCH_X - 1.1, FLOOR + 0.25, 0.2, 0.7, 0.5, 0.7);
  for (const x of [-3.6, 0]) b.ball('neon', x, roofTop - 0.5, 0, 0.16, 0.22, 0.16, warm, { params: [1.1, 0, 0, 0.4], seg: 6, rings: 4 });
  // nose and tail
  if (i === 0 || i === CARS - 1) {
    const s = i === 0 ? 1 : -1, lamp = i === 0 ? NEON.white : NEON.red;
    b.box('solid', s * (hl + 0.5), FLOOR + 0.9, 0, 1.0, 1.9, CAR_W - 0.5, red, { grad: 0.3 });
    b.box('solid', s * (hl + 1.15), FLOOR + 0.6, 0, 0.5, 1.2, CAR_W - 1.1, mul(red, 0.8));
    b.box('solid', s * (hl + 0.5), FLOOR + 1.9, 0, 1.04, 0.1, CAR_W - 0.4, gold, { params: [0.3, 0, 0, 0] });
    for (const z of [-0.7, 0.7]) b.ball('neon', s * (hl + 1.4), FLOOR + 0.7, z, 0.12, 0.16, 0.16, lamp, { params: [4, 0, 0, 0.2], seg: 6, rings: 4 });
    b.box('neon', s * (hl + 1.02), FLOOR + 1.5, 0, 0.04, 0.34, 1.5, i === 0 ? NEON.amber : NEON.red, { params: [2.4, 0, 0, 0.5] });
  }
  return { group: b.build('monorail '), cols };
}

function chaikin(p: number[][], n: number): number[][] {
  for (let k = 0; k < n; k++) {
    const q: number[][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

function buildGondola(): THREE.Group {
  const b = new GeoBuilder(0);
  const red = rgb(0x8a2420), dark = rgb(0x15171d), gold = rgb(0xc9a24e), warm: RGB = [1.0, 0.72, 0.4];
  b.box('solid', 0, -0.08, 0, 2.3, 0.16, 2.3, mul(red, 0.7));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('solid', sx * 1.08, 1.3, sz * 1.08, 0.1, 2.6, 0.1, dark);
  for (const s of [-1, 1]) {
    b.box('solid', s * 1.1, 0.5, 0, 0.08, 1.0, 2.2, red, { grad: 0.3 });
    b.box('solid', s * 1.1, 1.03, 0, 0.12, 0.07, 2.3, gold, { params: [0.3, 0, 0, 0] });
    b.box('solid', 0, 0.5, s * 1.1, 0.7, 1.0, 0.08, red, { grad: 0.3 });
    for (const x of [-0.75, 0.75]) b.box('solid', x, 0.5, s * 1.1, 0.7, 1.0, 0.08, red, { grad: 0.3 });
  }
  b.roof(0, 2.6, 0, 3.0, 3.0, 0.8, rgb(0x1c2430), { lift: 0.35 });
  b.box('solid', 0, 3.9, 0, 0.14, 1.9, 0.14, dark);
  b.cyl('solid', 0, 4.7, 0, 0.3, 0.3, 0.22, 10, gold, { params: [0.3, 0, 0, 0] });
  for (const [lx, lz] of [[1.35, 1.35], [-1.35, -1.35]]) { b.box('solid', lx, 2.45, lz, 0.03, 0.3, 0.03, dark); b.ball('neon', lx, 2.2, lz, 0.13, 0.18, 0.13, warm, { params: [1.5, 0, 0, 0.4], seg: 6, rings: 4 }); }
  for (const s of [-1, 1]) b.box('neon', s * 1.12, 0.06, 0, 0.04, 0.05, 2.2, NEON.amber, { params: [2.4, 0, 0, 0.3] });
  return b.build('gondola ');
}

/** Hidden boxes that ride along, so people can stand in it and on it. */
function boxes(group: THREE.Group, cols: readonly BoxCol[]): void {
  for (const c of cols) {
    const box = solid(new THREE.Mesh(new THREE.BoxGeometry(c.hx * 2, c.hy * 2, c.hz * 2)), { shape: 'box', surface: 'metal' });
    box.position.set(c.x, c.y, c.z); box.rotation.y = c.rotY; box.visible = false; box.name = 'solid'; group.add(box);
  }
}

/** The original's own driving, run once round: cruise, brake into each station, wait, go. */
function timetable(): { seconds: number; at: (t: number) => number } {
  const dt = 1 / 60, log = [0];
  let s = 0, v = 0, dwell = DWELL, stops = 0;
  while (stops < 2) {
    if (dwell > 0) { dwell -= dt; v = 0; } else {
      const d = Math.min(...RAIL_STATIONS.map((st) => { const k = (((st - s) % RAIL_LEN) + RAIL_LEN) % RAIL_LEN; return k < 1e-3 ? RAIL_LEN : k; }));
      v += Math.max(-9 * dt, Math.min(4.5 * dt, Math.min(V_MAX, Math.sqrt(8.4 * d) + 0.4) - v));
      if (d < 0.25 && v < 1.4) { s += d; v = 0; stops++; dwell = DWELL; } else s += v * dt;
    }
    log.push(s);
    if (log.length > 60 * 600) throw new Error('The monorail never got back to its first station');
  }
  const last = log.length - 1;
  return { seconds: last * dt, at: (t) => { const x = Math.min(1, Math.max(0, t)) * last, i = Math.min(last - 1, Math.floor(x)); return (log[i] + (log[i + 1] - log[i]) * (x - i)) * (RAIL_LEN / log[last]); } };
}

export function monorail(space: Space, world: THREE.Group): void {
  const run = timetable(), y = floorY(RAIL.level) + RAIL.y, p: RailPt = { x: 0, z: 0, tx: 1, tz: 0 };
  for (let i = 0; i < CARS; i++) {
    const { group, cols } = buildCar(i);
    boxes(group, cols);
    world.add(group);
    space.mover(`monorail ${i + 1}`, group, { seconds: run.seconds, samples: 640, pose: (t, o) => { railAt(run.at(t) + (1 - i) * PITCH, p); o.position.set(p.x, y, p.z); o.rotation.set(0, Math.atan2(-p.tz, p.tx), 0); } });
  }
}

/** Two gondolas that balance each other: 17 seconds down, a wait, 17 seconds up. */
export function cableCar(space: Space, world: THREE.Group): void {
  const { a, b } = CABLE, line = chaikin([[a.x, a.z], [a.x, a.z - 5.6], [b.x + 6.6, b.z], [b.x, b.z]], 3), run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = run[run.length - 1], ya = floorY(a.level) + 0.3, yb = floorY(b.level) + 0.3, TRIP = 17, WAIT = 8, seconds = 2 * (TRIP + WAIT);
  const at = (f: number, o: THREE.Object3D): void => {
    const h = f * total; let j = 1; while (j < run.length - 1 && run[j] < h) j++;
    const k = (h - run[j - 1]) / Math.max(1e-6, run[j] - run[j - 1]);
    o.position.set(line[j - 1][0] + (line[j][0] - line[j - 1][0]) * k, ya + (yb - ya) * smooth(0.1, 0.9, f), line[j - 1][1] + (line[j][1] - line[j - 1][1]) * k);
  };
  for (let i = 0; i < 2; i++) {
    const group = buildGondola();
    boxes(group, [{ x: 0, y: -0.08, z: 0, hx: 1.15, hy: 0.08, hz: 1.15, rotY: 0 }]);
    world.add(group);
    space.mover(`gondola ${i + 1}`, group, { seconds, samples: 256, phase: i / 2, pose: (t, o) => {
      const s = (t % 1) * seconds, back = s >= TRIP + WAIT, u = Math.min(1, Math.max(0, (back ? s - TRIP - WAIT : s) - WAIT) / TRIP), e = u * u * u * (u * (u * 6 - 15) + 10), swing = Math.sin(Math.PI * u);
      at(back ? 1 - e : e, o);
      o.rotation.set(Math.sin(u * 14) * 0.03 * swing, Math.PI / 4, Math.sin(u * 20) * 0.035 * swing);
    } });
  }
}

function disc(k: number, light: RGB): THREE.Group {
  const b = new GeoBuilder(0), gold = rgb(0xc9a24e);
    b.cyl('solid', 0, -0.12, 0, 1.25, 1.45, 0.12, 12, gold, { params: [0.4, 0, 0, 0] });
    b.cyl('neon', 0, -0.02, 0, 1.0, 1.0, 0.03, 12, light, { params: [2.6, 0, 0, 0.3] });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.box('solid', Math.cos(a) * 1.5, 0.05, Math.sin(a) * 1.5, 0.5, 0.06, 0.34, mul(gold, 0.8), { rotY: -a, params: [0.4, 0, 0, 0] }); }
    b.cyl('neon', 0, 0, 0, 1.42, 1.46, 0.14, 12, light, { params: [1.6, 0, 0, 0], caps: false });
  const group = b.build('lift ');
  group.scale.set(k, 1, k);
  return group;
}
/** The vein that lifts you from the pagoda's roof to the Dragon Crown. */
export function veinLift(space: Space, world: THREE.Group): void {
  const group = disc(1, NEON.violet), from = PAGODA.hubY + 0.14, to = PAGODA.crownY + 0.14;
  group.position.set(10.9, from, -6.3);
  boxes(group, [{ x: 0, y: -0.06, z: 0, hx: 1.1, hy: 0.06, hz: 1.1, rotY: 0 }]);
  world.add(group);
  space.mover('vein lift', group, { seconds: 26, ease: 'smooth', keys: [{ at: 0, position: [10.9, from, -6.3] }, { at: 6 / 26, position: [10.9, from, -6.3] }, { at: 0.5, position: [10.9, to, -6.3] }, { at: 19 / 26, position: [10.9, to, -6.3] }, { at: 1, position: [10.9, from, -6.3] }] });
}
/** The travel version's lifts: a disc at every level, going up on one side of the Throat and down on the other. */
export function throatLifts(space: Space, world: THREE.Group): void {
  for (const l of LIFTS) for (let i = 0; i < LEVEL_COUNT; i++) {
    const group = disc(LIFT_R / 1.75, l.up ? NEON.jade : NEON.amber);
    boxes(group, [{ x: 0, y: -0.06, z: 0, hx: 1.45, hy: 0.06, hz: 1.45, rotY: 0 }]);
    world.add(group);
    space.mover(`lift ${l.name} ${i + 1}`, group, { seconds: LIFT_LOOP, samples: 360, jump: true, pose: (t, o) => o.position.set(l.x, liftY(i, Math.min(t, 1 - 1e-6), l.up) + 0.02, l.z) });
  }
}

/** The zone's own ride: a lacquered board with neon under it. Its nose points to -z. */
function hoverboard(): THREE.Group {
  const b = new GeoBuilder(0), red = rgb(0x8a1c22), dark = rgb(0x15171d), gold = rgb(0xc9a24e);
  b.box('solid', 0, 0.42, 0, 0.62, 0.07, 1.5, red, { top: mul(dark, 1.6) });
  for (const s of [-1, 1]) {
    // upturned ends, as on the city's roofs
    b.quad('solid_ds', [-0.31, 0.44, s * 0.75], [0.31, 0.44, s * 0.75], [0.2, 0.62, s * 1.12], [-0.2, 0.62, s * 1.12], red, 0);
    b.box('neon', s * 0.33, 0.41, 0, 0.035, 0.045, 1.5, s < 0 ? NEON.cyan : NEON.magenta, { params: [3, 0, 0, 0] });
    b.cyl('neon', 0, 0.3, s * 0.5, 0.2, 0.15, 0.05, 10, NEON.cyan, { params: [2.6, 0, 0, 0] });
    b.cyl('solid', 0, 0.34, s * 0.5, 0.24, 0.24, 0.06, 10, gold, { params: [0.3, 0, 0, 0] });
  }
  b.box('neon', 0, 0.462, 0, 0.05, 0.012, 1.1, NEON.amber, { params: [2, 0, 0, 0] });
  return b.build('hoverboard ');
}
/** One at each gate, just off the road, and one under the Heart Pavilion's roof. */
export function hoverboards(zone: Zone): void {
  const spots: [string, number, number, number][] = [['south', 8.6, 226, 0], ['north', -8.6, -226, Math.PI], ['east', 226, -8.6, Math.PI / 2], ['west', -226, 8.6, -Math.PI / 2], ['middle', 11.5, 4.5 + 7, Math.PI / 4]];
  for (const [name, x, z, facing] of spots) zone.ride(`hoverboard ${name}`, { kind: 'board', at: [x, floorY(5) - LIFT, z], facing, cruise: 25, boost: 40, craft: hoverboard() });
}
