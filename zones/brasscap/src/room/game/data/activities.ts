// Activities: repeatable challenges with a personal best. Each starts from an
// interact prompt at `start` (a countdown, a live score or clock on the HUD,
// a result card), and records its best with PlayerState.setBest.
//
// Rows with `needs` wait for a ride system others are building (game.horse,
// game.handcar ...): their data and scoring are here, but no prompt appears
// until `game[needs]` exists. activities.test.ts vets every placed point
// against the bake.
import type { Reward } from './collectibles.ts';
import { RAIL_Y, trackPath } from '../../world/layout.ts';

/** (The room has it in extras-sites.ts.) */
export interface ExtraSite {
  x: number;
  z: number;
  /** Feet height where the ground is low (canyon, bench); omit on the mesa tops. */
  y?: number;
}

/** (The room has it in happenings.ts.) Beside the open line: [arc length along the track, x, z, y]. */
const TRACKSIDE: [number, number, number, number][] = [
  [30, 447, 182.5, 20], [30, 441, 190, 20.2], [40, 440, 173.5, 18.2], [40, 432, 187, 18.4], [50, 429, 171, 19.9],
  [50, 424, 183, 18.3], [60, 419.5, 167, 19.8], [60, 415.5, 179.5, 18.3], [70, 410, 161, 18.3], [80, 398, 175.5, 18.3],
  [90, 389, 175, 18.4], [150, 329, 176.5, 20], [160, 318.5, 177, 18.4], [200, 280.5, 190.5, 18.2], 
  [250, 243, 230.5, 18.3], [260, 239.5, 241, 18.3], [270, 236.5, 251, 18.3],
  [280, 234.5, 261, 18.3], [280, 247, 263.5, 19.9], [380, 202.5, 355, 18.3], [390, 191, 353, 19.9], [400, 181, 356.5, 18.2],
  [420, 160.5, 345, 19.9], [420, 161.5, 355, 19.8], [430, 152, 359, 18.4], [440, 139, 345.5, 18.3], [440, 143, 361, 18.3],
  [450, 128.5, 349, 18.4], [450, 133.5, 360.5, 20.1], [460, 118.5, 353.5, 18.2], [460, 126.5, 367.5, 18.3], [470, 109.5, 359.5, 18.3],
  [480, 100.5, 367.5, 18.2], [480, 113, 377.5, 18.3], [490, 94, 376.5, 18.2], [490, 108, 384.5, 18.2], [500, 89, 386.5, 18.3],
  [500, 101, 391.5, 19.9], [510, 85.5, 397, 18.3], [510, 101, 401, 18.3], [520, 87, 409, 19.9],
];

export type ActivityKind = 'gallery' | 'bottles' | 'course' | 'dynamite' | 'train_roof' | 'train_bottles';
export type ActivityNeeds = 'horse' | 'handcar' | 'zipline' | 'carts';

export interface ActivityTarget extends ExtraSite {
  /** Height of the thing above the ground it stands on. */
  h: number;
}

export interface ActivityCheckpoint extends ExtraSite {
  /** On the rails on purpose (handcar): vetted as "on the track" instead. */
  onTrack?: boolean;
  /** Underground (mines): not vetted against the open-sky bake. */
  under?: boolean;
}

/** Deck top of Brasscap Halt's platform (world/places/canyon.ts: rail + 1.15). */
export const HALT_DECK_Y = RAIL_Y + 1.15;

/**
 * A spot on Brasscap Halt's platform: `lx` metres right of the line's heading
 * (the platform strip is at -2.2 .. -6.5), `lz` along it from the Halt.
 */
