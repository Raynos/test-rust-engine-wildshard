// Fewer triangles for somebody further off. Near by a body keeps its corners as the game has them. Its paint lies in many small pieces in
// one picture, and a triangle that reaches from one piece into another shows everything between them. So further off each corner takes the
// paint around it as its own colour, corners in one place become one, and the surface can be thinned as a whole, without holes.
// @ts-expect-error three.js ships this one without types.
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** A corner's kind, as look.wgsl reads it. */
export const PICTURED = 1, FACE = 2, HAIR = 4, CARRIED = 8, HEAD = 16;
/** One body at rest with what it carries, and the triangles near by and far off as the game has them. */
export interface Soup { position: number[]; normal: number[]; uv: number[]; bones: number[]; weights: number[]; colour: number[]; stuff: number[]; kind: number[]; /** Whether it is bare skin, and which part of the body it belongs to. */ skin: boolean[]; limb: number[]; near: number[]; far: number[] }
export interface Paint { data: Uint8Array; width: number; height: number }

type Flags = 'LockBorder' | 'Prune' | 'Permissive' | 'RegularizeLight';
const simpler = (list: Uint32Array, at: Float32Array, more: Float32Array, weights: number[], held: Uint8Array | null, most: number, error: number, flags: Flags[]): Uint32Array => MeshoptSimplifier.simplifyWithAttributes(list, at, 3, more, weights.length, weights, held, most * 3, error, flags)[0];

