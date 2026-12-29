// Whoever stood somewhere before must still get away once more is solid. A walker is 60 cm wide, and a surface stops them from its front alone: from behind it lets their middle through, and then holds them, half of them in it. With the drawn
// walls beside the ways (standing.ts) solid, walkers stuck for good at 32 new places. At 26 of them they stood behind such a wall, 35 cm from it at most; at most of the others a way out had become too narrow. So two things: such a wall holds
// from both sides (`backs`), and what is new gives way where it shuts somebody in (`slits`): from wherever somebody stands before it the widest way out stays 70 cm wide, or as wide as it was.

/** Triangles, nine numbers each, in metres; `solid`: what was so before */
export interface Unit { tris: ArrayLike<number> }
/** m: how wide a way out has to stay; half of it is how near its middle may come to anything */
export const FREE = .35;
/** m over the floor between which something is in somebody's way; the window that is looked at, to each side; its cells; where they stand before a face; how far floors lie from a face's foot and top */
const LOW = .4, HIGH = 1.6, SIDE = 4, C = .1, BEFORE = .4, KNEE = .5, CHEST = 1.3;
const N = Math.round(2 * SIDE / C) + 1, G = 2, UP = 3;
const key = (x: number, y: number, z: number): number => ((x + 1024) * 2048 + z + 1024) * 8192 + y + 4096;

/** Triangles by the cells that they reach into. Numbers in rows, without an object each: there are millions of them */
class Near {
  private readonly cells = new Map<number, number[]>(); private seen = new Int32Array(1024); private round = 0; private readonly found: number[] = [];
  t = new Float64Array(9 * 1024); n = new Float64Array(3 * 1024); of = new Int32Array(1024); many = 0;
  add(s: ArrayLike<number>, i: number, unit: number): void {
    const me = this.many++; if (me >= this.of.length) { const more = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; }; this.t = more(this.t); this.n = more(this.n); this.of = more(this.of); this.seen = more(this.seen); }
    const t = this.t, n = this.n, a = me * 9, b = me * 3; for (let k = 0; k < 9; k++) t[a + k] = s[i + k]!; this.of[me] = unit;
    const ux = t[a + 3]! - t[a]!, uy = t[a + 4]! - t[a + 1]!, uz = t[a + 5]! - t[a + 2]!, wx = t[a + 6]! - t[a]!, wy = t[a + 7]! - t[a + 1]!, wz = t[a + 8]! - t[a + 2]!; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; n[b] = nx /= l; n[b + 1] = ny /= l; n[b + 2] = nz /= l;
    const lo = (k: number): number => Math.min(t[a + k]!, t[a + 3 + k]!, t[a + 6 + k]!), hi = (k: number): number => Math.max(t[a + k]!, t[a + 3 + k]!, t[a + 6 + k]!), y0 = Math.floor(lo(1) / UP), y1 = Math.floor(hi(1) / UP), z0 = Math.floor(lo(2) / G), z1 = Math.floor(hi(2) / G);
    for (let x = Math.floor(lo(0) / G), x1 = Math.floor(hi(0) / G); x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      // (a large face lies in few of the cells of its box)
      if (Math.abs(((x + .5) * G - t[a]!) * nx + ((y + .5) * UP - t[a + 1]!) * ny + ((z + .5) * G - t[a + 2]!) * nz) > (Math.abs(nx) + Math.abs(nz)) * G / 2 + Math.abs(ny) * UP / 2 + .01) continue;
      const k = key(x, y, z), q = this.cells.get(k); if (q) q.push(me); else this.cells.set(k, [me]);
    }
  }
  /** those of the cells round a place, each once. The list is the same one every time */
  within(x: number, z: number, side: number, low: number, high: number): readonly number[] {
    const out = this.found, r = ++this.round; out.length = 0; for (let a = Math.floor((x - side) / G); a <= Math.floor((x + side) / G); a++) for (let b = Math.floor((z - side) / G); b <= Math.floor((z + side) / G); b++) for (let y = Math.floor(low / UP); y <= Math.floor(high / UP); y++) { const q = this.cells.get(key(a, y, b)); if (q) for (const i of q) if (this.seen[i] !== r) { this.seen[i] = r; out.push(i); } } return out;
  }
  /** heights of the faces that look up, under or over a place */
  floors(x: number, z: number, low: number, high: number): number[] {
    const out: number[] = [], t = this.t, n = this.n; for (const i of this.within(x, z, 0, low, high)) {
      const a = i * 9, ny = n[i * 3 + 1]!; if (ny < .6) continue; let s = 0; for (let k = 0; k < 9; k += 3) { const m = a + k, o = a + (k + 3) % 9, e = (t[o]! - t[m]!) * (z - t[m + 2]!) - (t[o + 2]! - t[m + 2]!) * (x - t[m]!); s |= e > 1e-7 ? 1 : e < -1e-7 ? 2 : 0; } if (s === 3) continue;
      const h = t[a + 1]! - ((x - t[a]!) * n[i * 3]! + (z - t[a + 2]!) * n[i * 3 + 2]!) / ny; if (h >= low && h <= high) out.push(h);
    } return out;
  }
}

