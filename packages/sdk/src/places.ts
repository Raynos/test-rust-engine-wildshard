// Two packs of one zone, before and after its land or its things were changed: does every named place still stand where it stood, with nothing
// new over it? A skyline, the roads and a few places picked by hand all looked right once, while a mountain lay over an arena and half a lake.
import type { OpenPack } from './read.ts';

/** A named place: its middle, its radius, and the heights that belong to it. A town and the mine under it are two places at one x and z. */
export interface Place { name: string; x: number; z: number; r: number; lo?: number; hi?: number; /** Only in the space of this name. */ space?: string }
export interface Change { mesh: string; /** Columns it is in. */ columns: number; /** One of them. */ at: [number, number, number] }
export interface Layer { /** Columns of a metre that meet anything. */ columns: number; /** How many of them end higher now: something may lie over the place. */ higher: number; fresh: Change[]; gone: Change[] }
/** The most something rose or sank in one column, where, and in how many columns it moved at all. One column at a cliff's edge can jump 60 m. */
export interface Most { by: number; x: number; z: number; columns: number }
export interface PlaceReport { place: Place; drawn: Layer; solid: Layer; /** The highest solid thing of each column. */ most: Most; /** The land alone, also under a rock or a roof: its height at the middle in both packs (NaN: none), and how it moved. */ ground: { old: number; now: number; most: Most } }
export interface ThingReport { name: string; space: string; triangles: [number, number]; copies: [number, number]; /** Squares of 10 m whose number of triangles isn't what it was. */ squares: number; /** Middles of squares it left altogether, and of those it is new in. */ empty: [number, number][]; fresh: [number, number][] }
/** Meshes that are the land, by their names. Zones name it differently. */
export const GROUND = /ground|land|valley|terrain|floor/i;
export interface PlaceOptions { /** Metres a surface may be off. */ within?: number; /** Which meshes are the land. */ ground?: RegExp; /** Only things whose "mesh, material" fits. */ only?: RegExp }

const SQUARE = 10;
/** Places are looked up by squares of so many metres. A larger triangle is held against every place. */
const CELL = 16;
type Hit = [y: number, mesh: string];
interface Job { name: string; space: number; pos: Float32Array; idx: Uint32Array; xf: ArrayLike<number> }
const STILL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

const called = (open: OpenPack, g: { mesh: number; material: number }): string => `${open.pack.meshes[g.mesh].name}, ${open.pack.materials[g.material].name}`;
/** What stands still in a pack. Movers are left out: where they are is a matter of the hour. `plants`: all of them, or only these by "mesh, material". */
function* jobs(open: OpenPack, solid: boolean, plants: true | ReadonlySet<string>, only?: RegExp): Generator<Job> {
  const p = open.pack, home = new Map<number, number>(); for (const g of p.instances) if (!home.has(g.mesh)) home.set(g.mesh, g.space);
  const job = (mesh: number, space: number, xf: ArrayLike<number>): Job => ({ name: p.meshes[mesh].name, space, pos: open.f32(p.meshes[mesh].pos, 3), idx: open.u32(p.meshes[mesh].idx), xf }), rides = (m?: number): boolean => m !== undefined && m >= 0;
  if (!solid) for (const g of p.instances) {
    if (rides(g.mover) || (plants !== true && g.kind === 'plant' && !plants.has(called(open, g))) || (only && !only.test(called(open, g)))) continue;
    yield job(g.mesh, g.space, open.f32(g.xf, 12));
  } else for (const c of p.colliders) {
    const g = c.instances === undefined ? null : p.instances[c.instances]; if (rides(c.mover ?? g?.mover) || (only && !only.test(`${p.meshes[c.mesh].name}, solid`))) continue;
    yield job(c.mesh, g?.space ?? home.get(c.mesh) ?? 0, g ? open.f32(g.xf, 12) : STILL);
  }
}
/** Calls back with each triangle in the zone's own metres, in one array that is used again. */
function triangles({ pos, idx, xf }: Job, call: (t: Float64Array) => void): void {
  const t = new Float64Array(9);
  for (let q = 0; q < xf.length; q += 12) for (let i = 0; i < idx.length; i += 3) {
    for (let c = 0; c < 3; c++) { const v = idx[i + c] * 3; for (let r = 0; r < 3; r++) t[c * 3 + r] = xf[q + r * 4] * pos[v] + xf[q + r * 4 + 1] * pos[v + 1] + xf[q + r * 4 + 2] * pos[v + 2] + xf[q + r * 4 + 3]; }
    call(t);
  }
}

