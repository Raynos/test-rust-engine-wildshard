// A tall side of the ring as a mountain's flank, for a zone whose rule asks for it (clad.ts: `flank`).
//
// A cliff of the ring is a smooth sheet right on the border, up to 140 m tall: from kilometres away one looks at a plain wall. Here the same sheet stands out over
// the bank instead: buttresses with gullies between them, beds that step back going up, each parted into blocks by joints, and teeth on the brink. Its rim stays
// what it was, point for point: at the verge's edge below, from where it goes on hidden under the bank to its foot, and at the land's edge above.
// Everything hangs on the place alone, metres round the zone and height, so two sides that share a corner come out the same there.
import { GAP, SIDE, slope } from '../../../zones/roads/bend.ts';
import { dice, noise, soft, step } from './clad.ts';

/** The most it stands out of the border. The bank under it is 21 m wide, and lamps stand on its last metres. */
export const MOST = 13;
/** Under this a cliff stays the sheet it was; a cliff this much taller has its full depth. */
const LOW = 6, FULL = 34;
/** So far under the bank its foot goes, and in so many metres it comes out of a place where the cliff is the old sheet. */
const SINK = 2.5, EASE = 14;
/** So far up from the bank nothing leans out over it, or whoever walks along there is wedged under the rock. */
const HEAD = 3.5;
/** Metres between two rows on a bed, and how high the slope of a ledge is, between two beds and between two benches. */
const ROW = 3.2, LEDGE = 0.3, STEP = 1.2;
/** So open to the sky its flat tops are at most: over it Nalati's rock is green with moss, well under it too, as in a crack. */
const BALD = 0.56;
const clip = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const cusp = (v: number): number => Math.abs(Math.sin(Math.PI * v)) ** 0.75;

/** The beds, from under the bank up to over the highest brink: where each begins on a level face, and which bench it belongs to. The face steps back from bench to bench, and within one only by joints. */
const BEDS = ((): { from: number; bench: number; low: number; high: number }[] => {
  const out: { from: number; bench: number; low: number; high: number }[] = []; let y = -90, bench = 0, left = 0;
  for (let n = 0; y < 260; n++) { if (!left) { bench++; left = 1 + Math.floor(dice(bench, 1, 31) * 3); } out.push({ from: y, bench, low: 0, high: 0 }); y += 5 + 6 * dice(n, 2, 32); left--; }
  for (const b of out) { const same = out.filter((o) => o.bench === b.bench), next = out.find((o) => o.bench > b.bench); b.low = same[0]!.from; b.high = next ? next.from : b.low + 8; }
  return out;
})();
/** How far the beds are tilted and bent at a place. */
const dip = (a: number): number => a * 0.13 - 15 * noise(a / 47, 0, 1) - 3 * noise(a / 13, 2, 3);
/** Where bed `n` begins at a place. Each bench is broken into lengths that have slipped against one another, or its line would run across the whole face. */
const under = (n: number, a: number): number => { const b = BEDS[n]!.bench; return BEDS[n]!.from + dip(a) + 1.4 * (noise(a / 21, n * 5.3, 33) - 0.5) + 2.8 * (dice(Math.floor((a + 30 * dice(b, 9, 40)) / (11 + 9 * dice(b, 10, 40))), b, 45) - 0.5); };

/** Metres by which bed `n` stands out at a place, on a face from `foot` to `top`. */
function bedOut(n: number, a: number, y: number, foot: number, top: number): number {
  const tall = Math.max(top - foot, 1e-3), b = BEDS[n]!, lift = dip(a);
  // Buttresses 30 to 50 m apart, that lean and fork going down; the gullies between them are the deepest thing on the face.
  const w = a + 16 * noise(a / 48, 0.3, 6) + 0.16 * y * (noise(a / 90, 0.5, 48) - 0.5) * 2 + 11 * (noise(y / 34, a / 80, 11) - 0.5), big = cusp(w / 41), small = cusp(w / 17.3 + 0.35 + 0.3 * noise(y / 50, a / 60, 14));
  const at = clip(((b.low + b.high) / 2 + lift - foot) / tall), t = at * 0.5 + clip((y - foot) / tall) * 0.5, lean = (1 - t) ** 0.8 * (1 - t ** 5);
  // Pillars go through a whole bench, blocks through one bed. Each stands a little out or in, and leans its own way.
  const pw = 9 + 9 * dice(b.bench, 3, 34), pu = (a + dice(b.bench, 4, 34) * 40 + 0.12 * (y - lift)) / pw, p = Math.floor(pu), pillar = dice(p, b.bench, 35) - 0.5;
  const bw = 4 + 5 * dice(n, 5, 36), slant = (dice(n, 6, 36) - 0.5) * 0.5, bu = (a + dice(n, 7, 36) * 30 + slant * (y - lift - b.from)) / bw, k = Math.floor(bu), f = bu - k, block = dice(k, n, 37) - 0.5;
  const mid = (y - lift - b.from) - 3.5, batter = 0.22 * (dice(k, n, 38) - 0.55), turn = (f - 0.5) * (dice(k, n, 39) - 0.5) * 1.6;
  // Joints and beds show in patches: elsewhere the rock is one mass, or the whole face would be laid like bricks.
  const patch = 0.25 + 1.15 * step(0.32, 0.66, noise(a / 27 + 0.3 * noise(y / 19, a / 40, 47), y / 23, 46));
  const deep = Math.max(lean, 0.55 * (1 - t ** 8)), v = 1 + lean * 1.5 + deep * (10.5 * big + 3.4 * small * big ** 0.5) + 3.4 * pillar * (0.4 + 0.6 * big) + patch * (2.2 * block + turn - batter * mid) + 0.6 * (noise(a / 2.9, y / 3.1, 10) - 0.5);
  // Towards the most it may be it bends over, so that no nose is cut flat.
  return v > 0 ? MOST * Math.tanh(v / MOST) : v;
}

