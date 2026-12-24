// The Barrow of the Forty, as data. It lies physically under the burial
// mounds in real zone coordinates: from the door in the field at POI
// barrow_door (112, 64) north under the small Dungeon Mound (112, 46), east
// through the Hall of the Forty, across a chasm and the Guardian's vault, to
// the gold chamber directly under the crown of the Golden Mound (168, 88).
// Every ceiling stays at least 2.5 m under the grass (tests/director.test.ts
// checks it against the baked Zone); the gold chamber's vault rises above the
// plain inside the 19 m mound.
//
// Pure data and pure functions (no three.js): the presentation builds meshes
// and colliders from ROOMS / BOXES / DOORWAYS / OBSTACLES / TORCHES, the
// enemy simulation asks floorAt / blockedAt / roomAnchor.
//
// Plan (x east, z south; floors in metres, y up):
//
//            ossuary (133,26) y-7
//                 |
//   antechamber -- hall_forty (133,44) y-7 -- chasm (163,44) y-9 (ledges + span)
//   (112,46) y-6                                  |
//      |                                guardian_vault (168,64) y-10
//   dromos up to the door                         | gold door
//   (exit at the top)                    gold_chamber (168,88) y-10, ceiling +10

export type BoxKind = 'room' | 'corridor' | 'stair' | 'ledge' | 'span';

/** An axis-aligned box of walkable floor. */
export interface DBox {
  id: string;
  /** Gameplay room this floor belongs to (enemies keep to their room's boxes). */
  room: string;
  kind: BoxKind;
  /** Centre. */
  x: number;
  z: number;
  /** Extent along x and z. */
  w: number;
  d: number;
  /** Floor height at the centre. */
  y: number;
  /** Floor change from the min side to the max side along `axis` (0 = flat; stairs/ramps). */
  rise: number;
  axis: 'x' | 'z';
  /** Clear height above the box's highest floor point. */
  h: number;
  /** Always 0: boxes are axis-aligned. */
  yaw: number;
}

export type RoomKind = 'antechamber' | 'hall' | 'ossuary' | 'chasm' | 'vault' | 'gold';

/** A gameplay room: its main volume (the chasm's includes the drop). */
export interface DRoom {
  id: string;
  name: string;
  kind: RoomKind;
  x: number;
  z: number;
  /** Floor (the chasm: its ledges and span). */
  y: number;
  w: number;
  d: number;
  /** Ceiling height above the floor. */
  h: number;
  yaw: number;
  /** Where its spawn groups are centred (Encounters places within r of it). */
  anchor: { x: number; y: number; z: number; r: number; yaw: number };
}

export interface Doorway {
  id: string;
  /** Centre of the opening at floor level. */
  x: number;
  y: number;
  z: number;
  /** Opening width and height. */
  w: number;
  h: number;
  /** 0: the wall runs along x (you pass through along z). PI/2: the wall runs along z. */
  yaw: number;
  /** The two boxes it joins. */
  a: string;
  b: string;
}

/** Round solid: pillars, sarcophagi, the throne dais. */
export interface Obstacle {
  room: string;
  kind: 'pillar' | 'sarcophagus' | 'horse';
  x: number;
  z: number;
  r: number;
  h: number;
}

export interface Torch {
  room: string;
  x: number;
  y: number;
  z: number;
  /** Faces into the room (model yaw). */
  yaw: number;
}

export interface PlanSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  room: string | null;
}

const PI = Math.PI;

// ------------------------------------------------------------ rooms

const room = (
  id: string, name: string, kind: RoomKind, x: number, z: number, y: number, w: number, d: number, h: number,
  anchor?: Partial<DRoom['anchor']>,
): DRoom => ({
  id, name, kind, x, z, y, w, d, h, yaw: 0,
  anchor: { x: anchor?.x ?? x, y: anchor?.y ?? y, z: anchor?.z ?? z, r: anchor?.r ?? Math.min(w, d) / 2 - 0.5, yaw: anchor?.yaw ?? PI },
});

