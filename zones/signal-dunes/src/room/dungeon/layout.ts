// THE UNDERCROFT: pure layout data (no three.js, no physics). Metres, radians; x = east,
// z = south, y up. Everything sits inside DUNGEON (zone.ts) and below the terrain (ceiling slabs
// top out at -25.5; the lowest terrain over the footprint is -24.9).
//
//   Sink (surface, 64, 96)
//    └ Landing (-30) ── ramp ──▶ Hall of Wardens (-38) ── door 1 ──▶ Echoing Stair gallery (-38)
//        │                          └ west passage (collapsing floor) ▶ Reliquary vault (chest)
//        └ uc_exit (rope)          Echoing Stair (-54): long ramp down from the gallery
//                                     ├ hollow west wall (secret) ▶ Hidden vault (chest)
//                                     └ door 2 ▶ Choir Loft balcony (-68), ramp down from door 2
//                                                  └ door 3 (gate) ▶ flights down ▶ Cantor's chamber (-86)
//
// Rooms are boxes; walls (1 m thick) stand just outside each room box, with openings where rooms
// connect. Shapes are what the renderer builds and what the dungeon turns into static colliders
// (solid: true). Ramps are drawn as stairs; their collider is a smooth slab + stepped supports.

import { DUNGEON } from '../world/zone.ts';
import { LOFT_GUARDS, UC_ROOMS } from '../quests/content/mainQuest.ts';

export type Mat =
  | 'stone_block' | 'carved' | 'sand_floor' | 'bronze' | 'signal_glass' | 'mural' | 'rubble' | 'stair';

export interface Vec3 { x: number; y: number; z: number }

/** Oriented box. Rotation order YXZ: yaw (0 = long side faces -z), then pitch. */
export interface BoxShape {
  kind: 'box';
  id: string;
  cx: number; cy: number; cz: number;
  hx: number; hy: number; hz: number;
  yaw: number;
  pitch: number;
  mat: Mat;
  solid: boolean;
  /** 'floor' | 'ceiling' | 'wall' | 'ramp' | 'support' | 'door' | 'pillar' | 'parapet' | 'pit' | 'prop'. */
  role: string;
  /** Owning room id. */
  room: string;
}

export interface CylShape {
  kind: 'cyl';
  id: string;
  cx: number; cy: number; cz: number;
  /** Radius and half height. */
  r: number; hh: number;
  mat: Mat;
  solid: boolean;
  role: string;
  room: string;
}

export type Shape = BoxShape | CylShape;

/** A walkable incline (drawn as stairs). (x0,y0,z0) -> (x1,y1,z1) on the walking surface, width w. */
export interface Ramp {
  id: string;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  w: number;
  steps: number;
  room: string;
}

export interface Opening {
  side: 'n' | 's' | 'e' | 'w';
  /** Range along the wall (x for n/s, z for e/w). */
  a: number;
  b: number;
  /** Bottom and top of the hole. */
  y0: number;
  y1: number;
}

export interface Room {
  id: string;
  name: string;
  min: Vec3;
  max: Vec3;
  /** Main floor height (ramps / galleries may sit above it). */
  floorY: number;
  ceilY: number;
  openings: Opening[];
  /** Walls not generated (open to a neighbour, e.g. the loft balcony over the chamber). */
  open?: ('n' | 's' | 'e' | 'w')[];
  /** Combat room: quest spawn tag + groups the dungeon spawns itself when the quest is not driving. */
  tag?: string;
  groups?: { enemy: string; count: number; level: number; r: number; rank?: 'rare'; x?: number; z?: number }[];
  anchor?: Vec3;
  /** Where the player respawns after dying past this room. */
  checkpoint?: Vec3 & { yaw: number };
  mood: 'shaft' | 'hall' | 'vault' | 'stair' | 'loft' | 'chamber';
}