/** `most` triangles of a list. Those corners in `held` stay. `joined` = its corners may be joined across a change of colour. */
export function fewer(s: Soup, from: number[], most: number, held: Uint8Array | null, joined: boolean): number[] {
  if (from.length <= most * 3) return from;
  const n = s.kind.length, wide = joined ? 6 : 10, more = new Float32Array(n * wide), at = Float32Array.from(s.position), weights = joined ? [0.02, 0.02, 0.02, 0.12, 0.12, 0.12] : [0.05, 0.05, 0.05, 0.3, 0.3, 0.3, 1, 1, 1, 1];
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { more[i * wide + k] = s.normal[i * 3 + k]!; more[i * wide + 3 + k] = s.colour[i * 4 + k]!; } if (!joined) { more[i * wide + 6] = s.uv[i * 2]!; more[i * wide + 7] = s.uv[i * 2 + 1]!; more[i * wide + 8] = s.kind[i]! & (HAIR | CARRIED) ? 1 : 0; more[i * wide + 9] = s.kind[i]! & FACE ? 1 : 0; } }
  const flags: Flags[] = joined ? ['Permissive'] : []; let out = simpler(Uint32Array.from(from), at, more, weights, held, most, 1, flags); if (out.length > most * 3 && !joined) out = simpler(Uint32Array.from(from), at, more, weights, held, most, 1, ['Permissive']);
  // Then small parts may go whole, the smallest first. Asked for too much at once, it would drop all of somebody.
  for (const error of [0.005, 0.01, 0.015, 0.02, 0.03, 0.045, 0.065, 0.09, 0.12]) { if (out.length <= most * 3) break; const next = simpler(out, at, more, weights, held, most, error, [...flags, 'Prune']); if (next.length < most * 1.5) break; out = next; }
  return [...out];
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, line = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Metres that what lies under something else is pressed in. */
const PRESSED = 0.014;
/** The triangles of a list on corners of their own, which are added to the body: the paint is in their colours. `brim` = how deep a hat's shade is. */
export function painted(s: Soup, list: number[], paint: Paint, brim: number, under: Set<string>): number[] {
  const { data, width, height } = paint, sample = (u: number, v: number): number[] => { const o = (Math.min(height - 1, Math.max(0, Math.floor(v * height))) * width + Math.min(width - 1, Math.max(0, Math.floor(u * width)))) * 4; return [line(data[o]! / 255), line(data[o + 1]! / 255), line(data[o + 2]! / 255), data[o + 3]! / 255]; };
  interface One { from: number; n: number[]; c: number[]; stuff: number[]; w: number; skin: boolean; hair: boolean }
  const all = new Map<string, One>(), corners: One[] = [], tris: One[][] = [], P = s.position;
  for (let i = 0; i < list.length; i += 3) {
    const t = list.slice(i, i + 3), kind = s.kind[t[0]!]!, a = t[0]! * 3, b = t[1]! * 3, c = t[2]! * 3, e = [0, 1, 2].map((k) => P[b + k]! - P[a + k]!), f = [0, 1, 2].map((k) => P[c + k]! - P[a + k]!), area = Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!) + 1e-9;
    const at = (w: number[]): number[] => sample(w.reduce((m, x, k) => m + x * s.uv[t[k]! * 2]!, 0), w.reduce((m, x, k) => m + x * s.uv[t[k]! * 2 + 1]!, 0));
    // A card of thin fibres shows less than half of itself.
    if (kind & HAIR && [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]].map((w) => at(w.map((x) => x / (w[0]! + w[1]! + w[2]!)))[3]!).reduce((m, x) => m + x, 0) < 1.2) continue;
    const three = t.map((v, k) => {
      const dye = [0, 1, 2].map((j) => s.colour[v * 4 + j]! ** 2 * 1.25), key = `${[0, 1, 2].map((j) => Math.round(P[v * 3 + j]! * 5000)).join()} ${s.colour.slice(v * 4, v * 4 + 3).map((x) => Math.round(x * 40)).join()} ${kind & (CARRIED | HAIR)}`;
      let one = all.get(key); if (!one) { one = { from: v, n: [0, 0, 0], c: [0, 0, 0], stuff: [0, 0, 0, 0], w: 0, skin: !!(kind & HEAD) && !(kind & FACE) && s.skin[v]!, hair: !!(kind & HAIR) }; all.set(key, one); corners.push(one); }
      const spots = [[0.7, 0.15, 0.15], [0.5, 0.25, 0.25], [0.5, 0.45, 0.05], [0.5, 0.05, 0.45]];
      for (const w of spots) {
        const x = at([0, 1, 2].map((j) => w[(j - k + 3) % 3]!)), cover = kind & HAIR ? 1 : kind & CARRIED ? 1 : smooth(0.02, 0.9, x[3]!), y = (s.colour[v * 4 + 3]! - 0.5) * 0.4, dark = kind & FACE ? brim * smooth(-0.12, 0.01, y) : 0;
        for (let j = 0; j < 3; j++) one.c[j]! += area * x[j]! * (1 + (dye[j]! - 1) * cover) * (1 + ([0.27, 0.22, 0.24][j]! - 1) * dark);
        one.stuff[0]! += area * (kind & CARRIED ? s.stuff[v * 3]! : Math.max(kind & HEAD ? 0 : s.stuff[v * 3]!, 1 - cover)); one.stuff[1]! += area * (0.42 + (s.stuff[v * 3 + 1]! - 0.42) * cover); one.stuff[2]! += area * (kind & HEAD ? 0 : s.colour[v * 4 + 3]!); one.w += area;
      }
      for (let j = 0; j < 3; j++) one.n[j]! += area * s.normal[v * 3 + j]!; return one;
    });
    tris.push(three);
  }
  // Under hair the scalp takes the hair's colour: thinned, the two come through each other.
  const hair = corners.filter((o) => o.hair); for (const o of corners) if (o.skin) { let best = 0.028, near: One | null = null; for (const h of hair) { const d = Math.hypot(P[h.from * 3]! - P[o.from * 3]!, P[h.from * 3 + 1]! - P[o.from * 3 + 1]!, P[h.from * 3 + 2]! - P[o.from * 3 + 2]!); if (d < best) { best = d; near = h; } } if (near) { o.c = near.c.map((x) => x / near!.w * o.w); o.stuff = near.stuff.map((x) => x / near!.w * o.w); } }
  const number = new Map<One, number>(); for (const o of corners) {
    number.set(o, s.kind.length); const l = Math.hypot(...o.n) || 1, v = o.from, deep = under.has(place(s, v)) ? PRESSED : 0; s.position.push(...[0, 1, 2].map((k) => P[v * 3 + k]! - o.n[k]! / l * deep)); s.normal.push(...(l > o.w * 0.4 ? o.n.map((x) => x / l) : s.normal.slice(v * 3, v * 3 + 3))); s.uv.push(0, 0); s.bones.push(...s.bones.slice(v * 4, v * 4 + 4)); s.weights.push(...s.weights.slice(v * 4, v * 4 + 4));
    s.colour.push(...o.c.map((x) => Math.sqrt(clamp(x / o.w / 1.25))), clamp(o.stuff[2]! / o.w)); s.stuff.push(clamp(o.stuff[0]! / o.w), clamp(o.stuff[1]! / o.w), 0); s.kind.push(0); s.skin.push(s.skin[v]!); s.limb.push(s.limb[v]!);
  }
  return tris.flatMap((t) => t.map((o) => number.get(o)!)).filter((_, i, l) => { const t = l.slice(i - (i % 3), i - (i % 3) + 3); return t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]; });
}