export const ROOMS: DRoom[] = [
  room('antechamber', 'Antechamber of the Forty', 'antechamber', 112, 46, -6, 12, 10, 5.6),
  room('hall_forty', 'Hall of the Forty', 'hall', 133, 44, -7, 22, 14, 7, { yaw: -PI / 2 }),
  room('ossuary', 'The Ossuary', 'ossuary', 133, 26, -7, 14, 10, 5, { yaw: 0 }),
  // the archers hold the far ledge: the anchor is there, not over the drop
  room('chasm', 'The Chasm', 'chasm', 163, 44, -9, 28, 14, 9, { x: 173.5, z: 44, r: 3.5, yaw: -PI / 2 }),
  // the Guardian stands before the gold door, facing the way you come in
  room('guardian_vault', 'Vault of the Guardian', 'vault', 168, 64, -10, 24, 20, 8, { z: 66, yaw: PI }),
  room('gold_chamber', 'Chamber of the Sleeper', 'gold', 168, 88, -10, 26, 26, 20, { yaw: PI }),
];
const ROOM_BY_ID = new Map(ROOMS.map((r) => [r.id, r]));
export const getRoom = (id: string): DRoom | undefined => ROOM_BY_ID.get(id);

// ------------------------------------------------------------ walkable floor

const box = (
  id: string, rm: string, kind: BoxKind, x0: number, x1: number, z0: number, z1: number, y: number, h: number, rise = 0, axis: 'x' | 'z' = 'x',
): DBox => ({ id, room: rm, kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y, rise, axis, h, yaw: 0 });

/** The chasm: ledges at -9, a 1.6 m stone span with a 2.5 m gap to jump, the floor of the drop far below. */
export const CHASM = {
  room: 'chasm',
  ledgeY: -9,
  abyssY: -26,
  /** Below this the player has fallen. */
  fallY: -12.5,
  span: { x0: 154, x1: 170, z: 44, w: 1.6 },
  gap: { x0: 161, x1: 163.5 },
  /** Back on the west ledge, facing the span. */
  respawn: { x: 152, y: -9, z: 44, yaw: PI / 2, room: 'chasm' } as PlanSpot,
  /** Standing here (east ledge) counts as crossed. */
  crossedX: 170.2,
};

/** engine2: heights of the stair at the field's door and where it comes into the antechamber, and where it ends on the floor there. */
// The first room is 0.6 m higher than the room's, and so is the opening its stair comes in by: under the old one 1.7 m were clear, and nobody got through.
export const DOOR_STEP = 5.84, STAIR_IN = -3.2, STAIR_FOOT = 51 - 2.8 / ((DOOR_STEP - STAIR_IN) / 11);

export const BOXES: DBox[] = [
  // the dromos: a stair climbing south from the antechamber toward the door (the exit is at its top)
  // engine2: here nobody is moved inside when the door opens, so the stair is one straight way: from the threshold in the field
  // (z 62, y 5.84) down to the antechamber, whose floor it meets at STAIR_FOOT. It is 39 degrees steep.
  box('dromos', 'antechamber', 'stair', 110, 114, 51, 62, (STAIR_IN + DOOR_STEP) / 2, 2.9, DOOR_STEP - STAIR_IN, 'z'),
  box('antechamber', 'antechamber', 'room', 106, 118, 41, 51, -6, 5.6),
  box('c_ante_hall', 'antechamber', 'stair', 118, 122, 44.5, 47.5, -6.5, 3.5, -1, 'x'),
  box('hall_forty', 'hall_forty', 'room', 122, 144, 37, 51, -7, 7),
  box('c_hall_oss', 'ossuary', 'corridor', 131.5, 134.5, 31, 37, -7, 3.5),
  box('ossuary', 'ossuary', 'room', 126, 140, 21, 31, -7, 5),
  box('c_hall_chasm', 'hall_forty', 'stair', 144, 149, 42.5, 45.5, -8, 3.5, -2, 'x'),
  box('chasm_west', 'chasm', 'ledge', 149, 154, 37, 51, -9, 9),
  box('span_a', 'chasm', 'span', 154, 161, 43.2, 44.8, -9, 9),
  box('span_b', 'chasm', 'span', 163.5, 170, 43.2, 44.8, -9, 9),
  box('chasm_east', 'chasm', 'ledge', 170, 177, 37, 51, -9, 9),
  box('c_chasm_vault', 'guardian_vault', 'stair', 173, 176, 51, 54, -9.5, 3.5, -1, 'z'),
  box('guardian_vault', 'guardian_vault', 'room', 156, 180, 54, 74, -10, 8),
  box('c_gold', 'gold_chamber', 'corridor', 166.5, 169.5, 74, 75, -10, 4),
  box('gold_chamber', 'gold_chamber', 'room', 155, 181, 75, 101, -10, 20),
];
const BOX_BY_ID = new Map(BOXES.map((b) => [b.id, b]));
export const getBox = (id: string): DBox | undefined => BOX_BY_ID.get(id);