export interface DoorSlot {
  id: string;
  /** Centre of the doorway at floor level, size, facing (normal along +z when yaw 0). */
  x: number; y: number; z: number;
  w: number; h: number; thick: number;
  yaw: number;
  kind: 'door' | 'gate' | 'secret';
  /** story:cue that opens it (`uc_door` with arg) or null for script-driven. */
  cue: { id: string; arg?: string } | null;
  mat: Mat;
}

export interface ChimeSlot {
  id: string;
  room: string;
  chord: 1 | 2 | 3;
  voice: string;
  /** Index in the correct strike order. */
  order: number;
  x: number; y: number; z: number;
}

export interface LightDef {
  x: number; y: number; z: number;
  color: number;
  intensity: number;
  range: number;
  kind: 'brazier' | 'signal' | 'crack' | 'glow';
  room: string;
}

export interface TrapDef {
  id: string;
  kind: 'sound_ring' | 'falling_sand' | 'collapse';
  room: string;
  x: number; y: number; z: number;
  /** sound_ring: ring radius. falling_sand: circle radius. collapse: plate half size. */
  r: number;
  /** Seconds between triggers (sound / sand); collapse: shake time before it drops. */
  period: number;
  telegraph: number;
  /** Damage in trashHit(level) units (collapse: 0, it is a fall). */
  units: number;
  level: number;
  /** collapse: plate box half extents (x, z) and pit depth. */
  hx?: number; hz?: number; depth?: number;
}

export interface ChestDef {
  id: string;
  tier: 'reliquary' | 'vault';
  x: number; y: number; z: number;
  yaw: number;
  room: string;
  /** Always included on top of the tier roll. */
  guaranteed: string[];
}

export interface PointDef extends Vec3 {
  id: string;
  yaw: number;
  room: string;
}

export interface UndercroftLayout {
  rooms: Room[];
  shapes: Shape[];
  ramps: Ramp[];
  doors: DoorSlot[];
  chimes: ChimeSlot[];
  lights: LightDef[];
  traps: TrapDef[];
  chests: ChestDef[];
  /** Named points: entry, exits, mural, heart, cantor, secret wall, cantor arena centre... */
  points: Record<string, PointDef>;
  /** Cantor arena (flat floor rect for the duel) + metronome pillars. */
  arena: { x: number; y: number; z: number; hw: number; hd: number; pillars: { x: number; z: number }[] };
  /** Surface spot the player is put on when leaving (the Sink rim). */
  surface: { x: number; z: number; yaw: number };
  bounds: { min: Vec3; max: Vec3 };
}

// ---------------------------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------------------------

const H = UC_ROOMS.hall, ST = UC_ROOMS.stair, LO = UC_ROOMS.loft, CA = UC_ROOMS.cantor;
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

