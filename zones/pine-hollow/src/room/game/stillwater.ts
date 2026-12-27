// An interlude can only observe a committed quest step. Neither watching it nor skipping it
// advances a quest, spawns an enemy or changes a reward.
import type { QuestLog } from '../../cuts/types.ts';
import { QUESTS } from './data/quests.ts';
import type { SfxId } from '../../cuts/types.ts';

export const SHORE_TORCH = { x: -102.65, z: 137.24 };
export type Visit = 'tracks' | 'home';
interface Cue { at:number; id:SfxId; volume:number; pitch:number }
const pad=(at:number,volume:number,pitch=1.16):Cue=>({at,id:'footstep_ground',volume,pitch});
const walkIn=[pad(0.28,0.105),pad(0.76,0.139,1.22),pad(1.27,0.168),pad(1.81,0.17,1.19)];
export const shoreCues: Record<Visit,Cue[]>={
  tracks:[...walkIn,{at:2.23,id:'wolf_growl',volume:0.6,pitch:0.966},
    pad(3.59,0.19),pad(4.02,0.2,1.22),pad(4.38,0.23),pad(4.67,0.18,1.3),pad(4.94,0.13),pad(5.19,0.09,1.23)],
  home:[...walkIn,pad(2.73,0.21,1.36),{at:3.19,id:'land_soft',volume:0.29,pitch:1.27},
    pad(3.38,0.22),pad(3.67,0.17,1.32),pad(3.84,0.132),pad(4.21,0.089),pad(4.4,0.065,1.26),pad(4.76,0.047)],
};
const home = QUESTS.mq9_king.steps.findIndex(s => s.id === 'home');
const pond = QUESTS.mq1_tracks.steps.findIndex(s => s.id === 'pond');
const sample = QUESTS.mq1_tracks.steps.findIndex(s => s.id === 'root');
export function trackingRoot(q:Pick<QuestLog,'stepIndex'|'objectiveOpen'>) {
  return q.stepIndex('mq1_tracks') === sample && q.objectiveOpen('mq1_tracks',0);
}
export function restored(q: Pick<QuestLog,'stepIndex'|'isDone'>): boolean {
  return q.isDone('mq9_king') || q.stepIndex('mq9_king') === home;
}
export function visitAt(q: Pick<QuestLog,'stepIndex'|'isDone'>, x: number, z: number): Visit | null {
  if (q.stepIndex('mq9_king') === home && Math.hypot(x + 56, z - 120) < 39) return 'home';
  if (q.stepIndex('mq1_tracks') === pond && Math.hypot(x + 112, z - 141.3) < 32) return 'tracks';
  return null;
}
export const shorePacks = new Set(['c_sw_reeds', 'c_sw_pond_n', 'c_sw_dock']);

// Distance along the buried feeder, measured from the prints toward the
// root. The scales rise just ahead of the sap. Leave a pause between waves.
export function traceAt(time:number, distance:number) {
  const d=(time % 5.6)*5.4-distance-1.6;
  const lift=Math.max(0,1-Math.abs(d+0.52)/1.46);
  const flash=Math.max(0,1-Math.abs(d)/(d<0 ? 0.51 : 2.12));
  return {lift:lift*lift,flash:flash*flash};
}

const sat = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => { const x = sat(t); return x * x * (3 - 2 * x); };
// Integrated speed over a smooth brake. One clock drives the stride and the tracking shot.
function walk(t: number) {
  const k = sat((t - 1.35) / 0.95);
  return 1.14 * (Math.min(t, 1.35) + 0.95 * (k - k*k*k + 0.5*k*k*k*k));
}
export const RUN_TIME = 5.8;
export function wolfMark(t: number, visit: Visit) {
  const wild = visit === 'home';
  const recoil = wild ? ease((t - 2.5) / 0.38) : 0;
  const turn = wild ? ease((t - 2.65) / 0.69) : 0;
  const jump = wild ? sat((t-2.72)/0.48) : 0;
  const air = 4*jump*(1-jump);
  const start = Math.max(0, t - (wild ? 3.03 : 3.4));
  const stride = (wild ? 4.4 : 1.46) * (start - 0.25 * (1 - Math.exp(-4 * start)));
  const run = (wild ? 1 : 0.42) * (1 - Math.exp(-4 * start));
  // Two steps out of the pool of light, then accelerate clear of frame.
  const out = wild ? 0 : Math.max(0,t-4.04);
  const bound = 2.12*(out - 0.24*(1-Math.exp(-out/0.24)));
  const travel = walk(t) - 2.44 - 0.21 * recoil - 0.62*ease(jump) + (wild ? -stride : stride+bound);
  return {
    x: -103 - travel, z: 136.43 + 0.53 * travel - 0.34 * turn - 0.24*air + (wild ? 0 : 0.33*ease((t-3.4)/1.12)),
    yaw: -1.083 + Math.PI * turn,
    glance: wild ? 0 : 0.36*ease((t-2.45)/0.61)*(1-ease((t-3.56)/0.65)),
    gait: (walk(t) / 1.08 + stride / (wild ? 2.44 : 1.34)+bound/3) * Math.PI * 2,
    pace: 0.34 * (1 - ease((t - 1.35) / 0.95)) + run+0.48*ease(out/0.6),
    look: ease((t - 1.62) / 0.85) * (1 - ease((t - 2.66) / 0.77)),
    recoil: recoil * (1 - turn), air, turn,
  };
}
