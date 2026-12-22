// Turns "whatever the room's loop does to this object" into a mover: a loop with a period and a few poses.
// tools/record-motion.ts runs the room's own loop and saves the result in motion.json; the zone only reads that.
import { Group, Quaternion, Vector3, type Object3D } from 'three';

/** One moving object. Keys are [time 0..1, x, y, z, qx, qy, qz, qw] in the object's own parent. */
export interface Loop { path: string; name: string; seconds: number; keys: number[][]; spin?: { axis: [number, number, number]; turns: number }; error: number }
export interface Motions { loops: Loop[]; /** Place, turn and size of what comes to rest somewhere else. */ settled: Record<string, number[]>; hidden: string[]; shown: string[]; winds: string[]; losses: string[] }

/** An address that stays the same from build to build: its place among its parent's children, all the way down. */
export function address(o: Object3D, root: Object3D): string {
  const steps: string[] = [];
  for (let a = o; a !== root; a = a.parent!) { if (!a.parent) return ''; steps.unshift(String(a.parent.children.indexOf(a))); }
  return steps.join('/');
}
export const at = (path: string, root: Object3D): Object3D | undefined => path.split('/').reduce<Object3D | undefined>((o, i) => o?.children[Number(i)], root);

/** Seven numbers a sample: place and turn. `rate` samples a second, the first at time `from`. */
export interface Track { poses: Float64Array; count: number; rate: number; from: number; radius: number }
const p = new Vector3(), r = new Vector3(), q = new Quaternion(), w = new Quaternion();
const gap = (a: Float64Array, i: number, b: Float64Array, j: number, radius: number): number => {
  const x = a[i] - b[j], y = a[i + 1] - b[j + 1], z = a[i + 2] - b[j + 2], d = Math.min(1, Math.abs(a[i + 3] * b[j + 3] + a[i + 4] * b[j + 4] + a[i + 5] * b[j + 5] + a[i + 6] * b[j + 6]));
  return Math.hypot(x, y, z) + 2 * Math.acos(d) * radius;
};

/** Whether it stands still once the room has settled. */
export function still(t: Track, after: number): boolean {
  const first = Math.max(0, Math.round((after - t.from) * t.rate)) * 7;
  for (let i = first; i < t.count * 7; i += 7) if (gap(t.poses, i, t.poses, first, t.radius) > 2e-3) return false;
  return true;
}

/** A steady turn about one axis: the axis in its own space and radians a second. */
function steadyTurn(t: Track, start: number): { axis: Vector3; speed: number } | null {
  const step = (i: number): Quaternion => q.fromArray(t.poses, i * 7 + 3).invert().multiply(w.fromArray(t.poses, i * 7 + 10)).normalize().clone();
  const one = step(start); if (one.w < 0) one.set(-one.x, -one.y, -one.z, -one.w);
  const axis = new Vector3(one.x, one.y, one.z), s = axis.length(); if (s < 1e-5) return null;
  axis.divideScalar(s);
  let total = 0, n = 0; const each = 2 * Math.atan2(s, one.w);
  for (let i = start; i < t.count - 1; i += 7) { const e = step(i); if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w); const a = 2 * Math.atan2(e.x * axis.x + e.y * axis.y + e.z * axis.z, e.w); if (Math.abs(a - each) > 2e-4 + each * .01) return null; total += a; n++; }
  return { axis, speed: (total / n) * t.rate };
}

/**
 * Finds the loop. A thing whose parts beat at different rates never repeats exactly, so the best period up to
 * `longest` is taken and the last part of the loop is eased into its start. `error` is the furthest the loop
 * is from the room over its first round, in metres at the thing's edge.
 */
