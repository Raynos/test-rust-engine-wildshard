// Lets the town's own code run for a while, writes down who is where and does what, and cuts out one round.
import type { Ground, Leg, Step } from '@engine2/sdk/life';

export const RATE = 30;
/** What somebody's body is told at a moment. */
export interface Pose { action: string; task: string; gesture: string; speed: number; aimYaw: number; aimPitch: number; progress: number; taskTime: number; actionT: number }
export interface Frame { x: number; y: number; z: number; yaw: number; pose: Pose }
/** One thing after another: a spot and what is done there, or a way. */
export interface Bit { goes: boolean; key: string; frames: Frame[] }

const goes = (f: Frame): boolean => f.pose.speed > 0.05;
const keyOf = (f: Frame): string => (goes(f) ? 'goes' : `${f.pose.action} ${f.pose.task} ${f.pose.gesture}`);
export function bitsOf(frames: readonly Frame[]): Bit[] {
  const out: Bit[] = [];
  for (const f of frames) { const key = keyOf(f), last = out.at(-1); if (last?.key === key) last.frames.push(f); else out.push({ goes: goes(f), key, frames: [f] }); }
  // Between coming and working there are a few moments of neither.
  const long = out.filter((b, i) => b.frames.length > RATE * 0.5 || i === 0);
  return long.reduce<Bit[]>((all, b) => { const last = all.at(-1); if (last?.key === b.key) last.frames.push(...b.frames); else all.push(b); return all; }, []);
}
/** One round of somebody who goes with others: from frame `a` on, so many frames. Nothing is dropped, so that all of them take just as long. `late`: how many frames later than `a` their own round begins. */
export function together(frames: readonly Frame[], a: number, many: number): { bits: Bit[]; late: number } {
  const at = (i: number): Frame => frames[a + (((i % many) + many) % many)]!, cut = (from: number): Bit[] => { const out: Bit[] = []; for (let i = 0; i < many; i++) { const f = at(from + i), g = goes(f), last = out.at(-1); if (last && last.goes === g) last.frames.push(f); else out.push({ goes: g, key: '', frames: [f] }); } return out; };
  const all = cut(0), short = (b: Bit): boolean => b.frames.length <= RATE * 0.5;
  const bits = all.reduce<Bit[]>((out, b) => { const last = out.at(-1); if (last && (short(b) || last.goes === b.goes)) last.frames.push(...b.frames); else out.push({ ...b, frames: [...b.frames] }); return out; }, []);
  let late = 0; if (bits[0]!.goes) { const first = bits.shift()!, end = bits.at(-1)!; late = first.frames.length; if (end.goes) end.frames.push(...first.frames); else bits.push(first); } else if (!bits.at(-1)!.goes && bits.length > 1) { const end = bits.pop()!; late = -end.frames.length; bits[0]!.frames.unshift(...end.frames); }
  for (const b of bits) b.key = keyOf(b.frames[b.frames.length >> 1]!); return { bits, late };
}
/** The first stretch after `from` that is done once more just the same. Nothing, if nobody moves. */
export function round(bits: readonly Bit[], from: number): Bit[] | undefined {
  const last = (b: Bit): Frame => b.frames.at(-1)!, alike = (a: Bit, b: Bit): boolean => a.key === b.key && Math.hypot(last(a).x - last(b).x, last(a).z - last(b).z) < 1;
  let gone = 0, first = 0; while (first < bits.length && gone < from) gone += bits[first++]!.frames.length / RATE;
  // It begins with a spot, so that all of a way stays together.
  while (first < bits.length && bits[first]!.goes) first++;
  for (let n = 1; first + 2 * n < bits.length; n++) { let same = true; for (let k = 0; k < n && same; k++) same = alike(bits[first + k]!, bits[first + n + k]!); if (same) return bits.slice(first, first + n); }
  return undefined;
}

/** That game faces -z and the engine +z. */
export const turned = (yaw: number): number => yaw + Math.PI;
/** How high the ground of the zone is where that game has somebody at `y`. Its roads are graded a little otherwise. What lies on the ground is walked through there too, so only what is lower than a step counts first. */
export function floorAt(ground: Ground, x: number, y: number, z: number): number | undefined { return ground.under(x, z, y + 0.25, 0.75) ?? ground.under(x, z, y + 1, 2.4) ?? ground.under(x, z, y + 5, 14); }

/** A way with no more steps than it needs: nowhere further off than some centimetres, and never a tenth of a second. */
export function wayOf(ground: Ground, frames: readonly Frame[], end: { x: number; z: number }, longest = 5): Step[] | undefined {
  const all = [...frames, { ...frames.at(-1)!, x: end.x, z: end.z }].map((f, i) => ({ ...f, t: i / RATE })).filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map((f) => ({ ...f, y: floorAt(ground, f.x, f.y, f.z) }));
  return all.some((f) => f.y === undefined) ? undefined : thinned(all as (Frame & { t: number })[], longest);
}
/** Of points with their times, those that a way needs so that none of the others is further from it than `aside`, and `up` in height. */
export function thinned(all: readonly { x: number; y: number; z: number; yaw: number; t: number }[], longest = 5, aside = 0.07, up = 0.035): Step[] {
  const out: number[] = [0];
  const fits = (a: number, b: number): boolean => {
    const [A, B] = [all[a]!, all[b]!]; if (Math.hypot(A.x - B.x, A.z - B.z) > longest) return false;
    for (let i = a + 1; i < b; i++) { const t = (i - a) / (b - a), p = all[i]!; if (Math.hypot(A.x + (B.x - A.x) * t - p.x, A.z + (B.z - A.z) * t - p.z) > aside || Math.abs(A.y + (B.y - A.y) * t - p.y) > up) return false; }
    return true;
  };
  while (out.at(-1)! < all.length - 1) { const a = out.at(-1)!; let b = a + 1; while (b + 1 < all.length && fits(a, b + 1)) b++; out.push(b); }
  return out.map((i, k) => { const p = all[i]!, n = all[out[k + 1] ?? i]!, far = Math.hypot(n.x - p.x, n.z - p.z), yaw = far > 0.02 ? Math.atan2(n.x - p.x, n.z - p.z) : turned(p.yaw); return { x: p.x, y: p.y, z: p.z, yaw, seconds: Math.max(0.02, n.t - p.t) }; });
}
export const secondsOf = (plan: readonly Leg[]): number => plan.reduce((n, l) => n + ('way' in l ? l.way.slice(0, -1).reduce((k, s) => k + s.seconds, 0) : l.seconds), 0);
/** Who of those that go together needs longer or shorter for a round than the first of them. They would drift apart. */
export function strayed(string: readonly { id: string; plan: readonly Leg[] }[]): string[] {
  const long = string.length ? secondsOf(string[0]!.plan) : 0; return string.flatMap((a) => { const off = secondsOf(a.plan) - long; return Math.abs(off) > 0.02 ? [`${a.id} needs ${off.toFixed(2)} s more than ${string[0]!.id} for a round`] : []; });
}
