// LevelCtx: everything a kit piece needs while a level is being generated.
import type * as THREE from 'three';
import { GeoBuilder } from './geo.ts';
import type { RGB } from './geo.ts';
import { Rng } from '../core/rng.ts';
import { floorY, ceilY, WORLD_HALF } from '../core/constants.ts';
import type { Theme } from './theme.ts';
import type { SignAtlas } from './signs.ts';
/** Squares of the light picture along one side of a level. */
export const LIGHT_GRID_RES = 96;

export interface BoxCol { x: number; y: number; z: number; hx: number; hy: number; hz: number; rotY: number; }
export interface Lot { x0: number; z0: number; x1: number; z1: number; }
/** A walkable triangle soup (stairs, ramps, slabs) for trimesh colliders. */
export interface TriCol { verts: number[]; idx: number[]; }
export interface Place { id: string; x: number; y: number; z: number; r: number; }
export interface Anchor { x: number; y: number; z: number; }
export interface PropSpot { kind: string; x: number; y: number; z: number; rot: number; data?: any; }

const OCC = 2; // occupancy cell (m)
const OCC_N = (WORLD_HALF * 2) / OCC;

export class LevelCtx {
  g: GeoBuilder;
  rng: Rng;
  y0: number;
  y1: number;
  colliders: BoxCol[] = [];
  tris: TriCol = { verts: [], idx: [] };
  anchors: Anchor[] = [];
  places = new Map<string, Place>();
  /** points on open street, for spawning life */
  streetPts: { x: number; z: number; w: number }[] = [];
  /** interactive / animated things the runtime instantiates (steam vents, npc seats, chests...) */
  spots: PropSpot[] = [];
  /** occupancy: 0 free, 1 building, 2 reserved/plaza, 3 void (well) */
  occ = new Uint8Array(OCC_N * OCC_N);
  light = new Float32Array(LIGHT_GRID_RES * LIGHT_GRID_RES * 3);

  public level: number;
  public theme: Theme;
  public atlas: SignAtlas;
  constructor(level: number, theme: Theme, atlas: SignAtlas, seed: string) { this.level = level; this.theme = theme; this.atlas = atlas;
    this.g = new GeoBuilder(125);
    // The road round the zone stands at level 5's height, and hides the four levels below it.
    this.g.hidden = level < 5;
    this.g.skyline = level === 9;
    this.rng = new Rng(seed);
    this.y0 = floorY(level);
    this.y1 = level < 9 ? ceilY(level) : floorY(level) + 62;
  }

  // ---- occupancy
  occIdx(x: number, z: number): number {
    const i = Math.floor((x + WORLD_HALF) / OCC), j = Math.floor((z + WORLD_HALF) / OCC);
    if (i < 0 || j < 0 || i >= OCC_N || j >= OCC_N) return -1;
    return j * OCC_N + i;
  }
  occAt(x: number, z: number): number {
    const k = this.occIdx(x, z);
    return k < 0 ? 1 : this.occ[k];
  }
  markRect(x0: number, z0: number, x1: number, z1: number, v: number) {
    for (let z = z0 + OCC / 2; z < z1; z += OCC) for (let x = x0 + OCC / 2; x < x1; x += OCC) {
      const k = this.occIdx(x, z);
      if (k >= 0) this.occ[k] = v;
    }
  }
  markCircle(cx: number, cz: number, r: number, v: number) {
    for (let z = cz - r; z <= cz + r; z += OCC) for (let x = cx - r; x <= cx + r; x += OCC) {
      if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) {
        const k = this.occIdx(x, z);
        if (k >= 0) this.occ[k] = v;
      }
    }
  }
  /** distance of free space from a point in a direction, up to max */
  freeRun(x: number, z: number, dx: number, dz: number, max: number): number {
    for (let t = 1; t <= max; t += 1) if (this.occAt(x + dx * t, z + dz * t) === 1) return t - 1;
    return max;
  }

  // ---- colliders
  col(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY = 0) {
    if (this.g.muted) return;
    this.colliders.push({ x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, rotY });
  }
  /** box that is drawn and collides */
  solid(kind: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: RGB, o: Parameters<GeoBuilder['box']>[8] = {}) {
    this.g.box(kind, x, y, z, sx, sy, sz, c, o);
    this.col(x, y, z, sx, sy, sz, o.rotY ?? 0);
  }
  /** walkable quad for the trimesh collider (CCW from above) */
  walkQuad(p0: readonly number[], p1: readonly number[], p2: readonly number[], p3: readonly number[]) {
    const b = this.tris.verts.length / 3;
    this.tris.verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
    this.tris.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  anchor(x: number, y: number, z: number) {
    this.anchors.push({ x, y, z });
  }
  place(id: string, x: number, z: number, r = 6, y = this.y0) {
    this.places.set(id, { id, x, y, z, r });
  }
  spot(kind: string, x: number, y: number, z: number, rot = 0, data?: any) {
    this.spots.push({ kind, x, y, z, rot, data });
  }

  /** splat neon light into the level's light grid */
  glow(x: number, z: number, c: RGB, power: number, radius = 11) {
    if (this.g.muted) return;
    const N = LIGHT_GRID_RES;
    const cell = (WORLD_HALF * 2) / N;
    const ci = (x + WORLD_HALF) / cell, cj = (z + WORLD_HALF) / cell;
    const rc = radius / cell;
    const i0 = Math.max(0, Math.floor(ci - rc)), i1 = Math.min(N - 1, Math.ceil(ci + rc));
    const j0 = Math.max(0, Math.floor(cj - rc)), j1 = Math.min(N - 1, Math.ceil(cj + rc));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) / rc;
      if (d >= 1) continue;
      const w = (1 - d) * (1 - d) * power;
      const k = (j * N + i) * 3;
      this.light[k] += c[0] * w;
      this.light[k + 1] += c[1] * w;
      this.light[k + 2] += c[2] * w;
    }
  }

  neonColor(): RGB {
    return this.rng.weighted(this.theme.neon);
  }
  wallColor(): RGB {
    const c = this.rng.pick(this.theme.walls);
    const k = this.rng.range(0.82, 1.12);
    return [c[0] * k, c[1] * k, c[2] * k];
  }
}

export interface LevelBuild {
  level: number;
  group: THREE.Group;
  colliders: BoxCol[];
  tris: TriCol;
  anchors: Anchor[];
  places: Map<string, Place>;
  streetPts: { x: number; z: number; w: number }[];
  spots: PropSpot[];
  light: Float32Array;
}
