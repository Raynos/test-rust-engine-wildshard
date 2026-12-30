// Solid shapes for what moves along a path and carries people: lifts, ferries. They go into a small text file of their own beside the
// zone's, `name.carries`, so a zone needn't be cooked again for them. What the lines mean is said at `Carries::read` in crates/physics/src/carry.rs.
import { Matrix4, Vector3 } from 'three';
import { ZoneError } from './errors.ts';
import { moverMatrix, type RunningMover } from './movers.ts';
import type { Vec3 } from './pack.ts';
import type { OpenPack } from './read.ts';

/** What of a mover is solid. */
export interface Carry {
  /** `solid`: what the zone marked with `solid()`. `drawn`: all that is seen of it, and unseen shapes that are solid `always`. Boxes alone if left out. */
  from?: 'solid' | 'drawn';
  /** Meshes whose name has one of these words in it are air. */
  without?: readonly string[];
  /** So are loose pieces smaller than this, in metres, corner to corner. */
  least?: number;
  /** Each loose piece counts as a box round it, and boxes that fill one together are one. For what is built of planks and bars. */
  boxed?: boolean;
  /** Loose pieces, or their boxes, that lie wholly in one of these are air. For putting `boxes` of your own in place of a shape that came out too coarse. */
  air?: readonly { at: Vec3; size: Vec3 }[];
  /** Corners that lie this near to each other, sideways and in height, become one, halfway between them. For ships and beasts. */
  coarse?: readonly [number, number];
  /** Boxes in the mover's own metres: their middle and size. */
  boxes?: readonly { at: Vec3; size: Vec3 }[];
  /** What the camera behind somebody meets, in place of all that: boxes again. It looks between bars that hold people, and a roof may be air for them. */
  sight?: readonly { at: Vec3; size: Vec3 }[];
  surface?: string;
}
/** By the mover's name; `lift *` is every one whose name begins like that. `zones/<slug>/src/carries.ts` exports one as `carries`. */
export type CarryList = Readonly<Record<string, Carry>>;

interface Skin { surface: string; both: boolean; tris: Vec3[][] }

const CORNERS = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] as const;
const SIDES = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]] as const;

function boxOf(at: Vec3, size: Vec3): Vec3[][] {
  const c = CORNERS.map((k) => k.map((s, i) => at[i]! + s * size[i]! / 2) as unknown as Vec3);
  return SIDES.map((s) => s.map((i) => c[i]!));
}

const key = (p: Vec3): string => p.map((v) => Math.round(v * 100) || 0).join(' ');

/** Triangles that hang together, with the ends of the box round them. */
function pieces(tris: Vec3[][]): { low: number[]; high: number[]; tris: Vec3[][] }[] {
  const up = new Map<string, string>();
  const top = (k: string): string => { let t = k; for (let n = up.get(t); n !== undefined && n !== t; n = up.get(t)) t = n; up.set(k, t); return t; };
  for (const t of tris) { const [a, b, c] = t.map((p) => top(key(p))); up.set(top(b!), top(a!)); up.set(top(c!), top(a!)); }
  const out = new Map<string, { low: number[]; high: number[]; tris: Vec3[][] }>();
  for (const t of tris) {
    const k = top(key(t[0]!)), e = out.get(k) ?? { low: [1e9, 1e9, 1e9], high: [-1e9, -1e9, -1e9], tris: [] };
    for (const p of t) p.forEach((v, i) => { e.low[i] = Math.min(e.low[i]!, v); e.high[i] = Math.max(e.high[i]!, v); });
    e.tris.push(t); out.set(k, e);
  }
  return [...out.values()];
}
/** Without loose pieces that are too small to stand on or to bump into. */
const large = (tris: Vec3[][], least: number): Vec3[][] => pieces(tris).filter((p) => Math.hypot(...p.low.map((v, i) => p.high[i]! - v)) >= least).flatMap((p) => p.tris);

/** Whether a piece lies wholly in one of the boxes. A cell of the file, 1 cm, is all it may stick out. */
const within = (p: { low: number[]; high: number[] }, air: NonNullable<Carry['air']>): boolean => air.some(({ at, size }) => at.every((v, i) => p.low[i]! >= v - size[i]! / 2 - .01 && p.high[i]! <= v + size[i]! / 2 + .01));