/** One of the ring's points along a side: its place, the heights of verge and land there, and whether it's a cliff that goes up from the bank. */
export interface Upright { s: number; ring: number; top: number; plain: boolean }
/** A column of the shaped face, row by row, the same number of rows in each: along the side, metres out over the verge, height. Rows that fall together are the same point. */
export type Column = [along: number, out: number, y: number][];
export interface Flank { column: (i: number) => Column | null; /** The points' colours for the rock: how open to the sky, the bed's tone, a worn edge, bare of snow. */ colour: (pos: ArrayLike<number>, nrm: ArrayLike<number>, wide: boolean) => Float32Array }

/** `sun`: x and z of the way to the sun; the sky is brighter on its side, and that gives the face its form, for the sun itself stands behind it.
 *  `round`: metres round the zone at a place along the side. `turns`: whether the side at that end goes on with such a cliff of its own. */
export function flankFor(ups: readonly Upright[], round: (s: number) => number, turns: (end: -1 | 1) => boolean, sun: readonly [number, number] = [0, 0]): Flank {
  const tall = ups.map((u) => u.top - u.ring), shaped = ups.map((u, i) => u.plain && tall[i]! > LOW), rest = ups.filter((_, i) => !shaped[i] && [i - 1, i + 1].some((k) => shaped[k] && tall[k]! > 2 * LOW)).map((u) => u.s);
  // It comes out of the old sheet by and by: beside a place that stays, and at a corner round which nothing goes on.
  const size = (i: number): number => { const s = ups[i]!.s; let away = Infinity; for (const r of rest) away = Math.min(away, Math.abs(r - s)); for (const e of [-1, 1] as const) if (!turns(e)) away = Math.min(away, Math.abs(e * SIDE - s)); return clip((tall[i]! - LOW) / FULL) ** 0.7 * soft(clip(away / EASE)); };
  const sizes = ups.map((_, i) => size(i));
  /** Teeth on the brink, as wide as a block or two: from afar they are the skyline. */
  const rise = (i: number): number => { const a = round(ups[i]!.s), w = 6, k = Math.floor(a / w); return sizes[i]! < 0.5 ? 0 : (sizes[i]! - 0.5) * 2 * Math.max(0, dice(k, 1, 41) - 0.35) * 5.5 * (0.6 + 0.8 * noise(a / 31, 0.5, 42)); };
  const outAt = (i: number, a: number, y: number, n: number, end: number): number => { const u = ups[i]!, o = bedOut(n, a, y, u.ring, u.top); return clip(o, 0.35, MOST) * sizes[i]! * (0.35 + 0.65 * end) + 0.02; };
  // At a corner both sides stand out alike, on the diagonal: there it's drawn in, and the columns before it fan out to it.
  const nose = (s: number): number => 1 - 0.45 * soft(clip((Math.abs(s) - (SIDE - 16)) / 16)), fan = (s: number, o: number): number => s + Math.sign(s) * o * clip((Math.abs(s) - (SIDE - 24)) / 24) ** 1.5;
  const rowsOf = (n: number): number => Math.max(1, Math.round((BEDS[n + 1]!.from - BEDS[n]!.from) / ROW)), low = Math.min(...ups.map((u) => u.ring), 0) - 4, high = Math.max(...ups.map((u) => u.top)) + 8;
  const lift = ups.map((u) => dip(round(u.s))), beds = BEDS.map((_, n) => n).filter((n) => n + 1 < BEDS.length && BEDS[n + 1]!.from + Math.max(...lift) + 2 > low && BEDS[n]!.from + Math.min(...lift) - 2 < high);
  const made = new Map<number, Column | null>();
  const column = (i: number): Column | null => {
    if (made.has(i)) return made.get(i)!; if (!shaped[i]) { made.set(i, null); return null; }
    const { s, ring, top } = ups[i]!, a = round(s), crest = top + rise(i), at = (y: number, n: number): number => outAt(i, a, y, n, clip((crest - y) / 5)) * nose(s), over = (o: number): number => Math.max(0, Math.abs(fan(s, o)) - SIDE);
    const bedAt = (y: number): number => { let n = beds[0]!; for (const b of beds) if (under(b, a) <= y) n = b; return n; };
    const o0 = at(ring * 0.4, bedAt(ring * 0.4)), foot: Column[number] = [fan(s, o0), o0, ring * slope(GAP - o0) * slope(GAP - over(o0)) - SINK], o1 = at(crest, bedAt(crest)), brink: Column[number] = [s, 0, top], peak: Column[number] = crest - top > 0.3 ? [fan(s, o1), o1, crest] : brink;
    const row = (y: number, n: number): Column[number] => { if (y <= foot[2] + 0.4) return foot; if (y >= crest - 0.4) return peak;
      // (a tooth's front stays before its back, or one would see it from behind out of the zone)
      const low = y < foot[2] + SINK + HEAD ? o0 : MOST, o = Math.max(Math.min(at(y, n), low), y > top ? Math.min(MOST, o1 * (y - top) / (crest - top) + 0.3) : 0); return [fan(s, o), o, y]; };
    const out: Column = [[s, 0, ring], foot];
    for (const n of beds) { const y0 = under(n, a) + (BEDS[n - 1]?.bench === BEDS[n]!.bench ? LEDGE : STEP), y1 = under(n + 1, a), k = rowsOf(n); for (let j = 0; j <= k; j++) out.push(row(y0 + (y1 - y0) * j / k, n)); }
    out.push(peak, brink); made.set(i, out); return out;
  };
  const colour = (pos: ArrayLike<number>, nrm: ArrayLike<number>, wide: boolean): Float32Array => {
    // How far the face stands out on squares of a metre, and so how much of the sky each point sees past what stands out round it.
    const HIGH = Math.ceil(high - low) + 2, map = ups.map((u, i) => { const c = column(i), line = new Float32Array(HIGH).fill(-60); for (let y = 0; y < HIGH; y++) { const h = low + y; if (!c) { if (h <= u.top) line[y] = 0; continue; } if (h <= c[1]![2]) { line[y] = c[1]![1]; continue; } for (let k = 1; k + 1 < c.length; k++) if (c[k]![2] <= h && h <= c[k + 1]![2]) { const f = (h - c[k]![2]) / Math.max(1e-6, c[k + 1]![2] - c[k]![2]); line[y] = c[k]![1] * (1 - f) + c[k + 1]![1] * f; } } return line; });
    const first = ups[0]!.s, last = ups[ups.length - 1]!.s, near = new Int32Array(Math.ceil(last - first) + 2); for (let q = 0, i = 0; q < near.length; q++) { while (i + 2 < ups.length && ups[i + 1]!.s <= first + q) i++; near[q] = i; }
    const face = (s: number, h: number): number => {
      if (s <= first || s >= last) return -60; let i = near[Math.floor(s - first)]!; while (i + 2 < ups.length && ups[i + 1]!.s < s) i++;
      const f = clip((s - ups[i]!.s) / Math.max(1e-6, ups[i + 1]!.s - ups[i]!.s)), v = clip(h - low, 0, HIGH - 1.001), j = Math.floor(v), g = v - j, a = map[i]!, b = map[i + 1]!;
      return (a[j]! * (1 - g) + a[j + 1]! * g) * (1 - f) + (b[j]! * (1 - g) + b[j + 1]! * g) * f;
    };
    const rays = [10, 28, 48, 70].flatMap((e) => [-75, -50, -25, 0, 25, 50, 75].map((z) => [Math.cos(e * Math.PI / 180) * Math.sin(z * Math.PI / 180), Math.sin(e * Math.PI / 180), Math.cos(e * Math.PI / 180) * Math.cos(z * Math.PI / 180), Math.cos(e * Math.PI / 180)] as const)), side = Math.sign(pos[wide ? 0 : 2]!), long = Math.hypot(...sun) || 1, [sx, so] = [sun[wide ? 1 : 0] / long, sun[wide ? 0 : 1] / long * side], bright = rays.map(([x, y, z]) => (0.3 + 0.7 * clip((x * sx + z * so + 1) / 2)) * (0.6 + 0.8 * y)), all = rays.reduce((v, r, k) => v + r[3] * r[2] * bright[k]!, 0);
    const col = new Float32Array(pos.length / 3 * 4);
    for (let i = 0; i < pos.length / 3; i++) {
      const s = pos[i * 3 + (wide ? 2 : 0)]!, d = pos[i * 3 + (wide ? 0 : 2)]!, h = pos[i * 3 + 1]!, o = Math.abs(d) - SIDE, ns = nrm[i * 3 + (wide ? 2 : 0)]!, ny = nrm[i * 3 + 1]!, no = nrm[i * 3 + (wide ? 0 : 2)]! * side; let seen = 0;
      for (const [k, [x, y, z, w]] of rays.entries()) { const lit = x * ns + y * ny + z * no; if (lit <= 0) continue; let free = true; for (const m of [1, 2.2, 4, 7, 12, 20]) if (face(s + ns * 0.5 + x * m, h + ny * 0.5 + y * m) > o + no * 0.5 + z * m) { free = false; break; } if (free) seen += w * lit * bright[k]!; }
      const about = [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].map(([x, y]) => Math.max(o - 4, face(s + x!, h + y!))), edge = o - about.reduce((v, x) => v + x, 0) / 4, a = round(s); let n = beds[0]!; for (const b of beds) if (under(b, a) <= h) n = b;
      // (the zone's rock grows moss where it lies flat and open: from afar each ledge would be a green line. So a flat top is no more open than BALD, and pale like a worn edge instead)
      const flat = step(0.25, 0.6, ny), open = clip((0.02 + 0.78 * (seen / all) ** 1.5) * (0.62 + 0.38 * clip(o / 7)));
      col.set([Math.min(open, 1 - (1 - BALD) * flat), clip(0.5 + 0.8 * (dice(n, 8, 43) - 0.5) + 0.3 * (noise(a / 9, h / 5, 44) - 0.5)), clip(Math.max(0.1 + 0.75 * edge, 0.7 * flat)), 1], i * 4);
    }
    return col;
  };
  return { column, colour };
}

