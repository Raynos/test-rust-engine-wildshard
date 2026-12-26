// The clefts under and between the cliff pieces. The room only drew them; here they are solid, and where one leans over the land or two
// of them meet, a body fits into gaps that people don't get out of again. This finds every such gap and lays stone into it that isn't
// drawn: under a leaning rock up to the rock, so that nobody gets in, and under open sky like water, up to where it would run over.
//
// How: the land and the cliffs are cut into square columns, and each column's air into the stretches in which a whole body has room.
// Whoever is in one stands on its lowest place. From each they run to all eight sides, then with a jump each, as the count in
// crates/physics/examples/stroll.rs does it (HOLDS=1). Whoever isn't 3 m away by then is held. Against the real walker, on 549 starts:
// of 207 that were held this finds 180, and it takes 154 for held that get away after all.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3, type Matrix4 } from 'three';
import { solid } from '@engine2/sdk';

/** Metres a side of a column. The body, the steepest slope and the step are the walker's own (crates/physics/src/walker.rs). */
const G = 0.1, RADIUS = 0.3, TALL = 1.8, SLOPE = 1.19, STEP = 0.5;
/** Heights that a jump is tried at: under a low rock it ends sooner. And metres that are away. */
const HOPS = [1.1, 0.8, 0.5, 0.25], AWAY = 3;
/** Columns that somebody runs through in the time each side is tried for, and columns round a cliff that are looked at, too. */
const RUNS = 45, ROUND = 15;
/** Under a roof lower than this over the floor a gap is closed, up to the roof. A gap of more square metres is a place: it is only told. */
const ROOF = 4, LARGEST = 40;
/** Columns that a crack goes on for beside where somebody has room. */
const CRACK = 4;
/** How far under its rim a gap in the open is filled, time after time: first so that a jump leads out, and up to the rim if it still holds
 * people. Each stone may make a new gap beside it, too, so it is looked again each time. */
const UNDER = [0.8, 0.8, 0.4, 0.4, 0, 0, 0];
/** Gaps that are left as they are, by a place in them at the feet: with stone in them the walker was held more often than without, by the count
 * of crates/physics/examples/stroll.rs. The way people are reckoned here is only nearly theirs. */
const LEAVE: [number, number, number][] = [
  [92, 6.1, -226], [93.4, 5.8, -224.7], [92.5, 9.3, -224.5], [94, 10.1, -225.1], [-221.4, 37, -153.6], [-82.6, 23.2, -157.4], [-99.3, 19.6, -128.2], [-213.3, 37.8, -139.5],
  [-134.9, 34.2, -207.6], [-137, 36, -205.8], [-190.2, 20.9, -101], [-192.3, 22.5, -100.7],
];
/** Where the walker hung between steep faces though it should get away by the reckoning below: the feet, from the same count, and how far over
 * them the stone goes, for whoever stands on it to get away. */
const HUNG: [number, number, number, number][] = [
  [-222.29, 34.25, -150.94, 0.6], [-187.38, 20.03, -99.93, 0.6], [-138.34, 35.26, -204.83, 0.6], [-165, 54.69, -103.12, 0.6],
];
/** The columns that a round body reaches into, and how far up from its feet its edge is there. */
const REACH: [number, number, number][] = [];
for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const d = Math.hypot(u, v) * G; if (d <= RADIUS + 1e-6) REACH.push([u, v, RADIUS - Math.sqrt(Math.max(0, RADIUS * RADIUS - d * d))]); }

export interface Rock { geometry: BufferGeometry; matrix: Matrix4 }
export interface Gap { at: [number, number, number]; m2: number; deep: number; how: 'closed' | 'filled' | 'too large' | 'left' | 'left alone' }
export interface Clefts { stone: Mesh | null; gaps: Gap[]; boxes: number; lost: number; back: number; tight: number }
/** What a box may cover in one column: its bottom and its top, each from and to. */
type Room = [number, number, number, number];