export function findLoop(t: Track, settle: number, longest: number, fine: number): Omit<Loop, 'path' | 'name'> {
  const { poses, rate, radius } = t, start = Math.max(0, Math.round((settle - t.from) * rate)), turn = steadyTurn(t, start);
  let work = poses;
  if (turn) {   // take the turn out; what is left is only where it is
    work = poses.slice();
    for (let i = 0; i < t.count; i++) { q.setFromAxisAngle(turn.axis, -turn.speed * (t.from + i / rate)); w.fromArray(poses, i * 7 + 3).multiply(q).normalize().toArray(work, i * 7 + 3); }
  }
  const score = (n: number): number => { const span = Math.min(t.count - start - n, Math.round(60 * rate)); if (span < rate) return Infinity; let worst = 0; for (let k = 0; k < span; k += Math.max(1, span >> 7)) worst = Math.max(worst, gap(work, (start + k) * 7, work, (start + k + n) * 7, radius)); return worst; };
  let seconds: number, turns = 0, best = Infinity;
  const quiet = work !== poses && still({ ...t, poses: work }, settle);
  if (turn && quiet) { seconds = 2 * Math.PI / Math.abs(turn.speed); turns = Math.sign(turn.speed); }
  else {
    const limit = Math.min(longest * rate, t.count - start - rate), one = turn ? 2 * Math.PI / Math.abs(turn.speed) * rate : 0, tries: [number, number][] = [];
    if (turn) for (let k = 1; k * one < limit && k < 60; k++) tries.push([k * one, score(Math.round(k * one))]);
    else for (let n = Math.max(2, Math.round(rate * .5)); n < limit; n++) tries.push([n, score(n)]);
    // A tiny shift always looks like a repeat, so the search begins once the thing has first been far from where it was.
    const most = Math.max(...tries.map((x) => x[1]).filter(Number.isFinite)), away = turn ? 0 : Math.max(0, tries.findIndex((x) => x[1] > most * .5)), real = tries.slice(away);
    best = Math.min(...real.map((x) => x[1]));
    // The shortest loop that is about as good as the best one.
    const n = real.find((x) => x[1] <= Math.max(fine * 2, best * 1.15))![0];
    seconds = n / rate; if (turn) turns = Math.round(n / one) * Math.sign(turn.speed);
  }
  // One round, resampled to begin at time 0 of the room's clock.
  const n = Math.max(24, Math.min(6000, Math.round(seconds * rate))), round = new Float64Array((n + 1) * 7);
  const read = (time: number, out: Float64Array, o: number): void => {
    const f = Math.min(t.count - 1.0001, Math.max(0, (time - t.from) * rate)), i = Math.floor(f), k = f - i;
    p.fromArray(work, i * 7).lerp(r.fromArray(work, i * 7 + 7), k).toArray(out, o); q.fromArray(work, i * 7 + 3).slerp(w.fromArray(work, i * 7 + 10), k).normalize().toArray(out, o + 3);
  };
  const whole = Math.ceil(settle / seconds) * seconds, seam = Math.min(seconds * .12, 14), other = new Float64Array(7);
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * seconds, first = s >= settle ? s : s + (settle > 0 ? whole : 0); read(first, round, i * 7);
    const left = seconds - s;
    if (left < seam) {     // ease the end into the start
      read((settle > 0 ? whole : 0) - left >= 0 ? (settle > 0 ? whole : 0) - left : first, other, 0);
      const k = 1 - left / seam, e = k * k * (3 - 2 * k); p.fromArray(round, i * 7).lerp(r.fromArray(other, 0), e).toArray(round, i * 7); q.fromArray(round, i * 7 + 3).slerp(w.fromArray(other, 3), e).normalize().toArray(round, i * 7 + 3);
    }
  }
  round.copyWithin(n * 7, 0, 7);
  const kept = thin(round, n, radius, fine), keys = kept.map((i) => [i / n, ...round.subarray(i * 7, i * 7 + 7)].map((v, j) => (j ? +v.toFixed(5) : +v.toFixed(6))));
  keys[keys.length - 1] = [1, ...keys[0].slice(1)];
  const loop: Omit<Loop, 'path' | 'name'> = { seconds, keys, error: 0, ...(turns ? { spin: { axis: turn!.axis.toArray().map((v) => +v.toFixed(5)) as [number, number, number], turns } } : {}) };
  let error = 0; const pose = new Float64Array(7);
  for (let i = start; i < t.count && i / rate + t.from < Math.max(seconds, settle + 1); i++) { poseOf(loop, t.from + i / rate, pose); error = Math.max(error, gap(pose, 0, poses, i * 7, radius)); }
  loop.error = +error.toFixed(4);
  return loop;
}

