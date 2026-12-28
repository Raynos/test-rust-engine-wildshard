// The two roads into the city run on a deck through the inside of the rock, and the rock's skin closed both where they come out, 50 m from the border. It faces the city, so whoever came in saw nothing and
// stood before it: 28 walks of 28 ended there, in and out. (The room itself begins behind the rock: nobody comes along these roads there.)
import { BufferAttribute, BufferGeometry } from 'three';
import { MIDDLE } from '../shaders/common.ts';

/** a corner: its place, then whatever else it says */
type P = number[];
/** m, heights from the zone's own ground: from railing to railing, and as high as somebody on a horse who jumps. `from`, `to`: how far from the city's middle the rock's skin crosses the road; `deep`: where the road begins */
export const OPENING = { from: 194, to: 212, deep: 250, z: [-4.4, 3.4], high: 6 } as const;
/** Steeper than this a face stands in the way; what is flatter is ground, and stays whole */
const STEEP = .7;

/** What is left of a face once the box is taken out of it: the pieces beyond each side, one side after the other; and what was taken out */
function without(face: P[], low: P, high: P): { left: P[][]; hole: P[] } {
  const left: P[][] = []; let rest = face;
  for (const axis of [0, 1, 2] as const) for (const [at, sign] of [[low[axis]!, 1], [high[axis]!, -1]] as const) {
    const off = (p: P): number => (p[axis]! - at) * sign, within: P[] = [], beyond: P[] = [];
    rest.forEach((a, i) => { const b = rest[(i + 1) % rest.length]!, da = off(a), db = off(b); (da >= 0 ? within : beyond).push(a); if (da * db < 0) { const t = da / (da - db), m = a.map((v, k) => (k === axis ? at : v + (b[k]! - v) * t)); within.push(m); beyond.push(m); } });
    if (beyond.length > 2) left.push(beyond); rest = within; if (rest.length < 3) return { left, hole: [] };
  }
  return { left, hole: rest };
}
/** Rock with both roads open, in the room's heights: the land, and what the districts lay over it. New corners on the cut say what lies between their neighbours, in every value that a corner has.
 *  `lined`: from the cut on, walls and a ceiling follow the road back to the border. Without them people got past the end of the railing, 70 cm from the skin, and fell 8 m into the rock */
export function gates(g: BufferGeometry, lined = false): BufferGeometry {
  const names = ['position', ...Object.keys(g.attributes).filter((n) => n !== 'position')], from = names.map((n) => g.getAttribute(n)), ix = g.index!.array, more: P[] = [], index: number[] = [], count = from[0]!.count, corner = (i: number): P => from.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]!));
  for (let i = 0; i < ix.length; i += 3) {
    const p = from[0]!, x = p.getX(ix[i]!), keep = (): void => { index.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); }; if (Math.abs(x) < 125) { keep(); continue; }
    const face = [0, 1, 2].map((k) => corner(ix[i + k]!)), side = Math.sign(x), low = [side > 0 ? OPENING.from : -OPENING.to, MIDDLE - 1, OPENING.z[0]], high = [side > 0 ? OPENING.to : -OPENING.from, MIDDLE + OPENING.high, OPENING.z[1]];
    if ([0, 1, 2].some((a) => face.every((v) => v[a]! <= low[a]!) || face.every((v) => v[a]! >= high[a]!))) { keep(); continue; }
    const [a, b, c] = face as [P, P, P], u = [0, 1, 2].map((k) => b[k]! - a[k]!) as [number, number, number], w = [0, 1, 2].map((k) => c[k]! - a[k]!) as [number, number, number], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const;
    if (Math.abs(n[1]) > STEEP * Math.hypot(...n)) { keep(); continue; }
    const add = (f: P[]): void => { const first = count + more.length; more.push(...f); for (let k = 2; k < f.length; k++) index.push(first, first + k - 1, first + k); }, { left, hole } = without(face, low, high); left.forEach(add);
    // (the hole goes round as its face did, which looks at the city: so its edges, drawn out into the rock, look at the road)
    if (lined) hole.forEach((p, k) => {
      const q = hole[(k + 1) % hole.length]!, on = (a: number, at: number): boolean => Math.abs(p[a]! - at) < 1e-6 && Math.abs(q[a]! - at) < 1e-6; if (!on(2, low[2]!) && !on(2, high[2]!) && !on(1, high[1]!)) return;
      const back = (v: P): P => v.map((x, a) => (a === 0 ? side * OPENING.deep : x)); add([p, q, back(q), back(p)]);
    });
  }
  const out = new BufferGeometry(); let at = 0;
  names.forEach((name, i) => {
    const a = from[i]!, w = a.itemSize, big = new (a.array.constructor as Float32ArrayConstructor)((count + more.length) * w), whole = !(a.array instanceof Float32Array); big.set(a.array);
    more.forEach((v, n) => { for (let k = 0; k < w; k++) big[(count + n) * w + k] = whole ? Math.round(v[at + k]!) : v[at + k]!; }); at += w; out.setAttribute(name, new BufferAttribute(big, w, a.normalized));
  });
  out.setIndex(new BufferAttribute(new Uint32Array(index), 1)); return out;
}
