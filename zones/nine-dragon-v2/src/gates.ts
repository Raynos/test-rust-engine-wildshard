// The two roads into the city run on a deck through the inside of the rock, and the rock's skin closed both where they come out, 50 m from the border. It faces the city, so whoever came in saw nothing and
// stood before it: 28 walks of 28 ended there, in and out. (The room itself begins behind the rock: nobody comes along these roads there.)
import { BufferAttribute, BufferGeometry } from 'three';
import { MIDDLE } from '../shaders/common.ts';

type P = [number, number, number];
/** m, heights from the zone's own ground: from railing to railing, and as high as somebody on a horse who jumps. `from`, `to`: how far from the city's middle the rock's skin crosses the road */
export const OPENING = { from: 194, to: 212, z: [-4.4, 3.4], high: 6 } as const;
/** Steeper than this a face stands in the way; what is flatter is ground, and stays whole */
const STEEP = .7;

/** What is left of a face once the box is taken out of it: the pieces beyond each side, one side after the other */
function without(face: P[], low: P, high: P): P[][] {
  const left: P[][] = []; let rest = face;
  for (const axis of [0, 1, 2] as const) for (const [at, sign] of [[low[axis], 1], [high[axis], -1]] as const) {
    const off = (p: P): number => (p[axis] - at) * sign, within: P[] = [], beyond: P[] = [];
    rest.forEach((a, i) => { const b = rest[(i + 1) % rest.length]!, da = off(a), db = off(b); (da >= 0 ? within : beyond).push(a); if (da * db < 0) { const t = da / (da - db), m = a.map((v, k) => (k === axis ? at : v + (b[k]! - v) * t)) as P; within.push(m); beyond.push(m); } });
    if (beyond.length > 2) left.push(beyond); rest = within; if (rest.length < 3) return left;
  }
  return left;
}
/** The land with both roads open. In the room's heights, as the land is */
export function gates(g: BufferGeometry): BufferGeometry {
  const at = g.getAttribute('position').array, ix = g.index!.array, pos = Array.from(at), index: number[] = [];
  for (let i = 0; i < ix.length; i += 3) {
    const face = [0, 1, 2].map((k) => { const o = ix[i + k]! * 3; return [at[o]!, at[o + 1]!, at[o + 2]!] as P; }), keep = (): void => { index.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); };
    const side = Math.sign(face[0]![0]), low: P = [side > 0 ? OPENING.from : -OPENING.to, MIDDLE - 1, OPENING.z[0]], high: P = [side > 0 ? OPENING.to : -OPENING.from, MIDDLE + OPENING.high, OPENING.z[1]];
    if (([0, 1, 2] as const).some((a) => face.every((p) => p[a] <= low[a]) || face.every((p) => p[a] >= high[a]))) { keep(); continue; }
    const [a, b, c] = face as [P, P, P], u = b.map((v, k) => v - a[k]!) as P, w = c.map((v, k) => v - a[k]!) as P, n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const;
    if (Math.abs(n[1]) > STEEP * Math.hypot(...n)) { keep(); continue; }
    const pieces = without(face, low, high);
    for (const p of pieces) { const first = pos.length / 3; for (const v of p) pos.push(...v); for (let k = 2; k < p.length; k++) index.push(first, first + k - 1, first + k); }
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); out.setIndex(new BufferAttribute(new Uint32Array(index), 1)); return out;
}
