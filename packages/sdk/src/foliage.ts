// Leaves that were drawn from numbers: where each starts, which way it points, how it bends, how long it is and what it is dyed. A zone that knows them
// says so, and the cook stores the numbers, about 11 bytes a leaf, and makes the coarser steps from them. See crates/format/src/leaves.rs.
import type { BufferGeometry } from 'three';
import { ZoneError } from './errors.ts';
import type { PackData, Mesh } from './pack.ts';

/** How one leaf lies. Metres and radians, in its geometry's own frame. */
export interface LeafRow {
  /** Where its rib starts. */ at: readonly [number, number, number];
  /** Which way it points, from x to z; how steeply it starts, up is more than 0; how far it bends down to its tip; how far it is turned about its rib. */ yaw: number; rise: number; droop: number; roll: number;
  /** How far its two sides are folded up: metres for each metre to the side, 0 to 0.5. */ fold: number;
  /** How long its rib is, 0.016 to 2.8 m, and how much broader than its kind, 0.25 to 1.375. */ long: number; wide: number;
  /** Which of the kinds of its form. */ kind: number;
  /** The author's colour, linear, 0 to 1, and the fourth number of it. */ color: readonly [number, number, number]; fourth: number;
  /** Which way its bush faces there, and how much of the leaf's own way gives way to that, 0 to 1. */ out: readonly [number, number, number]; round: number;
  /** It has the fine form while the eye is near, and otherwise the plain one from the start. */ fine: boolean;
}
/** The points and triangles of every kind of leaf. All kinds have the same triangles. */
export interface LeafForm {
  /** Points of a leaf, at most 16. */ points: number;
  /** Six numbers a point, kind by kind: along the rib and across it, in lengths of the rib; the side it is on, -1, 0 or 1; u and v; which point of the plain form it becomes. */ corners: readonly number[];
  triangles: readonly number[];
}
export interface Foliage { fine: LeafForm; plain: LeafForm; rows: readonly LeafRow[]; /** They are stems: see `stems`. */ tubes?: readonly StemRow[] }
/** A stem: a thin tube round three points. Metres, in its geometry's own frame. */
export interface StemRow {
  /** Where it starts. */ at: readonly [number, number, number];
  /** Its middle and its end from there, less than 2 m along each axis. */ mid: readonly [number, number, number]; end: readonly [number, number, number];
  /** From its line to its points at the foot, at most .0498; at the end it is .55 of that. */ thick: number;
  /** How far its first ring is turned about the line, of a whole turn. Unturned, its first point lies along the line's way x up, or x the x axis where the line starts steeper than .9 */ turn: number;
  color: readonly [number, number, number]; fourth: number;
}

const FOLIAGE = new WeakMap<BufferGeometry, Foliage>();
/** What was said of a geometry, or nothing. */
export const foliageOf = (g: BufferGeometry): Foliage | undefined => FOLIAGE.get(g);
export const ROW = 20;

/** Says that a geometry is nothing but these leaves. Its triangles still have to be there: they say how large it is and what it looks like from afar. */
export function foliage<T extends BufferGeometry>(geometry: T, f: Foliage): T {
  const who = `leaves '${geometry.name}'`, kinds = f.plain.corners.length / 6 / f.plain.points;
  for (const form of [f.fine, f.plain]) {
    if (!(form.points >= 3 && form.points <= 16) || form.corners.length !== kinds * form.points * 6 || !Number.isInteger(kinds) || kinds < 1 || kinds > 16) throw new ZoneError(who, `${form.corners.length} numbers for ${form.points} points of ${kinds} kinds`, 'give six for each point of 1 to 16 kinds, and the same kinds in both forms');
    if (!form.triangles.length || form.triangles.length % 3 || form.triangles.some((v) => !(v >= 0 && v < form.points))) throw new ZoneError(who, 'its triangles name points that a leaf does not have', `use 0 to ${form.points - 1}`);
  }
  if (!f.rows.length || f.rows.some((r) => !(r.kind >= 0 && r.kind < kinds))) throw new ZoneError(who, 'it has no leaves, or one of a kind that there is not', 'give at least one row');
  FOLIAGE.set(geometry, f); return geometry;
}

/** Says that a geometry is nothing but such stems, all of so many sides and of one place on the picture. From 60 m on they are straight, from 120 m on there are fewer. */
export function stems<T extends BufferGeometry>(geometry: T, o: { sides: 3 | 4 | 5; uv: readonly [number, number]; rows: readonly StemRow[] }): T {
  const ring = (along: number, to: number): number[] => Array.from({ length: o.sides }, (_, j) => [along, j / o.sides, 0, ...o.uv, to * o.sides + j]).flat();
  const band = (a: number): number[] => Array.from({ length: o.sides }, (_, j) => { const k = (j + 1) % o.sides; return [a + j, a + o.sides + k, a + k, a + j, a + o.sides + j, a + o.sides + k]; }).flat();
  if (o.rows.some((r) => [...r.mid, ...r.end].some((v) => !(Math.abs(v) <= 1.99)) || !(r.thick > 0 && r.thick <= 255 / 5120))) throw new ZoneError(`stems '${geometry.name}'`, 'one is 2 m long or more, or thicker than .0498 m', 'draw it as triangles');
  // (as leaves they have no turns and bends, so those stay empty)
  const rows = o.rows.map((r): LeafRow => ({ at: r.at, yaw: 0, rise: 0, droop: 0, roll: 0, fold: 0, long: 1, wide: 1, kind: 0, color: r.color, fourth: r.fourth, out: [0, 1, 0], round: 0, fine: true }));
  return foliage(geometry, { fine: { points: o.sides * 3, corners: [...ring(0, 0), ...ring(.5, 1), ...ring(1, 1)], triangles: [...band(0), ...band(o.sides)] }, plain: { points: o.sides * 2, corners: [...ring(0, 0), ...ring(1, 1)], triangles: band(0) }, rows, tubes: o.rows });
}

/** What the pack says of them. */
export function packFoliage(f: Foliage, data: Pick<PackData, 'add'>): NonNullable<Mesh['foliage']> {
  const rows = new Float32Array(f.rows.length * ROW), form = (g: LeafForm) => ({ points: g.points, corners: data.add(Float32Array.from(g.corners), 6), triangles: [...g.triangles] });
  if (f.tubes) f.tubes.forEach((r, i) => rows.set([...r.at, ...r.mid, ...r.end, r.thick, 0, ...r.color, r.fourth, r.turn, 0, 0, 0, 1], i * ROW));
  else f.rows.forEach((r, i) => rows.set([...r.at, r.yaw, r.rise, r.droop, r.roll, r.fold, r.long, r.wide, r.kind, ...r.color, r.fourth, ...r.out, r.round, r.fine ? 1 : 0], i * ROW));
  return { fine: form(f.fine), plain: form(f.plain), rows: data.add(rows, ROW), ...(f.tubes ? { tubes: true } : {}) };
}
