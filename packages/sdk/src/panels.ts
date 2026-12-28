// Walls that were drawn from numbers: panes, sills and the sides of boxes, four corners each, on whole steps of 1/256 m in the frame of the wall they
// belong to. A zone that knows them says so, and the cook stores the steps, 3 to 4 bytes a triangle where corner by corner takes 15. They get no
// coarser forms, so say when they are gone. See crates/format/src/coder/panels.rs.
import type { BufferGeometry } from 'three';
import { ZoneError } from './errors.ts';
import type { Mesh, PackData } from './pack.ts';

/** Steps of a metre: of a corner, and of where a wall stands. And what the two numbers of its turn are parts of. */
export const PANEL_STEPS = 256, WALL_STEPS = 4096, WALL_TURN = 16384;
/** Rectangles of a mesh at most: they are one group on the card. */
export const MOST_PANELS = 1280;
/** Where a wall's frame lies: x along it to the right as one sees it from outside, y up, z out of it. */
export interface PanelWall { /** In steps of 1/4096 m. */ at: readonly [number, number, number]; /** Cosine and sine of its turn about y, of 16,384. */ turn: readonly [number, number] }
/** Four corners in steps of 1/256 m, against the clock as one sees them. Their picture goes from (0, 0) over (1, 0) and (1, 1) to (0, 1). */
export interface Panel { wall: number; corners: readonly number[] }
export interface Panels {
  walls: readonly PanelWall[]; /** One for each four points of the geometry, in their order. Those of a wall follow one another. */ list: readonly Panel[];
  /** What a metre adds to the shader's extra values, or 0 for one that goes by no length: the second goes by the side from the first corner to the second, the third by that from the first to the last, the fourth by how far a corner stands out of the wall. Values that follow it, rounded, cost next to nothing. */ laws?: readonly [number, number, number];
}
/** The wall that stands at a place in metres and looks towards `turn`, in radians about y from z to x. */
export const panelWall = (x: number, y: number, z: number, turn: number): PanelWall => ({ at: [Math.round(x * WALL_STEPS), Math.round(y * WALL_STEPS), Math.round(z * WALL_STEPS)], turn: [Math.round(Math.cos(turn) * WALL_TURN), Math.round(Math.sin(turn) * WALL_TURN)] });
/** A corner in metres. */
export function panelPoint({ at, turn: [c, s] }: PanelWall, x: number, y: number, z: number): [number, number, number] {
  const k = WALL_TURN * PANEL_STEPS; return [at[0] / WALL_STEPS + (x * c + z * s) / k, at[1] / WALL_STEPS + y / PANEL_STEPS, at[2] / WALL_STEPS + (z * c - x * s) / k];
}

const PANELS = new WeakMap<BufferGeometry, Panels>();
export const panelsOf = (g: BufferGeometry): Panels | undefined => PANELS.get(g);

/** Says that a geometry is nothing but these rectangles: points 4n to 4n + 3 are the corners of the n-th, its triangles are 0 1 2 and 0 2 3. All of a rectangle's points have one colour, but for its fourth number, and the same extra values, but for the fourth. */
export function panels<T extends BufferGeometry>(geometry: T, p: Panels): T {
  const who = `panels '${geometry.name}'`, at = geometry.getAttribute('position'), index = geometry.index, uv = geometry.getAttribute('uv');
  if (!p.list.length || p.list.length > MOST_PANELS) throw new ZoneError(who, `it has ${p.list.length} rectangles`, `give it 1 to ${MOST_PANELS}, and make several shapes of more`);
  if (at?.count !== p.list.length * 4 || index?.count !== p.list.length * 6 || !uv) throw new ZoneError(who, 'its points, triangles or places on a picture are not those of its rectangles', 'give four points and two triangles for each, and uv');
  const seen = new Set<number>(); let last = -1;
  p.list.forEach((q, n) => {
    const wall = p.walls[q.wall]; if (!wall || q.corners.length !== 12 || q.corners.some((v) => !Number.isInteger(v) || Math.abs(v) > 1 << 17)) throw new ZoneError(who, `rectangle ${n} has no wall, or corners that are no whole steps`, 'give twelve whole numbers and the number of its wall');
    if (q.wall !== last) { if (seen.has(q.wall)) throw new ZoneError(who, `the rectangles of wall ${q.wall} do not follow one another`, 'sort them by wall'); seen.add(last = q.wall); }
    for (let c = 0; c < 4; c++) {
      const m = panelPoint(wall, q.corners[c * 3]!, q.corners[c * 3 + 1]!, q.corners[c * 3 + 2]!), i = n * 4 + c;
      if (Math.hypot(m[0] - at.getX(i), m[1] - at.getY(i), m[2] - at.getZ(i)) > .002) throw new ZoneError(who, `corner ${c} of rectangle ${n} is somewhere else in the geometry`, 'use panelPoint() for its points');
      if (Math.abs(uv.getX(i) - (c === 1 || c === 2 ? 1 : 0)) + Math.abs(uv.getY(i) - (c > 1 ? 1 : 0)) > 1e-4) throw new ZoneError(who, `corner ${c} of rectangle ${n} has another place on its picture`, 'use (0, 0), (1, 0), (1, 1) and (0, 1)');
    }
    for (let k = 0; k < 6; k++) if (index.getX(n * 6 + k) !== n * 4 + [0, 1, 2, 0, 2, 3][k]!) throw new ZoneError(who, `rectangle ${n} has other triangles`, 'use 0 1 2 and 0 2 3 of its points');
  });
  PANELS.set(geometry, p); return geometry;
}

/** The same rectangles for a geometry that lies somewhere else: `by` metres on, in whole steps. */
export function movedPanels(geometry: BufferGeometry, p: Panels, by: readonly [number, number, number]): void {
  PANELS.set(geometry, { ...p, walls: p.walls.map((w) => ({ ...w, at: [Math.round(w.at[0] + by[0] * WALL_STEPS), Math.round(w.at[1] + by[1] * WALL_STEPS), Math.round(w.at[2] + by[2] * WALL_STEPS)] })) });
}

/** What the pack says of them. */
export function packPanels(p: Panels, data: Pick<PackData, 'add'>): NonNullable<Mesh['panels']> {
  return { walls: data.add(Float32Array.from(p.walls.flatMap((w) => [...w.at, ...w.turn])), 5), rows: data.add(Float32Array.from(p.list.flatMap((q) => [q.wall, ...q.corners])), 13), laws: [...(p.laws ?? [0, 0, 0])] };
}