/** Boxes round the loose pieces. Two become one if that adds hardly any room. */
function boxed(tris: Vec3[][], air: NonNullable<Carry['air']>): Vec3[][] {
  const all = pieces(tris), room = (low: number[], high: number[]): number => low.reduce((v, l, i) => v * Math.max(high[i]! - l, .01), 1);
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < all.length; i++) for (let k = all.length - 1; k > i; k--) {
      const [a, b] = [all[i]!, all[k]!], low = a.low.map((v, n) => Math.min(v, b.low[n]!)), high = a.high.map((v, n) => Math.max(v, b.high[n]!));
      const both = room(a.low.map((v, n) => Math.max(v, b.low[n]!)), a.high.map((v, n) => Math.max(Math.min(v, b.high[n]!), Math.max(a.low[n]!, b.low[n]!) - .01)));
      const apart = a.low.some((v, n) => v > b.high[n]! || b.low[n]! > a.high[n]!) ? 0 : both;
      if (room(low, high) < 1.12 * (room(a.low, a.high) + room(b.low, b.high) - apart)) { a.low = low; a.high = high; all.splice(k, 1); again = true; }
    }
  }
  return all.filter((p) => !within(p, air)).flatMap(({ low, high }) => boxOf(low.map((v, i) => (v + high[i]!) / 2) as unknown as Vec3, low.map((v, i) => high[i]! - v) as unknown as Vec3));
}

/** Fewer triangles, by making one corner of those in each cell of a grid. */
function coarser(tris: Vec3[][], [wide, high]: readonly [number, number], both: boolean): Vec3[][] {
  const cell = (p: Vec3): string => `${Math.round(p[0] / wide)} ${Math.round(p[1] / high)} ${Math.round(p[2] / wide)}`;
  const seen = new Map<string, Vec3>(), cells = new Map<string, { sum: [number, number, number]; n: number }>();
  for (const p of tris.flat()) seen.set(key(p), p);
  for (const p of seen.values()) { const c = cells.get(cell(p)) ?? { sum: [0, 0, 0], n: 0 }; p.forEach((v, i) => { c.sum[i] = c.sum[i]! + v; }); c.n++; cells.set(cell(p), c); }
  const out = new Map<string, Vec3[]>();
  for (const t of tris) {
    const c = t.map((p) => cell(p)), first = both ? 0 : c.indexOf([...c].sort()[0]!);
    if (new Set(c).size === 3) out.set((both ? [...c].sort() : [c[first]!, c[(first + 1) % 3]!, c[(first + 2) % 3]!]).join(), c.map((k) => cells.get(k)!).map(({ sum, n }) => sum.map((v) => v / n) as unknown as Vec3));
  }
  return [...out.values()];
}

function placed(open: OpenPack, mesh: number, xf: Float32Array | null): Vec3[][] {
  const m = open.pack.meshes[mesh]!, pos = open.f32(m.pos, 3), idx = open.u32(m.idx), out: Vec3[][] = [], p = new Vector3(), to = new Matrix4();
  for (let i = 0; i < (xf ? xf.length / 12 : 1); i++) {
    if (xf) to.set(...([...xf.subarray(i * 12, i * 12 + 12), 0, 0, 0, 1] as Parameters<Matrix4['set']>));
    const turned = to.determinant() < 0;
    for (let k = 0; k < idx.length; k += 3) {
      const t = [0, 1, 2].map((j) => p.fromArray(pos, idx[k + j]! * 3).applyMatrix4(to).toArray() as Vec3);
      out.push(turned ? [t[0]!, t[2]!, t[1]!] : t);
    }
  }
  return out;
}

/** The mover that a solid shape hangs on. */
const moverOf = ({ pack }: OpenPack, c: OpenPack['pack']['colliders'][number]): number | undefined => c.mover ?? (c.instances === undefined ? undefined : pack.instances[c.instances]!.mover);

/** What moves and is marked solid, but is in no list: the cook makes nothing solid that moves, so people go through it. Names that differ only in their numbers are one line. */
export function holdsNobody(open: OpenPack, list: CarryList): string[] {
  const listed = (name: string): boolean => Object.keys(list).some((w) => (w.endsWith('*') ? name.startsWith(w.slice(0, -1)) : name === w)), alike = new Map<string, string[]>();
  const marked = new Set(open.pack.colliders.map((c) => moverOf(open, c)));
  for (const [i, { name }] of open.pack.movers.entries()) if (marked.has(i) && !listed(name)) { const kind = name.replace(/\d+/g, '#'); alike.set(kind, [...(alike.get(kind) ?? []), name]); }
  return [...alike.values()].map(([one, ...more]) => `'${one}'${more.length ? ` and ${more.length} more like it` : ''}: marked solid, but it moves and carries.ts doesn't name it, so people go through it. Name it there, or say solid(it, false)`);
}