const ROOMS: Room[] = [
  {
    id: 'landing', name: 'The Sink Stair', mood: 'shaft',
    min: v(58, -30, 84), max: v(70, -26.5, 89), floorY: -30, ceilY: -26.5,
    openings: [{ side: 's', a: 60, b: 68, y0: -30, y1: -26.5 }],
    checkpoint: { x: 64, y: -30, z: 86.5, yaw: Math.PI },
  },
  {
    id: 'descent', name: 'The Sink Stair', mood: 'shaft',
    min: v(60, -38, 90), max: v(68, -26.5, 101), floorY: -38, ceilY: -26.5,
    openings: [
      { side: 'n', a: 60, b: 68, y0: -38, y1: -26.5 },
      { side: 's', a: 60, b: 68, y0: -38, y1: -27 },
    ],
  },
  {
    id: 'hall', name: 'Hall of Wardens', mood: 'hall',
    min: v(46, -38, 102), max: v(82, -27, 126), floorY: H.y, ceilY: -27,
    openings: [
      { side: 'n', a: 60, b: 68, y0: -38, y1: -27 },
      { side: 's', a: 76, b: 82, y0: -38, y1: -32 },
      { side: 'w', a: 108, b: 112, y0: -38, y1: -34 },
    ],
    tag: 'uc_hall', anchor: { ...H },
    groups: [{ enemy: 'warden', count: 3, level: 11, r: 8 }],
    checkpoint: { x: 64, y: -38, z: 104, yaw: Math.PI },
  },
  {
    id: 'passage', name: 'Hall of Wardens', mood: 'vault',
    min: v(39, -38, 108), max: v(45, -34, 112), floorY: -38, ceilY: -34,
    openings: [
      { side: 'e', a: 108, b: 112, y0: -38, y1: -34 },
      { side: 'w', a: 108, b: 112, y0: -38, y1: -34 },
    ],
  },
  {
    id: 'reliquary', name: 'The Reliquary', mood: 'vault',
    min: v(26, -38, 104), max: v(38, -30, 118), floorY: -38, ceilY: -30,
    openings: [{ side: 'e', a: 108, b: 112, y0: -38, y1: -34 }],
  },
  {
    id: 'stair', name: 'The Echoing Stair', mood: 'stair',
    min: v(40, -54, 127), max: v(92, -33, 146), floorY: ST.y, ceilY: -33,
    openings: [
      { side: 'n', a: 76, b: 82, y0: -38, y1: -32 },
      { side: 's', a: 42, b: 48, y0: -54, y1: -50.5 },
      { side: 'w', a: 132, b: 136, y0: -54, y1: -50 },
    ],
    tag: 'uc_stair', anchor: { ...ST },
    groups: [
      { enemy: 'echo', count: 3, level: 12, r: 8 },
      { enemy: 'echo_discord', count: 1, level: 12, r: 4, rank: 'rare' },
    ],
    checkpoint: { x: 84, y: -38, z: 130, yaw: Math.PI },
  },
  {
    id: 'hidden', name: 'The Hidden Vault', mood: 'vault',
    min: v(26, -54, 129), max: v(38, -48, 141), floorY: -54, ceilY: -48,
    openings: [{ side: 'e', a: 132, b: 136, y0: -54, y1: -50 }],
  },
  {
    id: 'loft', name: 'The Choir Loft', mood: 'loft',
    min: v(40, -68, 147), max: v(92, -52, 162), floorY: LO.y, ceilY: -52,
    openings: [{ side: 'n', a: 42, b: 48, y0: -54, y1: -50.5 }],
    open: ['s'],
    tag: 'uc_loft', anchor: { ...LO },
    groups: LOFT_GUARDS,
    checkpoint: { x: 74, y: -68, z: 156, yaw: Math.PI / 2 },
  },
  {
    id: 'chamber', name: "The Cantor's Chamber", mood: 'chamber',
    min: v(40, -86, 150), max: v(92, -52, 176), floorY: CA.y, ceilY: -52,
    openings: [{ side: 'w', a: 169, b: 174, y0: -86, y1: -81.3 }],
    open: ['n'],
  },
  {
    id: 'supply', name: 'The Keepers’ Supply Room', mood: 'vault',
    min: v(26, -86, 167), max: v(39, -79.2, 175), floorY: -86, ceilY: -79.2,
    openings: [{ side: 'e', a: 169, b: 174, y0: -86, y1: -81.3 }],
  },
];

// ---------------------------------------------------------------------------------------------
// Shape generation
// ---------------------------------------------------------------------------------------------

const T = 1; // wall / slab thickness

function box(id: string, room: string, role: string, mat: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, solid = true): BoxShape {
  return {
    kind: 'box', id, room, role, mat, solid,
    cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: (z0 + z1) / 2,
    hx: Math.abs(x1 - x0) / 2, hy: Math.abs(y1 - y0) / 2, hz: Math.abs(z1 - z0) / 2,
    yaw: 0, pitch: 0,
  };
}

