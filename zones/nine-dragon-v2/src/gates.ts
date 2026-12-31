// The two roads into the city run on a deck through the inside of the rock, and the rock's skin closed both where they come out, 50 m from the border. It faces the city, so whoever came in saw nothing and
// stood before it: 28 walks of 28 ended there, in and out. (The room itself begins behind the rock: nobody comes along these roads there.)
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, type Object3D } from 'three';
import { MIDDLE } from '../shaders/common.ts';
import type { Box } from './solids.ts';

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

/** The Night Market Terminus, the lit end of the Kitchen Line, stands right across the western road, 2 to 6 m behind the rock (the room: src/districts/kitchen-line/station.ts). The room has it so, for nobody comes in there.
 *  Front, sign, lamps, roof, tiles and benches stay as the room has them. Only its stair of ten steps goes, with the edges, the two handrails and the dark wall behind, and the road leads through its hall, 4.6 m wide and 3.5 m high.
 *  A decision of the project's lead, 28 December 2026. Metres, heights from the zone's own ground. `x`: from the dark wall to the front, `z`: between the tiled walls. */
export const HALL = { x: [-199.9, -196.5], z: [-3, 1.6], floor: .12, high: 5.2 } as const;
/** What the stair's place gets for a floor: from the end of the road's deck up to the lane's paving, no step at either end */
export const RAMP = { from: [-201.05, -.012], to: [-195.9, .123], z: [-5.9, 4.5] } as const;
/** The hall's two walls and the ramp hold people: in the room's metres, 250 above the zone's */
export const HALL_SOLIDS: readonly Box[] = (() => {
  const [x0, y0] = RAMP.from, [x1, y1] = RAMP.to, tilt = Math.atan2(y1 - y0, x1 - x0) / 2, long = Math.hypot(x1 - x0, y1 - y0), deep = .3;
  const wall = (z: number): Box => ({ x: (HALL.x[0] - .5 + HALL.x[1]) / 2, y: MIDDLE + (HALL.floor + HALL.high) / 2, z, hx: (HALL.x[1] - .5 - HALL.x[0]) / 2, hy: (HALL.high - HALL.floor) / 2, hz: .2 });
  return [wall(HALL.z[0] - .2), wall(HALL.z[1] + .2), { x: (x0 + x1) / 2 + Math.sin(tilt * 2) * deep, y: MIDDLE + (y0 + y1) / 2 - Math.cos(tilt * 2) * deep, z: (RAMP.z[0] + RAMP.z[1]) / 2, hx: long / 2, hy: deep, hz: (RAMP.z[1] - RAMP.z[0]) / 2, rot: { x: 0, y: 0, z: Math.sin(tilt), w: Math.cos(tilt) } }];
})();
/** What stands across the roads from the south and the north: V2 ends there, so Shutter Street has a railing over the sea, and the dam's parapet goes on beside the gatehouse, which stands in the road's middle. On foot nobody came in or out.
 *  Six lengths of the railing go, as wide as the road and its verges, and the one length of parapet right of the gatehouse (on its left the gatehouse and the next length leave no gap). Metres, by the middle of a copy or a box. */
export const PASSES = [{ x: [-5.5, 5.5], z: [249.2, 249.45] }, { x: [8.3, 9.7], z: [-242.6, -242.1] }] as const;
/** Does a thing that stands here stand in one of those two ways? m, heights as the room counts them */
export const inPass = (x: number, y: number, z: number): boolean => y > MIDDLE + .15 && y < MIDDLE + 1.5 && PASSES.some((p) => x > p.x[0] && x < p.x[1] && z > p.z[0] && z < p.z[1]);
const E = .03;
/** Inside the hall and off its walls? m, heights as the room counts them */
export const inHall = (x: number, y: number, z: number): boolean => x > HALL.x[0] - E && x < HALL.x[1] + .2 && z > HALL.z[0] + E && z < HALL.z[1] - E && y > MIDDLE + .1 && y < MIDDLE + HALL.high + E;
/** Does this triangle shut the way through the hall? Its corners, heights as the room counts them */
export function shuts(...c: readonly (readonly [number, number, number])[]): boolean {
  if (c.every((p) => inHall(...p))) return true; const all = (is: (p: readonly [number, number, number]) => boolean): boolean => c.every(is), span = (k: 0 | 1 | 2): number => Math.max(...c.map((p) => p[k])) - Math.min(...c.map((p) => p[k]));
  if (!all(([x, y, z]) => x > HALL.x[0] - E && x < HALL.x[1] + .2 && z > HALL.z[0] - E && z < HALL.z[1] + E && y > MIDDLE + .1 && y < MIDDLE + HALL.high + E)) return false;
  // the dark wall behind, and the block that is solid in the stair's stead
  if (all(([x]) => x < HALL.x[0] + .04) || all(([x]) => x > -198.02 && x < -196.78)) return true;
  // the steps; not the end of the band round the foot of the front, 40 cm high
  return all(([, y]) => y < MIDDLE + 2) && !(span(2) < E && all(([x]) => x > -196.95) && span(1) > .3);
}
/** Takes out what shuts the hall, drawn or solid: whole triangles, and copies by their origin. Whatever has nothing there is not touched. Says how many of both went.
 *  Not from shapes of rectangles (`userData.panels`): each has a list of them that must agree with its triangles, so src/flats.ts doesn't take them in to begin with. */