function skins(open: OpenPack, mover: number, carry: Carry): Skin[] {
  const { pack } = open, out: Skin[] = [], air = (name: string): boolean => !!carry.without?.some((w) => name.includes(w));
  const add = (surface: string, both: boolean, tris: Vec3[][]): void => {
    const s = out.find((o) => o.surface === surface && o.both === both);
    if (s) s.tris.push(...tris); else out.push({ surface, both, tris });
  };
  if (carry.from === 'solid') for (const c of pack.colliders) if (moverOf(open, c) === mover) {
    add(carry.surface ?? c.surface, false, placed(open, c.mesh, c.instances === undefined ? null : open.f32(pack.instances[c.instances]!.xf, 12)));
  }
  if (carry.from === 'drawn') for (const s of pack.instances) if (s.mover === mover && !air(pack.meshes[s.mesh]!.name)) {
    add(carry.surface ?? 'other', pack.materials[s.material]!.side === 'double', placed(open, s.mesh, open.f32(s.xf, 12)));
  }
  // What holds people whatever is drawn there, `solid()` with `always`, is there too, though nobody sees it. Not what holds only whoever is on foot: this file can't say so.
  if (carry.from === 'drawn') for (const c of pack.colliders) if (c.always && !c.onFoot && c.mover === mover && !air(pack.meshes[c.mesh]!.name)) add(carry.surface ?? c.surface, false, placed(open, c.mesh, null));
  if (carry.least) for (const s of out) s.tris = large(s.tris, carry.least);
  if (carry.coarse) for (const s of out) s.tris = coarser(s.tris, carry.coarse, s.both);
  const free = carry.air ?? [];
  if (carry.boxed) for (const s of out) { s.tris = boxed(s.tris, free); s.both = false; }
  else if (free.length) for (const s of out) s.tris = pieces(s.tris).filter((p) => !within(p, free)).flatMap((p) => p.tris);
  if (carry.boxes?.length) add(carry.surface ?? 'other', false, carry.boxes.flatMap((b) => boxOf(b.at, b.size)));
  return out.filter((s) => s.tris.length);
}

/** The text of `name.carries`, or nothing if nothing carries anybody. */
export function carriesOf(open: OpenPack, list: CarryList): string | undefined {
  const movers = open.pack.movers.map((m) => ({ ...m, keys: open.f32(m.keys, 8) })) as unknown as RunningMover[], lines: string[] = [];
  for (const [wanted, carry] of Object.entries(list)) {
    const start = wanted.endsWith('*') ? wanted.slice(0, -1) : null;
    const found = movers.flatMap((m, i) => (start === null ? m.name === wanted : m.name.startsWith(start)) ? [i] : []);
    if (!found.length) throw new ZoneError(`what carries people, '${wanted}'`, 'the pack has no mover with this name', 'look for its name with `wshard inspect`');
    for (const i of found) {
      const m = open.pack.movers[i]!, at = new Vector3().setFromMatrixPosition(moverMatrix(movers, i, 0)), parts = skins(open, i, carry);
      if (!parts.length) throw new ZoneError(`what carries people, '${m.name}'`, 'nothing of it is solid', 'give it boxes, or take its shape from what is drawn');
      const written = (parts: Skin[], sight: string): string[] => {
        const points = new Map<string, number>();
        const number = (p: Vec3): number => { const k = key(p); if (!points.has(k)) points.set(k, points.size); return points.get(k)!; };
        const faces = parts.map((s) => {
          const whole = s.tris.map((t) => t.map(number)).filter(([a, b, c]) => a !== b && b !== c && c !== a);
          return `${sight}faces ${s.surface} ${s.both ? 2 : 1} ${whole.flat().join(' ')}`;
        });
        return [`${sight}points ${[...points.keys()].join(' ')}`, ...faces];
      };
      const sees = carry.sight?.flatMap((b) => boxOf(b.at, b.size));
      const place = at.toArray().map((v) => +v.toFixed(3) || 0).join(' ');
      lines.push(`mover ${m.name.trim().replace(/\s+/g, '-')} ${m.period} ${place}`, ...written(parts, ''));
      if (sees) lines.push(...written([{ surface: carry.surface ?? 'other', both: false, tris: sees }], 'sight-'));
    }
  }
  return lines.length ? `carries 1\n${lines.join('\n')}\n` : undefined;
}