/** One wall (outside the room box on `side`), split around its openings. */
function wall(r: Room, side: 'n' | 's' | 'e' | 'w', out: Shape[]): void {
  const ns = side === 'n' || side === 's';
  const lo = ns ? r.min.x - T : r.min.z - T;
  const hi = ns ? r.max.x + T : r.max.z + T;
  const ops = r.openings.filter((o) => o.side === side).sort((p, q) => p.a - q.a);
  const y0 = r.min.y - T, y1 = r.ceilY + T;
  const mk = (a: number, b: number, ya: number, yb: number, k: string) => {
    if (b - a < 0.01 || yb - ya < 0.01) return;
    let s: BoxShape;
    if (side === 'n') s = box(`${r.id}_wall_n_${k}`, r.id, 'wall', 'stone_block', a, ya, r.min.z - T, b, yb, r.min.z);
    else if (side === 's') s = box(`${r.id}_wall_s_${k}`, r.id, 'wall', 'stone_block', a, ya, r.max.z, b, yb, r.max.z + T);
    else if (side === 'w') s = box(`${r.id}_wall_w_${k}`, r.id, 'wall', 'stone_block', r.min.x - T, ya, a, r.min.x, yb, b);
    else s = box(`${r.id}_wall_e_${k}`, r.id, 'wall', 'stone_block', r.max.x, ya, a, r.max.x + T, yb, b);
    out.push(s);
  };
  let cur = lo;
  let i = 0;
  for (const o of ops) {
    mk(cur, o.a, y0, y1, String(i++));
    mk(o.a, o.b, y0, o.y0, `${i++}lo`);
    mk(o.a, o.b, o.y1, y1, `${i++}hi`);
    cur = o.b;
  }
  mk(cur, hi, y0, y1, String(i));
}

function roomShapes(r: Room, out: Shape[]): void {
  const floorMat: Mat = r.mood === 'chamber' || r.mood === 'loft' ? 'carved' : r.mood === 'shaft' ? 'sand_floor' : 'stone_block';
  if (r.id !== 'descent' && r.id !== 'passage') out.push(box(`${r.id}_floor`, r.id, 'floor', floorMat, r.min.x - T, r.floorY - T, r.min.z - T, r.max.x + T, r.floorY, r.max.z + T));
  out.push(box(`${r.id}_ceiling`, r.id, 'ceiling', 'stone_block', r.min.x - T, r.ceilY, r.min.z - T, r.max.x + T, r.ceilY + T, r.max.z + T));
  for (const side of ['n', 's', 'e', 'w'] as const) if (!r.open?.includes(side)) wall(r, side, out);
}

/** Ramp slab + stepped supports underneath (so nobody walks under it). */
function rampShapes(rp: Ramp, floorBelow: number, out: Shape[]): void {
  const dx = rp.x1 - rp.x0, dz = rp.z1 - rp.z0, dy = rp.y1 - rp.y0;
  const run = Math.hypot(dx, dz);
  const len = Math.hypot(run, dy);
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, run);
  // Slab: top face on the walking line; push down by half thickness along the slab normal.
  const nx = -Math.sin(pitch) * (dx / run), ny = Math.cos(pitch), nz = -Math.sin(pitch) * (dz / run);
  out.push({
    kind: 'box', id: `${rp.id}_slab`, room: rp.room, role: 'ramp', mat: 'stair', solid: true,
    cx: (rp.x0 + rp.x1) / 2 - nx * T / 2, cy: (rp.y0 + rp.y1) / 2 - ny * T / 2, cz: (rp.z0 + rp.z1) / 2 - nz * T / 2,
    hx: rp.w / 2, hy: T / 2, hz: len / 2, yaw, pitch,
  });
  // Keep the top of every support inside the sloping slab. Four
  // supports left a person-sized recess below the last Loft steps.
  const cover = T * .15;
  const N = Math.max(4, Math.ceil(Math.abs(dy) / (T - cover)));
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const ya = rp.y0 + dy * t0, yb = rp.y0 + dy * t1;
    const top = Math.min(ya, yb) - cover;
    if (top <= floorBelow + 0.05) continue;
    const xa = rp.x0 + dx * t0, xb = rp.x0 + dx * t1, za = rp.z0 + dz * t0, zb = rp.z0 + dz * t1;
    const hw = rp.w / 2 - .015;
    const ax = Math.abs(dx) > Math.abs(dz);
    out.push(box(`${rp.id}_sup${i}`, rp.room, 'support', 'stone_block',
      ax ? Math.min(xa, xb) : (xa + xb) / 2 - hw, floorBelow, ax ? (za + zb) / 2 - hw : Math.min(za, zb),
      ax ? Math.max(xa, xb) : (xa + xb) / 2 + hw, top, ax ? (za + zb) / 2 + hw : Math.max(za, zb)));
  }
}

