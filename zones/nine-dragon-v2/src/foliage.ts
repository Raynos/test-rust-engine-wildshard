// The room's leaves as the numbers they are drawn from (its src/look/green/green.ts, `leaf`): where a leaf starts, which way it points, how it bends, how
// long it is and what it is dyed. The cook stores those, and not each leaf's corners: see `foliage` of the SDK.
import { Matrix4, Vector3 } from 'three';
import type { LeafForm, LeafRow, StemRow } from '@engine2/sdk';
import sheet from '../assets/leaf-cuts.json' with { type: 'json' };

type P3 = readonly [number, number, number];
/** What the room says of a leaf as it draws it. */
export interface Asked { at: P3; long: number; kind: string; near: 0 | 1 | 2; yaw: number; rise: number; droop: number; roll: number; fold: number; wide?: number; out?: P3; round?: number }
/** One leaf: its stretch of the mesh's index, the frame it was drawn in, and what was asked for. */
export interface Leafed { from: number; to: number; frame: Matrix4; asked: Asked }
/** One stem: its stretch of the mesh's index, the frame it was drawn in, its line and how thick it is at its foot. */
export interface Stemmed { from: number; to: number; frame: Matrix4; line: readonly P3[]; thick: number; sides: number }
interface Cut { cell: number[]; rows: [number, number, number, number][]; lobes: number[] }

/** The kinds of leaf on the sheet, in its order: a leaf's `kind` is its place here. */
export const KINDS: readonly string[] = Object.keys(sheet.leaves);
const CUTS = KINDS.map((k) => (sheet.leaves as unknown as Record<string, Cut>)[k]!), SHAPE = sheet.shape;
/** which rows of its cut a leaf across the street has */
const ROWS = [0, 2, 5, 8] as const;

/** The points of each kind as the room lays them: across a street ten, and from about 15 m on four, as wide as the leaf is at its widest. */
export function forms(): { fine: LeafForm; plain: LeafForm } {
  const fine: number[] = [], plain: number[] = [];
  for (const { cell, rows, lobes } of CUTS) {
    const foot = rows[0]![0], span = 1 - foot, wide = rows.reduce((a, b) => (b[3] - b[1] > a[3] - a[1] ? b : a));
    const corner = (to: number[], x: number, h: number, side: -1 | 0 | 1, mid: number, next = 0): void => { to.push((h - foot) / span, (x - mid) / span, side, cell[0]! + x * cell[3]! * SHAPE, cell[1]! + h * cell[3]!, next); };
    // What each row becomes: the foot (0), the tip (1), or the widest place (2 left, 3 right, its middle goes to the tip)
    const near = [1, 2].reduce((a, b) => (Math.abs(rows[ROWS[b]!]![0] - wide[0]) < Math.abs(rows[ROWS[a]!]![0] - wide[0]) ? b : a));
    for (const [k, j] of ROWS.entries()) {
      const [h, l, mid, r] = rows[j]!, next = k < near ? [0, 0, 0] : k > near ? [1, 1, 1] : [2, k === 1 ? 0 : 1, 3];
      if (j === 8) corner(fine, mid, 1, 0, mid, 1);
      else if (j === 0) { corner(fine, lobes[0]!, lobes[1]!, -1, mid, next[0]); corner(fine, mid, h, 0, mid, next[1]); corner(fine, lobes[2]!, lobes[3]!, 1, mid, next[2]); }
      else { corner(fine, l, h, -1, mid, next[0]); corner(fine, mid, h, 0, mid, next[1]); corner(fine, r, h, 1, mid, next[2]); }
    }
    corner(plain, rows[0]![2], foot, 0, rows[0]![2]); corner(plain, rows[8]![2], 1, 0, rows[8]![2]); corner(plain, wide[1], wide[0], -1, wide[2]); corner(plain, wide[3], wide[0], 1, wide[2]);
  }
  const band = (a: number): number[] => [a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4];
  return { fine: { points: 10, corners: fine, triangles: [...band(0), ...band(3), 6, 7, 9, 7, 8, 9] }, plain: { points: 4, corners: plain, triangles: [0, 1, 2, 0, 3, 1] } };
}

