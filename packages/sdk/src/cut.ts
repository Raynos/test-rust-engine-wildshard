// Cards with a cut-out picture, cut along what the picture shows. From some way off the engine draws every surface from
// its points alone, without pictures, so an uncut card stands there as a whole dark board. The outline never cuts into
// anything the picture shows, so near by nothing changes. docs: README, "Cards with a cut-out picture".
import { cutout, lanes, Mips, type Cutout, type Reader } from './alpha.ts';
import type { RawMesh } from './geometry.ts';
import { FULL, schedule, sized, type LeafSteps } from './leaves.ts';
import { areaOf, clip, ears, fatten, fit, grow, insert, trace, type P2 } from './outline.ts';
import type { Instances, Material, Mesh, Pack, PackData } from './pack.ts';
import { INPUTS } from '../../shader/src/tape.ts';

/** Metres in one pixel where the pictures are gone: 240 m off on 1,964 rows, 90 m off on 720. */
const PIXEL = 0.141;
/** Up to where a copy must stand to be drawn from its points at all: 60 m on 720 rows. */
const NEAREST = 60;
/**
 * Most triangles in a card. In a crowd, cards stand behind cards: 4 triangles take away nearly half of each, and 14 only a
 * few parts in a hundred more. A card that already has more keeps its number. A card on its own is seen against the sky, so it gets enough for its shape.
 */
const CROWD = 4, ALONE = 16;
/** How far a bent card may move from its old surface, as a share of its size. */
const BEND = 0.03;
/** In a crowd, cards of which more than this shows are no boards. */
const MOSTLY = 0.6;
/** More cards than this in one shape are a crowd. */
const MANY = 8;
/** A corner that saves fewer pixels of board than this is dropped. */
const WORTH = 3;
/** Shapes with more triangles than this in one piece are no cards. */
const PIECE = 64;
/** Cells along a card's longer side. */
const CELLS = 160;

export interface CutRow { mesh: string; material: string; copies: number; cards: number; cut: number; before: number; after: number; /** Share of the cards' area that shows, and that is left. */ shows: number; left: number; full: number; /** It was found to be a crown of loose cards, and got leaf steps. */ crown: boolean; why: string }

/** Triangles that lie flat together, their border, and the points in the middle that must stay. */
interface Facet { tris: number[]; round: P2[]; keep: P2[] }
/** One number of a point that the alpha reads: number `k` of `size` in a list, put into lane `at`. */
interface Lane { list: Float32Array; size: number; k: number; at: number }
interface Outline { pieces: P2[][]; shows: number }

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;

/** Every number a point carries, one after another: place, normal, uv, colour, extras. */
function layout(raw: RawMesh): { list: Float32Array; size: number }[] {
  return [{ list: raw.pos, size: 3 }, { list: raw.nrm, size: 3 }, { list: raw.uv!, size: 2 }, ...(raw.col ? [{ list: raw.col, size: 4 }] : []), ...raw.extra.map((e) => ({ list: e.data, size: e.size }))];
}

/** Connected pieces, as lists of triangles in their old order. Points at one place with one uv count as one. */
function piecesOf(raw: RawMesh): number[][] {
  const count = raw.pos.length / 3, same = new Map<string, number>(), first = new Int32Array(count), up = new Int32Array(count).map((_, i) => i);
  for (let i = 0; i < count; i++) {
    const key = `${raw.pos[i * 3]},${raw.pos[i * 3 + 1]},${raw.pos[i * 3 + 2]},${raw.uv![i * 2]},${raw.uv![i * 2 + 1]}`, at = same.get(key);
    if (at === undefined) same.set(key, i);
    first[i] = at ?? i;
  }
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < raw.idx.length; t += 3) for (const k of [1, 2]) { const a = root(first[raw.idx[t]]), b = root(first[raw.idx[t + k]]); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); }
  const out = new Map<number, number[]>();
  for (let t = 0; t < raw.idx.length / 3; t++) { const r = root(first[raw.idx[t * 3]]), list = out.get(r); if (list) list.push(t); else out.set(r, [t]); }
  return [...out.values()];
}

/** Where a uv lies in a triangle, as shares of its corners. */
function shares(uv: Float32Array, idx: Uint32Array, t: number, u: number, v: number): [number, number, number] {
  const a = idx[t * 3] * 2, b = idx[t * 3 + 1] * 2, c = idx[t * 3 + 2] * 2, bu = uv[b] - uv[a], bv = uv[b + 1] - uv[a + 1], cu = uv[c] - uv[a], cv = uv[c + 1] - uv[a + 1], det = bu * cv - bv * cu;
  const s = ((u - uv[a]) * cv - (v - uv[a + 1]) * cu) / det, r = (bu * (v - uv[a + 1]) - bv * (u - uv[a])) / det;
  return [1 - s - r, s, r];
}