export function cleared(of: Object3D): { triangles: number; copies: number } {
  const m = new Matrix4(), e = m.elements, gone = { triangles: 0, copies: 0 };
  for (const o of [...of.children]) {
    if (o instanceof InstancedMesh) {
      const stays: number[] = []; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (!inHall(e[12]!, e[13]!, e[14]!) && !inPass(e[12]!, e[13]!, e[14]!)) stays.push(i); }
      if (stays.length === o.count) continue; gone.copies += o.count - stays.length; stays.forEach((i, n) => { o.getMatrixAt(i, m); o.setMatrixAt(n, m); if (o.instanceColor) o.instanceColor.copyAt(n, o.instanceColor, i); }); o.count = stays.length; if (!o.count) of.remove(o);
    } else if (o instanceof Mesh && !o.userData.panels && (o.geometry as BufferGeometry).index) {
      const g = o.geometry as BufferGeometry, p = g.getAttribute('position'), ix = g.index!.array, { x, y, z } = o.position, at = (i: number): [number, number, number] => [x + p.getX(i), y + p.getY(i), z + p.getZ(i)]; let left: number[] | undefined;
      for (let i = 0; i < ix.length; i += 3) { const go = shuts(at(ix[i]!), at(ix[i + 1]!), at(ix[i + 2]!)); if (go && !left) left = Array.from(ix.slice(0, i)); if (go) gone.triangles++; else left?.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); }
      if (left) { if (left.length) g.setIndex(left); else of.remove(o); }
    }
  }
  return gone;
}

/** Lays the ramp: two triangles more in the shape that has the lane's paving, with that paving's own look. Says which shape it was */
export function ramped(of: Object3D): string {
  for (const o of of.children) {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh || o.userData.panels || !/^once (large )?stuff/.test(o.name)) continue; const g = o.geometry as BufferGeometry, p = g.getAttribute('position'), ix = g.index?.array; if (!ix) continue; const at = [RAMP.to[0] + .4, -.7] as const;
    for (let i = 0; i < ix.length; i += 3) {
      const c = [ix[i]!, ix[i + 1]!, ix[i + 2]!], P = c.map((k) => [p.getX(k) + o.position.x, p.getY(k) + o.position.y, p.getZ(k) + o.position.z] as const); if (P.some((q) => Math.abs(q[1] - MIDDLE - RAMP.to[1]) > .01)) continue;
      const side = P.map((q, k) => { const r = P[(k + 1) % 3]!; return (r[0] - q[0]) * (at[1] - q[2]) - (r[2] - q[2]) * (at[0] - q[0]); }); if (!(side.every((s) => s >= 0) || side.every((s) => s <= 0)) || side.every((s) => Math.abs(s) < 1e-9)) continue;
      const n = p.count, corners = [[...RAMP.from, RAMP.z[1]], [...RAMP.to, RAMP.z[1]], [...RAMP.to, RAMP.z[0]], [...RAMP.from, RAMP.z[0]]] as const;
      for (const [name, a] of Object.entries(g.attributes)) {
        const s = a.itemSize, was = a.array, more = new (was.constructor as Float32ArrayConstructor)(was.length + 4 * s); more.set(was); for (let k = 0; k < 4; k++) for (let e = 0; e < s; e++) more[(n + k) * s + e] = was[c[0]! * s + e]!;
        if (name === 'position') corners.forEach(([x, y, z], k) => { more[(n + k) * s] = x - o.position.x; more[(n + k) * s + 1] = y + MIDDLE - o.position.y; more[(n + k) * s + 2] = z - o.position.z; }); g.setAttribute(name, new BufferAttribute(more, s, a.normalized));
      }
      const long = new Uint32Array(ix.length + 6); long.set(ix); long.set([n, n + 1, n + 2, n, n + 2, n + 3], ix.length); g.setIndex(new BufferAttribute(long, 1)); g.boundingBox = null; g.boundingSphere = null; return o.name;
    }
  }
  return '';
}
