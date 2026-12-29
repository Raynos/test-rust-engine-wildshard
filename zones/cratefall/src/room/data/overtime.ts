import type { RobotKind, RobotVariant } from '../../cuts/types.ts';
import type { Reward } from '../../cuts/types.ts';

/**
 * After hours: what a level-20 character does once the Crate Titan is down (systems/overtime/).
 * Two repeatable activities, each with its own record and rewards paid once per save. Nothing here
 * reads the date or resets by the clock:
 *
 *  - Overtime: the Training Vault and the Titan's arena again, harder, with a shift rule and a par
 *    time. Entered from the same portals; the normal runs are untouched.
 *  - The Long Shift: endless waves in the gauntlet's first court, for a wave record.
 */

// ---------------------------------------------------------------- overtime runs
export type OtAct = 'vault' | 'titan';
export interface OtRule { id: 'nokits' | 'foremen' | 'hardhats' | 'thin' | 'double'; name: string; line: string }
/**
 * One rule a run. Each run's rule moves on to the next in this list every time an overtime run of
 * that kind ends, cleared or not, so every rule comes round; the two runs start two apart.
 */
export const OT_RULES: OtRule[] = [
  { id: 'nokits', name: 'No Kits', line: 'Repair kits stay in the pack' },
  { id: 'foremen', name: 'Foremen on the Floor', line: 'Every fourth robot is an elite' },
  { id: 'hardhats', name: 'Hard Hats', line: 'Robots take 40% less stagger' },
  { id: 'thin', name: 'Thin Overalls', line: 'You take 25% more damage' },
  { id: 'double', name: 'Double Time', line: 'Signature moves come twice as often' },
];
export interface OtDef {
  act: OtAct; name: string; place: string;
  /** robots spawned during the run: raised to `level` (at least), then health and damage multiplied */
  level: number; hp: number; dmg: number;
  /** par times in seconds, from arrival to the boss's fall. Past bronze the shift is over. */
  gold: number; silver: number; bronze: number;
  /** paid on every finish (by medal: none, bronze, silver, gold); the first clear in a save adds `first` */
  pay: number[]; first: Reward[];
  /** the first time each medal is reached */
  firsts: Record<'bronze' | 'silver' | 'gold', Reward[]>;
}
export const OT: Record<OtAct, OtDef> = {
  vault: {
    act: 'vault', name: 'Overtime: the Vault', place: 'Training Vault', level: 20, hp: 1.35, dmg: 1.25,
    // pars (QA round four, a29ad1d): the competent bot cleared it clean in 4:35 under Thin Overalls;
    // the careless bot died at 1:44, and a death ends the run, so no par reaches it
    gold: 5 * 60 + 15, silver: 7 * 60, bronze: 10 * 60,
    pay: [0, 600, 900, 1300], first: [{ k: 'item', id: 'core', n: 2 }, { k: 'scrip', n: 800 }],
    firsts: { bronze: [{ k: 'title', t: 'Overtime Examiner' }], silver: [{ k: 'item', id: 'core', n: 2 }], gold: [{ k: 'title', t: 'Top of the Class' }, { k: 'tune', unique: true }] },
  },
  titan: {
    act: 'titan', name: 'Overtime: the Titan', place: "Titan's Arena", level: 20, hp: 1.4, dmg: 1.3,
    // pars (QA round four, a29ad1d), modelled: the normal Titan falls in 249-305 s to every weapon
    // class and overtime gives it 40% more health; the competent bot died at 2:58 under No Kits
    gold: 6 * 60 + 30, silver: 8 * 60 + 30, bronze: 11 * 60,
    pay: [0, 900, 1400, 2000], first: [{ k: 'item', id: 'heartcrate', n: 1 }, { k: 'scrip', n: 1200 }],
    firsts: { bronze: [{ k: 'title', t: 'Night Crew' }], silver: [{ k: 'item', id: 'core', n: 3 }], gold: [{ k: 'title', t: 'Crate Breaker' }, { k: 'tune', unique: true }] },
  },
};

// ---------------------------------------------------------------- course medals
/**
 * Par times for the courses west of the wall (lower is better), and the trick session's score (higher
 * is better). First drafts from each course's length and checkpoints; not yet timed by a person.
 */
