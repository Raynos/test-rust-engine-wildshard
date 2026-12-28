// A way round what stands on the road. In that game the strings follow the height of the land and go through rocks on it.
// Here the road can be bent there, by the same amount for everybody at the same metre of it, so that nobody comes sooner or later.
import type { OpenPack } from '@engine2/sdk/read';

/** Whether the ochre string goes round the rocks. Off: exactly as that game has it, through them. */
export const bends = { on: true };

/** What is solid and no sand, near some places. */
export class Solids {
  readonly #cells = new Map<number, number[]>(); readonly #t: number[] = [];
  #key(x: number, z: number): number { return (Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096; }
  constructor(open: OpenPack, near: (x: number, z: number) => boolean) {
    const { pack: p } = open;
    for (const c of p.colliders) {
      if (c.mover !== undefined || c.surface === 'sand') continue;
      const m = p.meshes[c.mesh]!, pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = c.instances === undefined ? Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]) : open.f32(p.instances[c.instances]!.xf, 12);
      for (let i = 0; i < xf.length; i += 12) for (let t = 0; t < idx.length; t += 3) {
        const q = [0, 1, 2].flatMap((k) => { const v = idx[t + k]! * 3; return [0, 1, 2].map((r) => xf[i + r * 4]! * pos[v]! + xf[i + r * 4 + 1]! * pos[v + 1]! + xf[i + r * 4 + 2]! * pos[v + 2]! + xf[i + r * 4 + 3]!); });
        if (!near(q[0]!, q[2]!)) continue; const n = this.#t.length; this.#t.push(...q);
        for (let x = Math.floor(Math.min(q[0]!, q[3]!, q[6]!)); x <= Math.max(q[0]!, q[3]!, q[6]!); x++) for (let z = Math.floor(Math.min(q[2]!, q[5]!, q[8]!)); z <= Math.max(q[2]!, q[5]!, q[8]!); z++) { const k = this.#key(x, z), l = this.#cells.get(k); if (l) l.push(n); else this.#cells.set(k, [n]); }
      }
    }
  }
  /** Whether a body between two heights at a place meets a surface, or is inside of something: the next surface over it is then seen from below its outside. */
  meets(x: number, z: number, low: number, high: number): boolean {
    let over = Infinity, up = false; const q = this.#t;
    for (const n of this.#cells.get(this.#key(x, z)) ?? []) {
      const ax = q[n]!, az = q[n + 2]!, bx = q[n + 3]! - ax, bz = q[n + 5]! - az, cx = q[n + 6]! - ax, cz = q[n + 8]! - az, area = bx * cz - bz * cx; if (Math.abs(area) < 1e-9) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / area, v = (bx * (z - az) - bz * (x - ax)) / area; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = q[n + 1]! + (q[n + 4]! - q[n + 1]!) * u + (q[n + 7]! - q[n + 1]!) * v; if (y > low && y < high) return true;
      if (y >= high && y < over) { over = y; up = area < 0; }
    }
    return up;
  }
}

/** One of a string: how far aside of the road, how wide on each side and how tall. */
export interface Walker { aside: number; wide: number; tall: number; /** Where they stand still, and how far aside then. */ rests?: readonly { s: number; aside: number }[] }
interface Road { len: number; at(s: number): { x: number; z: number; tx: number; tz: number } }
const GRID = 0.25, STEP = 0.1, MOST = 7, STEEP = 0.3;