const RAMPS: (Ramp & { floorBelow: number })[] = [
  // Sink stair: landing -> hall.
  { id: 'ramp_sink', x0: 64, y0: -30, z0: 90, x1: 64, y1: -38, z1: 101.5, w: 8, steps: 22, room: 'descent', floorBelow: -38 },
  // Echoing Stair: gallery (x 76-92, top -38) down along the south wall to the floor.
  { id: 'ramp_echo', x0: 76, y0: -38, z0: 144, x1: 52, y1: -54, z1: 144, w: 4, steps: 32, room: 'stair', floorBelow: -54 },
  // Choir Loft: door 2 landing (-54) down along the north wall.
  { id: 'ramp_loft', x0: 48, y0: -54, z0: 149, x1: 70, y1: -68, z1: 149, w: 4, steps: 28, room: 'loft', floorBelow: -68 },
  // Flight 1 begins on the far side of door 3. The Loft floor
  // includes a metre of stone under the gate, out to z = 163.
  { id: 'ramp_flight1', x0: 89, y0: -68, z0: 163, x1: 89, y1: -77, z1: 172, w: 6, steps: 18, room: 'chamber', floorBelow: -86 },
  // Chamber, flight 2: along the south wall to the floor.
  { id: 'ramp_flight2', x0: 86, y0: -77, z0: 174, x1: 74, y1: -86, z1: 174, w: 4, steps: 18, room: 'chamber', floorBelow: -86 },
];

const DOORS: DoorSlot[] = [
  { id: 'door1', x: 79, y: -38, z: 126.5, w: 6, h: 6, thick: 1, yaw: 0, kind: 'door', cue: { id: 'uc_door', arg: '1' }, mat: 'bronze' },
  { id: 'door2', x: 45, y: -54, z: 146.5, w: 6, h: 3.5, thick: 1, yaw: 0, kind: 'door', cue: { id: 'uc_door', arg: '2' }, mat: 'bronze' },
  // Door 3: the loft's east end, top of flight 1 (closes behind you while the Cantor sings).
  { id: 'door3', x: 89, y: -68, z: 162.5, w: 6, h: 4, thick: 1, yaw: 0, kind: 'gate', cue: { id: 'uc_door', arg: '3' }, mat: 'bronze' },
  { id: 'supply', x: 39.5, y: -86, z: 171.5, w: 5, h: 4.7, thick: 0.5, yaw: Math.PI / 2, kind: 'door', cue: null, mat: 'carved' },
  // The hollow wall into the hidden vault.
  { id: 'secret', x: 39, y: -54, z: 134, w: 4, h: 4, thick: 2, yaw: Math.PI / 2, kind: 'secret', cue: null, mat: 'carved' },
];

/** Chimes: positions and strike orders from the quest contract (mainQuest.ts chord steps). */
const CHIME_ORDERS: [1 | 2 | 3, string, Vec3, string[], number[]][] = [
  [1, 'hall', H, ['erg', 'marrow', 'glass', 'high'], [-6, -2, 2, 6]],
  [2, 'stair', ST, ['high', 'glass', 'marrow', 'erg'], [-6, -2, 2, 6]],
  [3, 'loft', LO, ['erg', 'marrow', 'glass', 'high', 'fifth'], [-8, -4, 0, 4, 8]],
];

function buildChimes(): ChimeSlot[] {
  const out: ChimeSlot[] = [];
  for (const [chord, room, at, order, dx] of CHIME_ORDERS) {
    order.forEach((voice, i) => out.push({ id: `uc_chime_${chord}_${voice}`, room, chord, voice, order: i, x: at.x + dx[i], y: at.y, z: at.z }));
  }
  return out;
}