export interface CoursePar { id: string; name: string; where: string; score?: boolean; gold: number; silver: number; bronze: number }
export const COURSE_PARS: CoursePar[] = [
  { id: 'riding', name: 'Riding Course', where: 'The lake track, on horseback', gold: 34, silver: 42, bronze: 55 },
  { id: 'grapple', name: 'Grapple Course', where: 'The grapple towers', gold: 35, silver: 50, bronze: 75 },
  { id: 'movers', name: 'Movers Run', where: 'The moving platforms', gold: 45, silver: 60, bronze: 90 },
  { id: 'climb', name: 'Summit Climb', where: 'The Climb Yard', gold: 50, silver: 70, bronze: 110 },
  { id: 'physics', name: 'Lock-up Puzzle', where: 'The Physics Yard', gold: 60, silver: 90, bronze: 150 },
  { id: 'range', name: 'Target Rush', where: 'The Weapon Range', gold: 18, silver: 26, bronze: 40 },
  { id: 'hover', name: 'Trick Session', where: 'The Hoverboard Park', score: true, gold: 30000, silver: 15000, bronze: 5000 },
];
export const MEDALS = ['', 'Bronze', 'Silver', 'Gold'] as const;
/** 0 none, 1 bronze, 2 silver, 3 gold, for a best time (or score) on a course. */
export function medalOf(c: { score?: boolean; gold: number; silver: number; bronze: number }, best: number | undefined): number {
  if (best === undefined || !isFinite(best)) return 0;
  if (c.score) return best >= c.gold ? 3 : best >= c.silver ? 2 : best >= c.bronze ? 1 : 0;
  return best <= c.gold ? 3 : best <= c.silver ? 2 : best <= c.bronze ? 1 : 0;
}
/** Each tier pays once. Even a straight-to-gold lap pays 40 + 20 + 35 + 55 = 150. */
export const COURSE_CLEAR_PAY = 40;
export const MEDAL_PAY = [0, 20, 35, 55];

// ---------------------------------------------------------------- the long shift
/** Endless waves in the gauntlet's first court. A wave is cleared when its last robot falls. */
export const SHIFT = {
  level: 20,
  /** robots in wave n: base + n, up to max */
  base: 3, max: 12,
  /** per wave: health and damage grow by these fractions */
  hpStep: 0.06, dmgStep: 0.03,
  /** every n-th wave brings an elite */
  eliteEvery: 5,
  /** seconds between waves, and the health it gives back */
  pause: 4, heal: 0.15,
  /** medals by waves cleared in one shift. Bronze from QA round four (a29ad1d): the careless bot
   *  cleared 3; the competent bot cleared 5 and then stepped off the court in wave 6 (silver and
   *  gold are not measured) */
  bronze: 3, silver: 10, gold: 15,
  /** the first time each milestone is reached */
  firsts: { bronze: [{ k: 'scrip', n: 800 }] as Reward[], silver: [{ k: 'title', t: 'Long Shifter' }, { k: 'item', id: 'core', n: 2 }, { k: 'tune', unique: false }, { k: 'scrip', n: 1000 }] as Reward[], gold: [{ k: 'title', t: 'Iron Lungs' }, { k: 'tune', unique: true }] as Reward[] },
  /** past the medals: the first shift to clear this many waves pays `farGive`, once per save */
  far: 20, farGive: [{ k: 'title', t: 'Freight Baron' }, { k: 'item', id: 'heartcrate', n: 1 }, { k: 'scrip', n: 1500 }] as Reward[],
  /** scrip a wave cleared */
  perWave: 60,
};
/** Wave n's robots, by how far in: [kind, variant] pool, drawn in order and repeated. */
export function shiftWave(n: number): Array<[RobotKind, RobotVariant]> {
  const pool: RobotKind[] = n <= 2 ? ['mite', 'mite', 'pallet', 'drone'] : n <= 5 ? ['pallet', 'drone', 'welder', 'mite'] : n <= 9 ? ['welder', 'riveter', 'drone', 'pallet'] : ['riveter', 'sentry', 'welder', 'drone'];
  const out: Array<[RobotKind, RobotVariant]> = [];
  const count = Math.min(SHIFT.max, SHIFT.base + n);
  for (let i = 0; i < count; i++) out.push([pool[i % pool.length], 'normal']);
  if (n % SHIFT.eliteEvery === 0) out[0] = [n >= 10 ? 'sentry' : 'welder', 'elite'];
  return out;
}