/** Where a corner is, in steps of a fifth of a millimetre. */
const place = (s: Soup, v: number): string => `${Math.round(s.position[v * 3]! * 5000)},${Math.round(s.position[v * 3 + 1]! * 5000)},${Math.round(s.position[v * 3 + 2]! * 5000)}`;
/** What somebody sees who goes round the body, over it and under it. A piece that is hidden altogether goes; of the others the places that
 *  are under something else are told, since they are pressed in a little: thinned, a shirt would come through its vest. */
function seen(s: Soup, list: number[]): { list: number[]; under: Set<string> } {
  const STEP = 0.005, WAYS = 48, shown = new Uint8Array(list.length / 3), P = s.position;
  for (let w = 0; w < WAYS; w++) {
    const y = 1 - 2 * (w + 0.5) / WAYS, r = Math.sqrt(1 - y * y), a = w * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r], l = Math.hypot(d[0]!, d[2]!), e = [d[2]! / l, 0, -d[0]! / l], f = [d[1]! * e[2]!, d[2]! * e[0]! - d[0]! * e[2]!, -d[1]! * e[0]!], N = 520, deep = new Float32Array(N * N).fill(-1e9), of = new Int32Array(N * N).fill(-1);
    const at = (v: number): [number, number, number] => { const p = [P[v * 3]!, P[v * 3 + 1]! - 0.9, P[v * 3 + 2]!], dot = (q: number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!; return [dot(e) / STEP + N / 2, dot(f) / STEP + N / 2, dot(d)]; };
    for (let i = 0; i < list.length; i += 3) {
      const [p, q, t] = [at(list[i]!), at(list[i + 1]!), at(list[i + 2]!)], area = (q[0] - p[0]) * (t[1] - p[1]) - (t[0] - p[0]) * (q[1] - p[1]); if (Math.abs(area) < 1e-9) continue;
      // One that is smaller than a step counts at its middle.
      const mx = (p[0] + q[0] + t[0]) / 3, my = (p[1] + q[1] + t[1]) / 3, o = Math.floor(my) * N + Math.floor(mx), z = (p[2] + q[2] + t[2]) / 3; if (o >= 0 && o < N * N && z > deep[o]!) { deep[o] = z; of[o] = i / 3; }
      for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], t[1]) - 0.5)); y + 0.5 <= Math.max(p[1], q[1], t[1]) && y < N; y++) for (let x = Math.max(0, Math.ceil(Math.min(p[0], q[0], t[0]) - 0.5)); x + 0.5 <= Math.max(p[0], q[0], t[0]) && x < N; x++) {
        const X = x + 0.5, Y = y + 0.5, u = ((q[0] - X) * (t[1] - Y) - (t[0] - X) * (q[1] - Y)) / area, v = ((t[0] - X) * (p[1] - Y) - (p[0] - X) * (t[1] - Y)) / area, k = 1 - u - v; if (u < 0 || v < 0 || k < 0) continue;
        const h = u * p[2] + v * q[2] + k * t[2], j = y * N + x; if (h > deep[j]!) { deep[j] = h; of[j] = i / 3; }
      }
    }
    for (const j of of) if (j >= 0) shown[j] = 1;
  }
  const at = list.map((v) => place(s, v)), up = new Map<string, string>(), top = (k: string): string => { let t = k; while (up.has(t)) t = up.get(t)!; while (k !== t) { const n = up.get(k)!; up.set(k, t); k = n; } return t; };
  for (let i = 0; i < at.length; i += 3) for (const k of [1, 2]) { const a = top(at[i]!), b = top(at[i + k]!); if (a !== b) up.set(a, b); }
  const some = new Set<string>(), bright = new Set<string>(); at.forEach((k, i) => { if (shown[Math.floor(i / 3)]) { some.add(top(k)); bright.add(k); } });
  return { list: list.filter((_, i) => some.has(top(at[i]!))), under: new Set(at.filter((k) => !bright.has(k))) };
}