const LIGHTS: LightDef[] = [
  { x: 64, y: -27.5, z: 87, color: 0xffe2b0, intensity: 1.4, range: 14, kind: 'crack', room: 'landing' },
  { x: 49, y: -35, z: 105, color: 0xff9a4a, intensity: 1.6, range: 16, kind: 'brazier', room: 'hall' },
  { x: 79, y: -35, z: 105, color: 0xff9a4a, intensity: 1.6, range: 16, kind: 'brazier', room: 'hall' },
  { x: 49, y: -35, z: 123, color: 0xff9a4a, intensity: 1.6, range: 16, kind: 'brazier', room: 'hall' },
  { x: 79, y: -35, z: 123, color: 0xff9a4a, intensity: 1.6, range: 16, kind: 'brazier', room: 'hall' },
  { x: 64, y: -36.5, z: 112, color: 0x8fd8ff, intensity: 1.0, range: 10, kind: 'signal', room: 'hall' },
  { x: 32, y: -34, z: 111, color: 0x8fd8ff, intensity: 1.2, range: 12, kind: 'glow', room: 'reliquary' },
  { x: 84, y: -35, z: 136, color: 0xff9a4a, intensity: 1.4, range: 16, kind: 'brazier', room: 'stair' },
  { x: 44, y: -51, z: 130, color: 0xff9a4a, intensity: 1.3, range: 14, kind: 'brazier', room: 'stair' },
  { x: 58, y: -52.5, z: 134, color: 0x8fd8ff, intensity: 1.0, range: 10, kind: 'signal', room: 'stair' },
  { x: 32, y: -51, z: 135, color: 0xd9b8ff, intensity: 1.1, range: 10, kind: 'glow', room: 'hidden' },
  { x: 44, y: -65, z: 158, color: 0xff9a4a, intensity: 1.4, range: 16, kind: 'brazier', room: 'loft' },
  { x: 88, y: -65, z: 152, color: 0xff9a4a, intensity: 1.4, range: 16, kind: 'brazier', room: 'loft' },
  { x: 70, y: -66.5, z: 152, color: 0x8fd8ff, intensity: 1.0, range: 12, kind: 'signal', room: 'loft' },
  { x: 64, y: -80, z: 172, color: 0x8fd8ff, intensity: 2.2, range: 26, kind: 'signal', room: 'chamber' },
  { x: 46, y: -82, z: 154, color: 0xff9a4a, intensity: 1.6, range: 18, kind: 'brazier', room: 'chamber' },
  { x: 84, y: -82, z: 154, color: 0xff9a4a, intensity: 1.6, range: 18, kind: 'brazier', room: 'chamber' },
  { x: 32.5, y: -83.2, z: 168.2, color: 0xffbd78, intensity: 1.15, range: 12, kind: 'brazier', room: 'supply' },
];

const ARENA = {
  x: 61, y: CA.y, z: 162, hw: 18, hd: 10,
  pillars: [{ x: 50, z: 156 }, { x: 72, z: 156 }, { x: 50, z: 168 }, { x: 72, z: 168 }],
};

const TRAPS: TrapDef[] = [
  { id: 'resonator_w', kind: 'sound_ring', room: 'hall', x: 52, y: H.y, z: 120, r: 12, period: 7, telegraph: 1.0, units: 0.6, level: 11 },
  { id: 'resonator_e', kind: 'sound_ring', room: 'hall', x: 76, y: H.y, z: 106, r: 12, period: 7, telegraph: 1.0, units: 0.6, level: 11 },
  { id: 'sand_echo', kind: 'falling_sand', room: 'stair', x: 58, y: ST.y, z: 134, r: 2.6, period: 4.5, telegraph: 1.2, units: 0.8, level: 12 },
  { id: 'collapse_passage', kind: 'collapse', room: 'passage', x: 42, y: -38, z: 110, r: 2, period: 1.0, telegraph: 1.0, units: 0.5, level: 11, hx: 2, hz: 2, depth: 2.6 },
];