/** `half`: half the square that is looked at. `ground`: the land's height. Gives the stone to lay, and tells of every gap. */
export function closeClefts(rocks: Rock[], half: number, ground: (x: number, z: number) => number): Clefts {
  const N = Math.ceil(2 * half / G), key = (i: number, j: number): number => j * N + i, spans = new Map<number, number[]>();
  const put = (i: number, j: number, low: number, high: number): void => { if (i < 0 || j < 0 || i >= N || j >= N) return; const k = key(i, j), s = spans.get(k); if (s) s.push(low, high); else spans.set(k, [low, high]); };

  // ---- the cliffs' faces, column by column ----
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const { geometry, matrix } of rocks) {
    const p = geometry.getAttribute('position'), idx = geometry.index, n = idx ? idx.count : p.count;
    for (let t = 0; t < n; t += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k).applyMatrix4(matrix));
      const poly = [a, b, c].map((v) => [(v.x + half) / G, v.y, (v.z + half) / G]);
      const j0 = Math.floor(Math.min(...poly.map((v) => v[2]))), j1 = Math.floor(Math.max(...poly.map((v) => v[2])));
      for (let j = j0; j <= j1; j++) {
        const row = cut(cut(poly, 2, j, 1), 2, j + 1, -1); if (row.length < 2) continue;
        const i0 = Math.floor(Math.min(...row.map((v) => v[0]))), i1 = Math.floor(Math.max(...row.map((v) => v[0])));
        for (let i = i0; i <= i1; i++) {
          const one = cut(cut(row, 0, i, 1), 0, i + 1, -1); if (!one.length) continue;
          let low = Infinity, high = -Infinity; for (const v of one) { low = Math.min(low, v[1]); high = Math.max(high, v[1]); }
          put(i, j, low, high);
        }
      }
    }
  }
  // Which columns to look at: those with rock, and some round them.
  const near = new Uint8Array(N * N);
  for (const k of spans.keys()) { const i = k % N, j = (k - i) / N; for (let v = Math.max(0, j - ROUND); v <= Math.min(N - 1, j + ROUND); v++) near.fill(1, key(Math.max(0, i - ROUND), v), key(Math.min(N - 1, i + ROUND), v) + 1); }
  const land = new Float32Array(N * N).fill(NaN), highest = (i: number, j: number): number => { const k = key(i, j); if (Number.isNaN(land[k])) land[k] = ground((i + 0.5) * G - half, (j + 0.5) * G - half); return land[k]; };

  // ---- where a body has room ----
  // Each stretch: the height of the feet at its lowest and at its highest place.
  const first = new Int32Array(N * N).fill(-1), count = new Uint8Array(N * N), low: number[] = [], high: number[] = [], col: number[] = [];
  for (let k = 0; k < near.length; k++) {
    if (!near[k]) continue;
    const i = k % N, j = (k - i) / N, no: [number, number][] = [];
    let from0 = -Infinity;
    for (const [du, dv, e] of REACH) {
      const u = i + du, v = j + dv; if (u < 0 || v < 0 || u >= N || v >= N) continue;
      from0 = Math.max(from0, highest(u, v) - e);
      const s = spans.get(key(u, v)); if (s) for (let q = 0; q < s.length; q += 2) no.push([s[q] - TALL + e, s[q + 1] - e]);
    }
    no.push([-Infinity, from0]);
    no.sort((p, q) => p[0] - q[0]); let to = -Infinity; first[k] = low.length;
    for (const [from, till] of no) { if (from > to + 0.02 && to > -Infinity) { low.push(to); high.push(from); col.push(k); count[k]++; } to = Math.max(to, till); }
    low.push(to); high.push(Infinity); col.push(k); count[k]++;
  }
  const M = low.length, floor = Float64Array.from(low), top = Float64Array.from(high), AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
  const LONG = AROUND.map(([u, v]) => Math.hypot(u, v) * G), DEAD = 1e9;
  const beside = (n: number, d: number, take: (m: number) => void): void => { const k = col[n], i = k % N, j = (k - i) / N, u = i + AROUND[d][0], v = j + AROUND[d][1]; if (u < 0 || v < 0 || u >= N || v >= N) return; const q = key(u, v); for (let m = first[q], e = m + count[q]; m >= 0 && m < e; m++) take(m); };
  /** Whether a body gets from one stretch into the one beside it, at the feet's height it has there. */
  const opens = (n: number, m: number): boolean => Math.max(floor[n], floor[m]) <= Math.min(top[n], top[m]);
  /** Not in a wedge: on each of the two axes the floor goes on to at least one side without rising steeply. */
  const stands = (n: number): boolean => [[0, 1], [2, 3]].every((axis) => axis.some((d) => { let good = false; beside(n, d, (m) => { good ||= opens(n, m) && floor[m] - floor[n] <= SLOPE * G + 0.01; }); return good; }));
  const flat = (n: number): boolean => { let even = 0; for (let d = 0; d < 4; d++) beside(n, d, (m) => { if (opens(n, m) && Math.abs(floor[m] - floor[n]) <= SLOPE * G) even++; }); return even >= 2; };
  /** How steeply it goes down from a stretch, at its steepest. Where nobody can stand they slide, and that way only. */
  const steep = new Float32Array(M).fill(-1), falls = (n: number): number => { if (steep[n] < 0) { let most = 0; for (let d = 0; d < 8; d++) beside(n, d, (m) => { if (opens(n, m)) most = Math.max(most, (floor[n] - floor[m]) / LONG[d]); }); steep[n] = most; } return steep[n]; };
  const walks = (n: number, m: number, d: number): boolean => { if (!opens(n, m)) return false; const up = floor[m] - floor[n], most = falls(n); return most > SLOPE ? -up / LONG[d] >= 0.7 * most : up <= SLOPE * LONG[d] || up <= STEP && flat(m) && stands(n); };

  // ---- who gets away ----
  // AROUND's number of each eighth of a circle, from x to z.
  const eighth = AROUND.map(([u, v]) => (Math.round(Math.atan2(v, u) / (Math.PI / 4)) + 8) % 8), sideOf = Array.from({ length: 8 }, (_, e) => eighth.indexOf(e));
  const highest1 = (n: number, d: number, good: (m: number) => boolean): number => { let best = -1; beside(n, d, (m) => { if (good(m) && (best < 0 || floor[m] > floor[best])) best = m; }); return best; };
  /** Slides down from where nobody can stand. */
  const rest = (n: number): number => { for (let q = 0; q < 60 && falls(n) > SLOPE; q++) { let to = -1, most = SLOPE; for (let d = 0; d < 8; d++) beside(n, d, (m) => { const down = (floor[n] - floor[m]) / LONG[d]; if (opens(n, m) && down > most) { most = down; to = m; } }); if (to < 0) break; n = to; } return n; };
  const edge = (k: number): boolean => { const i = k % N; return i === 0 || i === N - 1 || k < N || k >= N * (N - 1) || !near[k - 1] || !near[k + 1] || !near[k - N] || !near[k + N]; };
  const held = (start: number): boolean => {
    let n = rest(start); const i0 = col[n] % N, j0 = Math.floor(col[n] / N), off = (m: number): boolean => { const k = col[m], i = k % N; return Math.hypot(i - i0, (k - i) / N - j0) * G > AWAY || edge(k); };
    for (let t = 0; t < 16; t++) {
      const e = t % 8; let steps = RUNS;
      if (t >= 8) {
        const hop = HOPS.find((h) => top[n] >= floor[n] + h);
        if (hop !== undefined) for (const up = floor[n] + hop; steps > 0; steps--) {
          let m = -1; for (const w of [0, 1, 7]) { m = highest1(n, sideOf[(e + w) % 8], (q) => floor[q] <= up && top[q] >= up); if (m >= 0) break; }
          if (m < 0) break; n = m; if (off(n)) return false;
        }
        n = rest(n);
      }
      for (; steps > 0; steps--) {
        let m = -1; for (const w of [0, 1, 7]) { const d = sideOf[(e + w) % 8]; m = highest1(n, d, (q) => walks(n, q, d)); if (m >= 0) break; }
        if (m < 0) break; n = rest(m); if (off(n)) return false;
      }
    }
    return true;
  };
  // Who gets there at all, with a jump or a fall, from the land round the cliffs.
  const came = new Uint8Array(M), todo: number[] = [];
  for (let n = 0; n < M; n++) if (top[n] === Infinity && edge(col[n])) { came[n] = 1; todo.push(n); }
  while (todo.length) { const n = todo.pop()!; for (let d = 0; d < 8; d++) beside(n, d, (m) => { if (!came[m] && opens(n, m) && floor[m] - floor[n] <= HOPS[0]) { came[m] = 1; todo.push(m); } }); }

  // ---- the stone ----
  const gaps: Gap[] = [], lay = new Map<number, Room[]>(), was = Float64Array.from(floor), walked = new Uint8Array(M);
  /** Stone in one column takes the room of every body that would reach into it. */
  const block = (k: number, from: number, to: number): void => {
    const i = k % N, j = (k - i) / N;
    for (const [du, dv, e] of REACH) {
      const u = i + du, v = j + dv; if (u < 0 || v < 0 || u >= N || v >= N) continue; const q = key(u, v), lo = from - TALL + e, hi = to - e;
      for (let n = first[q], end = n + count[q]; n >= 0 && n < end; n++) {
        if (hi <= floor[n] || lo >= top[n]) continue;
        if (lo <= floor[n] + 0.02 || top[n] === Infinity) { floor[n] = hi; if (hi > top[n] - 0.02) { floor[n] = DEAD; top[n] = -DEAD; } } else top[n] = lo;
      }
    }
  };
  const put1 = (k: number, room: Room): void => { const list = lay.get(k); if (list) list.push(room); else lay.set(k, [room]); };
  const raw = (k: number): [number, number][] => { const s = spans.get(k) ?? [], list: [number, number][] = [[-Infinity, highest(k % N, Math.floor(k / N))]], out: [number, number][] = []; for (let q = 0; q < s.length; q += 2) list.push([s[q], s[q + 1]]); list.sort((p, q) => p[0] - q[0]); let to = -Infinity; for (const [from, till] of list) { if (to > -Infinity && from > to) out.push([to, from]); to = Math.max(to, till); } out.push([to, Infinity]); return out; };
  // First the spots where the walker itself hung: each gets a stone to stand on, or is filled up to the rock over it.
  for (const [x, y, z, over] of HUNG) for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) {
    const i = Math.floor((x + half) / G) + u, j = Math.floor((z + half) / G) + v, k = key(i, j); if (Math.hypot(u, v) * G > 0.5) continue;
    const air = raw(k).find(([a1, b1]) => a1 <= y + 0.9 && b1 >= y + 0.9); if (!air) continue;
    const [a1, b1] = air, shut = b1 < y + TALL + 1.2, to = shut ? b1 : y + over; if (to < a1 + 0.02) continue;
    put1(k, shut ? [a1 - 0.5, a1 - 0.02, to + 0.02, to + 0.6] : [a1 - 0.5, a1 - 0.02, to - 0.01, to + 0.01]); block(k, a1, to);
  }
  // Squares of 3.2 m, to look again only where something was laid.
  const T = 32, W = Math.ceil(N / T); let look = new Uint8Array(W * W).fill(1);
  const is = new Uint8Array(M);
  for (let time = 0; time < UNDER.length; time++) {
    const again = new Uint8Array(W * W); steep.fill(-1); is.fill(0); let laid = 0;
    const looked = (n: number): boolean => came[n] === 1 && floor[n] < DEAD && look[Math.floor(col[n] / N / T) * W + Math.floor(col[n] % N / T)] === 1 && !edge(col[n]);
    for (let n = 0; n < M; n++) if (looked(n) && falls(n) <= SLOPE) { if (held(n)) is[n] = 1; else if (time === 0) walked[n] = 1; }
    for (let n = 0; n < M; n++) if (looked(n) && falls(n) > SLOPE && is[rest(n)] === 1) is[n] = 2;
    for (let s = 0; s < M; s++) {
      if (!is[s] || floor[s] === DEAD) continue;
      const all = [s], mine = new Set([s]); let rim = Infinity, bottom = Infinity, x = 0, z = 0, roof = 0, rests = 0; is[s] = 0;
      for (let q = 0; q < all.length; q++) for (let d = 0; d < 8; d++) beside(all[q], d, (m) => { if (is[m] && floor[m] < DEAD && opens(all[q], m)) { is[m] = 0; mine.add(m); all.push(m); } });
      for (const n of all) {
        bottom = Math.min(bottom, floor[n]); x += col[n] % N; z += Math.floor(col[n] / N); if (falls(n) <= SLOPE) { rests++; roof = Math.max(roof, top[n] - floor[n]); }
        for (let d = 0; d < 8; d++) beside(n, d, (m) => { if (!mine.has(m) && opens(n, m)) rim = Math.min(rim, Math.max(floor[n], floor[m])); });
      }
      const m2 = all.length * G * G, spill = rim - UNDER[time], close = rim === Infinity || rests > 0 && roof < ROOF, at: Gap['at'] = [(x / all.length + 0.5) * G - half, bottom, (z / all.length + 0.5) * G - half], rooms: [number, Room][] = []; let deep = 0;
      if (all.some((n) => { const xn = (col[n] % N + 0.5) * G - half, zn = (Math.floor(col[n] / N) + 0.5) * G - half; return LEAVE.some(([lx, ly, lz]) => Math.hypot(lx - xn, lz - zn) < 0.8 && Math.abs(ly - was[n]) < 1.5); })) { if (time === 0) gaps.push({ at, m2, deep, how: 'left alone' }); continue; }
      if (m2 > LARGEST) { if (time === 0) gaps.push({ at, m2, deep, how: 'too large' }); continue; }
      for (const n of all) {
        const low1 = floor[n];
        if (close) { if (top[n] - low1 >= ROOF) continue; rooms.push([col[n], [low1 - 0.5, low1 - 0.02, Math.max(top[n] + 0.05, low1 + 0.6), Math.max(top[n] + 1.2, low1 + 0.7)]]); deep = Math.max(deep, top[n] - low1); }
        else if (low1 < spill - 0.02) { rooms.push([col[n], [low1 - 0.5, low1 - 0.02, spill - 0.01, spill + 0.01]]); deep = Math.max(deep, spill - low1); }
      }
      for (const n of rooms.length ? rooms.map(([k]) => k) : all.map((q) => col[q])) { const i = Math.floor(n % N / T), j = Math.floor(n / N / T); for (let v = Math.max(0, j - 1); v <= Math.min(W - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(W - 1, i + 1); u++) again[v * W + u] = 1; }
      if (!rooms.length) { if (time === UNDER.length - 1) gaps.push({ at, m2, deep, how: 'left' }); continue; }
      gaps.push({ at, m2, deep, how: close ? 'closed' : 'filled' }); laid += rooms.length;
      for (const [k, room] of rooms) { put1(k, room); block(k, room[1], room[2]); }
    }
    if (!laid && UNDER[time] === 0) break; look = again;
  }
  // ---- stone that didn't help ----
  // Where most of what was laid in one piece still holds people, none of it stays: it may even hold those that the bare cleft let go.
  const rests = new Map<number, number>(), piece = new Set<number>(); let back = 0; steep.fill(-1);
  for (let n = 0; n < M; n++) if (came[n] && floor[n] < DEAD && lay.has(col[n]) && floor[n] > was[n] + 0.02) rests.set(col[n], n);
  for (const k0 of [...rests.keys()]) {
    if (piece.has(k0)) continue; const all = [k0]; piece.add(k0);
    for (let q = 0; q < all.length; q++) for (const o of [1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N]) { const k = all[q] + o; if (rests.has(k) && !piece.has(k) && Math.abs(floor[rests.get(k)!] - floor[rests.get(all[q])!]) < 0.3) { piece.add(k); all.push(k); } }
    let holds1 = 0; for (const k of all) if (held(rests.get(k)!)) holds1++;
    if (holds1 * 2 > all.length) { back += all.length * G * G; for (const k of all) lay.delete(k); }
  }

  // ---- the cracks beside what was closed ----
  // A body is a little narrower than the columns say, and wedges itself into cracks that count as shut here. Under a rock they are filled,
  // as far as nobody who stands anywhere by the count above comes near.
  const been = new Map<number, Set<number>>(), cracks: [number, [number, number]][] = []; let wave: [number, [number, number]][] = [], tight = 0;
  const fresh = (k: number, a1: number): boolean => { let s = been.get(k); if (!s) been.set(k, s = new Set()); if (s.has(a1)) return false; s.add(a1); return true; };
  for (let n = 0; n < M; n++) if (came[n] && floor[n] === DEAD && was[n] < DEAD && !edge(col[n])) for (const air of raw(col[n])) if (air[0] <= was[n] + 0.9 && air[1] >= was[n] + 0.9 && fresh(col[n], air[0])) wave.push([col[n], air]);
  for (let step = 0; step < CRACK; step++) {
    const next: typeof wave = [];
    for (const [k, air] of wave) for (const o of [1, -1, N, -N]) { const q = k + o; if (!near[q]) continue; for (const b1 of raw(q)) if (Math.min(air[1], b1[1]) - Math.max(air[0], b1[0]) > 1.2 && fresh(q, b1[0])) { next.push([q, b1]); cracks.push([q, b1]); } }
    wave = next;
  }
  for (const [k, [a1, b1]] of cracks) {
    if (b1 - a1 > ROOF || b1 - a1 < TALL - 0.2) continue; const i = k % N, j = (k - i) / N; let free = true;
    for (const [du, dv] of REACH) { const u = i + du, v = j + dv; if (u < 0 || v < 0 || u >= N || v >= N) continue; const q = key(u, v); for (let n = first[q], e = n + count[q]; n >= 0 && n < e; n++) if (came[n] && floor[n] < DEAD && floor[n] < b1 && top[n] + TALL > a1) free = false; }
    if (!free) continue; tight += G * G; put1(k, [a1 - 0.5, a1 - 0.02, b1 + 0.02, b1 + 0.6]);
  }

  let lost = 0; for (let n = 0; n < M; n++) if (walked[n] && lay.has(col[n]) && floor[n] > was[n] + 0.1) lost += G * G;

  // Columns side by side whose bottoms and tops agree become one box.
  const pos: number[] = [], index: number[] = []; let boxes = 0;
  const box = (i0: number, i1: number, j0: number, j1: number, from: number, to: number): void => {
    const o = pos.length / 3, x0 = i0 * G - half, x1 = (i1 + 1) * G - half, z0 = j0 * G - half, z1 = (j1 + 1) * G - half; boxes++;
    for (const y of [from, to]) pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    for (const [p, q, r, s] of [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) index.push(o + p, o + q, o + r, o + p, o + r, o + s);
  };
  const both = (p: Room, q: Room): Room | null => { const r: Room = [Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.min(p[3], q[3])]; return r[0] <= r[1] && r[2] <= r[3] && r[0] < r[2] - 0.05 ? r : null; };
  const used = new Set<Room>();
  for (const k of [...lay.keys()].sort((p, q) => p - q)) for (const one of lay.get(k)!) {
    if (used.has(one)) continue; used.add(one); let room = one, wide = 1, long = 1;
    const joins = (at: number): { room: Room; next: Room } | null => { for (const o of lay.get(at) ?? []) if (!used.has(o)) { const r = both(room, o); if (r) return { room: r, next: o }; } return null; };
    for (; (k + wide) % N !== 0; wide++) { const found = joins(k + wide); if (!found) break; room = found.room; used.add(found.next); }
    for (; ; long++) {
      const kept = room, row: Room[] = []; for (let u = 0; u < wide; u++) { const found = joins(k + long * N + u); if (!found) break; room = found.room; row.push(found.next); }
      if (row.length < wide) { room = kept; break; } for (const o of row) used.add(o);
    }
    box(k % N, k % N + wide - 1, Math.floor(k / N), Math.floor(k / N) + long - 1, room[1], room[2]);
  }
  if (!boxes) return { stone: null, gaps, boxes, lost, back, tight };
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index);
  const stone = solid(new Mesh(g, new MeshBasicMaterial()), { surface: 'stone', always: true }); stone.name = 'stone in the clefts'; stone.visible = false;
  return { stone, gaps, boxes, lost, back, tight };
}

/** A stone as high as `from` to `to`, over corners `[x, z]` that go round as x turns to z. It isn't drawn. */
export function stone(name: string, corners: [number, number][], from: number, to: number): Mesh {
  const n = corners.length, pos = [from, to].flatMap((y) => corners.flatMap(([x, z]) => [x, y, z])), index: number[] = [];
  for (let i = 1; i < n - 1; i++) index.push(0, i, i + 1, n, n + i + 1, n + i);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; index.push(i, n + i, n + j, i, n + j, j); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index);
  const m = solid(new Mesh(g, new MeshBasicMaterial()), { surface: 'stone', always: true }); m.name = name; m.visible = false; return m;
}

/** What of a flat shape lies on one side of a line: `side` 1 keeps what is over `at` on that axis, -1 what is under it. */
function cut(poly: number[][], axis: 0 | 2, at: number, side: 1 | -1): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], dp = (p[axis] - at) * side, dq = (q[axis] - at) * side;
    if (dp >= 0) out.push(p);
    if (dp > 0 && dq < 0 || dp < 0 && dq > 0) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
  }
  return out;
}