/** For the far end: rings around each part of the body and corners on each ring. The trunk, the head, the arms, the legs; what is carried is thinned. */
const RINGS: readonly (readonly [number, number])[] = [[5, 7], [6, 6], [5, 4], [5, 4], [5, 5], [5, 5]], HELD = 9, HELD_MOST = 24;
type Spot = { p: number[]; n: number[]; c: number[]; stuff: number[]; from: number };
/** A plain hose around each part, as wide as the part is there. It has no holes and loses no part, however few triangles there are. */
function hoses(s: Soup, list: number[]): number[] {
  const out: number[] = [], P = s.position, of = (l: number): number[] => list.filter((_, i) => { const t = Math.floor(i / 3) * 3; return [0, 1, 2].some((k) => s.limb[list[t + k]!] === l); });
  const held = of(HELD); RINGS.forEach(([many, sides], l) => {
    // Whoever carries something has a ring less around the head and the arms.
    const rings = many - (held.length && l > 0 && l < 4 ? 1 : 0), part = of(l); if (!part.length) return;
    // Up the body for all but the arms, which go from the shoulder to the hand.
    const mean = (vs: number[]): number[] => [0, 1, 2].map((k) => vs.reduce((m, v) => m + P[v * 3 + k]!, 0) / vs.length), mine = [...new Set(part)]; let up = [0, 1, 0];
    if (l === 2 || l === 3) { const m = mean(mine); let d = [l === 2 ? 1 : -1, -1, 0]; for (let r = 0; r < 20; r++) { const n = [0, 0, 0]; for (const v of mine) { const q = [0, 1, 2].map((k) => P[v * 3 + k]! - m[k]!), w = q[0]! * d[0]! + q[1]! * d[1]! + q[2]! * d[2]!; for (let k = 0; k < 3; k++) n[k]! += w * q[k]!; } const z = Math.hypot(...n) || 1; d = n.map((x) => x / z); } up = d[1]! < 0 ? d.map((x) => -x) : d; }
    const front = Math.abs(up[2]!) < 0.9 ? [0, 0, 1] : [1, 0, 0], dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, f0 = front.map((x, k) => x - up[k]! * dot(front, up)), fl = Math.hypot(...f0), fwd = f0.map((x) => x / fl), side = [up[1]! * fwd[2]! - up[2]! * fwd[1]!, up[2]! * fwd[0]! - up[0]! * fwd[2]!, up[0]! * fwd[1]! - up[1]! * fwd[0]!];
    const flat = new Map(mine.map((v) => { const q = P.slice(v * 3, v * 3 + 3); return [v, [dot(q, side), dot(q, up), dot(q, fwd)]]; })), hs = [...flat.values()].map((q) => q[1]!), lo = Math.min(...hs), hi = Math.max(...hs), slices = 40;
    const cuts: Spot[][] = []; for (let h = 0; h < slices; h++) {
      const y = lo + (hi - lo) * (h + 0.5) / slices, segs: { a: number[]; b: number[]; va: number[]; vb: number[]; wa: number; wb: number }[] = [];
      for (let i = 0; i < part.length; i += 3) {
        const ends: { x: number[]; v: number[]; w: number }[] = []; for (let k = 0; k < 3; k++) { const v0 = part[i + k]!, v1 = part[i + (k + 1) % 3]!, q0 = flat.get(v0)!, q1 = flat.get(v1)!; if ((q0[1]! < y) === (q1[1]! < y)) continue; const w = (y - q0[1]!) / (q1[1]! - q0[1]!); ends.push({ x: [q0[0]! + (q1[0]! - q0[0]!) * w, q0[2]! + (q1[2]! - q0[2]!) * w], v: [v0, v1], w }); }
        if (ends.length === 2) segs.push({ a: ends[0]!.x, b: ends[1]!.x, va: ends[0]!.v, vb: ends[1]!.v, wa: ends[0]!.w, wb: ends[1]!.w });
      }
      if (!segs.length) continue; const xs = segs.flatMap((g) => [g.a[0]!, g.b[0]!]), zs = segs.flatMap((g) => [g.a[1]!, g.b[1]!]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      cuts.push(Array.from({ length: sides }, (_, k): Spot => {
        const a = 2 * Math.PI * k / sides, dx = Math.sin(a), dz = Math.cos(a); let best = -1, at = segs[0]!, u = 0;
        for (const g of segs) { const ax = g.a[0]! - cx, az = g.a[1]! - cz, bx = g.b[0]! - cx, bz = g.b[1]! - cz, ca = ax * dz - az * dx, cb = bx * dz - bz * dx; if ((ca < 0) === (cb < 0)) continue; const w = ca / (ca - cb), r = (ax + (bx - ax) * w) * dx + (az + (bz - az) * w) * dz; if (r > best) { best = r; at = g; u = w; } }
        if (best < 0) best = 0; const mix = (from: number[], n: number, j: number): number => { const end = (v: number[], w: number): number => from[v[0]! * n + j]! * (1 - w) + from[v[1]! * n + j]! * w; return end(at.va, at.wa) * (1 - u) + end(at.vb, at.wb) * u; }, x = cx + dx * best, z = cz + dz * best;
        return { p: [0, 1, 2].map((j) => side[j]! * x + up[j]! * y + fwd[j]! * z), n: [0, 1, 2].map((j) => side[j]! * dx + fwd[j]! * dz), c: [0, 1, 2, 3].map((j) => mix(s.colour, 4, j)), stuff: [0, 1, 2].map((j) => mix(s.stuff, 3, j)), from: u < 0.5 ? at.va[at.wa < 0.5 ? 0 : 1]! : at.vb[at.wb < 0.5 ? 0 : 1]! };
      }));
    }
    // The rings that keep the outline and the colours best; the first and the last always.
    const off = (a: number, b: number): number => { let e = 0; for (let i = a + 1; i < b; i++) { const u = (i - a) / (b - a); for (let k = 0; k < sides; k++) { const [p, q, r] = [cuts[a]![k]!, cuts[i]![k]!, cuts[b]![k]!]; for (let j = 0; j < 3; j++) e += (p.p[j]! + (r.p[j]! - p.p[j]!) * u - q.p[j]!) ** 2 + 0.006 * (p.c[j]! + (r.c[j]! - p.c[j]!) * u - q.c[j]!) ** 2; } } return e; };
    const n = cuts.length, dear = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => (b > a ? off(a, b) : 0))), cost = Array.from({ length: rings }, () => new Array<number>(n).fill(Infinity)), before = cost.map((r) => r.map(() => 0)); cost[0]![0] = 0;
    for (let r = 1; r < rings; r++) for (let b = r; b < n; b++) for (let a = r - 1; a < b; a++) { const c = cost[r - 1]![a]! + dear[a]![b]!; if (c < cost[r]![b]!) { cost[r]![b] = c; before[r]![b] = a; } }
    const kept = [n - 1]; for (let r = rings - 1; r > 0; r--) kept.unshift(before[r]![kept[0]!]!);
    const first = s.kind.length; for (const [i, h] of kept.entries()) for (const o of cuts[h]!) {
      // The ends reach as far as the part does.
      const end = i === 0 ? (lo - hi) / slices / 2 : i === rings - 1 ? (hi - lo) / slices / 2 : 0; s.position.push(...o.p.map((x, j) => x + up[j]! * end)); s.normal.push(...o.n); s.uv.push(0, 0); s.bones.push(...s.bones.slice(o.from * 4, o.from * 4 + 4)); s.weights.push(...s.weights.slice(o.from * 4, o.from * 4 + 4)); s.colour.push(...o.c); s.stuff.push(...o.stuff); s.kind.push(0); s.skin.push(false); s.limb.push(l);
    }
    for (let r = 0; r + 1 < rings; r++) for (let k = 0; k < sides; k++) { const a = first + r * sides + k, b = first + r * sides + (k + 1) % sides; out.push(a, b, b + sides, a, b + sides, a + sides); }
    for (let k = 1; k + 1 < sides; k++) { out.push(first, first + k + 1, first + k); const t = first + (rings - 1) * sides; out.push(t, t + k, t + k + 1); }
  });
  return [...out, ...fewer(s, held, HELD_MOST, null, true)];
}