const A = new Float64Array(24), B = new Float64Array(24);
/** The part of a flat shape over (`way` 1) or under (-1) a height */
function cut(p: Float64Array, many: number, at: number, way: 1 | -1, to: Float64Array): number {
  let n = 0; for (let k = 0; k < many; k++) { const a = k * 3, b = (k + 1) % many * 3, u = (p[a + 1]! - at) * way, v = (p[b + 1]! - at) * way; if (u >= 0) { to[n * 3] = p[a]!; to[n * 3 + 1] = p[a + 1]!; to[n * 3 + 2] = p[a + 2]!; n++; } if (u * v < 0) { const r = u / (u - v); for (let c = 0; c < 3; c++) to[n * 3 + c] = p[a + c]! + (p[b + c]! - p[a + c]!) * r; n++; } } return n;
}
/** How near each cell of the window comes to a few triangles between two heights, up to `most`, and whose the nearest is */
function field(near: Near, x: number, y: number, z: number, most: number, gone?: ReadonlySet<number>): { d: Float32Array; who: Int32Array } {
  const d = new Float32Array(N * N).fill(most), who = new Int32Array(N * N).fill(-1), own = new Float32Array(N * N).fill(most), t = near.t, lo = y + LOW, hi = y + HIGH;
  for (const f of near.within(x, z, SIDE + most, lo, hi)) {
    const unit = near.of[f]!, i = f * 9; if (unit >= 0 && gone?.has(unit)) continue;
    const y0 = Math.min(t[i + 1]!, t[i + 4]!, t[i + 7]!), y1 = Math.max(t[i + 1]!, t[i + 4]!, t[i + 7]!); if (y0 > hi || y1 < lo) continue;
    // what of it lies between the two heights, seen from above
    let many = 3; for (let k = 0; k < 3; k++) { A[k * 3] = t[i + k * 3]! - x; A[k * 3 + 1] = t[i + k * 3 + 1]!; A[k * 3 + 2] = t[i + k * 3 + 2]! - z; }
    if (y0 < lo) many = cut(A, many, lo, 1, B), A.set(B); if (y1 > hi) many = cut(A, many, hi, -1, B), A.set(B); if (!many) continue;
    let area = 0, xa = 99, xb = -99, za = 99, zb = -99; for (let k = 0; k < many; k++) { const a = k * 3, b = (k + 1) % many * 3; area += A[a]! * A[b + 2]! - A[b]! * A[a + 2]!; xa = Math.min(xa, A[a]!); xb = Math.max(xb, A[a]!); za = Math.min(za, A[a + 2]!); zb = Math.max(zb, A[a + 2]!); } const solid = Math.abs(area) > 1e-3;
    const from = (v: number): number => Math.max(0, Math.ceil((v - most + SIDE) / C)), to = (v: number): number => Math.min(N - 1, Math.floor((v + most + SIDE) / C)), z0 = from(za), z1 = to(zb), wide = zb - za > .5 && xb - xa > .5;
    for (let a = from(xa), x1 = to(xb); a <= x1; a++) {
      const px = a * C - SIDE; let b0 = z0, b1 = z1;
      // (a wall that runs askew lies near few of the cells of its row)
      if (wide) { let za_ = 99, zb_ = -99; for (let k = 0; k < many; k++) { const u = k * 3, v = (k + 1) % many * 3, ex = A[v]! - A[u]!; let r0 = 0, r1 = 1; if (Math.abs(ex) < 1e-9) { if (Math.abs(A[u]! - px) > most) continue; } else { const p0 = (px - most - A[u]!) / ex, p1 = (px + most - A[u]!) / ex; r0 = Math.max(0, Math.min(p0, p1)); r1 = Math.min(1, Math.max(p0, p1)); if (r0 > r1) continue; } const e = A[v + 2]! - A[u + 2]!, q0 = A[u + 2]! + e * r0, q1 = A[u + 2]! + e * r1; za_ = Math.min(za_, q0, q1); zb_ = Math.max(zb_, q0, q1); } b0 = from(za_); b1 = to(zb_); }
      for (let b = b0; b <= b1; b++) {
      const pz = b * C - SIDE; let best = most * most, inside = solid;
      for (let k = 0; k < many; k++) { const u = k * 3, v = (k + 1) % many * 3, ex = A[v]! - A[u]!, ez = A[v + 2]! - A[u + 2]!, wx = px - A[u]!, wz = pz - A[u + 2]!, l = ex * ex + ez * ez; let r = l ? (wx * ex + wz * ez) / l : 0; r = r < 0 ? 0 : r > 1 ? 1 : r; const dx = wx - ex * r, dz = wz - ez * r, q = dx * dx + dz * dz; if (q < best) best = q; if ((ex * wz - ez * wx) * area < 0) inside = false; }
      const w = inside ? 0 : Math.sqrt(best), c = a * N + b; if (w < d[c]!) d[c] = w; if (unit >= 0 && w < own[c]!) { own[c] = w; who[c] = unit; }
      }
    }
  }
  return { d, who };
}
/** How much room there is about the middle: with none, the place lies inside another new thing, and nobody stands there */
function deepest(d: Float32Array): number { const m = (N - 1) / 2; let most = 0; for (let a = m - 2; a <= m + 2; a++) for (let b = m - 2; b <= m + 2; b++) most = Math.max(most, d[a * N + b]!); return most; }
/** The cheapest way from about the middle out of the window: cells nearer than `need` to what was there before are shut, those nearer to what is new cost one each. Those that it pays for, or null if there is none. Whoever
 * only leans on something new steps straight back from it for nothing, as long as each step gives them more room: between two walls none does */
