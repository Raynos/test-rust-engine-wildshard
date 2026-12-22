// Roads along a line, and ground that is cut to their edges. The ground's grid is split exactly where the road
// and its verge end, so an edge is as smooth as the line itself however coarse the grid is.
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Mesh, Vector3, type ColorRepresentation, type Material } from 'three';
import { linear } from './colour.ts';
import { ZoneError } from './errors.ts';
import { apart } from './materials.ts';
import type { Point } from './movers.ts';
import type { Gate, Vec3 } from './pack.ts';

export interface RoadOptions {
  /** The centre line. The road curves smoothly through these points; y is the road's height. */
  points: readonly Point[];
  width: number;
  /** Metres of level ground beside each edge. */
  verge?: number;
  /** Metres after the verge in which the land comes back to its own height. */
  slope?: number;
  colour?: ColorRepresentation | ((at: RoadSpot) => ColorRepresentation | readonly number[]);
  /** The verge keeps the land's own colour without this. */
  vergeColour?: ColorRepresentation;
  /** Its own material, with UVs in metres: across from the middle, and along. Otherwise it is part of the ground. */
  material?: Material;
  /** For footsteps; also makes it a separate mesh. */
  surface?: string;
  /** Stretches, in metres along the road, where the land is left alone and something else carries the road. */
  bridges?: readonly (readonly [number, number])[];
  /** Give both to list it as a route between gates as well. */
  from?: Gate; to?: Gate;
}
/** The nearest place on a road. */
export interface RoadSpot { /** Metres from the middle; to the right of travel is positive. */ side: number; /** Metres from the start. */ along: number; /** The road's height there. */ y: number; far: number }

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const CELL = 8, FILLET = 6, FINE = 2;

export class Road {
  readonly name: string;
  readonly options: Required<Pick<RoadOptions, 'width' | 'verge' | 'slope'>> & RoadOptions;
  /** The centre line as laid, a point about every 2 m. */
  readonly line: readonly Vec3[];
  readonly length: number;
  #along: number[] = [0];
  #cells = new Map<number, number[]>();