const CHESTS: ChestDef[] = [
  { id: 'uc_chest_reliquary', tier: 'reliquary', x: 29.5, y: -38, z: 111, yaw: -Math.PI / 2, room: 'reliquary', guaranteed: [] },
  { id: 'uc_chest_vault', tier: 'vault', x: 29.5, y: -54, z: 135, yaw: -Math.PI / 2, room: 'hidden', guaranteed: [] },
];

const POINTS: Record<string, PointDef> = {
  entry: { id: 'entry', x: 64, y: -30, z: 86.5, yaw: Math.PI, room: 'landing' },
  exit_rope: { id: 'exit_rope', x: 64, y: -30, z: 85, yaw: 0, room: 'landing' },
  exit_shortcut: { id: 'exit_shortcut', x: 28.5, y: CA.y, z: 172, yaw: Math.PI / 2, room: 'supply' },
  supply_door: { id: 'supply_door', x: 40.5, y: CA.y, z: 171.5, yaw: Math.PI / 2, room: 'chamber' },
  supply_bed: { id: 'supply_bed', x: 33.2, y: CA.y, z: 168.9, yaw: Math.PI, room: 'supply' },
  clue_hall: { id: 'clue_hall', x: 64, y: H.y, z: 122, yaw: Math.PI, room: 'hall' },
  clue_stair: { id: 'clue_stair', x: 61, y: ST.y, z: 139.4, yaw: Math.PI, room: 'stair' },
  clue_loft: { id: 'clue_loft', x: 72, y: LO.y, z: 158.5, yaw: Math.PI, room: 'loft' },
  counterweight: { id: 'counterweight', x: 81, y: -34.3, z: 117.8, yaw: Math.PI / 2, room: 'hall' },
  mural: { id: 'mural', x: CA.x, y: CA.y, z: CA.z + 8, yaw: Math.PI, room: 'chamber' },
  heart: { id: 'heart', x: CA.x, y: CA.y, z: CA.z + 4, yaw: Math.PI, room: 'chamber' },
  cantor: { id: 'cantor', x: CA.x, y: CA.y, z: CA.z, yaw: Math.atan2(-1, 0), room: 'chamber' },
  secret_wall: { id: 'secret_wall', x: 41, y: -54, z: 134, yaw: Math.PI / 2, room: 'stair' },
};

// ---------------------------------------------------------------------------------------------

