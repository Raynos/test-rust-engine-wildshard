// The country beyond the zone: a plain with washes, low scarps and wagon
// tracks, the canyon running on through it both ways, and four ranks of mesas
// to the horizon. Pure data and pure functions, no three.js: the bake
// (tools/bake/far.ts) meshes it from here, and farland.ts draws what it made.
//
// All of it stands where the drifter can never go. Rank 1 is knobs and low
// buttes a few minutes' ride off, rank 2 the great mesas two or three
// kilometres out, ranks 3 and 4 fainter ones behind them. The sun stands in
// the west-south-west at 151 degrees by the bearings used here (0 is +x, 90 is
// +z); nothing tall is set in front of it.
import { clamp, fbm2, noise2, smoothstep } from '../core/noise.ts';
import { APRON, ZONE } from './layout.ts';

/** The middle of the zone, both ways, and half the width of its baked ground. */
export const FAR_C = ZONE / 2;
export const FAR_HALF = ZONE / 2 + APRON - 6;

// ------------------------------------------------------------------ the map
// What lies on the plain is a square map, fine near the zone and coarse far
// out: 5.6 m to the texel at the zone's edge, 20 m at 2.5 km, 60 m at 9 km.

export const MAP_N = 1024;
const MAP_A = 500;
const MAP_R = 14000;
const MAP_L = Math.log(1 + MAP_R / MAP_A);
export const MAP = { a: MAP_A, l: MAP_L };
/** A coordinate on the ground to one on the map, 0 to 1. */
export const mapU = (v: number): number => {
  const d = v - FAR_C;
  return 0.5 + (0.5 * Math.sign(d) * Math.log(1 + Math.abs(d) / MAP_A)) / MAP_L;
};
export const mapInv = (u: number): number => {
  const k = (u - 0.5) * 2;
  return FAR_C + Math.sign(k) * MAP_A * (Math.exp(Math.abs(k) * MAP_L) - 1);
};

// ---------------------------------------------------------------- the plain

/** Metres outside the zone's baked ground (0 on it). */
export function outside(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - FAR_C) - FAR_HALF);
  const dz = Math.max(0, Math.abs(z - FAR_C) - FAR_HALF);
  return Math.hypot(dx, dz);
}

/**
 * Dry washes: a channel wanders wherever a slow field crosses zero, a broad one
 * and its smaller feeders. Returned as how much of this place is the bed (0 to
 * 1) and, in `bank`, how far down the bank it lies.
 */
const wash = { bed: 0, cut: 0 };
function washAt(x: number, z: number): typeof wash {
  const wx = x + 90 * noise2(x / 260 + 9.1, z / 260) + 26 * noise2(x / 71, z / 71 + 3.3);
  const wz = z + 90 * noise2(x / 260, z / 260 - 5.7) + 26 * noise2(x / 71 + 8.8, z / 71);
  const line = (L: number, seed: number, half: number, deep: number): void => {
    const e = L * 0.02;
    const n = noise2(wx / L + seed, wz / L - seed);
    const g = Math.hypot(noise2((wx + e) / L + seed, wz / L - seed) - n, noise2(wx / L + seed, (wz + e) / L - seed) - n) / e;
    const d = Math.abs(n) / Math.max(g, 0.35 / L);
    // (it runs full width in some reaches and dies out in others)
    const k = smoothstep(-0.25, 0.2, noise2(x / (L * 0.8) + seed * 3, z / (L * 0.8)));
    const w = half * (0.35 + 0.65 * k);
    wash.bed = Math.max(wash.bed, (1 - smoothstep(w * 0.75, w * 1.15, d)) * k);
    wash.cut = Math.max(wash.cut, (1 - smoothstep(w * 0.7, w * 2.1, d)) * deep * k);
  };
  wash.bed = wash.cut = 0;
  line(1150, 3.7, 15, 5.5);
  line(520, 11.3, 6.5, 3);
  return wash;
}

