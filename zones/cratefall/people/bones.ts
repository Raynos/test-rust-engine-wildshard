// Fewer bones for one body, for a skeleton that has more of them than a `.wslife` allows, or carries some that never do anything of their own.
// Knows nothing of this zone: whoever has moments of every bone can use it.
import type { Bone } from '@engine2/sdk/life';

export interface Folding {
  /** For each old bone the one that now moves what it moved, by its new number. */
  to: Uint8Array;
  /** The old numbers of those that stay, in order. */
  kept: number[];
  skeleton: Bone[];
  /** What was folded though it had a movement of its own, and how many metres a corner of it is off at most because of it. */
  lost: { bone: string; off: number }[];
}
/** What bones move: places at rest, and for each four bones and how much each of them pulls. */
export interface Skin { position: ArrayLike<number>; bones: ArrayLike<number>; weights: ArrayLike<number> }

/**
 * Folds bones into their parents until `most` are left. First go those that nothing hangs on and those that always go with their parent: nobody can
 * see that. If there are still too many, the one follows whose corners would then be least far from where they belong, and so on. `dear` says how
 * many times such a distance counts at a bone: 20 for a face, say, and its bones go last.
 *
 * `moments`: every bone at each moment, three rows of four, from the resting surface to where it is, as `Move` has them.
 */
export function foldBones(bones: readonly Bone[], skin: Skin, moments: readonly Float32Array[], most = 64, dear: (name: string, i: number) => number = () => 1): Folding {
  const n = bones.length, up = bones.map((b) => b.parent ?? -1), gone = new Uint8Array(n), into = Int32Array.from({ length: n }, (_, i) => i), lost: Folding['lost'] = [];
  // For each bone some corners that it pulls: those furthest apart are enough to say how far off it would be.
  const pulled: number[][] = bones.map(() => []), count = skin.position.length / 3;
  for (let v = 0; v < count; v++) for (let k = 0; k < 4; k++) if (skin.weights[v * 4 + k]! > 0.02) pulled[skin.bones[v * 4 + k]!]!.push(v);
  const probes = pulled.map((all) => {
    const ends = new Set<number>(); if (!all.length) return [];
    for (const way of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1], [1, -1, 1], [1, 1, -1]]) { const at = (v: number): number => way.reduce((s, w, k) => s + w * skin.position[v * 3 + k]!, 0); let lo = all[0]!, hi = lo; for (const v of all) { if (at(v) < at(lo)) lo = v; if (at(v) > at(hi)) hi = v; } ends.add(lo).add(hi); }
    return [...ends].map((v) => [0, 1, 2].map((k) => skin.position[v * 3 + k]!));
  });
  /** How far a bone's corners are from where they belong, if another one moves them. */
  const off = (bone: number, by: number): number => {
    let most = 0;
    for (const m of moments) for (const p of probes[bone]!) {
      let d = 0; for (let r = 0; r < 3; r++) { let e = 0; for (let c = 0; c < 4; c++) e += (m[bone * 12 + r * 4 + c]! - m[by * 12 + r * 4 + c]!) * (c < 3 ? p[c]! : 1); d += e * e; } most = Math.max(most, d);
    }
    return Math.sqrt(most);
  };
  const fold = (i: number): void => {
    const p = up[i]!; gone[i] = 1;
    for (let k = 0; k < n; k++) { if (into[k] === i) into[k] = p; if (up[k] === i) up[k] = p; }
    probes[p]!.push(...probes[i]!);
  };
  const SAME = 0.0004, left = (): number[] => bones.flatMap((_, i) => (gone[i] ? [] : [i])), leaf = (i: number): boolean => !up.some((p, k) => p === i && !gone[k]);
  for (let again = true; again;) { again = false; for (const i of left().reverse()) if (up[i]! >= 0 && !bones[i]!.name?.startsWith('head') && (leaf(i) && !probes[i]!.length || off(i, up[i]!) < SAME && moments.length > 0)) { fold(i); again = true; } }
  while (left().length > most) {
    const cost = left().filter((i) => up[i]! >= 0).map((i) => ({ i, off: off(i, up[i]!) })).sort((a, b) => a.off * dear(bones[a.i]!.name ?? '', a.i) - b.off * dear(bones[b.i]!.name ?? '', b.i))[0];
    if (!cost) throw new Error(`${left().length} bones have no parent, and ${most} are allowed`);
    lost.push({ bone: bones[cost.i]!.name ?? String(cost.i), off: cost.off }); fold(cost.i);
  }
  const kept = left(), number = new Map(kept.map((o, i) => [o, i]));
  return {
    to: Uint8Array.from(into, (o) => number.get(o)!), kept, lost,
    skeleton: kept.map((o): Bone => ({ joint: bones[o]!.joint, ...(up[o]! >= 0 ? { parent: number.get(up[o]!)! } : {}), ...(bones[o]!.name ? { name: bones[o]!.name } : {}) })),
  };
}
/** A moment of the old bones as one of those that stay. */
export const foldMoment = (m: Float32Array, f: Folding): Float32Array => { const out = new Float32Array(f.kept.length * 12); f.kept.forEach((o, i) => out.set(m.subarray(o * 12, o * 12 + 12), i * 12)); return out; };
/** A corner's four bones and pulls after it: those that became one are added. */
export function foldPulls(bones: ArrayLike<number>, weights: ArrayLike<number>, v: number, f: Folding): { bones: number[]; weights: number[] } {
  const sum = new Map<number, number>(); for (let k = 0; k < 4; k++) { const w = weights[v * 4 + k]!; if (w > 0) { const b = f.to[bones[v * 4 + k]!]!; sum.set(b, (sum.get(b) ?? 0) + w); } }
  const all = [...sum].sort((a, b) => b[1] - a[1]), out = { bones: [0, 0, 0, 0], weights: [0, 0, 0, 0] }; all.forEach(([b, w], k) => { out.bones[k] = b; out.weights[k] = w; }); return out;
}