function build(): UndercroftLayout {
  const shapes: Shape[] = [];
  for (const r of ROOMS) roomShapes(r, shapes);
  // The sink stair corridor has no flat floor: its ramp is the floor.
  for (const rp of RAMPS) rampShapes(rp, rp.floorBelow, shapes);
  // Echoing Stair gallery (door 1 lands on it) and the loft's door-2 landing.
  shapes.push(box('stair_gallery', 'stair', 'floor', 'carved', 76, -54, 127, 92, -38, 146));
  shapes.push(box('loft_landing', 'loft', 'floor', 'carved', 40, -68, 147, 48, -54, 151));
  // The loft is a balcony over the chamber: its floor slab ends at z 162 with a parapet; door 3
  // and flight 1 are at its east end (x 86-92).
  shapes.push(box('loft_parapet', 'loft', 'parapet', 'carved', 40, -68, 162, 86, -65.4, 163));
  // Chamber: the east-wall flight sits in a walled stairwell so the arena stays a closed duel.
  // Meet the lower rail at the landing. The half-metre slit between
  // them was narrower than a body but open from the top of the turn.
  shapes.push(box('chamber_stairwell_w', 'chamber', 'wall', 'stone_block', 85, -86, 163, 86, -66, 172));
  shapes.push(box('chamber_flight_landing', 'chamber', 'floor', 'carved', 86, -86, 171, 92, -77, 176));
  shapes.push(box('chamber_flight2_rail', 'chamber', 'wall', 'stone_block', 76, -86, 171.5, 85, -76, 172));
  // Passage floor around the collapsing plate (x 40-44, z 108-112: the trap's own collider), the
  // pit under it and two rubble ramps out of the pit (north half climbs west, south half east).
  shapes.push(box('passage_floor_e', 'passage', 'floor', 'stone_block', 44, -39, 107, 46, -38, 113));
  shapes.push(box('passage_floor_w', 'passage', 'floor', 'stone_block', 38, -39, 107, 40, -38, 113));
  shapes.push(box('passage_floor_n', 'passage', 'floor', 'stone_block', 40, -39, 107, 44, -38, 108));
  shapes.push(box('passage_floor_s', 'passage', 'floor', 'stone_block', 40, -39, 112, 44, -38, 113));
  shapes.push(box('passage_pit_floor', 'passage', 'pit', 'rubble', 40, -41.6, 108, 44, -40.6, 112));
  rampShapes({ id: 'ramp_pit_w', x0: 44, y0: -40.6, z0: 109, x1: 40, y1: -38.2, z1: 109, w: 2, steps: 5, room: 'passage' }, -40.6, shapes);
  rampShapes({ id: 'ramp_pit_e', x0: 40, y0: -40.6, z0: 111, x1: 44, y1: -38.2, z1: 111, w: 2, steps: 5, room: 'passage' }, -40.6, shapes);
  // Chamber north wall under the loft balcony (the balcony floor closes it above -69).
  shapes.push(box('chamber_wall_n', 'chamber', 'wall', 'stone_block', 39, -87, 149, 93, -69, 150));
  // Resonator pillars, metronome pillars, chime posts, mural slab, heart pedestal.
  for (const t of TRAPS) if (t.kind === 'sound_ring') shapes.push({ kind: 'cyl', id: `${t.id}_pillar`, room: t.room, role: 'pillar', mat: 'signal_glass', solid: true, cx: t.x, cy: t.y + 3, cz: t.z, r: 1.1, hh: 3 });
  for (const p of ARENA.pillars) shapes.push({ kind: 'cyl', id: `metronome_${p.x}_${p.z}`, room: 'chamber', role: 'pillar', mat: 'signal_glass', solid: true, cx: p.x, cy: ARENA.y + 8, cz: p.z, r: 1.3, hh: 8 });
  shapes.push(box('mural', 'chamber', 'prop', 'mural', 52, CA.y, 175.4, 76, CA.y + 12, 176, false));
  shapes.push({ kind: 'cyl', id: 'heart_pedestal', room: 'chamber', role: 'prop', mat: 'bronze', solid: true, cx: CA.x, cy: CA.y + 0.5, cz: CA.z + 4, r: 0.8, hh: 0.5 });
  shapes.push(box('keeper_bench', 'supply', 'prop', 'rubble', 32, -86, 167.5, 36, -85.44, 168.8));
  shapes.push(box('keeper_blanket', 'supply', 'prop', 'carved', 32.1, -85.44, 167.59, 35.83, -85.39, 168.72, false));
  shapes.push({ kind: 'cyl', id: 'keeper_bowl', room: 'supply', role: 'prop', mat: 'bronze', solid: false, cx: 33, cy: -85.35, cz: 167.95, r: 0.29, hh: 0.08 });
  return {
    rooms: ROOMS,
    shapes,
    ramps: RAMPS.map(({ floorBelow: _f, ...r }) => r),
    doors: DOORS,
    chimes: buildChimes(),
    lights: LIGHTS,
    traps: TRAPS,
    chests: CHESTS,
    points: POINTS,
    arena: ARENA,
    surface: { x: DUNGEON.entrance.x, z: DUNGEON.entrance.z + 9, yaw: Math.PI },
    bounds: { min: { ...DUNGEON.min }, max: { ...DUNGEON.max } },
  };
}

export const UNDERCROFT_LAYOUT: UndercroftLayout = build();

/** Room containing a point (first match), or null. */
export function roomAt(x: number, y: number, z: number, L: UndercroftLayout = UNDERCROFT_LAYOUT): Room | null {
  for (const r of L.rooms) {
    if (x >= r.min.x && x <= r.max.x && z >= r.min.z && z <= r.max.z && y >= r.min.y - 1.5 && y <= r.ceilY) return r;
  }
  return null;
}