/** Joins a piece's triangles where they lie flat and the picture runs straight on, and only into convex shapes. */
function facetsOf(raw: RawMesh, tris: readonly number[], all: { list: Float32Array; size: number }[], size: number, loose: boolean): Facet[] {
  const { idx } = raw, uv = raw.uv!, corner = (t: number, k: number): P2 => [uv[idx[t * 3 + k] * 2], uv[idx[t * 3 + k] * 2 + 1]];
  const runs = (t: number, v: number, from: number, to: number): boolean => {
    const s = shares(uv, idx, t, uv[v * 2], uv[v * 2 + 1]);
    return all.slice(from, to).every(({ list, size: n }, which) => { for (let j = 0; j < n; j++) if (!near(s[0] * list[idx[t * 3] * n + j] + s[1] * list[idx[t * 3 + 1] * n + j] + s[2] * list[idx[t * 3 + 2] * n + j], list[v * n + j], from + which === 0 ? size * 2e-3 : 1e-2)) return false; return true; });
  };
  const straight = (t: number, o: number): boolean => loose || [0, 1, 2].every((k) => runs(t, idx[o * 3 + k], 0, 1));
  const ccw = (t: number): P2[] => { const p = [corner(t, 0), corner(t, 1), corner(t, 2)]; return areaOf(p) < 0 ? p.reverse() : p; };
  const left = tris.slice(), out: Facet[] = [];
  while (left.length) {
    const t = left.shift()!, flip = areaOf([corner(t, 0), corner(t, 1), corner(t, 2)]) < 0, group = [t];
    for (let i = left.length - 1; i >= 0; i--) if ((areaOf([corner(left[i], 0), corner(left[i], 1), corner(left[i], 2)]) < 0) === flip && straight(t, left[i])) group.push(...left.splice(i, 1));
    // The hull of the group is the group itself only if it is convex, without gaps.
    const hull = hullOf(group.flatMap(ccw)), own = group.reduce((s, q) => s + areaOf(ccw(q)), 0);
    if (!near(areaOf(hull), own, own * 1e-4)) { for (const q of group) out.push({ tris: [q], round: ccw(q), keep: [] }); continue; }
    // A point inside, such as the raised middle of a leaf, stays if its normal or colour differs from its surroundings'.
    const keep = new Map<string, P2>();
    for (const q of group) for (let k = 0; k < 3; k++) {
      const p = corner(q, k), border = hull.some((a, i) => { const b = hull[(i + 1) % hull.length]; return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < own * 1e-3; });
      if (!border && !group.every((o) => [0, 1, 2].every((j) => runs(q, idx[o * 3 + j], loose ? 0 : 1, all.length)))) keep.set(p.join(), p);
    }
    out.push({ tris: group, round: hull, keep: [...keep.values()] });
  }
  return out;
}
function hullOf(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (list: P2[]): P2[] => {
    const h: P2[] = [];
    for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop(); h.push(q); }
    return h.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

export class Cutter {
  readonly rows: CutRow[] = [];
  #pack: Pack; #read: Reader; #mips = new Map<number, Mips>(); #alpha = new Map<number, Cutout | string>(); #found = new Map<string, Outline | string>(); #no = new Map<string, number>();
  constructor(pack: Pack, read: Reader) { this.#pack = pack; this.#read = read; }

  #picture = (i: number): Mips => {
    let m = this.#mips.get(i);
    if (!m) { const t = this.#pack.textures[i]; this.#mips.set(i, m = new Mips(this.#read.u8(t.rgba, 4), t.w, t.h, t.srgb, t.wrap === 'repeat')); }
    return m;
  };
  #cutout(material: number): Cutout | string {
    let c = this.#alpha.get(material);
    if (c === undefined) {
      c = cutout(this.#pack, this.#pack.materials[material], this.#picture);
      const odd = typeof c === 'string' ? undefined : ['pos', 'origin', 'view', 'sun', 'sky', 'air', 'ddx_pos', 'ddy_pos', 'zone'].find((k) => (c as Cutout).reads.has(k));
      if (odd) c = `what it shows depends on ${odd}`;
      // Without a picture, and with numbers that differ from card to card, each would need an outline of its own.
      else if (typeof c !== 'string' && !c.size && c.lanes.size) c = 'its shader draws each card differently, without a picture';
      this.#alpha.set(material, c);
    }
    return c;
  }

  /**
   * How much of a shape's cards shows, by area, or null when its material can't tell: from 150 m, or from as much
   * farther as it takes until a material that comes in with distance is there.
   */
  fill(raw: RawMesh, material: number): number | null {
    const m = this.#pack.materials[material];
    if (m.alpha === 'opaque') return 1;
    const c = m.alpha === 'mask' && raw.uv ? this.#cutout(material) : '';
    if (typeof c === 'string') return null;
    const looks = [150, 300, 600, 1200, 2400].map((dist) => this.#shown(raw, c, m.cutoff ?? 0.5, dist));
    return looks.find((f, i) => f > 0.02 && f >= (looks[i + 1] ?? 0) * 0.8) ?? null;
  }
  #shown(raw: RawMesh, c: Cutout, cutoff: number, dist: number): number {
    const each = this.#varying(raw, Array.from({ length: raw.idx.length / 3 }, (_, t) => t), c).each, l = lanes(), { idx, pos } = raw, uv = raw.uv!, count = idx.length / 3, some = Math.min(count, 600);
    l[INPUTS.dist[0]] = l[INPUTS.air[0]] = dist; l[INPUTS.seed[0]] = 0.5;
    let all = 0, on = 0;
    for (let i = 0; i < some; i++) {
      // Scattered, since every n-th triangle could be the same part of each leaf.
      const t = some === count ? i : Math.floor(((i * 0.6180339887) % 1) * count);
      const v = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], e = [0, 1, 2].map((k) => pos[v[1] * 3 + k] - pos[v[0] * 3 + k]), f = [0, 1, 2].map((k) => pos[v[2] * 3 + k] - pos[v[0] * 3 + k]);
      const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2, map = Math.abs(areaOf(v.map((p): P2 => [uv[p * 2], uv[p * 2 + 1]])));
      if (!(area > 0)) continue;
      l[INPUTS.ddx_uv[0]] = l[INPUTS.ddy_uv[0] + 1] = Math.sqrt(map / area) * dist * PIXEL / 240;
      for (let k = 0; k < 32; k++) {
        let a = ((k + 0.5) * 0.7548777) % 1, b = ((k + 0.5) * 0.5698403) % 1;
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        const s = [1 - a - b, a, b], mix = (list: Float32Array, size: number, at: number): number => s[0] * list[v[0] * size + at] + s[1] * list[v[1] * size + at] + s[2] * list[v[2] * size + at];
        l[INPUTS.uv[0]] = mix(uv, 2, 0); l[INPUTS.uv[0] + 1] = mix(uv, 2, 1);
        for (const { list, size, k: at, at: to } of each) l[to] = mix(list, size, at);
        all += area; if (c.alpha(l) >= cutoff) on += area;
      }
    }
    return all > 0 ? on / all : 0;
  }

  /** Counts why a card stays whole. */
  #keep(why: string): null { this.#no.set(why, (this.#no.get(why) ?? 0) + 1); return null; }

  /** The shape with its cards cut, or null when none was. `scale` is that of its largest copy. */
  cut(raw: RawMesh, material: number, scale: number, row: CutRow, each = 0): RawMesh | null {
    const c = this.#cutout(material);
    if (!raw.uv) { row.why = 'it has no uv'; return null; }
    if (typeof c === 'string') { row.why = c; return null; }
    const all = layout(raw), pieces = piecesOf(raw), stride = all.reduce((s, a) => s + a.size, 0), points: number[] = [], index: number[] = [], whole = (tris: readonly number[]): void => {
      const put = new Map<number, number>();
      for (const t of tris) for (let k = 0; k < 3; k++) { const v = raw.idx[t * 3 + k]; let at = put.get(v); if (at === undefined) { put.set(v, at = points.length / stride); for (const { list, size } of all) for (let j = 0; j < size; j++) points.push(list[v * size + j]); } index.push(at); }
    };
    row.cards = pieces.length; this.#no.clear();
    const plans = pieces.map((tris) => this.#plan(raw, tris, all, material, c, scale, Math.max(tris.length, each || pieces.length > MANY ? CROWD : ALONE)));
    // Loose leaves must all have the same number of triangles, so all are cut or none.
    const said = (): string => [...this.#no].sort((a, b) => b[1] - a[1]).map(([why, n]) => `${n} ${why}`).join(', ');
    const same = each ? Math.max(...plans.map((p) => p?.count ?? 0)) : 0;
    if (each && (pieces.some((p) => p.length !== each) || same > Math.max(CROWD, each))) { row.why = `its leaves share points, or need too many triangles (${same}); ${said()}`; return null; }
    let any = 0, shows = 0, left = 0;
    pieces.forEach((tris, i) => {
      const p = plans[i], pays = p && (each ? plans.some((q) => q?.pays) : p.pays);
      if (p) { shows += p.shows; left += pays ? p.left : p.area; }
      if (!p || !pays) {
        const from = index.length;
        whole(tris);
        if (each) { const own = index.splice(from); while (own.length / 3 < same) split(own, points, stride); index.push(...own); } // as many triangles as its neighbours
        return;
      }
      any++;
      const put = new Map<string, number>(), at: P2[] = [], tri: number[] = [];
      for (const { facet, polygon, list } of p.parts) {
        const mirrored = areaOf([0, 1, 2].map((k): P2 => [raw.uv![raw.idx[facet.tris[0] * 3 + k] * 2], raw.uv![raw.idx[facet.tris[0] * 3 + k] * 2 + 1]])) < 0;
        const ids = polygon.map(([u, v]) => {
          // The triangle it lies in, or the nearest: the one whose smallest share is largest.
          let own: [number, number, number] = [0, 0, 0], least = -Infinity, t = facet.tris[0];
          for (const q of facet.tris) { const s = shares(raw.uv!, raw.idx, q, u, v), low = Math.min(...s); if (low > least) { least = low; own = s; t = q; } }
          const made = all.flatMap(({ list: from, size }) => Array.from({ length: size }, (_, j) => Math.fround(own[0] * from[raw.idx[t * 3] * size + j] + own[1] * from[raw.idx[t * 3 + 1] * size + j] + own[2] * from[raw.idx[t * 3 + 2] * size + j])));
          const l = Math.sqrt(made[3] ** 2 + made[4] ** 2 + made[5] ** 2) || 1; for (const k of [3, 4, 5]) made[k] /= l;
          const key = [...made.slice(0, 3).map((x) => Math.round(x / p.size * 1e5)), Math.round(u * 1e5), Math.round(v * 1e5), ...made.slice(3, 6).map((x) => Math.round(x * 50))].join();
          let id = put.get(key);
          if (id === undefined) { put.set(key, id = points.length / stride); points.push(...made); at[id] = [u, v]; }
          return id;
        });
        for (const [a, b, d] of list) tri.push(ids[a], ids[mirrored ? d : b], ids[mirrored ? b : d]);
      }
      if (each) while (tri.length / 3 < same) split(tri, points, stride);
      index.push(...tri);
    });
    row.shows = shows; row.left = left; row.full = plans.reduce((s, p) => s + (p?.area ?? 0), 0);
    row.why = said();
    if (!any) return null;
    if (left > 0.88 * row.full) { row.why = `too little to take away; ${row.why}`; return null; }
    row.cut = any;
    const made = Float32Array.from(points), n = made.length / stride;
    let at = 0;
    const [pos, nrm, uv, ...rest] = all.map(({ size }) => { const list = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) list[i * size + j] = made[i * stride + at + j]; at += size; return list; });
    const col = raw.col ? rest.shift() : undefined;
    return { pos, nrm, uv, idx: Uint32Array.from(index), ...(col ? { col } : {}), extra: raw.extra.map((e, i) => ({ ...e, data: rest[i] })) };
  }

  #plan(raw: RawMesh, tris: readonly number[], all: { list: Float32Array; size: number }[], material: number, c: Cutout, scale: number, most: number) {
    if (tris.length > PIECE) return this.#keep('large');
    const { idx, pos } = raw, uv = raw.uv!, low: P2 = [Infinity, Infinity], high: P2 = [-Infinity, -Infinity];
    let metres = 0, map = 0;
    for (const t of tris) {
      const [a, b, d] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], e = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), f = [0, 1, 2].map((k) => pos[d * 3 + k] - pos[a * 3 + k]);
      metres += Math.sqrt((e[1] * f[2] - e[2] * f[1]) ** 2 + (e[2] * f[0] - e[0] * f[2]) ** 2 + (e[0] * f[1] - e[1] * f[0]) ** 2) / 2;
      const flat = Math.abs(areaOf([a, b, d].map((v): P2 => [uv[v * 2], uv[v * 2 + 1]])));
      if (!(flat > 1e-9)) return this.#keep('without a place on the picture');
      map += flat;
      for (const v of [a, b, d]) for (const k of [0, 1] as const) { low[k] = Math.min(low[k], uv[v * 2 + k]); high[k] = Math.max(high[k], uv[v * 2 + k]); }
    }
    metres *= scale * scale;
    const pixels = metres / (PIXEL * PIXEL);
    if (pixels < 4) return this.#keep('small');
    const size = Math.sqrt(metres) / scale, area = metres, varying = this.#varying(raw, tris, c);
    // One outline for each part of the picture, and for each fourfold step in size, as a larger card earns more corners.
    const grid = (p: P2[]): number[][] => p.map((q) => q.map((x) => Math.round(x * 2048))), step = Math.round(Math.log2(pixels) / 2);
    const attempt = (facets: Facet[]) => {
      const key = JSON.stringify([material, most, step, facets.map((f) => [grid(f.round), grid(f.keep)]), varying.key]);
      let line = this.#found.get(key);
      if (line === undefined) this.#found.set(key, line = this.#outline(raw, tris, facets, material, c, low, high, map, 4 ** step * PIXEL * PIXEL, varying.each, most));
      if (typeof line === 'string') return line;
      const parts = facets.flatMap((facet) => line.pieces.flatMap((loop) => { const polygon = clip(loop, facet.round), list = polygon.length > 2 ? ears(polygon) : []; if (!list.length) return []; for (const p of facet.keep) insert(polygon, list, p); return [{ facet, polygon, list: fatten(polygon, list) }]; }));
      return { parts, count: parts.reduce((s, p) => s + p.list.length, 0), shows: line.shows, share: parts.reduce((s, p) => s + p.list.reduce((q, [a, b, d]) => q + areaOf([p.polygon[a], p.polygon[b], p.polygon[d]]), 0), 0) / map };
    };
    // A bent card is first cut as one piece, its points taken from the old surface. If that moves it too far, facet by facet.
    const exact = facetsOf(raw, tris, all, size, false), one = exact.length > 1 ? facetsOf(raw, tris, all, size, true) : exact;
    let made = one.length === 1 && exact.length > 1 ? attempt(one) : 'bent';
    if (typeof made === 'string' || this.#moved(raw, made.parts) > size * BEND) made = attempt(exact);
    if (typeof made === 'string') return this.#keep(made);
    const { parts, count, share } = made;
    const why = count > most ? 'needing too many triangles' : share >= 0.88 ? 'nearly full' : (1 - share) * pixels < 1.5 * Math.max(1, count - tris.length) ? 'not worth it' : '';
    if (why) this.#keep(why);
    const pays = !why;
    return { parts, count, pays, area, shows: made.shows * area, left: share * area, size };
  }

  /** The farthest the old surface lies from the new one, looked at in the corners, sides and middles of both. */
  #moved(raw: RawMesh, parts: { facet: Facet; polygon: P2[]; list: [number, number, number][] }[]): number {
    const { idx, pos } = raw, uv = raw.uv!;
    const old = (tris: number[], u: number, v: number): number[] => { let best: [number, number, number] = [0, 0, 0], least = -Infinity, at = tris[0]; for (const t of tris) { const s = shares(uv, idx, t, u, v), low = Math.min(...s); if (low > least) { least = low; best = s; at = t; } } return [0, 1, 2].map((k) => best[0] * pos[idx[at * 3] * 3 + k] + best[1] * pos[idx[at * 3 + 1] * 3 + k] + best[2] * pos[idx[at * 3 + 2] * 3 + k]); };
    let far = 0;
    for (const { facet, polygon, list } of parts) for (const t of list) {
      const p = t.map((k) => polygon[k]), q = p.map(([u, v]) => old(facet.tris, u, v));
      for (const s of [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) {
        const was = old(facet.tris, s[0] * p[0][0] + s[1] * p[1][0] + s[2] * p[2][0], s[0] * p[0][1] + s[1] * p[1][1] + s[2] * p[2][1]);
        far = Math.max(far, Math.sqrt([0, 1, 2].reduce((sum, k) => sum + (s[0] * q[0][k] + s[1] * q[1][k] + s[2] * q[2][k] - was[k]) ** 2, 0)));
      }
    }
    return far;
  }

  /** Inputs besides the uv that the alpha reads, as a key, and by place when they change across the card. */
  #varying(raw: RawMesh, tris: readonly number[], c: Cutout): { key: string; each: Lane[] } {
    const each: Lane[] = [], take = (list: Float32Array, size: number, at: number): void => { for (let k = 0; k < size; k++) if (c.lanes.has(at + k)) each.push({ list, size, k, at: at + k }); };
    if (raw.col) take(raw.col, 4, INPUTS.col[0]);
    take(raw.nrm, 3, INPUTS.nrm[0]);
    let at = INPUTS.extra[0];
    for (const e of raw.extra) { take(e.data, e.size, at); at += e.size; }
    const key = each.map(({ list, size, k }) => { const v = tris.map((t) => [0, 1, 2].map((q) => Math.round(list[raw.idx[t * 3 + q] * size + k] * 256))); return v.flat().every((x) => x === v[0][0]) ? String(v[0][0]) : v.join(';'); }).join('/');
    return { each, key };
  }

  /** What shows of a card, near by and at the distances where its picture has shrunk, and the lines round it. */
  #outline(raw: RawMesh, tris: readonly number[], facets: Facet[], material: number, c: Cutout, low: P2, high: P2, map: number, metres: number, each: Lane[], most: number): Outline | string {
    const wide = high[0] - low[0], tall = high[1] - low[1], [tw, th] = c.size ?? [512, 512], cutoff = this.#pack.materials[material].cutoff ?? 0.5;
    const perMetre = Math.sqrt(map / metres), aspect = (wide * tw) / (tall * th), w = Math.max(4, Math.round(aspect >= 1 ? CELLS : CELLS * aspect)), h = Math.max(4, Math.round(aspect >= 1 ? CELLS / aspect : CELLS));
    // Every texel is looked at, up to three to a cell each way.
    const fine = Math.min(3, Math.max(1, Math.ceil(Math.max((wide * tw) / w, (tall * th) / h)))), l = lanes(), mask = new Uint8Array(w * h);
    const looks: { dist: number; time: number; seed: number; px: number }[] = [{ dist: 2, time: 0, seed: 0.5, px: 0 }, ...[60, 150, 240].map((dist) => ({ dist, time: 0, seed: 0.5, px: 0 }))];
    const varies = (['time', 'seed', 'px'] as const).filter((k) => c.reads.has(k)); // a look that comes and goes has no outline
    const at = (u: number, v: number, k: { dist: number; time: number; seed: number; px: number }): boolean => {
      const step = Math.max(k.dist > 2 ? (perMetre * k.dist * PIXEL) / 240 : 0, 0.5 / Math.max(tw, th));
      l[INPUTS.uv[0]] = u; l[INPUTS.uv[0] + 1] = v; l[INPUTS.dist[0]] = l[INPUTS.air[0]] = k.dist; l[INPUTS.time[0]] = k.time; l[INPUTS.seed[0]] = k.seed; l[INPUTS.px[0]] = l[INPUTS.px[0] + 1] = k.px;
      l[INPUTS.ddx_uv[0]] = l[INPUTS.ddy_uv[0] + 1] = step;
      return c.alpha(l) >= cutoff;
    };
    const put = (t: number, u: number, v: number): void => { const s = shares(raw.uv!, raw.idx, t, u, v); for (const { list, size, k, at: to } of each) l[to] = s[0] * list[raw.idx[t * 3] * size + k] + s[1] * list[raw.idx[t * 3 + 1] * size + k] + s[2] * list[raw.idx[t * 3 + 2] * size + k]; };
    if (most < ALONE) { // a quick look first: most cards that are left whole are found here
      let some = 0, on = 0;
      for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
        const u = low[0] + ((x + 0.5) / 24) * wide, v = low[1] + ((y + 0.5) / 24) * tall, t = tris.find((q) => Math.min(...shares(raw.uv!, raw.idx, q, u, v)) >= 0);
        if (t === undefined) continue;
        some++; put(t, u, v); if (at(u, v, looks[looks.length - 1])) on++;
      }
      if (on > some * (MOSTLY + 0.05)) return 'mostly full';
    }
    let seen = 0, held = 0, unsteady = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let j = 0; j < fine; j++) for (let i = 0; i < fine; i++) {
      const u = low[0] + ((x + (i + 0.5) / fine) / w) * wide, v = low[1] + ((y + (j + 0.5) / fine) / h) * tall;
      const t = tris.find((q) => Math.min(...shares(raw.uv!, raw.idx, q, u, v)) >= -1e-6);
      if (t === undefined) continue;
      held++;
      if (each.length) put(t, u, v);
      looks.forEach((k, n) => {
        if (n > 0 && (i !== fine >> 1 || j !== fine >> 1)) return; // a shrunk picture has nothing finer
        const on = at(u, v, k);
        if (on) { mask[y * w + x] = 1; if (n === looks.length - 1) seen++; }
        for (const name of varies) if ((x + y) % 5 === 0 && at(u, v, { ...k, [name]: name === 'px' ? 3 : name === 'time' ? 3.7 : 0.13 }) !== on) unsteady++;
      });
    }
    if (seen * fine * fine < held * 0.05 || unsteady > held * 0.002) return unsteady > held * 0.002 ? 'changing' : 'nearly empty';
    if (most < ALONE && seen * fine * fine > held * MOSTLY) return 'mostly full';
    // One pixel's worth of cells: gaps narrower than that are closed, and corners finer than that are dropped.
    const cell = Math.sqrt((wide * tall) / (w * h)) / perMetre, pixel = PIXEL / cell, safe = grow(mask, w, h, 1), kept: P2[][] = [];
    const cost = (loops: P2[][]): number => loops.reduce((s, q) => s + q.length - 2, 0);
    let cut: [P2, P2, P2][] = [], least = Infinity;
    const tried = (within: boolean): void => {
      let room = most;
      for (let r = Math.max(1, Math.round(pixel / 2)), tries = 0; tries < 9; tries++) {
        const loops = trace(grow(grow(safe, w, h, r), w, h, r, 0), w, h), corners = Math.max(within ? 4 : 3, Math.floor(room / loops.length) + 2);
        const fits = loops.map((p) => fit(p, safe, w, h, Math.max(WORTH * pixel * pixel, w * h * 0.001), corners, within));
        if (cost(fits) > most) { r = Math.ceil(r * 1.7) + 1; continue; } // too many parts: close wider gaps
        const lines = fits.map((p) => p.map(([x, y]): P2 => [low[0] + (x / w) * wide, low[1] + (y / h) * tall]));
        const made = facets.flatMap((f) => lines.flatMap((p) => { const q = clip(p, f.round), list = ears(q); for (const k of list.length ? f.keep : []) insert(q, list, k); return list.map((t) => t.map((k) => q[k]) as [P2, P2, P2]); }));
        if (made.length > most && room > 1) { room = Math.max(1, room - (made.length - most)); continue; } // the card's own border added corners
        const board = made.reduce((s, t) => s + areaOf(t), 0) * (made.length > most ? 1e3 : 1);
        if (made.length && board < least) { least = board; cut = made; kept.splice(0, kept.length, ...lines); }
        return;
      }
    };
    tried(true); tried(false);
    if (!kept.length) return 'in too many parts';
    // Proof: everything that shows lies in the outline.
    const edge = (a: P2, b: P2, p: P2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
      const p: P2 = [low[0] + ((x + 0.5) / w) * wide, low[1] + ((y + 0.5) / h) * tall];
      if (!tris.some((q) => Math.min(...shares(raw.uv!, raw.idx, q, p[0], p[1])) >= 0)) continue;
      if (!cut.some(([a, b, d]) => edge(a, b, p) >= -1e-9 && edge(b, d, p) >= -1e-9 && edge(d, a, p) >= -1e-9)) return 'where the outline failed its proof';
    }
    return { pieces: kept, shows: Math.min(1, (seen * fine * fine) / held) };
  }
}