/** Height of the plain; `top` is the mesa's own ground there (density.ts), which it carries on from. */
export function plainAt(x: number, z: number, top: number): number {
  const d = outside(x, z);
  const w = smoothstep(4, 240, d);
  if (w <= 0) return top;
  let y = 8 * fbm2(x / 640 + 5.5, z / 640, 3) + 2.2 * fbm2(x / 120, z / 120 + 7.1, 3);
  // low scarps, where one bed gives way to the next: a line of shadow a kilometre long
  const s = fbm2(x / 1500 + 2.2, z / 1500 - 4.1, 3) + 0.05 * noise2(x / 90, z / 90);
  y += 9 * smoothstep(-0.012, 0.012, s - 0.09) - 7 * smoothstep(-0.01, 0.01, -0.13 - s);
  y -= washAt(x, z).cut;
  return top + y * w;
}
export const washBed = (x: number, z: number): number => washAt(x, z).bed * smoothstep(10, 160, outside(x, z));

/** The river in the canyon's further reaches, metres off the canyon's own middle line `t` metres along it. */
export const riverOff = (t: number): number => 4 * Math.sin(t / 31) + 16 * smoothstep(60, 260, t) * Math.sin(t / 118 + 0.6);

/** How thick the scrub stands, 0 to 1: in stretches, and along the washes, where the water is. */
export function scrubAt(x: number, z: number): number {
  const a = smoothstep(-0.05, 0.38, fbm2(x / 330 + 1.7, z / 330 - 2.9, 3));
  const b = smoothstep(0.02, 0.3, fbm2(x / 95 - 4.4, z / 95 + 8.2, 2));
  const w = washAt(x, z);
  const along = clamp(w.cut * 0.5, 0, 1) * (1 - w.bed);
  return clamp(a * (0.35 + 0.65 * b) + along * 0.9, 0, 1) * (1 - w.bed);
}

/** Wagon tracks: on from the three roads that leave the zone, and one south from the Hollis place. */
export const TRACKS: [number, number][][] = [
  [[251, -30], [252, -112], [262, -190], [236, -290], [262, -400], [330, -520], [318, -660], [246, -800], [270, -980], [390, -1180], [420, -1420], [330, -1720], [380, -2150], [560, -2700], [600, -3500], [420, -4600]],
  [[432, 44], [520, 30], [610, 4], [700, -30], [800, -10], [905, 20], [1040, -20], [1180, -110], [1350, -120], [1560, -40], [1800, -90], [2150, -260], [2700, -300], [3500, -160], [4700, -420]],
  [[-30, 254], [-112, 262], [-200, 300], [-300, 296], [-410, 240], [-540, 232], [-690, 180], [-840, 40], [-1040, -40], [-1290, -20], [-1600, -160], [-2050, -200], [-2700, -480], [-3600, -500]],
  [[292, 520], [300, 612], [330, 700], [318, 810], [250, 930], [262, 1080], [350, 1240], [340, 1450], [230, 1700], [260, 2100], [420, 2700], [380, 3600]],
  // a fork off the north road to the castle mesa
  [[330, -520], [430, -610], [560, -650], [700, -760], [820, -920], [980, -1060], [1140, -1290], [1330, -1500]],
];

// ------------------------------------------------------------- the canyon on

/**
 * The great canyon beyond the zone, both ways: [x, z, half width, floor], on
 * from the last two points of its line in layout.ts. It narrows and closes
 * where nobody can see its end.
 */
export const CANYON_ON: [number, number, number, number][][] = [
  [[600, 118, 72, 18], [700, 108, 72, 18], [800, 96, 72, 18], [905, 112, 74, 18], [1000, 170, 74, 18], [1085, 262, 72, 18], [1200, 322, 70, 18], [1340, 330, 64, 18], [1480, 286, 60, 24], [1640, 214, 52, 60], [1820, 180, 42, 130], [2000, 196, 30, 205]],
  [[-60, 432, 72, 18], [-180, 470, 72, 18], [-300, 502, 72, 18], [-420, 506, 74, 18], [-530, 462, 74, 18], [-622, 380, 72, 18], [-742, 326, 70, 18], [-880, 330, 64, 18], [-1010, 384, 60, 24], [-1160, 440, 52, 60], [-1330, 452, 42, 130], [-1500, 420, 30, 205]],
];