const at = new Vector3(), out = new Vector3();
/** Its numbers in the zone. The room turns what it draws about the upright only, so a leaf bends in an upright plane there too; one in a leaning frame would have to stay as it is drawn, and the zone hears of it. */
export function rowOf({ frame, asked: o }: Leafed): Omit<LeafRow, 'color' | 'fourth'> {
  const e = frame.elements, kind = KINDS.indexOf(o.kind); if (kind < 0 || o.near > 1 || Math.abs(e[5]! - 1) > 1e-6) throw new Error(`a leaf (${o.kind}, ${o.near}) that has no numbers`);
  at.set(...o.at).applyMatrix4(frame); if (o.out) out.set(...o.out).transformDirection(frame); else out.set(0, 1, 0);
  // (the room mixes in the way out as it was given, whatever its length)
  const far = o.out ? Math.hypot(...o.out) : 1, k = o.out ? o.round ?? .5 : 0;
  return { at: [at.x, at.y, at.z], yaw: o.yaw + Math.atan2(e[2]!, e[0]!), rise: o.rise, droop: o.droop, roll: o.roll, fold: o.fold, long: o.long * (1 - CUTS[kind]!.rows[0]![0]), wide: o.wide ?? 1, kind, out: [out.x, out.y, out.z], round: k * far / (k * far + 1 - k), fine: o.near > 0 };
}

const foot = new Vector3(), mid = new Vector3(), tip = new Vector3(), along = new Vector3(), side = new Vector3(), up = new Vector3(), drawn = new Vector3(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), NONE = new Matrix4();
/** what a ring is counted from, round a line that goes along `d` */
const start = (to: Vector3, d: Vector3): Vector3 => to.crossVectors(d, Math.abs(d.y) > .9 ? X : Y).normalize();
/** Its numbers in the zone (the room: its src/look/green/green.ts, `stem`), or nothing for one that has to stay triangles: nearly all have three points. A straight one gets a middle. */
export function stemOf({ frame, line, thick, sides }: Stemmed): Omit<StemRow, 'color' | 'fourth'> | null {
  const e = frame.elements; if (line.length < 2 || line.length > 3 || sides < 3 || sides > 5 || thick > 255 / 5120 || Math.abs(e[5]! - 1) > 1e-6 || Math.abs(Math.hypot(e[0]!, e[2]!) - 1) > 1e-6) return null;
  // (the file keeps its foot in 1/512 m, and the others from there in 1/1024)
  const kept = (v: Vector3, by: number): Vector3 => v.set(Math.round(v.x * by) / by, Math.round(v.y * by) / by, Math.round(v.z * by) / by); kept(foot.set(...line[0]!).applyMatrix4(frame), 512);
  tip.set(...line[line.length - 1]!).applyMatrix4(frame).sub(foot); if (line.length === 3) mid.set(...line[1]!).applyMatrix4(frame).sub(foot); else mid.copy(tip).multiplyScalar(.5); kept(mid, 1024); kept(tip, 1024);
  if ([...mid, ...tip].some((q) => Math.abs(q) > 1.99) || mid.length() < .004) return null;
  // Where its first ring starts: in the room's own frame, seen from where the file would start it
  along.set(line[1]![0] - line[0]![0], line[1]![1] - line[0]![1], line[1]![2] - line[0]![2]).normalize(); start(drawn, along).applyMatrix4(NONE.extractRotation(frame));
  along.copy(mid).normalize(); start(side, along); up.crossVectors(side, along); const turn = Math.atan2(drawn.dot(up), drawn.dot(side)) / (Math.PI * 2);
  return { at: [foot.x, foot.y, foot.z], mid: [mid.x, mid.y, mid.z], end: [tip.x, tip.y, tip.z], thick, turn: turn - Math.floor(turn) };
}