/** Halves the triangle with the longest free side, so a leaf reaches the number of triangles its neighbours have. */
function split(tri: number[], points: number[], stride: number): void {
  const uses = new Map<string, number>(), key = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const e = key(tri[t + k], tri[t + ((k + 1) % 3)]); uses.set(e, (uses.get(e) ?? 0) + 1); }
  let long = -1, at = 0, side = 0;
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + ((k + 1) % 3)]; if (uses.get(key(a, b)) !== 1) continue;
    const l = [0, 1, 2].reduce((s, j) => s + (points[a * stride + j] - points[b * stride + j]) ** 2, 0); if (l > long) { long = l; at = t; side = k; }
  }
  const a = tri[at + side], b = tri[at + ((side + 1) % 3)], c = tri[at + ((side + 2) % 3)], m = points.length / stride;
  for (let j = 0; j < stride; j++) points.push(Math.fround((points[a * stride + j] + points[b * stride + j]) / 2));
  tri.splice(at, 3, a, m, c); tri.push(m, b, c);
}

/**
 * The leaf steps for a shape that is a crowd of loose cards and says nothing of it. The cook drops small loose things only
 * when they are closed, so without steps every card of a crown would be drawn as far as one can see. Marks on walls and
 * leaves lying about are loose cards too, but stand apart, and must not grow as leaves do: a crown's cards stand closer
 * than they are wide, and face all ways.
 */