// --------------------------------------------------------------- the mesas

export interface Tier {
  /** Its line in plan, metres from the mesa's middle: [dx, dz, radius]. */
  spine: [number, number, number][];
  /** Its top and the foot of its cliff, metres over the plain. */
  top: number;
  foot: number;
}
export interface Mesa {
  id: number;
  rank: 1 | 2 | 3 | 4;
  x: number;
  z: number;
  /** How much bigger than the zone's own rock its blocks and beds are. */
  s: number;
  /** Height in the rock (beds.ts) of the top of its tallest tier. */
  bed: number;
  tiers: Tier[];
  /** The long slope of fallen rock round its foot: how high up the cliff it reaches, and how far out. */
  skirt: { h: number; w: number };
}

/** Tops worth having: each is the top of a hard bed that stands out over a soft one. */
const CAPS = [372, 436, 470, 404, 338];

const at = (bearing: number, r: number): [number, number] => [FAR_C + r * Math.cos((bearing * Math.PI) / 180), FAR_C + r * Math.sin((bearing * Math.PI) / 180)];

/** A number of a mesa's own. */
const own = (id: number, k: number): number => {
  const v = Math.sin(id * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

type Kind = 'table' | 'step' | 'castle' | 'pair' | 'spires' | 'knob';
function mesa(id: number, rank: 1 | 2 | 3 | 4, bearing: number, r: number, kind: Kind, H: number, W: number, s: number): Mesa {
  const [x, z] = at(bearing, r);
  const q = (k: number): number => own(id, k);
  // it lies across the line of sight more often than along it
  const lie = ((bearing + 90 + (q(1) - 0.5) * 70) * Math.PI) / 180;
  const ux = Math.cos(lie);
  const uz = Math.sin(lie);
  const p = (a: number, b: number, rad: number): [number, number, number] => [ux * a * W - uz * b * W, uz * a * W + ux * b * W, rad * W];
  const cliff = H * (0.4 + 0.14 * q(2));
  const tiers: Tier[] = [];
  let skirt = { h: H - cliff + H * 0.05, w: (H - cliff) * (1.75 + 0.5 * q(3)) };
  if (kind === 'table') {
    tiers.push({ spine: [p(-0.36, 0.05, 0.13), p(-0.1, -0.05, 0.19), p(0.18, 0.03, 0.17), p(0.38, -0.02, 0.1)], top: H, foot: H - cliff });
  } else if (kind === 'step') {
    tiers.push({ spine: [p(-0.4, 0, 0.12), p(-0.05, -0.05, 0.2), p(0.34, 0.04, 0.14)], top: H * 0.66, foot: H * 0.36 });
    const m = q(4) < 0.5 ? -1 : 1;
    tiers.push({ spine: [p(-0.16 * m, 0, 0.11), p(0.06 * m, -0.02, 0.12)], top: H, foot: H * 0.6 });
    skirt = { h: H * 0.42, w: H * 0.78 };
  } else if (kind === 'castle') {
    tiers.push({ spine: [p(-0.3, 0, 0.13), p(0.04, 0.03, 0.17), p(0.36, -0.03, 0.12)], top: H * 0.72, foot: H * 0.42 });
    tiers.push({ spine: [p(-0.27, 0, 0.065), p(-0.2, 0.02, 0.06)], top: H, foot: H * 0.66 });
    tiers.push({ spine: [p(0.0, 0, 0.05)], top: H * 0.86, foot: H * 0.66 });
    skirt = { h: H * 0.47, w: H * 0.86 };
  } else if (kind === 'pair') {
    tiers.push({ spine: [p(-0.27, 0, 0.12), p(-0.2, 0.04, 0.12)], top: H, foot: H - cliff });
    tiers.push({ spine: [p(0.22, 0.02, 0.1), p(0.28, -0.03, 0.1)], top: H * (0.86 + 0.12 * q(5)), foot: H - cliff });
    tiers.push({ spine: [p(0.08, 0.05, 0.028)], top: H * 0.78, foot: H - cliff });
  } else if (kind === 'spires') {
    for (let i = 0; i < 5; i++) {
      const a = -0.36 + 0.17 * i + 0.05 * q(20 + i);
      tiers.push({ spine: [p(a, 0.1 * (q(30 + i) - 0.5), 0.045 + 0.035 * q(40 + i))], top: H * (0.62 + 0.38 * q(50 + i)), foot: H * 0.4 });
    }
    skirt = { h: H * 0.46, w: H * 0.8 };
  } else {
    tiers.push({ spine: [p(-0.12, 0, 0.09), p(0.1, 0.04, 0.07)], top: H, foot: H * 0.62 });
    skirt = { h: H * 0.74, w: H * 2.6 };
  }
  return { id, rank, x, z, s, bed: CAPS[Math.floor(q(6) * CAPS.length)]!, tiers, skirt };
}

export const MESAS: Mesa[] = [
  // rank 1: knobs and low buttes on the near plain
  mesa(101, 1, 232, 790, 'knob', 22, 150, 0.45),
  mesa(103, 1, 279, 860, 'knob', 30, 140, 0.5),
  mesa(105, 1, 336, 960, 'knob', 26, 170, 0.45),
  mesa(106, 1, 20, 1180, 'spires', 84, 210, 0.6),
  mesa(107, 1, 64, 880, 'knob', 28, 180, 0.45),
  mesa(108, 1, 106, 1150, 'table', 52, 210, 0.55),
  mesa(109, 1, 180, 1000, 'knob', 22, 190, 0.45),
  mesa(110, 1, 201, 1330, 'pair', 72, 220, 0.55),
  mesa(111, 1, 262, 1500, 'knob', 34, 230, 0.5),
  mesa(112, 1, 219, 1520, 'knob', 24, 170, 0.45),
  mesa(113, 1, 303, 1650, 'table', 46, 240, 0.55),
  // rank 2: the great ones, each with country between it and the next
  mesa(201, 2, 212, 2700, 'step', 290, 640, 1.35),
  mesa(202, 2, 243, 3100, 'step', 255, 560, 1.3),
  mesa(203, 2, 277, 2900, 'castle', 250, 620, 1.3),
  mesa(204, 2, 312, 2700, 'pair', 262, 480, 1.25),
  mesa(206, 2, 352, 3000, 'table', 260, 600, 1.35),
  mesa(207, 2, 36, 2800, 'castle', 270, 600, 1.3),
  mesa(208, 2, 80, 2900, 'step', 280, 600, 1.35),
  mesa(209, 2, 120, 3100, 'spires', 230, 520, 1.25),
  mesa(210, 2, 182, 3000, 'pair', 240, 460, 1.25),
  // rank 3
  mesa(301, 3, 198, 5600, 'table', 270, 760, 1.8),
  mesa(302, 3, 227, 5000, 'spires', 250, 560, 1.7),
  mesa(303, 3, 259, 5700, 'table', 300, 820, 1.9),
  mesa(305, 3, 294, 5300, 'step', 330, 800, 1.9),
  mesa(306, 3, 331, 5800, 'castle', 320, 820, 1.9),
  mesa(308, 3, 14, 5400, 'step', 330, 780, 1.9),
  mesa(309, 3, 58, 5700, 'pair', 310, 700, 1.8),
  mesa(310, 3, 99, 5300, 'table', 290, 900, 1.9),
  mesa(311, 3, 139, 6100, 'table', 190, 800, 1.8),
  mesa(312, 3, 169, 5500, 'castle', 240, 700, 1.8),
  // rank 4: tablelands on the edge of sight
  ...Array.from({ length: 13 }, (_, i) => {
    const b = i * 27.7 + 9 + 13 * (own(400 + i, 8) - 0.5);
    const kind = (['table', 'step', 'table', 'castle', 'table', 'pair'] as const)[Math.floor(own(400 + i, 9) * 6)]!;
    const low = Math.abs(((b - 151 + 540) % 360) - 180) < 14 ? 0.55 : 1;
    return mesa(400 + i, 4, b, 9000 + 2600 * own(400 + i, 10), kind, (300 + 170 * own(400 + i, 11)) * low, 1100 + 1300 * own(400 + i, 12), 2.8);
  }),
];
