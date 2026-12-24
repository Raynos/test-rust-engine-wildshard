// Points go where nobody can miss them: on smooth hides, felt and wood that were rounded off with far more points than their shape needs.
import { BufferAttribute, BufferGeometry } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

await Simplifier.ready;
/** The same shape with fewer triangles. Nothing moves by more than about `error` metres; normals stay within `facing` (0.05 is 3 degrees), colours, as the eye
 *  sees them, and other point data within `rest` of what they span. A picture slides by no more than the shape does. */
export function slim(whole: BufferGeometry, error: number, { facing = .05, rest = .04 } = {}): BufferGeometry {
  const g = mergeVertices(whole, 1e-6), n = g.getAttribute('position').count, P = new Float32Array(n * 3), I = Uint32Array.from(g.index!.array), rows: Float32Array[] = [], weights: number[] = [];
  const p = g.getAttribute('position'); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = p.getComponent(i, c);
  for (const [name, a] of Object.entries(g.attributes)) if (name !== 'position') for (let c = 0; c < a.itemSize; c++) {
    const v = Float32Array.from({ length: n }, (_, i) => (name === 'color' && c < 3 ? Math.sqrt(Math.max(0, a.getComponent(i, c))) : a.getComponent(i, c))), low = v.reduce((x, y) => Math.min(x, y), Infinity), span = v.reduce((x, y) => Math.max(x, y), -Infinity) - low; if (!(span > 0)) continue;
    let w = name === 'normal' ? error / facing : name === 'color' ? error / rest : error / (rest * span);
    if (name === 'uv') { const r: number[] = []; for (let t = 0; t < I.length; t += 3) { const u = Math.abs(v[I[t]] - v[I[t + 1]]), d = Math.hypot(...[0, 1, 2].map((k) => P[I[t] * 3 + k] - P[I[t + 1] * 3 + k])); if (u > 1e-6 && d > 1e-5) r.push(d / u); } r.sort((x, y) => x - y); w = r[r.length >> 1] ?? 0; }
    rows.push(v); weights.push(w);
  }
  const size = rows.length, extra = new Float32Array(n * size); rows.forEach((v, c) => { for (let i = 0; i < n; i++) extra[i * size + c] = v[i]; });
  const [index] = Simplifier.simplifyWithAttributes(I, P, 3, extra, size, weights, null, 0, error, ['ErrorAbsolute', 'LockBorder']), to = new Map<number, number>();
  const short = Uint32Array.from(index, (i) => { let k = to.get(i); if (k === undefined) to.set(i, (k = to.size)); return k; }), out = new BufferGeometry(); out.name = whole.name;
  for (const [name, a] of Object.entries(g.attributes)) { const d = new Float32Array(to.size * a.itemSize); for (const [i, k] of to) for (let c = 0; c < a.itemSize; c++) d[k * a.itemSize + c] = a.getComponent(i, c); out.setAttribute(name, new BufferAttribute(d, a.itemSize)); }
  out.setIndex(new BufferAttribute(short, 1)); return out;
}