export function crownOf(raw: RawMesh): { raw: RawMesh; leaves: LeafSteps } | null {
  if (!raw.uv) return null;
  const pieces = piecesOf(raw), each = pieces[0].length;
  if (pieces.length < MANY || each > 14 || pieces.some((p) => p.length !== each)) return null;
  const at = (i: number): number[] => [raw.pos[i * 3], raw.pos[i * 3 + 1], raw.pos[i * 3 + 2]], cards = pieces.map((tris) => {
    const mid = [0, 0, 0], turn = [0, 0, 0]; let area = 0;
    for (const t of tris) {
      const [a, b, c] = [0, 1, 2].map((k) => at(raw.idx[t * 3 + k])), u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      area += Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) / 2;
      for (let k = 0; k < 3; k++) { mid[k] += (a[k] + b[k] + c[k]) / (3 * tris.length); turn[k] += n[k]; }
    }
    const l = Math.sqrt(turn[0] ** 2 + turn[1] ** 2 + turn[2] ** 2) || 1;
    return { mid, turn: turn.map((x) => x / l), size: Math.sqrt(area) };
  });
  // A look at up to 200 cards, spread over the list, against all the others.
  const step = Math.max(1, Math.floor(cards.length / 200)); let looked = 0, close = 0; const spread = [0, 0, 0];
  for (let i = 0; i < cards.length; i += step) {
    looked++;
    for (let k = 0; k < 3; k++) spread[k] += cards[i].turn[k] ** 2;
    if (cards.filter((o, j) => j !== i && Math.sqrt((o.mid[0] - cards[i].mid[0]) ** 2 + (o.mid[1] - cards[i].mid[1]) ** 2 + (o.mid[2] - cards[i].mid[2]) ** 2) < cards[i].size * 0.75).length >= 2) close++;
  }
  if (close < looked * 0.7 || Math.max(...spread) > looked * 0.8) return null;
  const { index, steps } = schedule(at, Uint32Array.from(pieces.flatMap((p) => p.flatMap((t) => [raw.idx[t * 3], raw.idx[t * 3 + 1], raw.idx[t * 3 + 2]]))), each);
  return { raw: { ...raw, idx: index }, leaves: { each, steps } };
}