/** Where on the road somebody has to go how far aside: nothing where the road is free, else as little as possible, and softly there and back. `beside`: the camels' own shift, for whoever walks next to them. */
export function shiftOf(road: Road, solids: Solids, land: (x: number, z: number) => number, who: Walker, beside?: (s: number) => number, lane?: { shift: (s: number) => number; apart: number }): (s: number) => number {
  const n = Math.round(road.len / GRID), m = 2 * Math.round(MOST / STEP) + 1, of = (k: number): number => (k - (m - 1) / 2) * STEP, each = road.len / n;
  const near = (i: number): number[] => [who.aside, ...(who.rests ?? []).filter((r) => { const d = Math.abs(r.s - i * each) % road.len; return Math.min(d, road.len - d) < 2; }).map((r) => r.aside)];
  const asides = Array.from({ length: n }, (_, i) => [...new Set(near(i))]), blocked = (i: number, d: number): boolean => asides[i]!.some((a) => meets(i, a + d));
  const meets = (i: number, a: number): boolean => {
    const { x, z, tx, tz } = road.at(i * each), X = x - tz * a, Z = z + tx * a, y = land(X, Z);
    if (solids.meets(X, Z, y + 0.35, y + who.tall)) return true;
    for (const r of [who.wide / 2, who.wide]) for (let k = 0; k < 8; k++) { const w = k * Math.PI / 4; if (solids.meets(X + Math.cos(w) * r, Z + Math.sin(w) * r, y + 0.35, y + who.tall)) return true; }
    return false;
  };
  const wants = (i: number): number => beside?.(i * each) ?? 0, cost = (i: number, d: number, more: number): number => more + 0.02 * (d - wants(i)) ** 2 + (beside && Math.abs(who.aside) > 1.1 && Math.abs(who.aside + d - wants(i)) < 1.1 ? 1 : 0);
  // Where the road turns back, the front of the string comes past its end: there it keeps clear of the other lane, or as far from it as ever.
  const places = Array.from({ length: n }, (_, i) => road.at(i * each)), other = lane && places.map((p, i) => { const d = lane.shift(i * each); return { x: p.x - p.tz * d, z: p.z + p.tx * d }; }), from5 = Math.round(5 / each), to45 = Math.round(45 / each);
  const lanes = places.map((p, i) => { const out: { x: number; z: number; far: number }[] = []; if (!other) return out; const X = p.x - p.tz * who.aside, Z = p.z + p.tx * who.aside; for (let g = -to45; g <= to45; g++) { if (Math.abs(g) < from5) continue; const j = (((i + g) % n) + n) % n, q = other[j]!; if (Math.hypot(q.x - X, q.z - Z) < MOST + 3) out.push({ ...q, far: Math.min(lane!.apart, Math.hypot(places[j]!.x - X, places[j]!.z - Z)) - 0.02 }); } return out; });
  const crowds = (i: number, d: number): boolean => { const l = lanes[i]!; if (!l.length) return false; const { x, z, tx, tz } = places[i]!, a = who.aside + d, X = x - tz * a, Z = z + tx * a; return l.some((q) => Math.hypot(q.x - X, q.z - Z) < q.far); };
  // It begins where nothing is in the way for a while, with no shift, and ends there too.
  const free = Array.from({ length: n }, (_, i) => !blocked(i, wants(i)) && !crowds(i, wants(i))); let first = 0; for (let i = 0, run = 0; i < 2 * n; i++) { run = free[i % n] && !wants(i % n) ? run + 1 : 0; if (run === 120) { first = i - 60; break; } }
  const zero = (m - 1) / 2, reach = Math.floor(STEEP * each / STEP + 1e-6) || 1, from: Uint8Array[] = []; let sum = new Float64Array(m).fill(Infinity); sum[zero] = 0;
  for (let q = 1; q <= n; q++) {
    const i = (first + q) % n, next = new Float64Array(m).fill(Infinity), back = new Uint8Array(m);
    for (let k = 0; k < m; k++) { let least = Infinity; for (let j = Math.max(0, k - reach); j <= Math.min(m - 1, k + reach); j++) { const c = sum[j]! + 0.6 * ((k - j) * STEP / each) ** 2 * each * 4; if (c < least) { least = c; back[k] = j; } } if (least < Infinity) next[k] = least + cost(i, of(k), (blocked(i, of(k)) ? 4 : 0) + (crowds(i, of(k)) ? 2 : 0)) * each; }
    from.push(back); sum = next;
  }
  const shift = new Float64Array(n); let k = zero; for (let q = n; q >= 1; q--) { shift[(first + q) % n] = of(k); k = from[q - 1]![k]!; }
  // Rounded off over two and a half metres.
  const soft = shift.map((_, i) => { let s = 0, w = 0; for (let j = -5; j <= 5; j++) { const h = 6 - Math.abs(j); s += h * shift[(i + j + n) % n]!; w += h; } return Math.abs(s / w) < 0.004 ? 0 : s / w; });
  return (s) => { const f = (((s % road.len) + road.len) % road.len) / each, i = Math.floor(f) % n, w = f - Math.floor(f); return soft[i]! * (1 - w) + soft[(i + 1) % n]! * w; };
}