/** Volumes that define room membership: every room's main volume plus the connectors. */
const VOLUMES: DBox[] = [
  ...BOXES.filter((b) => b.kind === 'corridor' || b.kind === 'stair'),
  ...ROOMS.map((r) => box(r.id, r.id, 'room', r.x - r.w / 2, r.x + r.w / 2, r.z - r.d / 2, r.z + r.d / 2, r.y, r.h)),
];

export const DOORWAYS: Doorway[] = [
  { id: 'd_dromos', x: 112, y: STAIR_IN, z: 51, w: 4, h: 2.8, yaw: 0, a: 'dromos', b: 'antechamber' },
  { id: 'd_ante_w', x: 118, y: -6, z: 46, w: 3, h: 3.5, yaw: PI / 2, a: 'antechamber', b: 'c_ante_hall' },
  { id: 'd_hall_w', x: 122, y: -7, z: 46, w: 3, h: 3.5, yaw: PI / 2, a: 'c_ante_hall', b: 'hall_forty' },
  { id: 'd_hall_n', x: 133, y: -7, z: 37, w: 3, h: 3.5, yaw: 0, a: 'hall_forty', b: 'c_hall_oss' },
  { id: 'd_oss', x: 133, y: -7, z: 31, w: 3, h: 3.5, yaw: 0, a: 'c_hall_oss', b: 'ossuary' },
  { id: 'd_hall_e', x: 144, y: -7, z: 44, w: 3, h: 3.5, yaw: PI / 2, a: 'hall_forty', b: 'c_hall_chasm' },
  { id: 'd_chasm_w', x: 149, y: -9, z: 44, w: 3, h: 3.5, yaw: PI / 2, a: 'c_hall_chasm', b: 'chasm_west' },
  { id: 'd_chasm_s', x: 174.5, y: -9, z: 51, w: 3, h: 3.5, yaw: 0, a: 'chasm_east', b: 'c_chasm_vault' },
  { id: 'd_vault_n', x: 174.5, y: -10, z: 54, w: 3, h: 3.5, yaw: 0, a: 'c_chasm_vault', b: 'guardian_vault' },
  // the gold door fills this one until it is opened
  { id: 'gold_door', x: 168, y: -10, z: 74, w: 3, h: 4, yaw: 0, a: 'guardian_vault', b: 'c_gold' },
  { id: 'd_gold', x: 168, y: -10, z: 75, w: 3, h: 4, yaw: 0, a: 'c_gold', b: 'gold_chamber' },
];

// ------------------------------------------------------------ props

const ring = (rm: string, kind: Obstacle['kind'], cx: number, cz: number, R: number, n: number, r: number, h: number, a0 = 0): Obstacle[] =>
  Array.from({ length: n }, (_, k) => {
    const a = a0 + (k / n) * 2 * PI;
    return { room: rm, kind, x: +(cx + Math.sin(a) * R).toFixed(2), z: +(cz + Math.cos(a) * R).toFixed(2), r, h };
  });

export const OBSTACLES: Obstacle[] = [
  { room: 'antechamber', kind: 'pillar', x: 108, z: 44, r: 0.5, h: 5.6 },
  { room: 'antechamber', kind: 'pillar', x: 116, z: 44, r: 0.5, h: 5.6 },
  // the Hall of the Forty: two rows of cedar posts, horse burials along the walls
  ...[126, 130.5, 135.5, 140].flatMap((x) => [
    { room: 'hall_forty', kind: 'pillar' as const, x, z: 40, r: 0.6, h: 7 },
    { room: 'hall_forty', kind: 'pillar' as const, x, z: 48, r: 0.6, h: 7 },
  ]),
  // (Gate 4, last-fifteen: a burial 0.4 m off its wall and 0.66 m from a post made a notch narrower than the rider
  // between them, and he wedged in it at 125.4, 48.7 with the hounds circling. Laid against the wall, each is a
  // metre or more from every post and nothing is left behind it)
  ...[125, 129, 137, 141].flatMap((x) => [
    { room: 'hall_forty', kind: 'horse' as const, x, z: 37.8, r: 0.8, h: 1.2 },
    { room: 'hall_forty', kind: 'horse' as const, x, z: 50.2, r: 0.8, h: 1.2 },
  ]),
  // the ossuary: four stone coffins round Tolagai's place
  ...[[128, 23.5], [128, 28.5], [138, 23.5], [138, 28.5]].map(([x, z]) => ({ room: 'ossuary', kind: 'sarcophagus' as const, x, z, r: 1.0, h: 1.1 })),
  // the Guardian's vault: four great pillars, the arena between them
  ...[[159, 57], [177, 57], [159, 71], [177, 71]].map(([x, z]) => ({ room: 'guardian_vault', kind: 'pillar' as const, x, z, r: 0.9, h: 8 })),
  // the Sleeper's chamber: eight gilded pillars ring the throne
  ...ring('gold_chamber', 'pillar', 168, 88, 10.5, 8, 0.8, 20, PI / 8),
];