  constructor(name: string, options: RoadOptions) {
    const who = `road '${name}'`, given = options.points.map((p) => ('isVector3' in p ? p.clone() : new Vector3(...p)));
    if (given.length < 2) throw new ZoneError(who, `it has ${given.length} points`, 'give at least a start and an end');
    if (given.some((p) => ![p.x, p.y, p.z].every(Number.isFinite))) throw new ZoneError(who, 'one of its points is not made of ordinary numbers', 'check its points for NaN');
    if (given.some((p, i) => i > 0 && Math.hypot(p.x - given[i - 1].x, p.z - given[i - 1].z) < 0.01)) throw new ZoneError(who, 'two points in a row are at the same place', 'leave one out');
    if (!(options.width > 0)) throw new ZoneError(who, `its width is ${options.width}`, 'give the metres from edge to edge');
    this.name = name;
    this.options = { ...options, verge: options.verge ?? 2.5, slope: options.slope ?? 8 };
    const line: Vec3[] = [], curve = new CatmullRomCurve3(given, false, 'centripetal'), last = given.length - 1;
    for (let i = 0; i < last; i++) {
      const steps = Math.max(1, Math.ceil(given[i].distanceTo(given[i + 1]) / FINE));
      for (let k = 0; k < steps; k++) line.push((k === 0 ? given[i] : curve.getPoint((i + k / steps) / last)).toArray());
    }
    line.push(given[last].toArray());
    this.line = line;
    const reach = this.reach, cell = (v: number): number => Math.floor(v / CELL);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      this.#along.push(this.#along[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
      for (let x = cell(Math.min(a[0], b[0]) - reach); x <= cell(Math.max(a[0], b[0]) + reach); x++) for (let z = cell(Math.min(a[2], b[2]) - reach); z <= cell(Math.max(a[2], b[2]) + reach); z++) {
        const key = x * 65536 + z, list = this.#cells.get(key);
        if (list) list.push(i); else this.#cells.set(key, [i]);
      }
    }
    this.length = this.#along[line.length - 1];
  }
  get half(): number { return this.options.width / 2; }
  /** Metres from the middle at which the land no longer notices the road. */
  get reach(): number { return this.half + this.options.verge + this.options.slope + FILLET; }

  /** The nearest place on the road, or null when it is too far off to matter. */
  at(x: number, z: number): RoadSpot | null {
    let best = Infinity, out: RoadSpot | null = null;
    for (const i of this.#cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
      const a = this.line[i - 1], b = this.line[i], dx = b[0] - a[0], dz = b[2] - a[2], long = dx * dx + dz * dz;
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / long)), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t, d = ex * ex + ez * ez;
      if (d >= best) continue;
      best = d;
      const far = Math.sqrt(d);
      out = { far, side: far * (dx * ez - dz * ex >= 0 ? 1 : -1), along: this.#along[i - 1] + Math.sqrt(long) * t, y: a[1] + (b[1] - a[1]) * t };
    }
    return out && out.far <= this.reach ? out : null;
  }
  /** Metres into the nearest bridge; negative outside them. */
  #onBridge(along: number): number { return Math.max(-Infinity, ...(this.options.bridges ?? []).map(([a, b]) => Math.min(along - a, b - along))); }
  /** Metres outside the painted road, negative on it. */
  outside(x: number, z: number): number {
    const spot = this.at(x, z);
    return spot ? Math.max(spot.far - this.half, this.#onBridge(spot.along)) : Infinity;
  }
  /** How much the land follows the road here, 0 to 1. */
  hold(spot: RoadSpot): number {
    const { verge, slope } = this.options, bridge = this.#onBridge(spot.along);
    return (1 - smooth(this.half + verge, this.half + verge + Math.max(0.01, slope), spot.far)) * (bridge === -Infinity ? 1 : 1 - smooth(-1, 3, bridge));
  }

  /** The place at `along` metres, moved `side` metres to the right of travel. `facing` looks along the road. */
  place(along: number, side = 0): { x: number; y: number; z: number; facing: number } {
    let i = 1;
    while (i < this.line.length - 1 && this.#along[i] < along) i++;
    const a = this.line[i - 1], b = this.line[i], long = this.#along[i] - this.#along[i - 1], t = Math.min(1, Math.max(0, (along - this.#along[i - 1]) / long)), dx = (b[0] - a[0]) / long, dz = (b[2] - a[2]) / long;
    return { x: a[0] + dx * long * t - dz * side, y: a[1] + (b[1] - a[1]) * t, z: a[2] + dz * long * t + dx * side, facing: Math.atan2(-dx, -dz) };
  }
  /** Places down both sides, `out` metres past the edge: for lamps, stones and fences. */
  beside(every: number, out: number): { x: number; y: number; z: number; facing: number; side: 1 | -1; along: number }[] {
    const n = Math.max(1, Math.round(this.length / every));
    return Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * this.length).flatMap((along) => ([-1, 1] as const).map((side) => ({ ...this.place(along, side * (this.half + out)), side, along })));
  }
  /** A slab in the shape of the road, for bridges and roads in the air. Give it a material that suits its UVs in metres. */
  slab(material: Material, options: { from?: number; to?: number; thick?: number; wider?: number } = {}): Mesh {
    const { from = 0, to = this.length, thick = 0.4, wider = 0 } = options, half = this.half + wider, stops = [from, ...this.#along.filter((s) => s > from + 0.05 && s < to - 0.05), to];
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    // Four walls, each with its own points so that edges stay sharp: top, right, bottom, left. Then the two ends.
    const ring = (s: number): [number, number, number, number][] => { const l = this.place(s, -half), r = this.place(s, half); return [[l.x, l.y, l.z, -half], [r.x, r.y, r.z, half], [r.x, r.y - thick, r.z, half], [l.x, l.y - thick, l.z, -half]]; };
    const rings = stops.map(ring), quad = (a: number, b: number, c: number, d: number): void => { idx.push(a, b, c, a, c, d); };
    for (let w = 0; w < 4; w++) {
      const base = pos.length / 3;
      rings.forEach((r, i) => { for (const p of [r[w], r[(w + 1) % 4]]) { pos.push(p[0], p[1], p[2]); uv.push(w % 2 ? p[1] : p[3], stops[i]); } });
      for (let i = 0; i + 1 < rings.length; i++) quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
    for (const [r, turn] of [[rings[0], true], [rings[rings.length - 1], false]] as const) {
      const base = pos.length / 3;
      for (const p of r) { pos.push(p[0], p[1], p[2]); uv.push(p[3], p[1]); }
      if (turn) quad(base, base + 3, base + 2, base + 1); else quad(base, base + 1, base + 2, base + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new Mesh(g, material);
    mesh.name = `${this.name} slab`;
    return mesh;
  }
}

/** Metres outside every road, negative on one. Where two meet, the corner between them is rounded. */
export function outsideRoads(roads: readonly Road[], x: number, z: number): number {
  let d = Infinity;
  for (const road of roads) {
    const e = road.outside(x, z);
    if (d === Infinity || e === Infinity) { d = Math.min(d, e); continue; }
    const h = Math.max(0, FILLET - Math.abs(d - e)) / FILLET;
    d = Math.min(d, e) - (h * h * FILLET) / 4;
  }
  return d;
}

/** The land, brought to the height of the roads where they run. */
export function withRoads(height: (x: number, z: number) => number, roads: readonly Road[]): (x: number, z: number) => number {
  if (roads.length === 0) return height;
  return (x, z) => {
    let hold = 0, sum = 0, y = 0;
    for (const road of roads) {
      const spot = road.at(x, z);
      if (!spot) continue;
      const k = road.hold(spot), w = k / (spot.far * spot.far + 0.25);
      hold = Math.max(hold, k); sum += w; y += spot.y * w;
    }
    if (hold === 0) return height(x, z);
    return hold === 1 ? y / sum : height(x, z) * (1 - hold) + (y / sum) * hold;
  };
}

/** Triangles of a flat grid, cut along the edges of the roads and of their verges. `band` is 0 road, 1 verge, 2 land. */
export interface Cut { x: number[]; z: number[]; tri: number[]; band: number[] }
export function cutGrid(size: number, cells: number, centre: readonly [number, number], roads: readonly Road[]): Cut {
  const side = cells + 1, step = size / cells, x: number[] = [], z: number[] = [], d: number[] = [];
  const verge = Math.max(...roads.map((r) => r.options.verge)), levels = verge > 0.2 ? [0, verge] : [0];
  const field = (px: number, pz: number): number => outsideRoads(roads, px, pz);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    let px = centre[0] + (i / cells - 0.5) * size, pz = centre[1] + (j / cells - 0.5) * size, v = field(px, pz);
    // A point that is almost on an edge moves onto it, which saves needle-thin triangles. The rim keeps its place.
    const level = levels.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    if (i > 0 && j > 0 && i < cells && j < cells && Math.abs(v - level) < step * 0.22) {
      let qx = px, qz = pz;
      for (let k = 0; k < 4; k++) {
        const e = 0.01, here = field(qx, qz) - level, gx = (field(qx + e, qz) - field(qx - e, qz)) / (2 * e), gz = (field(qx, qz + e) - field(qx, qz - e)) / (2 * e), g = gx * gx + gz * gz;
        if (!(g > 0.2) || !Number.isFinite(g)) { qx = NaN; break; }
        qx -= (here * gx) / g; qz -= (here * gz) / g;
      }
      if (Math.hypot(qx - px, qz - pz) < step * 0.3 && Math.abs(field(qx, qz) - level) < 1e-3) { px = qx; pz = qz; v = level; }
    }
    x.push(px); z.push(pz); d.push(v);
  }
  let tri: number[] = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const a = j * side + i; tri.push(a, a + side, a + 1, a + side, a + side + 1, a + 1); }

  for (const level of levels) {
    const next: number[] = [], made = new Map<number, number>(), sign = (i: number): number => Math.sign(d[i] - level);
    const between = (a: number, b: number): number => {
      const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 4194304 + hi;
      let at = made.get(key);
      if (at !== undefined) return at;
      let from = 0, to = 1;
      const s = sign(lo);
      for (let k = 0; k < 30; k++) { const m = (from + to) / 2; if (Math.sign(field(x[lo] + (x[hi] - x[lo]) * m, z[lo] + (z[hi] - z[lo]) * m) - level) === s) from = m; else to = m; }
      at = x.push(x[lo] + (x[hi] - x[lo]) * to) - 1; z.push(z[lo] + (z[hi] - z[lo]) * to); d.push(level);
      made.set(key, at);
      return at;
    };
    for (let t = 0; t < tri.length; t += 3) {
      const s = [sign(tri[t]), sign(tri[t + 1]), sign(tri[t + 2])];
      if (!(s.includes(1) && s.includes(-1))) { next.push(tri[t], tri[t + 1], tri[t + 2]); continue; }
      // Turn it so that corner a stands alone, or so that a lies on the edge.
      const zero = s.indexOf(0), lone = zero >= 0 ? zero : s.findIndex((v) => s.filter((o) => o === v).length === 1);
      const a = tri[t + lone], b = tri[t + ((lone + 1) % 3)], c = tri[t + ((lone + 2) % 3)];
      if (zero >= 0) { const m = between(b, c); next.push(a, b, m, a, m, c); continue; }
      const p = between(a, b), q = between(a, c);
      next.push(a, p, q);
      if (Math.hypot(x[p] - x[c], z[p] - z[c]) < Math.hypot(x[b] - x[q], z[b] - z[q])) next.push(p, b, c, p, c, q); else next.push(p, b, q, b, c, q);
    }
    tri = next;
  }
  const band: number[] = [];
  for (let t = 0; t < tri.length; t += 3) {
    const v = [d[tri[t]], d[tri[t + 1]], d[tri[t + 2]]], low = Math.min(...v), high = Math.max(...v), mid = high - low > 1e-9 ? 0 : field((x[tri[t]] + x[tri[t + 1]] + x[tri[t + 2]]) / 3, (z[tri[t]] + z[tri[t + 1]] + z[tri[t + 2]]) / 3);
    const inside = (level: number): boolean => (high - low > 1e-9 ? high <= level : mid < level);
    band.push(inside(0) ? 0 : levels.length > 1 && inside(verge) ? 1 : 2);
  }
  return { x, z, tri, band };
}

export interface GroundPiece { name: string; geometry: BufferGeometry; material: Material; surface: string }
/**
 * The ground as meshes that share the points along their borders: the land, the painted roads, the painted verges,
 * and one more for each road with its own material. Paint is kept apart from the land by a material of its own, or
 * far away the cook would let the land's colour slide across a flat road.
 */
export function layGround(name: string, cut: Cut, roads: readonly Road[], land: {
  height: (x: number, z: number) => number; step: number; colour?: (x: number, z: number, y: number) => ColorRepresentation | readonly number[]; material: Material; surface: string;
}): GroundPiece[] {
  interface Piece { road: Road | null; paint: 'road' | 'verge' | null; index: number[]; at: Map<number, number>; pos: number[]; nrm: number[]; uv: number[]; col: number[] }
  const pieces = new Map<Road | string | null, Piece>(), rgb = (c: ColorRepresentation | readonly number[]): readonly number[] => (Array.isArray(c) ? c : linear(c as ColorRepresentation)), coloured = land.colour !== undefined || roads.some((r) => r.options.colour !== undefined);
  const nearest = (x: number, z: number): Road => roads.reduce((a, b) => ((b.at(x, z)?.far ?? Infinity) < (a.at(x, z)?.far ?? Infinity) ? b : a));
  const heights = new Map<number, number>(), normal = new Vector3(), h = land.step;
  const heightOf = (i: number): number => {
    let y = heights.get(i);
    if (y === undefined) {
      y = land.height(cut.x[i], cut.z[i]);
      if (!Number.isFinite(y)) throw new ZoneError(name, `its height at x ${cut.x[i]}, z ${cut.z[i]} is ${y}`, 'return an ordinary number for every place');
      heights.set(i, y);
    }
    return y;
  };
  for (let t = 0; t < cut.band.length; t++) {
    const corners = [cut.tri[t * 3], cut.tri[t * 3 + 1], cut.tri[t * 3 + 2]], mx = corners.reduce((s, i) => s + cut.x[i], 0) / 3, mz = corners.reduce((s, i) => s + cut.z[i], 0) / 3;
    const band = cut.band[t], road = band < 2 ? nearest(mx, mz) : null, own = band === 0 && road && (road.options.material || road.options.surface) ? road : null;
    const paint = own || !road ? null : band === 0 && road.options.colour !== undefined ? 'road' : band === 1 && road.options.vergeColour !== undefined ? 'verge' : null;
    let piece = pieces.get(own ?? paint);
    if (!piece) pieces.set(own ?? paint, piece = { road: own, paint, index: [], at: new Map(), pos: [], nrm: [], uv: [], col: [] });
    for (const i of corners) {
      const key = i * 64 + band * 16 + (road ? roads.indexOf(road) % 16 : 0);
      let at = piece.at.get(key);
      if (at === undefined) {
        const x = cut.x[i], z = cut.z[i], y = heightOf(i), spot = road?.at(x, z);
        at = piece.pos.push(x, y, z) / 3 - 1;
        piece.at.set(key, at);
        normal.set(land.height(x - h, z) - land.height(x + h, z), 2 * h, land.height(x, z - h) - land.height(x, z + h)).normalize();
        piece.nrm.push(normal.x, normal.y, normal.z);
        if (own && spot) piece.uv.push(spot.side, spot.along); else piece.uv.push(x, z);
        if (coloured) {
          const o = road?.options, painted = band === 0 ? o?.colour : band === 1 ? o?.vergeColour : undefined;
          piece.col.push(...rgb(typeof painted === 'function' ? painted(spot ?? { side: 0, along: 0, y, far: 0 }) : painted ?? land.colour?.(x, z, y) ?? '#ffffff').slice(0, 3));
        }
      }
      piece.index.push(at);
    }
  }
  return [...pieces.values()].map((p) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p.pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(p.nrm), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(p.uv), 2));
    if (coloured) g.setAttribute('color', new BufferAttribute(Float32Array.from(p.col), 3));
    g.setIndex(p.index);
    return { name: p.road ? p.road.name : p.paint ? `${name} ${p.paint}` : name, geometry: g, material: p.road?.options.material ?? (p.paint || p.road ? apart(land.material, `${land.material.name || name} ${p.paint ?? p.road!.name}`) : land.material), surface: p.road?.options.surface ?? land.surface };
  });
}