/** Where somebody of a string stands still, from their frames. */
function restsOf(road: Road, f: { s: readonly number[]; frames: readonly { x: number; z: number; pose: { speed: number } }[] }): { s: number; aside: number }[] {
  const out: { s: number; aside: number }[] = [];
  f.frames.forEach((p, i) => { if (p.pose.speed > 0.05) return; const s = ((f.s[i]! % road.len) + road.len) % road.len, { x, z, tx, tz } = road.at(s), aside = (p.z - z) * tx - (p.x - x) * tz; if (!out.some((r) => Math.abs(r.s - s) < 0.5 && Math.abs(r.aside - aside) < 0.2)) out.push({ s, aside }); });
  return out;
}

/** The road as it goes round what stands on it: the shifted line, a little rounded off. Inside a bend it can fold onto itself: that piece is cut out, and the way round it gone along evenly. */
export function roundRoad(road: Road, solids: Solids, land: (x: number, z: number) => number, who: Walker): { road: Road; parts: [number, number, number][] } {
  let shift = shiftOf(road, solids, land, who); for (let i = 0; i < 3; i++) shift = shiftOf(road, solids, land, who, undefined, { shift, apart: 2.1 });
  const n = Math.round(road.len / GRID), each = road.len / n, was = Array.from({ length: n }, (_, i) => road.at(i * each)), at = was.map((p, i) => { const d = shift(i * each); return { x: p.x - p.tz * d, z: p.z + p.tx * d }; }), moved = was.map((_, i) => Math.abs(shift(i * each)) > 0.01), parts: [number, number, number][] = [];
  const hits = (x: number, z: number): boolean => { const y = land(x, z); if (solids.meets(x, z, y + 0.35, y + who.tall)) return true; for (const r of [who.wide / 2, who.wide]) for (let k = 0; k < 8; k++) { const w = k * Math.PI / 4; if (solids.meets(x + Math.cos(w) * r, z + Math.sin(w) * r, y + 0.35, y + who.tall)) return true; } return false; };
  const from5 = Math.round(5 / each), to45 = Math.round(45 / each), room = (i: number, x: number, z: number): number => { let least = 2.1; for (let g = -to45; g <= to45; g++) { if (Math.abs(g) < from5) continue; const q = at[(i + g + n) % n]!; least = Math.min(least, Math.hypot(q.x - x, q.z - z)); } return least; };
  const cuts: [number, number][] = [], fold = Math.round(25 / each), back = Math.round(1 / each), on = Math.round(49 / each), short = Math.round(1.5 / each); for (let i = 0; i < n; i++) { if (!moved[i]) continue; for (let g = fold; g >= short; g--) { const p = at[i]!, q = at[(i + g) % n]!; if (Math.hypot(p.x - q.x, p.z - q.z) < 0.35) { cuts.push([i, g]); i += g; break; } } }
  for (const [i, g] of cuts) {
    // Behind it the string rests, so only ahead of it is the pace another.
    const many = g + back + on, of = (k: number): number => (i - back + k + 2 * n) % n, line = Array.from({ length: many + 1 }, (_, k) => at[of(k)]!).filter((_, k) => k <= back || k > back + g), far = [0]; for (let k = 1; k < line.length; k++) far.push(far[k - 1]! + Math.hypot(line[k]!.x - line[k - 1]!.x, line[k]!.z - line[k - 1]!.z));
    for (let k = 0, j = 0; k <= many; k++) { const f = far.at(-1)! * k / many; while (j + 2 < line.length && far[j + 1]! < f) j++; const w = Math.min(1, (f - far[j]!) / Math.max(1e-6, far[j + 1]! - far[j]!)), [a, b] = [line[j]!, line[j + 1]!]; at[of(k)] = { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w }; moved[of(k)] = true; }
    parts.push([(i - back) * each, many * each, far.at(-1)! / (many * each)]);
  }
  for (let turn = 0; turn < 60; turn++) for (let i = 0; i < n; i++) { if (!moved[i]) continue; const a = at[(i + n - 1) % n]!, p = at[i]!, b = at[(i + 1) % n]!, x = p.x + ((a.x + b.x) / 2 - p.x) * 0.6, z = p.z + ((a.z + b.z) / 2 - p.z) * 0.6; if (hits(x, z) && !hits(p.x, p.z)) continue; const r = room(i, x, z); if (r < 2.05 && r < room(i, p.x, p.z)) continue; at[i] = { x, z }; }
  const point = (s: number): { x: number; z: number } => { const f = (((s % road.len) + road.len) % road.len) / each, i = Math.floor(f) % n, w = f - Math.floor(f), a = at[i]!, b = at[(i + 1) % n]!; return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w }; };
  return { parts, road: { len: road.len, at: (s) => { const p = point(s), a = point(s - 0.6), b = point(s + 0.6), l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { ...p, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l }; } } };
}