/** Every named place in both packs, by a column on each metre of its circle, with all surfaces in it, however many floors lie above each other.
 *  Leaves count like any other surface. Plants are only looked at in `compareThings`, unless one of the packs has the same thing as no plant:
 *  a new mark on a thing that stands where it stood isn't a loss. */
export function comparePlaces(old: OpenPack, now: OpenPack, places: readonly Place[], { within = .2, only, ground = GROUND }: PlaceOptions = {}): PlaceReport[] {
  const firm = new Set([old, now].flatMap((open) => open.pack.instances.filter((g) => g.kind !== 'plant').map((g) => called(open, g))));
  const [a, b] = [old, now].map((open) => [columns(open, places, false, firm, only), columns(open, places, true, firm, only)]);
  return places.map((place, k) => {
    const land = (h?: Hit[]): Hit[] | undefined => h?.filter(([, mesh]) => ground.test(mesh)), [old, now] = [a, b].map((s) => s[0][k].map(land)), middle = (old.length - 1) / 2;
    return { place, drawn: layer(place, a[0][k], b[0][k], within), solid: layer(place, a[1][k], b[1][k], within), most: moved(place, a[1][k], b[1][k], within), ground: { old: top(old[middle]), now: top(now[middle]), most: moved(place, old, now, within) } };
  });
}
const reach = (p: Place): number => Math.ceil(p.r), top = (h: readonly Hit[] | undefined): number => (h?.length ? Math.max(...h.map(([y]) => y)) : NaN);
const spot = (p: Place, i: number, w: number): { x: number; z: number } => ({ x: p.x + (i % w) - reach(p), z: p.z + Math.floor(i / w) - reach(p) });

function moved(p: Place, a: (Hit[] | undefined)[], b: (Hit[] | undefined)[], within: number): Most {
  const most = { by: 0, x: p.x, z: p.z, columns: 0 }, w = 2 * reach(p) + 1;
  a.forEach((h, i) => { const by = top(b[i]) - top(h); if (!Number.isFinite(by)) return; if (Math.abs(by) > within) most.columns++; if (Math.abs(by) > Math.abs(most.by)) Object.assign(most, { by, ...spot(p, i, w) }); });
  return most;
}

function columns(open: OpenPack, places: readonly Place[], solid: boolean, plants: ReadonlySet<string>, only?: RegExp): (Hit[] | undefined)[][] {
  const out = places.map((p) => Array.from({ length: (2 * reach(p) + 1) ** 2 }, (): Hit[] | undefined => undefined)), spaces = places.map((p) => {
    if (p.space === undefined) return -1;
    const at = open.pack.spaces.findIndex((s) => s.name === p.space); if (at < 0) throw new Error(`${p.name}: the pack has no space '${p.space}'.\n  Fix: use one of ${open.pack.spaces.map((s) => `'${s.name}'`).join(', ')}`);
    return at;
  });
  // Which places a small triangle can touch, by the square its lowest corner is in.
  const near = new Map<number, number[]>(), key = (i: number, j: number): number => i * 65536 + j, all = places.map((_, k) => k), none: number[] = [];
  places.forEach((p, k) => { const R = reach(p) + 1, c = (v: number): number => Math.floor(v / CELL); for (let i = c(p.x - R) - 1; i <= c(p.x + R); i++) for (let j = c(p.z - R) - 1; j <= c(p.z + R); j++) { const l = near.get(key(i, j)); if (l) l.push(k); else near.set(key(i, j), [k]); } });
  for (const job of jobs(open, solid, plants, only)) triangles(job, (t) => {
    const x0 = Math.min(t[0], t[3], t[6]), x1 = Math.max(t[0], t[3], t[6]), z0 = Math.min(t[2], t[5], t[8]), z1 = Math.max(t[2], t[5], t[8]), D = (t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2]); if (Math.abs(D) < 1e-7) return;
    for (const k of x1 - x0 > CELL || z1 - z0 > CELL ? all : near.get(key(Math.floor(x0 / CELL), Math.floor(z0 / CELL))) ?? none) {
      const p = places[k], R = reach(p); if (x1 < p.x - R || x0 > p.x + R + 1 || z1 < p.z - R || z0 > p.z + R + 1 || (spaces[k] >= 0 && spaces[k] !== job.space)) continue;
      // A little off the whole metre, or a column runs along the edges of a grid and meets two triangles or none.
      const cx = p.x + .037, cz = p.z + .041, w = 2 * R + 1;
      for (let j = Math.max(-R, Math.ceil(z0 - cz)); j <= Math.min(R, Math.floor(z1 - cz)); j++) for (let i = Math.max(-R, Math.ceil(x0 - cx)); i <= Math.min(R, Math.floor(x1 - cx)); i++) {
        if (i * i + j * j > p.r * p.r) continue;
        const x = cx + i - t[0], z = cz + j - t[2], u = (x * (t[8] - t[2]) - (t[6] - t[0]) * z) / D, v = ((t[3] - t[0]) * z - x * (t[5] - t[2])) / D; if (u < 0 || v < 0 || u + v > 1) continue;
        const y = t[1] + u * (t[4] - t[1]) + v * (t[7] - t[1]); if (y < (p.lo ?? -Infinity) || y > (p.hi ?? Infinity)) continue;
        (out[k][(j + R) * w + i + R] ??= []).push([y, job.name]);
      }
    }
  });
  return out;
}

