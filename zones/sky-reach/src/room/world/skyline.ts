import { CylinderGeometry, LatheGeometry, Matrix4, TorusGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { KIND, MeshBuilder } from '../util/meshBuilder.ts';
import type { Paint } from '../util/meshBuilder.ts';

const placement = new Matrix4();
type Part = { first: number; vertices: number; coarse: number[] };
const omitted: number[] = [];
const cache = new WeakMap<BufferGeometry, Map<number, number[]>>();

/** Join adjacent columns in a surface of revolution. Preserve both copies
 * of each seam and every separate cap so that normals stay on their own
 * faces. Only indices change, keeping the exact paint and the wind weights. */
function reduce(g: BufferGeometry, across: number, around: number, map: (i: number) => number) {
  const key = across * 4096 + around;
  let entries = cache.get(g);
  const existing = entries?.get(key);
  if (existing) return existing;
  const source = g.index!.array;
  const out: number[] = [];
  for (let i = 0; i < source.length; i += 3) {
    const a = map(source[i]),
      b = map(source[i + 1]),
      c = map(source[i + 2]);
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  if (!entries) cache.set(g, (entries = new Map()));
  entries.set(key, out);
  return out;
}

const sample = (i: number, n: number, k: number) => Math.round((Math.round((i * k) / n) * n) / k);
// Budget the number of sides for a chord depth near 10 cm on a circle.
// Pick only existing columns, so anchors, paint and smooth normals survive.
const sides = (width: number) => Math.max(4, Math.ceil(4.7 * Math.sqrt(width)));
function silhouette(g: BufferGeometry, width: number) {
  if (!g.index) return;
  if (g instanceof CylinderGeometry) {
    const p = g.parameters;
    if (p.heightSegments !== 1 || !p.radiusTop || !p.radiusBottom) return;
    const n = Math.floor(p.radialSegments),
      k = sides(width);
    if (n <= k) return;
    const row = n + 1,
      caps = row * 2;
    // Side rings, then a repeated centre and a rim per cap.
    return reduce(g, k, 0, (i) => {
      if (i < caps) return i - (i % row) + sample(i % row, n, k);
      const j = (i - caps) % (n + row);
      return j < n ? i - j : i - j + n + sample(j - n, n, k);
    });
  }
  if (g instanceof TorusGeometry) {
    const p = g.parameters;
    const n = Math.floor(p.tubularSegments),
      m = Math.floor(p.radialSegments);
    const k = Math.min(n, Math.max(2, Math.ceil((sides(width) * p.arc) / (2 * Math.PI))));
    const l = Math.min(m, Math.max(3, Math.ceil(4.7 * Math.sqrt(width * p.tube))));
    if (n === k && m === l) return;
    const row = n + 1;
    return reduce(g, k, l, (i) => row * sample(Math.floor(i / row), m, l) + sample(i % row, n, k));
  }
  if (g instanceof LatheGeometry) {
    const n = Math.floor(g.parameters.segments),
      k = sides(width);
    if (n <= k) return;
    const row = g.parameters.points.length;
    return reduce(g, k, 0, (i) => row * sample(Math.floor(i / row), n, k) + (i % row));
  }
}

/** Scenery alone has enough small cylinders, rings, chain
 * links and fittings to need an extra silhouette beyond the middle view.
 * Terrain triangles, cloth, the actor kits and colliders remain independent. */
export class SceneryBuilder extends MeshBuilder {
  private parts: Part[] = [];
  get skyline() {
    return this.parts.length !== 0;
  }

  override add(g: BufferGeometry, paint: Paint, local?: Matrix4): this {
    if (local && !paint.flat && paint.kind !== KIND.glow && !paint.emissive) {
      if (!g.boundingBox) g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      const t = placement.multiplyMatrices(this.m, local).elements;
      const x = (max.x - min.x) * Math.sqrt(t[0] * t[0] + t[1] * t[1] + t[2] * t[2]);
      const y = (max.y - min.y) * Math.sqrt(t[4] * t[4] + t[5] * t[5] + t[6] * t[6]);
      const z = (max.z - min.z) * Math.sqrt(t[8] * t[8] + t[9] * t[9] + t[10] * t[10]);
      const width = g instanceof TorusGeometry ? Math.max(x, y) : Math.max(x, z);
      // At the start of the final tier a 23 cm fitting is roughly
      // two pixels at 1080p. Keep longer objects such as rails and chords.
      const coarse = Math.max(x, y, z) < 0.228 ? omitted : silhouette(g, width);
      if (coarse !== undefined)
        this.parts.push({ first: this.vertexCount, vertices: g.getAttribute('position').count, coarse });
    }
    return super.add(g, paint, local);
  }

  /** Finalise default parts while leaving each hand-authored range alone. */
  complete(flags: Uint8Array, automatic: number, middle: number) {
    const extra: number[] = [];
    for (const part of this.parts) {
      const { first, vertices, coarse } = part;
      if (flags[first] !== automatic) continue;
      flags.fill(middle, first, first + vertices);
      for (const i of coarse) extra.push(first + i);
    }
    this.parts = [];
    return extra;
  }
}