/** Everybody of a string goes round what stands on the road, at the same time as ever. `s`: at which metre of the road each frame is. */
export function goRound(road: Road, solids: Solids, land: (x: number, z: number) => number, folk: readonly { id: string; camel: boolean; aside: number; s: readonly number[]; frames: { x: number; y: number; z: number; yaw: number; pose: { speed: number } }[] }[]): void {
  const { road: now, parts } = roundRoad(road, solids, land, { aside: 0, wide: 0.95, tall: 2.5 }), none = (): number => 0; for (const [s, many, pace] of parts) console.log(`  the ochre road is cut shorter inside a bend from metre ${s.toFixed(0)} on for ${many.toFixed(0)} m, walked at ${(pace * 100).toFixed(0)} % of its pace`);
  for (const f of folk) {
    const shift = f.camel ? none : shiftOf(now, solids, land, { aside: f.aside, wide: 0.45, tall: 1.9, rests: restsOf(road, f) }, none, { shift: none, apart: 1.4 });
    const by = f.frames.map((p, i) => {
      const s = f.s[i]!, a = road.at(s), b = now.at(s), d = shift(s), along = (p.x - a.x) * a.tx + (p.z - a.z) * a.tz, aside = (p.z - a.z) * a.tx - (p.x - a.x) * a.tz + d;
      return { x: b.x + b.tx * along - b.tz * aside - p.x, z: b.z + b.tz * along + b.tx * aside - p.z };
    });
    // Nobody jumps aside: what moves them grows and goes within two seconds.
    const soft = by.map((q, i) => { if (Math.hypot(q.x, q.z) < 1e-3 && !by[Math.max(0, i - 36)]!.x && !by[Math.min(by.length - 1, i + 36)]!.x) return q; let x = 0, z = 0, n = 0; for (let j = Math.max(0, i - 36); j <= Math.min(by.length - 1, i + 36); j += 3) { const w = 37 - Math.abs(j - i); x += by[j]!.x * w; z += by[j]!.z * w; n += w; } return { x: x / n, z: z / n }; });
    const old = f.frames.map((p) => ({ x: p.x, z: p.z })), many = old.length; f.frames.forEach((p, i) => { const q = soft[i]!; if (Math.hypot(q.x, q.z) < 0.02) return; p.x += q.x; p.z += q.z; p.y = land(p.x, p.z); });
    // They look where they go: as much further round as their way turned.
    f.frames.forEach((p, i) => { const q = soft[i]!; if (Math.hypot(q.x, q.z) < 0.02 || p.pose.speed <= 0.05) return; const a = Math.max(0, i - 8), b = Math.min(many - 1, i + 8), was = Math.atan2(old[b]!.z - old[a]!.z, old[b]!.x - old[a]!.x), is = Math.atan2(f.frames[b]!.z - f.frames[a]!.z, f.frames[b]!.x - f.frames[a]!.x), turn = Math.atan2(Math.sin(is - was), Math.cos(is - was)); p.yaw -= turn; });
  }
}