function out(old: Float32Array, fresh: Float32Array | null, need: number, been?: (cell: number) => void): number[] | null {
  const m = (N - 1) / 2, cost = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), back = new Uint8Array(N * N); let now: number[] = [], next: number[] = [], start = -1, is: number[] | null = null;
  // (whoever stands there isn't pinned to the centimetre)
  for (let a = m - 2; a <= m + 2; a++) for (let b = m - 2; b <= m + 2; b++) { const c = a * N + b; if (old[c]! >= need && (start < 0 || Math.min(old[c]!, fresh?.[c] ?? 9) > Math.min(old[start]!, fresh?.[start] ?? 9))) start = c; } if (start < 0) return null;
  cost[start] = 0; back[start] = 1; now.push(start);
  for (; now.length; now = next, next = []) for (let i = 0; i < now.length; i++) {
    const c = now[i]!, a = Math.floor(c / N), b = c % N, here = cost[c]!;
    if (a === 0 || b === 0 || a === N - 1 || b === N - 1) { const paid: number[] = []; for (let q = c; q >= 0; q = from[q]!) if (fresh && fresh[q]! < need && !back[q]) paid.push(q); if (!been) return paid; is ??= paid; continue; }
    for (const n of [c + N, c - N, c + 1, c - 1]) { if (old[n]! < need) continue; const steps = fresh !== null && back[c] === 1 && fresh[c]! < need && fresh[n]! > fresh[c]! + .03, more = fresh && fresh[n]! < need && !steps ? 1 : 0; if (here + more >= cost[n]!) continue; cost[n] = here + more; from[n] = c; back[n] = steps ? 1 : 0; (more ? next : now).push(n); }
  }
  if (is && been) for (let q = 0; q < N * N; q++) if (cost[q] === 0) been(q);
  return is;
}
/** Which of the new units have to stay open. `solid`: all that is solid without them */
export function slits(solid: Iterable<ArrayLike<number>>, units: readonly Unit[], told: Record<string, number> = {}): Set<number> {
  const old = new Near(), all = new Near(), gone = new Set<number>(), M = 8, about = new Set<number>(), cell = (v: number): number => Math.floor(v / M);
  const cells = (s: ArrayLike<number>, i: number, side: number, does: (k: number) => boolean): void => { const lo = (k: number): number => cell(Math.min(s[i + k]!, s[i + 3 + k]!, s[i + 6 + k]!) - side), hi = (k: number): number => cell(Math.max(s[i + k]!, s[i + 3 + k]!, s[i + 6 + k]!) + side), y0 = lo(1), y1 = hi(1), z0 = lo(2), z1 = hi(2); for (let x = lo(0), x1 = hi(0); x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) if (does(key(x, y, z))) return; };
  units.forEach((u, n) => { for (let i = 0; i < u.tris.length; i += 9) { all.add(u.tris, i, n); cells(u.tris, i, SIDE + 1, (k) => { about.add(k); return false; }); } });
  // where somebody stands before what is new, once for every 40 cm. (`fresh`: how many triangles are new)
  const fresh = all.many, spots = new Map<string, [number, number, number]>(), asked = new Set<string>(), step = .4;
  // (of all that was solid only what lies near something new)
  for (const s of solid) for (let i = 0; i < s.length; i += 9) cells(s, i, 0, (k) => { if (!about.has(k)) return false; old.add(s, i, -1); all.add(s, i, -1); return true; });
  for (let f = 0; f < fresh; f++) {
    const t = all.t, i = f * 9, l = Math.hypot(all.n[f * 3]!, all.n[f * 3 + 2]!); if (l < .7) continue; const nx = all.n[f * 3]! / l, nz = all.n[f * 3 + 2]! / l, low = Math.min(t[i + 1]!, t[i + 4]!, t[i + 7]!), high = Math.max(t[i + 1]!, t[i + 4]!, t[i + 7]!);
    let long = 0; for (let k = 0; k < 9; k += 3) long = Math.max(long, Math.hypot(t[i + k]! - t[i + (k + 3) % 9]!, t[i + k + 2]! - t[i + (k + 3) % 9 + 2]!)); const s = Math.max(1, Math.ceil(long / step));
    for (let a = 0; a <= s; a++) for (let b = 0; a + b <= s; b++) {
      const at = (k: number): number => t[i + k]! + (t[i + 3 + k]! - t[i + k]!) * a / s + (t[i + 6 + k]! - t[i + k]!) * b / s, px = at(0) + nx * BEFORE, pz = at(2) + nz * BEFORE, name = `${Math.round(px / step)} ${Math.round(pz / step)} `, once = `${name}${Math.round(low * 2)} ${Math.round(high * 2)}`; if (asked.has(once)) continue; asked.add(once);
      for (const y of old.floors(px, pz, low - CHEST, high - KNEE)) { const k = name + Math.round(y / .3); if (!spots.has(k)) spots.set(k, [px, y, pz]); }
    }
  }
  let pinched = 0; const free = new Set<number>(); const most = FREE + .15;
  for (const [x, y, z] of spots.values()) {
    // (most places are wide enough with all of it: then nobody has to ask how it was before)
    // (and whoever stands where one of them came by gets out the same way)
    const level = Math.round(y / .1), here = (q: number): number => key(Math.round((x + Math.floor(q / N) * C - SIDE) / .3), level, Math.round((z + q % N * C - SIDE) / .3)); if (free.has(here((N * N - 1) / 2))) continue;
    let now = field(all, x, y, z, most, gone); if (deepest(now.d) < .15 || out(now.d, now.d, FREE, (q) => free.add(here(q)))?.length === 0) continue;
    const before = field(old, x, y, z, most).d; let need = 0; for (const n of [FREE, .33, .3, .27, .24, .2, .15]) if (out(before, null, n)) { need = n; break; } if (!need) continue;
    for (let first = true; ; first = false) {
      const shut = new Map<number, number>(); for (const c of out(before, now.d, need) ?? []) shut.set(now.who[c]!, (shut.get(now.who[c]!) ?? 0) + 1); if (!shut.size) break; if (first) pinched++;
      // (one at a time, what is most in their way: with it gone the rest may be wide enough)
      gone.add([...shut].reduce((a, b) => (b[1] > a[1] ? b : a))[0]); now = field(all, x, y, z, most, gone);
    }
  }
  told['stood before it'] = spots.size; told['would have been shut in'] = pinched; told['stays open for them'] = gone.size; return gone;
}
/** The same triangles seen from behind */
export function backs(tris: ArrayLike<number>): Float32Array { const out = new Float32Array(tris.length); for (let i = 0; i < tris.length; i += 9) for (let k = 0; k < 9; k++) out[i + k] = tris[i + (k + 3 * (k < 3 ? 0 : k < 6 ? 1 : -1))]!; return out; }
/** In pieces a metre wide that give way by themselves */
export function pieces(tris: ArrayLike<number>): { tris: number[] }[] {
  const all = new Map<string, { tris: number[] }>(); for (let i = 0; i < tris.length; i += 9) { const k = [0, 1, 2].map((a) => Math.floor((tris[i + a]! + tris[i + 3 + a]! + tris[i + 6 + a]!) / 3)).join(' '); let u = all.get(k); if (!u) all.set(k, (u = { tris: [] })); for (let v = 0; v < 9; v++) u.tris.push(tris[i + v]!); } return [...all.values()];
}
