// How grain lies on a face that stands once. All faces round a corner share it in the file if nothing but their normal differs, so the shader
// lays the grain itself (shaders/things.ts LAID) wherever it lands on the very same place, and only the other faces keep it by the corner.
import { BufferAttribute, type BufferGeometry } from 'three';
import { HUES } from './hues.ts';

type V = readonly [number, number, number];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const m = Math.hypot(a[0], a[1], a[2]); return [a[0] / m, a[1] / m, a[2] / m]; };

/** The file keeps 1024 steps to a unit. A way needs finer ones: half a kilometre from the zone's corner they must still land within a centimetre. */
export const WAY = 64, TURNED = 256;
/** From here on the first number tells how an upright piece is turned: its way is known. */
export const UPRIGHT = 512;
/** Added to the kind of a face that keeps its grain by the corner; and, once for each, to a face of the special kinds of masonry (src/convert.ts `stoneOf`). */
export const STONE = 16;
/** What a special kind adds to the shade's steps. */
export const STONE_STEP = 40;
/** Added to the kind of a face that keeps its grain by the corner. */
export const KEPT = 4;
const SAME = .01, STEPS = 65536;

/** A direction as two numbers, the same all over a piece. */
function told(x: V): [number, number] {
  const s = x[1] < 0 ? -1 : 1, k = s / (1 + s * x[1]), step = (v: number): number => Math.round(v * STEPS) / STEPS * WAY;
  return [step(x[0] * k) + (s < 0 ? TURNED : 0), step(x[2] * k)];
}
/** What the shader reads from them. */
function read([u, v]: readonly [number, number]): V {
  const turned = u > TURNED / 2, a = (turned ? u - TURNED : u) / WAY, b = v / WAY, s = a * a + b * b, k = (turned ? -1 : 1) / (1 + s); return [2 * a * k, (1 - s) * k, 2 * b * k];
}
/** Across a piece, on the side a face looks to: only for faces square to a level line across the piece. */
function across(x: V, n: V, a = unit(cross(x, Math.abs(x[1]) > .9 ? [0, 0, 1] : [0, 1, 0]))): V {
  const b = cross(x, a), p = dot(n, a), q = dot(n, b);
  return Math.abs(p) > Math.abs(q) ? b.map((v) => v * Math.sign(p)) as unknown as V : a.map((v) => v * -Math.sign(q)) as unknown as V;
}

/** An upright piece: which way a side of it looks, as the tangent of half the angle, a quarter turn at most. */
function turn(n: V): [number, number] {
  let a = Math.atan2(n[2], n[0]); a -= Math.floor(a / (Math.PI / 2) + 1e-9) * (Math.PI / 2); return [UPRIGHT + Math.round(Math.tan(Math.max(a, 0) / 2) * STEPS) / STEPS * WAY, 0];
}
/** The side's own direction, from that. */
function side([u]: readonly [number, number]): V { const t = (u - UPRIGHT) / WAY, k = 1 / (1 + t * t); return [(1 - t * t) * k, 0, 2 * t * k]; }

/** The two numbers for the shader, or null if this face must keep its grain. `x` is the way the timber runs, or null. */
export function way(corners: readonly V[], n: V, x: V | null, lay: (x: number, y: number, z: number) => [number, number]): [number, number] | null {
  // Laid along the zone's axes, by the normal alone. Near the border between two of them the shader might choose the other.
  if (!x) { const [p, q, r] = n.map(Math.abs); return Math.abs(q - .7) > .02 && (q > .7 || Math.abs(p - r) > .02) ? [0, 0] : null; }
  const lands = (e1: V, e2: V): boolean => {
    if (Math.abs(dot(n, cross(e1, e2))) < .999 && Math.abs(dot(n, e1)) < .75) return false;
    return corners.every((c) => { const [u, v] = lay(c[0], c[1], c[2]); return Math.abs(dot(c, e1) - u) < SAME && Math.abs(dot(c, e2) - v) < SAME; });
  };
  const uv = told(x), e1 = read(uv); if (lands(e1, across(e1, n))) return uv;
  if (x[1] > .9999999 && Math.abs(n[1]) < .01) { const uv = turn(n); if (lands([0, 1, 0], across([0, 1, 0], n, side(uv)))) return uv; }
  return null;
}

/** Sky and shade are whole steps of these, finer than an eye tells apart. The file keeps whole numbers as they are; of others it keeps 1023 steps
 * from the least to the most in a group, which is too fine for sky and too coarse for the light beside a flame. */
export const SKY_STEPS = 64, SHADE_STEPS = 32;
/** Lamp light goes from a hundredth to a thousand, so each triangle has the finest of these steps that its brightest corner allows. */
export const LAMP_STEPS = [256, 16, 1] as const;
/** Every point's four numbers as whole ones. The first holds the lamps' colour (src/hues.ts), and in steps of that list's length
 *  the kind (0 masonry, 1 neither, 2 timber), by threes the lamp's step and by nines whether the grain is kept. */
export function whole(g: BufferGeometry): BufferGeometry {
  const A = Object.entries(g.attributes) as [string, BufferAttribute][], of = (name: string): BufferAttribute => g.attributes[name] as BufferAttribute, kind = of('aKind'), sky = of('aSky'), shade = of('aShade'), lamp = of('aLamp'), hue = of('aHue'), ix = g.index!.array;
  const index = new Uint32Array(ix.length), at = new Map<number, number>(), from: number[] = [], step: number[] = [];
  for (let t = 0; t < ix.length; t += 3) {
    const most = Math.max(lamp.getX(ix[t]), lamp.getX(ix[t + 1]), lamp.getX(ix[t + 2])), fits = LAMP_STEPS.findIndex((v) => most * v <= 1023), s = fits < 0 ? LAMP_STEPS.length - 1 : fits;
    for (let k = 0; k < 3; k++) { const key = ix[t + k] * 3 + s; let i = at.get(key); if (i === undefined) { at.set(key, (i = from.length)); from.push(ix[t + k]); step.push(s); } index[t + k] = i; }
  }
  for (const [name, a] of A) {
    const d = new Float32Array(from.length * a.itemSize); from.forEach((i, to) => { for (let c = 0; c < a.itemSize; c++) d[to * a.itemSize + c] = a.getComponent(i, c); });
    g.setAttribute(name, new BufferAttribute(d, a.itemSize));
  }
  from.forEach((i, to) => {
    const stone = Math.floor((kind.getX(i) + 1) / STONE), k = kind.getX(i) - stone * STONE, kept = k > KEPT / 2;
    of('aKind').setX(to, (Math.round((kept ? k - KEPT : k) + 1) + step[to] * 3 + (kept ? 9 : 0)) * HUES.length + hue.getX(i)); of('aSky').setX(to, Math.round(sky.getX(i) * SKY_STEPS)); of('aShade').setX(to, Math.round(shade.getX(i) * SHADE_STEPS) + stone * STONE_STEP); of('aLamp').setX(to, Math.min(1023, Math.round(lamp.getX(i) * LAMP_STEPS[step[to]])));
  });
  g.deleteAttribute('aHue'); g.setIndex(new BufferAttribute(index, 1)); return g;
}