const raws = (read: Reader, m: Mesh): RawMesh => ({ pos: read.f32(m.pos, 3), idx: read.u32(m.idx), nrm: m.nrm ? read.f32(m.nrm, 3) : new Float32Array(0), ...(m.uv ? { uv: read.f32(m.uv, 2) } : {}), ...(m.col ? { col: read.f32(m.col, 4) } : {}), extra: (m.extra ?? []).map((e) => ({ name: e.name, size: e.size, data: read.f32(e.data, e.size) })) });

/** Gives the leaves of every crown the sizes that suit how much of them shows. Returns the fills, by the crown's name. */
export function sizeCrowns(pack: Pack, read: Reader): { name: string; full: number; known: boolean }[] {
  const cutter = new Cutter(pack, read), uses = new Map<number, Set<number>>(), out: { name: string; full: number; known: boolean }[] = [];
  for (const g of pack.instances) if ((pack.meshes[g.mesh].leaves?.steps.length ?? 0) > 1) uses.set(g.mesh, (uses.get(g.mesh) ?? new Set()).add(g.material));
  for (const [mesh, materials] of uses) {
    const m = pack.meshes[mesh], { each, steps } = m.leaves!, raw = raws(read, m), fills = [...materials].map((k) => cutter.fill(raw, k));
    // Where one crown wears several materials, the emptiest leaves count, so that none gets thin.
    const known = fills.every((f) => f !== null), full = known ? Math.min(...fills as number[]) : FULL;
    m.leaves = { each, steps: sized((i) => [raw.pos[i * 3], raw.pos[i * 3 + 1], raw.pos[i * 3 + 2]], raw.idx, each, steps.map(([keep]) => keep), full) };
    out.push({ name: m.name, full, known });
  }
  return out;
}