/** The sheet with hard edges: a point where faces meet at more than so many degrees becomes several, one for each run of faces that lie nearly in one plane. */
export function facets(pos: readonly number[], uv: readonly number[], tris: readonly number[], degrees = 32): { pos: number[]; uv: number[]; tris: number[]; nrm: number[] } {
  const least = Math.cos(degrees * Math.PI / 180), faces = Array.from({ length: tris.length / 3 }, (_, t) => { const [a, b, c] = [0, 1, 2].map((k) => tris[t * 3 + k]! * 3) as [number, number, number], u = [0, 1, 2].map((k) => pos[b + k]! - pos[a + k]!), v = [0, 1, 2].map((k) => pos[c + k]! - pos[a + k]!); return [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; });
  const at = new Map<number, number[]>(); tris.forEach((i, k) => { const l = at.get(i); if (l) l.push(k); else at.set(i, [k]); });
  const out = { pos: [] as number[], uv: [] as number[], tris: tris.slice(), nrm: [] as number[] };
  for (const [i, corners] of [...at].sort((a, b) => a[0] - b[0])) {
    // (the largest face first, and each to the run it fits best)
    const runs: { sum: number[]; of: number[] }[] = []; const size = (k: number): number => Math.hypot(...faces[Math.floor(k / 3)]!);
    for (const k of corners.slice().sort((a, b) => size(b) - size(a) || a - b)) {
      const f = faces[Math.floor(k / 3)]!, l = size(k) || 1; let best: (typeof runs)[number] | null = null, most = least;
      for (const r of runs) { const c = (r.sum[0]! * f[0]! + r.sum[1]! * f[1]! + r.sum[2]! * f[2]!) / l / (Math.hypot(...r.sum) || 1); if (c > most) { most = c; best = r; } }
      if (best) { best.of.push(k); f.forEach((v, q) => { best.sum[q]! += v; }); } else runs.push({ sum: f.slice(), of: [k] });
    }
    for (const r of runs) { const m = out.pos.length / 3, l = Math.hypot(...r.sum) || 1; out.pos.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!); out.uv.push(uv[i * 2]!, uv[i * 2 + 1]!); out.nrm.push(r.sum[0]! / l, r.sum[1]! / l, r.sum[2]! / l); for (const k of r.of) out.tris[k] = m; }
  }
  return out;
}