/** The levels of somebody: `most` triangles each. */
export function levelsOf(s: Soup, paint: Paint, brim: number, most: readonly number[], heads: number): number[][] {
  const split = (list: number[], first: (t: number[]) => boolean): [number[], number[]] => { const a: number[] = [], b: number[] = []; for (let i = 0; i < list.length; i += 3) { const t = list.slice(i, i + 3); (first(t) ? a : b).push(...t); } return [a, b]; };
  const both = (a: number[], b: number[]): Uint8Array => { const held = new Uint8Array(s.kind.length), at = new Set(a.map((v) => place(s, v))), too = new Set<string>(); for (const v of b) if (at.has(place(s, v))) { held[v] = 1; too.add(place(s, v)); } for (const v of a) if (too.has(place(s, v))) held[v] = 1; return held; };
  // Head and body each have their share near by, so the seam between them stays as it is: else there would be a hole.
  const [head, body] = split(s.near, (t) => t.every((v) => s.kind[v]! & (HEAD | HAIR))), h0 = both(head, body), top = fewer(s, head, Math.round(most[0]! * heads), h0, false), out = [[...top, ...fewer(s, body, most[0]! - top.length / 3, h0, false)]];
  // The game's own body for further off has one face for everybody. This one keeps their own: the skin and the eyes of the head are those of
  // the near body, down to where the neck begins, and there the two lie over each other a little.
  const eye = (v: number): boolean => !!(s.kind[v]! & HEAD) && !(s.kind[v]! & (FACE | HAIR)) && s.stuff[v * 3 + 1]! < 0.16, bare = (t: number[]): boolean => t.every((v) => s.limb[v] === 1 && !(s.kind[v]! & HAIR) && (s.skin[v] || s.kind[v]! & FACE || eye(v))), own = split(s.near, bare)[0], low = own.reduce((m, v) => Math.min(m, s.position[v * 3 + 1]!), 9) + 0.03;
  const rest = split(s.far, (t) => bare(t) && t.every((v) => s.position[v * 3 + 1]! > low))[1], { list: all, under } = seen(s, [...own, ...rest]), [face, others] = split(all, (t) => t.every((v) => !!(s.kind[v]! & FACE)) || t.every(eye));
  // In the middle the face keeps its paint, and all else has it in the corners.
  const plain = painted(s, others, paint, brim, under), h1 = both(face, plain), front = fewer(s, face, Math.round(most[1]! * 0.32), h1, false); out.push([...front, ...fewer(s, plain, most[1]! - front.length / 3, h1, true)]);
  const whole = painted(s, all, paint, brim, under); out.push(fewer(s, whole, most[2]!, null, true), hoses(s, whole));
  if (process.env.TELL) console.log(`  far ${s.far.length / 3}, own ${own.length / 3}, all ${(own.length + rest.length) / 3} seen ${all.length / 3}, face ${face.length / 3} to ${front.length / 3}, ${out.map((l) => l.length / 3).join(' ')}`);
  return out;
}
