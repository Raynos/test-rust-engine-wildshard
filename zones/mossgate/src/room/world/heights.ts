// Baked height grids for the land above (and, later, the land under the hills).
import { clamp } from '../core/math.ts';
import { HALF, surfaceHeight, clearLayoutCaches } from './layout.ts';

export const GRID_N = 321; // samples per side
export const CELL = (HALF * 2) / (GRID_N - 1); // 1.5625 m
/** The two halves of a cell in `hole`, as the land is drawn: A over corners (i,j), (i+1,j), (i,j+1); B the other. */
export const HOLE_A = 1, HOLE_B = 2;
export const CAVE_SHELL_EPSILON = 0.035;

export class Heights {
  readonly n = GRID_N;
  readonly cell = CELL;
  /** Surface height per sample. */
  readonly surf = new Float32Array(GRID_N * GRID_N);
  /** Where the surface is cut away (a shaft or a way down), per cell: HOLE_A and HOLE_B for each half, 0 for none. */
  readonly hole = new Uint8Array((GRID_N - 1) * (GRID_N - 1));
  /** Under-hill floor and ceiling per sample; ceil <= floor means solid rock. */
  readonly floor = new Float32Array(GRID_N * GRID_N);
  readonly ceil = new Float32Array(GRID_N * GRID_N);
  min = 1e9;
  max = -1e9;

  bakeSurface(): void {
    const n = this.n;
    for (let j = 0; j < n; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < n; i++) {
        const x = -HALF + i * CELL;
        const h = surfaceHeight(x, z);
        this.surf[j * n + i] = h;
        if (h < this.min) this.min = h;
        if (h > this.max) this.max = h;
      }
    }
    clearLayoutCaches();
  }

  private sample(grid: Float32Array, x: number, z: number): number {
    const n = this.n;
    const fx = clamp((x + HALF) / CELL, 0, n - 1.0001);
    const fz = clamp((z + HALF) / CELL, 0, n - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const k = j * n + i;
    const a = grid[k], b = grid[k + 1], c = grid[k + n], d = grid[k + n + 1];
    // match the mesh triangulation: diagonal from (i,j+1) to (i+1,j)
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  /** Height of the land above at (x,z). */
  h(x: number, z: number): number { return this.sample(this.surf, x, z); }
  floorAt(x: number, z: number): number { return this.sample(this.floor, x, z); }
  ceilAt(x: number, z: number): number { return this.sample(this.ceil, x, z); }

  /** True if there is open cave at (x,z). */
  caveOpen(x: number, z: number): boolean { return this.ceilAt(x, z) - this.floorAt(x, z) > 0.6; }

  /** The space inside the baked cave shell, including the shaft below an opening's rim. */
  caveContains(x: number, y: number, z: number): boolean {
    if (Math.abs(x) >= HALF || Math.abs(z) >= HALF) return false;
    const floor = this.floorAt(x, z);
    const ceiling = this.ceilAt(x, z);
    const surface = this.h(x, z);
    const top = this.isHole(x, z) ? surface : Math.min(ceiling, surface);
    return ceiling - floor > 0.6 && y >= floor - CAVE_SHELL_EPSILON
      && y <= top + CAVE_SHELL_EPSILON && y < surface;
  }

  /** This is the same cell coverage used by the cave mesh. */
  caveCellOpen(i: number, j: number): boolean {
    const a = j * this.n + i, b = a + this.n;
    return this.ceil[a] - this.floor[a] > 0.6 || this.ceil[a + 1] - this.floor[a + 1] > 0.6
      || this.ceil[b] - this.floor[b] > 0.6 || this.ceil[b + 1] - this.floor[b + 1] > 0.6;
  }

  /** Cells cut out of the land for a lift's deck, beyond what its shaft had when the verges were strewn. */
  late = new Set<number>();
  isLate(x: number, z: number): boolean {
    return this.late.has(Math.floor((z + HALF) / CELL) * (this.n - 1) + Math.floor((x + HALF) / CELL));
  }

  isHole(x: number, z: number): boolean {
    const n = this.n - 1;
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    const i = clamp(Math.floor(fx), 0, n - 1);
    const j = clamp(Math.floor(fz), 0, n - 1);
    const cut = this.hole[j * n + i];
    // (the half of the cell this point lies in, split on the same diagonal as the land)
    return cut !== 0 && (cut & (fx - i + (fz - j) <= 1 ? HOLE_A : HOLE_B)) !== 0;
  }

  /** Unit normal of the surface. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }): void {
    const e = CELL;
    const dx = this.h(x + e, z) - this.h(x - e, z);
    const dz = this.h(x, z + e) - this.h(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l; out.y = (2 * e) / l; out.z = -dz / l;
  }

  /** Slope in 0..1 (0 flat, 1 vertical). */
  slope(x: number, z: number): number {
    const e = CELL;
    const dx = this.h(x + e, z) - this.h(x - e, z);
    const dz = this.h(x, z + e) - this.h(x, z - e);
    return 1 - (2 * e) / Math.hypot(dx, 2 * e, dz);
  }

  /** The ground a body at height y would stand on: the surface, or the cave floor if it is under the hills. */
  ground(x: number, y: number, z: number): number {
    const s = this.h(x, z);
    if (y > s - 3 && !this.isHole(x, z)) return s;
    const c = this.ceilAt(x, z), f = this.floorAt(x, z);
    if (c - f > 0.6 && y < c + 1) return f;
    if (this.isHole(x, z)) return f;
    return s;
  }
}