/** Torches along the long walls of every room, skipping doorways. */
export const TORCHES: Torch[] = (() => {
  const out: Torch[] = [];
  for (const r of ROOMS) {
    if (r.kind === 'chasm') continue; // lit by braziers on the ledges below
    const x0 = r.x - r.w / 2 + 0.3;
    const x1 = r.x + r.w / 2 - 0.3;
    const z0 = r.z - r.d / 2 + 0.3;
    const z1 = r.z + r.d / 2 - 0.3;
    const y = r.y + 2.4;
    const near = (x: number, z: number): boolean => DOORWAYS.some((d) => Math.hypot(d.x - x, d.z - z) < d.w / 2 + 1.2);
    const n = Math.max(1, Math.round(r.w / 7));
    for (let k = 0; k < n; k++) {
      const x = r.x - r.w / 2 + (r.w * (k + 0.5)) / n;
      if (!near(x, z0)) out.push({ room: r.id, x, y, z: z0, yaw: 0 });
      if (!near(x, z1)) out.push({ room: r.id, x, y, z: z1, yaw: PI });
    }
    const m = Math.max(1, Math.round(r.d / 7));
    for (let k = 0; k < m; k++) {
      const z = r.z - r.d / 2 + (r.d * (k + 0.5)) / m;
      if (!near(x0, z)) out.push({ room: r.id, x: x0, y, z, yaw: PI / 2 });
      if (!near(x1, z)) out.push({ room: r.id, x: x1, y, z, yaw: -PI / 2 });
    }
  }
  out.push({ room: 'chasm', x: 151.5, y: -6.6, z: 37.3, yaw: 0 }, { room: 'chasm', x: 151.5, y: -6.6, z: 50.7, yaw: PI });
  out.push({ room: 'chasm', x: 173.5, y: -6.6, z: 37.3, yaw: 0 }, { room: 'chasm', x: 173.5, y: -6.6, z: 50.7, yaw: PI });
  return out;
})();

// ------------------------------------------------------------ entries and exits

/** Where the barrow door puts you: the foot of the dromos, facing into the antechamber. */
export const ENTRY: PlanSpot = { x: 112, y: -6, z: 49.5, yaw: PI, room: 'antechamber' };
/** The way out: the top of the dromos stair. */
export const EXIT_AT = { x: 112, z: 58.8 };
/** Where leaving puts you: outside the door, facing away from it (y: take the ground height). */
export const SURFACE_OUT = { x: 112, z: 68.5, yaw: 0 };
/** The chasm's east landing, at the door of the stair down to the Guardian: where a rider fallen in the vault or the gold chamber wakes (outside his room, so he waits). */
export const VAULT_LANDING = { x: 174.5, y: -9, z: 49.6, yaw: 0, room: 'chasm' };
/** The barrow door in the field (POI barrow_door). */
export const BARROW_DOOR = { x: 112, z: 64, yaw: 0 };
/** The gold door in the vault's south wall. */
export const GOLD_DOOR = { x: 168, y: -10, z: 74, yaw: PI };
/** Where the khan's burst throws the player: on the Golden Mound's north-west shoulder (y: ground). */
export const BURST_PLAYER = { x: 152.8, z: 76.6, yaw: Math.atan2(16, 12) };
/** Where the khan tears out of the mound: just below the crown's stone ring, in plain sight of the player (y: ground). */
export const BURST_KHAN = { x: 161.6, z: 83.2, yaw: Math.atan2(-16, -12) };

// ------------------------------------------------------------ queries