/** Keeps only the poses that straight lines between their neighbours would miss by more than `fine`. */
function thin(a: Float64Array, n: number, radius: number, fine: number): number[] {
  const keep = new Set([0, n]), mid = new Float64Array(7), todo: [number, number][] = [];
  for (let i = 0; i < 4; i++) { const m = Math.round((i * n) / 4), e = Math.round(((i + 1) * n) / 4); keep.add(m); todo.push([m, e]); }
  while (todo.length) {
    const [i, j] = todo.pop()!; let worst = fine, where = -1;
    for (let k = i + 1; k < j; k++) { blend(a, i * 7, j * 7, (k - i) / (j - i), mid); const e = gap(mid, 0, a, k * 7, radius); if (e > worst) { worst = e; where = k; } }
    if (where > 0) { keep.add(where); todo.push([i, where], [where, j]); }
  }
  return [...keep].sort((x, y) => x - y);
}
/** Between two keys: a straight line, and the engine's plain mix of the two turns, made whole again. */
function blend(a: ArrayLike<number>, i: number, j: number, k: number, out: Float64Array): void {
  const same = a[i + 3] * a[j + 3] + a[i + 4] * a[j + 4] + a[i + 5] * a[j + 5] + a[i + 6] * a[j + 6] < 0 ? -1 : 1; let l = 0;
  for (let c = 0; c < 3; c++) out[c] = a[i + c] + (a[j + c] - a[i + c]) * k;
  for (let c = 3; c < 7; c++) { out[c] = a[i + c] + (a[j + c] * same - a[i + c]) * k; l += out[c] * out[c]; }
  l = Math.sqrt(l); for (let c = 3; c < 7; c++) out[c] /= l;
}
/** Where a loop has its object at a time, as the engine works it out. */
export function poseOf(loop: Pick<Loop, 'seconds' | 'keys' | 'spin'>, time: number, out: Float64Array): void {
  const f = (((time / loop.seconds) % 1) + 1) % 1, k = loop.keys; let i = 0; while (i < k.length - 2 && k[i + 1][0] <= f) i++;
  const both = [...k[i].slice(1), ...k[i + 1].slice(1)]; blend(both, 0, 7, Math.min(1, (f - k[i][0]) / (k[i + 1][0] - k[i][0] || 1)), out);
  if (loop.spin) { w.fromArray(out, 3).multiply(q.setFromAxisAngle(p.set(...loop.spin.axis), 2 * Math.PI * loop.spin.turns * f)).toArray(out, 3); }
}

/** Puts the room in the state it settles in and marks everything that loops. Call it before anything is added or removed. */
export function applyMotions(root: Object3D, m: Motions, mover: (name: string, o: Object3D, loop: Loop) => void): Map<Object3D, Object3D> {
  const wrapped = new Map<Object3D, Object3D>(), found = m.loops.map((l) => at(l.path, root)), rest = Object.entries(m.settled).map(([k, v]) => [at(k, root), v] as const), hide = m.hidden.map((k) => at(k, root)), show = m.shown.map((k) => at(k, root));
  for (const [o, v] of rest) { if (!o) throw new Error('motion.json is older than the room: run tools/record-motion.ts'); o.position.fromArray(v); o.quaternion.fromArray(v, 3); o.scale.fromArray(v, 7); }
  for (const o of hide) o!.visible = false;
  for (const o of show) o!.visible = true;
  const names = new Map<string, number>(), pose = new Float64Array(7);
  m.loops.forEach((l, i) => {
    let o = found[i]; if (!o) throw new Error(`motion.json is older than the room (${l.name}): run tools/record-motion.ts`);
    if ((o as any).isMesh) {      // a mover has to be a group here, because the mesh itself is swapped later
      const g = new Group(); g.name = o.name; g.visible = true; g.scale.copy(o.scale); o.parent!.add(g); g.add(o); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); wrapped.set(o, g); o = g;
    }
    poseOf(l, 0, pose); o.position.fromArray(pose); o.quaternion.fromArray(pose, 3);
    const n = (names.get(l.name) ?? 0) + 1; names.set(l.name, n); mover(n > 1 ? `${l.name} ${n}` : l.name, o, l);
  });
  return wrapped;
}