/** Cuts every card in a finished pack that would stand as a board from afar. Returns what it looked at. */
export function cutCards(pack: Pack, read: Reader, data: Pick<PackData, 'add'>, whole: ReadonlySet<Material> = new Set()): CutRow[] {
  const cutter = new Cutter(pack, read), uses = new Map<number, Map<string, Instances[]>>(), rows: CutRow[] = [], held = new Set<number>([...pack.colliders.map((c) => c.mesh), ...pack.fields.flatMap((f) => f.meshes)]);
  for (const g of pack.instances) {
    let by = uses.get(g.mesh); if (!by) uses.set(g.mesh, by = new Map());
    const masked = pack.materials[g.material].alpha === 'mask' && !whole.has(pack.materials[g.material]) && (g.gone ?? Infinity) > NEAREST, key = masked ? String(g.material) : '';
    const list = by.get(key); if (list) list.push(g); else by.set(key, [g]);
  }
  for (const [mesh, by] of uses) for (const [key, groups] of by) {
    if (!key) continue;
    const m = { ...pack.meshes[mesh] }, material = Number(key); let raw = raws(read, m); const copies = groups.reduce((s, g) => s + g.xf.n, 0);
    let scale = 0;
    for (const g of groups) { const x = read.f32(g.xf, 12); for (let i = 0; i < x.length; i += 12) for (const k of [0, 1, 2]) scale = Math.max(scale, Math.sqrt(x[i + k] ** 2 + x[i + 4 + k] ** 2 + x[i + 8 + k] ** 2)); }
    const crown = m.leaves || groups.every((g) => g.far === 'none') ? null : crownOf(raw);
    if (crown) { raw = crown.raw; m.leaves = crown.leaves; }
    const each = m.leaves?.each ?? 0, grown = scale * Math.max(1, ...(m.leaves?.steps ?? []).map(([, s]) => s));
    const row: CutRow = { mesh: m.name, material: pack.materials[material].name, copies, cards: 0, cut: 0, before: m.idx.n / 3, after: m.idx.n / 3, shows: 0, left: 0, full: 0, crown: crown !== null, why: '' };
    rows.push(row);
    const made = cutter.cut(raw, material, grown, row, each) ?? (crown ? raw : null);
    if (!made) continue;
    row.after = made.idx.length / 3;
    const next: Mesh = { name: m.name, pos: data.add(made.pos, 3), idx: data.add(made.idx, 1), nrm: data.add(made.nrm, 3), uv: data.add(made.uv!, 2), ...(made.col ? { col: data.add(made.col, 4) } : {}), ...(made.extra.length ? { extra: made.extra.map((e) => ({ name: e.name, size: e.size, data: data.add(e.data, e.size) })) } : {}), ...(m.leaves ? { leaves: { ...m.leaves, each: each ? made.idx.length / 3 / (row.cards || crown!.raw.idx.length / 3 / each) : 0 } } : {}) };
    if (by.size === 1 && !held.has(mesh)) pack.meshes[mesh] = next;
    else { const at = pack.meshes.push(next) - 1; for (const g of groups) g.mesh = at; }
  }
  return rows;
}