function layer(p: Place, a: (Hit[] | undefined)[], b: (Hit[] | undefined)[], within: number): Layer {
  const w = 2 * reach(p) + 1, sums = [new Map<string, Change>(), new Map<string, Change>()]; let n = 0, higher = 0;
  for (let i = 0; i < a.length; i++) {
    const o = a[i] ?? [], q = b[i] ?? []; if (!o.length && !q.length) continue;
    n++; if (q.length && (!o.length || top(q) > top(o) + within)) higher++;
    [[q, o], [o, q]].forEach(([has, other], k) => {
      const names = new Set<string>(), { x, z } = spot(p, i, w);
      for (const [y, mesh] of has) {
        if (names.has(mesh) || other.some(([h]) => Math.abs(h - y) <= within)) continue;
        names.add(mesh); const c = sums[k].get(mesh); if (c) c.columns++; else sums[k].set(mesh, { mesh, columns: 1, at: [x, y, z] });
      }
    });
  }
  const [fresh, gone] = sums.map((s) => [...s.values()].sort((x, y) => y.columns - x.columns)); return { columns: n, higher, fresh, gone };
}

/** Every thing whose triangles aren't where they were, by squares of 10 m, plants and leaves too. A sum alone can't tell: a camp that lost half
 *  its banners is one line in a fingerprint, with a number a little smaller. */
export function compareThings(old: OpenPack, now: OpenPack, { only }: Pick<PlaceOptions, 'only'> = {}): ThingReport[] {
  interface Sum { name: string; space: string; triangles: number; copies: number; squares: Map<number, number> }
  // One number for a square: strings are slow for millions of triangles.
  const mid = (p: number, q: number, r: number): number => Math.round((p + q + r) / 3 / SQUARE), WIDE = 65536, HALF = WIDE / 2;
  const [a, b] = [old, now].map((open) => {
    const out = new Map<string, Sum>();
    for (const job of jobs(open, false, true, only)) {
      const space = open.pack.spaces[job.space].name, key = `${job.name}\n${space}`, s = out.get(key) ?? { name: job.name, space, triangles: 0, copies: 0, squares: new Map<number, number>() }; out.set(key, s);
      s.copies += job.xf.length / 12; triangles(job, (t) => { s.triangles++; const q = (mid(t[0], t[3], t[6]) + HALF) * WIDE + mid(t[2], t[5], t[8]) + HALF; s.squares.set(q, (s.squares.get(q) ?? 0) + 1); });
    }
    return out;
  });
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
    const o = a.get(key), n = b.get(key), any = (o ?? n)!, all = [...new Set([...(o?.squares.keys() ?? []), ...(n?.squares.keys() ?? [])])].filter((q) => o?.squares.get(q) !== n?.squares.get(q)); if (!all.length && o?.copies === n?.copies) return [];
    const where = (l: number[]): [number, number][] => l.map((q) => [(Math.floor(q / WIDE) - HALF) * SQUARE, (q % WIDE - HALF) * SQUARE]);
    return [{ name: any.name, space: any.space, triangles: [o?.triangles ?? 0, n?.triangles ?? 0], copies: [o?.copies ?? 0, n?.copies ?? 0], squares: all.length, empty: where(all.filter((q) => !n?.squares.has(q))), fresh: where(all.filter((q) => !o?.squares.has(q))) } satisfies ThingReport];
  });
}