export function haltSpot(lx: number, lz: number): { x: number; z: number; y: number; yaw: number } {
  const tp = trackPath();
  const p: [number, number, number] = [0, 0, 0];
  let best = 0;
  let bd = Infinity;
  for (let s = 0; s < tp.length; s += 1) {
    tp.at(s, p);
    const d = (p[0] - 264) ** 2 + (p[2] - 206) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  const q: [number, number, number] = [0, 0, 0];
  tp.at(best - 1, p);
  tp.at(best + 1, q);
  const yaw = Math.atan2(q[0] - p[0], q[2] - p[2]);
  tp.at(best, p);
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  // face the cars (toward the rails, i.e. +x local)
  return { x: Math.round((p[0] + lx * c + lz * sn) * 10) / 10, z: Math.round((p[2] - lx * sn + lz * c) * 10) / 10, y: Math.round(HALT_DECK_Y * 100) / 100, yaw: yaw + Math.PI / 2 };
}

export interface ActivityOnlooker {
  /** chars/looks.ts */
  look: string;
  x: number;
  z: number;
  yaw: number;
  clip: 'clap' | 'wave';
}

export interface ActivityDef {
  id: string;
  name: string;
  kind: ActivityKind;
  /** One line for the prompt / result card. */
  desc: string;
  /** Where a run begins, and the way it faces. Its lantern post stands to one side (`postOf`). */
  start: ExtraSite & { yaw: number };
  /** The post is on the left of the start, where the right has something else on it. */
  postLeft?: boolean;
  /** The start stands on Brasscap Halt's platform deck, not the ground. */
  onHalt?: boolean;
  /** What the score is: points / a time in seconds / things hit. */
  score: 'points' | 'time' | 'count';
  higherIsBetter: boolean;
  /** Seconds a run may take at most. */
  limit: number;
  /** Bronze, silver, gold (in score units). */
  medals: [number, number, number];
  /** Paid the first time a run is finished. */
  reward: Reward;
  /** Equipment a run needs ('ranged' gun, 'thrown' dynamite). */
  weapon?: 'ranged' | 'thrown';
  needs?: ActivityNeeds;
  /** Gallery targets, fence bottles, barrels, trackside bottles. */
  targets?: ActivityTarget[];
  /** Courses: gates in order (the last is the finish). */
  checkpoints?: ActivityCheckpoint[];
  /** Who has come to look on, and what they do while somebody is at it. */
  onlookers?: readonly ActivityOnlooker[];
  /** What is got on or taken hold of to begin (rpg interactable id), and the word for it. */
  mount?: { id: string; say: string };
  /** Metres a stationary run may wander from the start before it is called off. */
  stay?: number;
}

const S = 0;
const W = -Math.PI / 2;
const E = Math.PI / 2;

const t = (x: number, z: number, h: number, y?: number): ActivityTarget => (y === undefined ? { x, z, h } : { x, z, h, y });
const c = (x: number, z: number, y?: number): ActivityCheckpoint => (y === undefined ? { x, z } : { x, z, y });

/** Trackside bottles between the Halt and the west portal, one per stretch. */
const TRAIN_BOTTLES: ActivityTarget[] = (() => {
  const out: ActivityTarget[] = [];
  let lastS = -99;
  for (const [s, x, z, y] of TRACKSIDE) {
    if (s < 235 || s > 515 || s - lastS < 10) continue;
    lastS = s;
    out.push(t(x, z, 1.25, y));
  }
  return out;
})();

export const ACTIVITIES: ActivityDef[] = [
  {
    id: 'act_gallery',
    name: "Fitch's Shooting Gallery",
    kind: 'gallery',
    desc: 'Tin ducks 10, tin outlaws 20, the tin deacon 50. Forty seconds.',
    start: { x: 190, z: 74, yaw: W },
    score: 'points',
    higherIsBetter: true,
    limit: 40,
    medals: [200, 360, 520],
    reward: { money: 10, xp: 0.03 },
    weapon: 'ranged',
    targets: [t(176, 69, 1.4), t(173, 71.5, 1.9), t(175, 74, 1.2), t(172, 76.5, 2), t(175, 79, 1.4), t(173, 81.5, 1.8), t(176, 84, 1.3)],
    onlookers: [{ look: 'townsman_b', x: 188.6, z: 78.6, yaw: 2.2, clip: 'clap' }],
    stay: 4,
  },
  {
    id: 'act_bottles',
    name: "Pruitt's Fence",
    kind: 'bottles',
    desc: 'Six bottles on the fence rail. Break them all, fast.',
    start: { x: 150, z: 78, yaw: S },
    score: 'time',
    higherIsBetter: false,
    limit: 24,
    medals: [12, 7.5, 4.5],
    reward: { money: 5, xp: 0.03 },
    weapon: 'ranged',
    targets: [t(147.5, 90, 1.08), t(149, 90, 1.08), t(150.5, 90, 1.08), t(152, 90, 1.08), t(153.5, 90, 1.08), t(155, 90, 1.08)],
    stay: 5,
  },
  {
    id: 'act_rim_run',
    name: 'Rim Run',
    kind: 'course',
    desc: 'Foot race along the north rim, Long Drop to the Longrope.',
    start: { x: 258, z: 146, yaw: Math.atan2(22, -18) },
    score: 'time',
    higherIsBetter: false,
    limit: 60,
    medals: [28, 22, 18],
    reward: { money: 15, xp: 0.04 },
    onlookers: [
      { look: 'townswoman_a', x: 266.8, z: 145.2, yaw: -2.2, clip: 'clap' },
      { look: 'miner', x: 268.4, z: 143.6, yaw: -2.4, clip: 'wave' },
    ],
    checkpoints: [c(269, 137), c(286, 125.5), c(305, 118), c(325, 108), c(345, 98), c(360, 90)],
  },
  {
    id: 'act_staircase',
    name: "Devil's Staircase",
    kind: 'course',
    desc: 'Down the Draw on foot, from the head to the coach road bend.',
    start: { x: 35, z: 72, y: 232.8, yaw: Math.atan2(25, 28) },
    score: 'time',
    higherIsBetter: false,
    limit: 75,
    medals: [38, 30, 24],
    reward: { money: 20, xp: 0.05 },
    checkpoints: [c(60, 100, 221.1), c(80, 122, 209.2), c(105, 143, 193.8), c(130, 163, 178), c(160, 183, 159.3)],
  },
  {
    id: 'act_dynamite',
    name: 'Powder Range',
    kind: 'dynamite',
    desc: 'Five sticks, four barrels. 100 a bullseye, 60 close, 30 a scare.',
    start: { x: 276, z: 100, yaw: S },
    score: 'points',
    higherIsBetter: true,
    limit: 40,
    medals: [150, 260, 360],
    reward: { money: 10, xp: 0.04 },
    weapon: 'thrown',
    targets: [t(272, 116, 0), t(280, 118, 0), t(276, 124, 0), t(268, 121, 0)],
    stay: 4,
  },
  {
    id: 'act_train_roof',
    name: 'Roof Run',
    kind: 'train_roof',
    desc: 'Board the caboose at the Halt and reach the engine before the tunnel.',
    start: haltSpot(-4.4, -7),
    onHalt: true,
    score: 'time',
    higherIsBetter: false,
    limit: 120,
    medals: [30, 22, 16],
    reward: { money: 20, xp: 0.05 },
  },
  {
    id: 'act_train_bottles',
    name: 'Bottles from the Train',
    kind: 'train_bottles',
    desc: 'Ride out of the Halt and shoot the bottles along the line.',
    start: haltSpot(-4.4, 5),
    onHalt: true,
    score: 'count',
    higherIsBetter: true,
    limit: 90,
    medals: [5, 8, 11],
    reward: { money: 20, xp: 0.05 },
    weapon: 'ranged',
    targets: TRAIN_BOTTLES,
  },
  // ---- waiting on other systems
  {
    id: 'act_horse_race',
    name: 'Round the Rim',
    kind: 'course',
    desc: "Beat June's time: Pa's fence, the Sisters, the dry wash, home.",
    start: { x: 413, z: 262, yaw: E },
    postLeft: true, // (the bank is on the right)
    score: 'time',
    higherIsBetter: false,
    limit: 180,
    medals: [95, 75, 60],
    reward: { money: 25, xp: 0.05 },
    needs: 'horse',
    checkpoints: [c(440, 240), c(431, 336), c(403, 306), c(413, 262)],
  },
  {
    id: 'act_handcar',
    name: 'Pump in Rhythm',
    kind: 'course',
    desc: 'Handcar from the Halt to the east portal and back, before the train comes round.',
    start: haltSpot(-4.4, -1),
    onHalt: true,
    score: 'time',
    higherIsBetter: false,
    limit: 150,
    medals: [80, 62, 50],
    reward: { money: 30, xp: 0.05 },
    needs: 'handcar',
    checkpoints: [
      { x: 447, z: 191, y: 20, onTrack: true },
      { x: 264, z: 206, y: 20.6, onTrack: true },
    ],
  },
  {
    id: 'act_ore_cart',
    name: 'Faster Than a Fuse',
    kind: 'course',
    desc: 'The ore-cart run from Candlewick to the Pump House.',
    // beside the tub at the top of the ore line; the gate is where the buffer stops it (game/carts.ts)
    start: { x: 150, z: 47.6, y: 120, yaw: E },
    score: 'time',
    higherIsBetter: false,
    limit: 60,
    medals: [25, 22, 20.3],
    reward: { money: 30, xp: 0.05 },
    needs: 'carts',
    mount: { id: 'cart:ore_line', say: 'Get in the tub' },
    checkpoints: [{ x: 303, z: 49.4, y: 60.3, under: true }],
  },
  {
    id: 'act_zipline',
    name: 'Down the Wire',
    kind: 'course',
    desc: 'Telegraph Hill to the Pruitt place on the old wire.',
    start: { x: 108, z: 60, yaw: E },
    score: 'time',
    higherIsBetter: false,
    limit: 60,
    medals: [24, 18, 14],
    reward: { money: 15, xp: 0.04 },
    needs: 'zipline',
    mount: { id: 'zip:pruitt_wire', say: 'Take hold of the wire' },
    checkpoints: [c(150, 80)],
  },
];

const BY_ID = new Map(ACTIVITIES.map((a) => [a.id, a]));

export function getActivity(id: string): ActivityDef | undefined {
  return BY_ID.get(id);
}

/** Flag set once a first run of an activity has been paid. */
export const activityPaidFlag = (id: string) => `act_paid:${id}`;

/** Which way the lens looks as a run begins: at what is to be shot, at the first gate, or as the start says. */
export function aimOf(def: ActivityDef): number {
  const { x, z, yaw } = def.start;
  const t = def.targets;
  if (t?.length && (def.kind === 'gallery' || def.kind === 'bottles' || def.kind === 'dynamite')) {
    return Math.atan2(t.reduce((n, p) => n + p.x, 0) / t.length - x, t.reduce((n, p) => n + p.z, 0) / t.length - z);
  }
  const gate = def.checkpoints?.[0];
  return gate && (!def.needs || def.needs === 'horse') ? Math.atan2(gate.x - x, gate.z - z) : yaw;
}

/** A start's lantern post, m to the side of it: behind it, the lamp hung between the lens and the drifter; before it, over what is to be hit. */
const ASIDE = 2.1;
/** (clear of the end of the gallery's counter) */
const ASIDE_COUNTER = 2.35;
export function postOf(def: ActivityDef): { x: number; z: number } {
  const yaw = aimOf(def);
  const side = (def.kind === 'gallery' ? ASIDE_COUNTER : ASIDE) * (def.postLeft ? -1 : 1);
  return { x: def.start.x - Math.cos(yaw) * side, z: def.start.z + Math.sin(yaw) * side };
}