const EPS = 0.001;

function inBox(b: DBox, x: number, z: number, m = 0): boolean {
  return x >= b.x - b.w / 2 + m - EPS && x <= b.x + b.w / 2 - m + EPS && z >= b.z - b.d / 2 + m - EPS && z <= b.z + b.d / 2 - m + EPS;
}

/** Floor height of a box at (x, z) (clamped into the box). */
export function boxFloor(b: DBox, x: number, z: number): number {
  if (b.rise === 0) return b.y;
  const t = b.axis === 'x' ? (x - (b.x - b.w / 2)) / b.w : (z - (b.z - b.d / 2)) / b.d;
  const tc = t < 0 ? 0 : t > 1 ? 1 : t;
  return b.y + b.rise * (tc - 0.5);
}

/** Highest floor point of a box plus its clear height. */
export const boxCeiling = (b: DBox): number => b.y + Math.abs(b.rise) / 2 + b.h;

/**
 * Barrow room at a world point, or null (on the surface, or outside the
 * barrow). y separates the barrow from the grass above it.
 */
export function roomAt(x: number, y: number, z: number): string | null {
  for (let i = 0; i < VOLUMES.length; i++) {
    const v = VOLUMES[i];
    if (!inBox(v, x, z)) continue;
    const lo = v.room === CHASM.room ? CHASM.abyssY - 4 : boxFloor(v, x, z) - 3;
    if (y >= lo && y <= boxCeiling(v) + 2) return v.room;
  }
  return null;
}

/** Floor box of `room` under (x, z), or null (the chasm's drop, or outside). */
export function floorBox(x: number, z: number, room: string): DBox | null {
  for (let i = 0; i < BOXES.length; i++) {
    const b = BOXES[i];
    if (b.room === room && inBox(b, x, z)) return b;
  }
  return null;
}

/** Floor height in a room at (x, z): the bottom of the drop over the chasm, the nearest floor outside the room. */
export function floorAt(x: number, z: number, room: string): number {
  const b = floorBox(x, z, room);
  if (b) return boxFloor(b, x, z);
  const r = ROOM_BY_ID.get(room);
  if (!r) return 0;
  if (room === CHASM.room && Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2) return CHASM.abyssY;
  // outside: the floor of the nearest box of this room
  let best: DBox | null = null;
  let bd = Infinity;
  for (let i = 0; i < BOXES.length; i++) {
    const c = BOXES[i];
    if (c.room !== room) continue;
    const dx = Math.max(0, Math.abs(x - c.x) - c.w / 2);
    const dz = Math.max(0, Math.abs(z - c.z) - c.d / 2);
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best ? boxFloor(best, x, z) : r.y;
}

/** Clearance kept from walls and drops, metres. */
export const WALL_MARGIN = 0.4;

const inRoomFloor = (x: number, z: number, room: string): boolean => floorBox(x, z, room) !== null;

/**
 * Not walkable for a body of `room`: off its floor (walls, the drop, other
 * rooms) within WALL_MARGIN, or inside a pillar / coffin. Surface ('') is
 * never blocked here.
 */
export function blockedAt(x: number, z: number, room: string): boolean {
  if (!room) return false;
  const m = WALL_MARGIN;
  if (!inRoomFloor(x, z, room) || !inRoomFloor(x + m, z, room) || !inRoomFloor(x - m, z, room) ||
    !inRoomFloor(x, z + m, room) || !inRoomFloor(x, z - m, room)) return true;
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    if (o.room !== room) continue;
    const dx = x - o.x;
    const dz = z - o.z;
    const rr = o.r + 0.3;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

export interface AnchorState {
  /** The barrow door has been opened (flag barrow:open). */
  open: boolean;
  /** The player is underground (rooms sleep otherwise). */
  awake: boolean;
  /** The khan is out on the steppe: his room's group must stay anchored while he lives. */
  khanOut?: boolean;
}

/** Spawn anchor of a room for Encounters, or null while the room is shut or asleep. */
export function roomAnchor(room: string, s: AnchorState): DRoom['anchor'] | null {
  const r = ROOM_BY_ID.get(room);
  if (!r || !s.open) return null;
  if (!s.awake && !(room === 'gold_chamber' && s.khanOut)) return null;
  return r.anchor;
}

/** Display name of a room. */
export const roomName = (room: string): string => ROOM_BY_ID.get(room)?.name ?? room;
