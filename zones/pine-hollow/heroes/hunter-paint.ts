// The hunter's colours as a picture. Pine Hollow has none: its shader works each pixel out from where that pixel lies
// on the resting body (its src/chars/material.ts). This lays the body out flat and does the same sums for each place.
import { Vector3 } from 'three';
import type { Pixels } from '@engine2/sdk/png';

/** What the room's shader is told about each corner. */
export interface Raw {
  /** At rest, and which way it faces. */
  position: Float32Array; normal: Float32Array;
  colour: Float32Array;
  /** `MAT` in the room's build.ts: cloth, leather, skin, metal, eye, hair, wood. */
  kind: Float32Array;
  /** How much of the sky gets there, how deep in the hood, and two numbers for a face or a torn hem. */
  mask: Float32Array;
  index: Uint32Array;
}
/** A sheet that is flat already: its first corner, how many, and where each lies, in metres. */
export interface Sheet { first: number; count: number; at: Float32Array }
/** The numbers of this person's face. */
export interface FaceNumbers { hair: readonly [number, number, number]; eyeA: readonly [number, number, number, number]; eyeB: readonly [number, number, number, number] }
export interface Flat {
  /** For each corner of the new surface the old one, and its place in the picture. */
  from: Uint32Array; uv: Float32Array; index: Uint32Array;
  /** Triangles with holes in them. */
  torn: Uint8Array;
  picture: Pixels; charts: number; /** Pixels for a metre of cloth. */ fine: number; /** Pixels that two triangles want. */ twice: number;
}

// ---- the room's noise
const fract = (v: number): number => v - Math.floor(v), clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, bump = (v: number, wide: number): number => Math.exp(-((v / wide) ** 2));
const hash = (x: number, y: number, z: number): number => { const a = fract(x * 0.3183099 + 0.1) * 17, b = fract(y * 0.3183099 + 0.1) * 17, c = fract(z * 0.3183099 + 0.1) * 17; return fract(a * b * c * (a + b + c)); };
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
  return mix(mix(mix(hash(i, j, k), hash(i + 1, j, k), a), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), a), b), mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), a), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), a), b), c);
}

/** Roughness and metal of each kind, without the room's small changes from place to place. */
export const FINISH: readonly (readonly [metal: number, roughness: number])[] = [[0, 0.95], [0, 0.61], [0, 0.58], [0.5, 0.5], [0, 0.2], [0, 0.5], [0, 0.56]];
/** So much of what the room takes from the sky's light alone goes into the colour, which every light shines on. */
const HIDDEN = 0.75;

/**
 * The room's colour at one place, as its shader has it when seen from a few metres, where the finest grain is gone.
 * `m` is the four numbers of the mask. Writes to `c`, which holds the corner's own colour, and says if there is cloth at all.
 */
function paint(c: number[], kind: number, m: readonly number[], x: number, y: number, z: number, face: FaceNumbers): boolean {
  const n1 = noise(x * 11, y * 11, z * 11), n2 = noise(x * 43, y * 43, z * 43), grey = (): number => c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11, times = (r: number, g = r, b = r): void => { c[0]! *= r; c[1]! *= g; c[2]! *= b; };
  const tint = (r: number, g: number, b: number, part: number): void => times(mix(1, r, part), mix(1, g, part), mix(1, b, part));
  let there = true;
  if (kind < 0.5) {
    const felt = noise(x * 150, y * 150, z * 150) * 0.6 + noise(x * 340, y * 340, z * 340) * 0.4, g = grey();
    for (let k = 0; k < 3; k++) c[k] = mix(g, c[k]!, 0.74);
    times((0.72 + 0.5 * n1) * (0.86 + 0.28 * n2) * (0.66 + 0.68 * felt));
    // The hem is torn, not cut.
    if (m[3]! < -1.5 && m[2]! > 0.9 - 0.035 * noise(x * 23, 0.5, z * 23)) {
      const rag = noise(x * 70, 0.5, z * 70) * 0.65 + noise(x * 260, 0.5, z * 260) * 0.35;
      there = m[2]! <= 0.9 + 0.1 * rag;
      times(0.78);
    }
  } else if (kind < 1.5) {
    const scuff = step(0.5, 0.8, noise(x * 27 + 3.7, y * 27 + 3.7, z * 27 + 3.7) * 0.6 + noise(x * 90, y * 90, z * 90) * 0.4), crease = step(0.6, 0.8, noise(x * 60, y * 210, z * 60));
    times((0.74 + 0.48 * n1) * (0.86 + 0.28 * n2) * (1 - 0.3 * crease));
    const g = grey();
    [1.9, 1.55, 1.2].forEach((k, i) => { c[i] = mix(c[i]!, g * k + 0.01, scuff * 0.32); });
  } else if (kind < 2.5) {
    times(0.96 + 0.08 * n2);
    const g = grey();
    [1.16, 0.98, 0.92].forEach((k, i) => { c[i] = mix(c[i]!, g * k, 0.34); });
    if (m[3]! > -0.5) paintFace(c, m[2]!, m[3]!, x, y, z, face, tint, times);
  } else if (kind < 3.5) {
    const worn = step(0.55, 0.85, noise(x * 60, y * 60, z * 60)), brush = noise(x * 600, y * 40, z * 600), k = (0.7 + 0.4 * n1) * (0.85 + 0.3 * brush);
    times(k, k * 0.93, k * 0.82);
    for (let i = 0; i < 3; i++) c[i] = mix(c[i]!, c[i]! * 1.6 + 0.02, worn * 0.4);
  } else if (kind < 4.5) times(1 - 0.7 * step(-0.0005, 0.0048, m[3]!));
  else if (kind < 5.5) times((0.55 + 0.9 * noise(x * 420, y * 46, z * 420)) * (0.66 + 0.68 * noise(x * 95, y * 9, z * 95)));
  else {
    const bend = noise(x * 9, y * 9, z * 9) * 3, ring = noise(x * 40 + bend, y * 40 + bend, z * 40 + bend), figure = noise(x * 300, y * 300, z * 18) * 0.5 + noise(x * 18, y * 300, z * 300) * 0.5;
    times((0.62 + 0.5 * ring) * (0.7 + 0.6 * figure) * (1 - 0.5 * step(0.78, 0.9, noise(x * 130, y * 130, z * 130))));
  }
  times(1 - HIDDEN * (1 - m[0]!));
  return there;
}

/** Lashes, brows, lips, cheeks and freckles, which the room draws from two coordinates across the face. */
function paintFace(c: number[], fx: number, fy: number, x: number, y: number, z: number, { hair, eyeA, eyeB }: FaceNumbers, tint: (r: number, g: number, b: number, part: number) => void, times: (r: number, g?: number, b?: number) => void): void {
  const ax = Math.abs(fx), dx = ax - eyeA[0], q = clamp(1 - (dx / eyeA[1]) ** 2), tilt = (eyeB[0] * dx) / eyeA[1], top = eyeA[2] * q ** 0.8 + tilt, low = -eyeA[3] * q ** 0.65 + tilt;
  times((1 - 0.88 * (1 - step(0.0005, 0.0023, Math.abs(fy - top - 0.0005))) * step(0, 0.25, q)) * (1 - 0.34 * (1 - step(0.0002, 0.0012, Math.abs(fy - low))) * step(0, 0.3, q)));
  tint(0.66, 0.56, 0.56, 0.68 * bump(dx, 0.021) * bump(fy - 0.004, 0.013));
  const high = eyeB[3] + 0.0045 * step(0.008, 0.034, ax) - 0.0055 * step(0.034, 0.054, ax), thick = mix(0.0036, 0.0016, step(0.02, 0.052, ax));
  const brow = (1 - step(thick * 0.55, thick, Math.abs(fy - high))) * step(0.007, 0.013, ax) * (1 - step(0.047, 0.054, ax)) * (0.6 + 0.4 * noise(fx * 1400, fy * 500, 1));
  for (let k = 0; k < 3; k++) c[k] = mix(c[k]!, hair[k]! * 0.7, 0.86 * brow);
  const lq = clamp(1 - (fx / eyeB[2]) ** 2), my = eyeB[1] + 0.0012 * (1 - lq), up = 0.0064 * lq ** 0.6 - 0.0013 * bump(fx, 0.0045), down = 0.0088 * lq ** 0.75;
  const lip = lq < 0.001 ? 0 : step(my - 0.0003, my + 0.0006, fy) * (1 - step(my + up - 0.0012, my + up + 0.0004, fy)) + (1 - step(my - 0.0006, my + 0.0003, fy)) * step(my - down - 0.0004, my - down + 0.0016, fy);
  tint(0.78, 0.45, 0.43, 0.92 * lip);
  times(1 - 0.55 * (1 - step(0, 0.0011, Math.abs(fy - my))) * step(0, 0.2, lq));
  const pore = noise(x * 1100, y * 1100, z * 1100), blot = noise(x * 95 + 7, y * 95 + 7, z * 95 + 7), cheek = bump(ax - 0.043, 0.021) * bump(fy + 0.03, 0.021), nose = bump(ax, 0.013) * bump(fy + 0.04, 0.013), forehead = bump(fy - 0.05, 0.03);
  tint(1.12, 0.83, 0.79, Math.min(1, 0.55 * cheek + 0.5 * nose) * (0.7 + 0.6 * blot));
  tint(0.83, 0.78, 0.83, 0.5 * bump(dx, 0.015) * bump(fy + 0.0125, 0.0055));
  times(1 - 0.3 * (1 - step(0.0004, 0.0018, Math.abs(fy - top - 0.0042))) * step(0, 0.4, q));
  tint(1.04, 1, 0.9, 0.5 * forehead);
  times(0.95 + 0.08 * blot + 0.06 * (pore - 0.5));
  const nostril = bump(ax - 0.0085, 0.0042) * bump(fy + 0.0545, 0.0028), under = bump(ax, 0.016) * bump(fy + 0.0605, 0.0045), wing = bump(ax - 0.0205, 0.004) * bump(fy + 0.049, 0.008);
  const fold = bump(ax - (0.022 + (-0.05 - fy) * 0.35), 0.0035) * step(-0.085, -0.07, fy) * (1 - step(-0.056, -0.048, fy)), chin = bump(ax, 0.014) * bump(fy + 0.0895, 0.004);
  tint(0.42, 0.22, 0.18, clamp(0.75 * nostril + 0.3 * under + 0.28 * wing + 0.14 * fold + 0.22 * chin));
  tint(0.74, 0.58, 0.48, 0.34 * step(0.66, 0.78, noise(x * 640 + 11, y * 640 + 11, z * 640 + 11)) * (0.2 + 0.8 * Math.min(1, cheek + 0.9 * nose + 0.3 * forehead)) * (1 - lip));
}

// ---- laying it out
interface Chart { tris: number[]; /** Two numbers for each corner, in metres of cloth. */ at: Map<number, [number, number]>; wide: number; high: number }
/** A triangle joins a piece while it looks at most so far away from the piece's middle. */
const ALIKE = 0.56;
/** So many times the pixels of cloth: the face, the hands and what else is skin, and what a hood hides. */
const CLOSER = { face: 3.4, skin: 1.5, hidden: 0.45 };
/** Empty pixels round each piece. */
const EDGE = 2;

function cutUp(raw: Raw, torn: Uint8Array, sheet: Sheet): Chart[] {
  const { index, position, kind, mask } = raw, count = index.length / 3, P = (v: number): Vector3 => new Vector3().fromArray(position, v * 3), inSheet = (t: number): boolean => index[t * 3]! >= sheet.first && index[t * 3]! < sheet.first + sheet.count;
  const faces = Array.from({ length: count }, (_, t) => { const a = P(index[t * 3]!), n = P(index[t * 3 + 1]!).sub(a).cross(P(index[t * 3 + 2]!).sub(a)), size = n.length() / 2; return { n: n.normalize(), size }; });
  const near = (t: number): number => {
    const at = [0, 1, 2].map((k) => index[t * 3 + k]!), hood = Math.min(...at.map((v) => mask[v * 4 + 1]!));
    if (Math.round(kind[at[0]!]!) === 2 || Math.round(kind[at[0]!]!) === 4) return at.every((v) => mask[v * 4 + 3]! > -0.5) && faces[t]!.n.z > 0 ? CLOSER.face : hood > 0.5 ? CLOSER.hidden : CLOSER.skin;
    return hood > 0.7 ? CLOSER.hidden : 1;
  };
  const beside: number[][] = Array.from({ length: count }, () => []), edges = new Map<string, number[]>();
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) { const a = index[t * 3 + k]!, b = index[t * 3 + ((k + 1) % 3)]!, key = a < b ? `${a} ${b}` : `${b} ${a}`, own = edges.get(key); if (own) { for (const o of own) { beside[t]!.push(o); beside[o]!.push(t); } own.push(t); } else edges.set(key, [t]); }

  const charts: Chart[] = [], taken = new Uint8Array(count), order = Array.from({ length: count }, (_, t) => t).sort((a, b) => faces[b]!.size - faces[a]!.size);
  const flat: Chart = { tris: order.filter(inSheet), at: new Map(), wide: 0, high: 0 };
  for (const t of flat.tris) { taken[t] = 1; for (let k = 0; k < 3; k++) { const v = index[t * 3 + k]!, i = v - sheet.first; flat.at.set(v, [sheet.at[i * 2]!, sheet.at[i * 2 + 1]!]); } }
  charts.push(square(flat));
  for (const first of order) {
    if (taken[first] || faces[first]!.size === 0) continue;
    const sum = faces[first]!.n.clone().multiplyScalar(faces[first]!.size), mean = faces[first]!.n.clone(), tris: number[] = [], open = [first], close = near(first);
    taken[first] = 1;
    for (let t = open.shift(); t !== undefined; t = open.shift()) {
      tris.push(t);
      sum.addScaledVector(faces[t]!.n, faces[t]!.size); mean.copy(sum).normalize();
      for (const o of beside[t]!) if (!taken[o] && torn[o] === torn[first] && near(o) === close && faces[o]!.n.dot(mean) > ALIKE && faces[o]!.n.dot(faces[first]!.n) > ALIKE * 0.6) { taken[o] = 1; open.push(o); }
    }
    // Seen straight from its middle.
    const x = new Vector3(0, 1, 0).cross(mean);
    if (x.lengthSq() < 0.05) x.set(1, 0, 0).cross(mean);
    const y = mean.clone().cross(x.normalize()), at: Chart['at'] = new Map();
    for (const t of tris) for (let k = 0; k < 3; k++) { const v = index[t * 3 + k]!, p = P(v); at.set(v, [p.dot(x) * close, -p.dot(y) * close]); }
    charts.push(square({ tris, at, wide: 0, high: 0 }));
  }
  return charts;
}
/** Turns a piece so that its box is as small as can be, and moves the box to 0. */
function square(chart: Chart): Chart {
  const points = [...chart.at.values()];
  let best = { area: Infinity, c: 1, s: 0, x: 0, y: 0, wide: 0, high: 0 };
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI, c = Math.cos(a), s = Math.sin(a), xs = points.map(([x, y]) => c * x - s * y), ys = points.map(([x, y]) => s * x + c * y), x = Math.min(...xs), y = Math.min(...ys), wide = Math.max(...xs) - x, high = Math.max(...ys) - y;
    // Standing: that packs better.
    if (wide * high < best.area - 1e-9 && high >= wide) best = { area: wide * high, c, s, x, y, wide, high };
  }
  if (best.area === Infinity) best = { ...best, x: Math.min(...points.map((p) => p[0])), y: Math.min(...points.map((p) => p[1])), wide: Math.max(...points.map((p) => p[0])), high: Math.max(...points.map((p) => p[1])) };
  for (const [v, [x, y]] of chart.at) chart.at.set(v, [best.c * x - best.s * y - best.x, best.s * x + best.c * y - best.y]);
  return { ...chart, wide: best.wide, high: best.high };
}

/** Where each piece goes at so many pixels a metre: each falls on those below it, the tallest first. None: they don't fit. */
function pack(charts: readonly Chart[], index: Uint32Array, scale: number, width: number, height: number, top: number): [number, number][] | undefined {
  const floor = new Float64Array(width).fill(top), out: [number, number][] = [];
  for (const i of charts.map((_, i) => i).sort((a, b) => charts[b]!.high - charts[a]!.high)) {
    const c = charts[i]!, wide = Math.ceil(c.wide * scale) + EDGE * 2 + 1, low = new Float64Array(wide).fill(Infinity), high = new Float64Array(wide).fill(-Infinity);
    if (wide > width) return undefined;
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const [ax, ay] = c.at.get(index[t * 3 + k]!)!, [bx, by] = c.at.get(index[t * 3 + ((k + 1) % 3)]!)!, steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * scale * 2) + 1;
      for (let s = 0; s <= steps; s++) { const x = (ax + ((bx - ax) * s) / steps) * scale + EDGE, y = (ay + ((by - ay) * s) / steps) * scale + EDGE; for (let u = Math.max(0, Math.floor(x) - EDGE); u <= Math.min(wide - 1, Math.floor(x) + EDGE); u++) { low[u] = Math.min(low[u]!, y - EDGE); high[u] = Math.max(high[u]!, y + EDGE + 1); } }
    }
    let best = { y: Infinity, x: 0 };
    for (let x = 0; x + wide <= width; x++) { let y = top; for (let u = 0; u < wide && y < best.y; u++) if (high[u]! > low[u]!) y = Math.max(y, floor[x + u]! - low[u]!); if (y < best.y - 1e-9) best = { y, x }; }
    best.y = Math.ceil(best.y);
    if (best.y + c.high * scale + EDGE * 2 + 1 > height) return undefined;
    for (let u = 0; u < wide; u++) if (high[u]! > low[u]!) floor[best.x + u] = best.y + high[u]!;
    out[i] = [best.x + EDGE, best.y + EDGE];
  }
  return out;
}

/** The whole body laid out and painted. The first `top` rows of the picture stay white. */
export function layOut(raw: Raw, sheet: Sheet, face: FaceNumbers, [width, height]: readonly [number, number], top: number): Flat {
  const { index, mask } = raw, count = index.length / 3, torn = Uint8Array.from({ length: count }, (_, t) => ([0, 1, 2].some((k) => mask[index[t * 3 + k]! * 4 + 3]! < -1.5) ? 1 : 0));
  const charts = cutUp(raw, torn, sheet);
  let low = 100, high = 1200, places: [number, number][] | undefined;
  while (high - low > 2) { const scale = (low + high) / 2, tried = pack(charts, index, scale, width, height, top); if (tried) { low = scale; places = tried; } else high = scale; }
  if (!places) throw new Error('The body does not fit into its picture');

  const from: number[] = [], uv: number[] = [], out = new Uint32Array(index.length), x: number[] = [], y: number[] = [];
  charts.forEach((c, i) => {
    const own = new Map<number, number>(), [px, py] = places[i]!;
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k]!;
      if (!own.has(v)) { const [a, b] = c.at.get(v)!; own.set(v, from.length); from.push(v); x.push(px + a * low); y.push(py + b * low); uv.push((px + a * low) / width, (py + b * low) / height); }
      out[t * 3 + k] = own.get(v)!;
    }
  });
  const lies = Uint8Array.from({ length: count }, (_, t) => (out[t * 3] === out[t * 3 + 1] ? 0 : 1)), kept = Array.from(lies.keys()).filter((t) => lies[t]);
  const { picture, twice } = draw(raw, { from, x, y, index: out }, kept, face, width, height, top);
  return { from: Uint32Array.from(from), uv: Float32Array.from(uv), index: Uint32Array.from(kept.flatMap((t) => [...out.subarray(t * 3, t * 3 + 3)])), torn: Uint8Array.from(kept, (t) => torn[t]!), picture, charts: charts.length, fine: low, twice };
}

function draw(raw: Raw, flat: { from: readonly number[]; x: readonly number[]; y: readonly number[]; index: Uint32Array }, tris: readonly number[], face: FaceNumbers, width: number, height: number, top: number): { picture: Pixels; twice: number } {
  const own = new Int32Array(width * height).fill(-1), light = new Float32Array(width * height * 4), { x, y, from, index } = flat;
  /** How much of each corner a place has. Outside of the triangle some are below 0. */
  const shares = (t: number, u: number, v: number): [number, number, number] => { const [a, b, c] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!], area = (x[b]! - x[a]!) * (y[c]! - y[a]!) - (x[c]! - x[a]!) * (y[b]! - y[a]!), p = ((x[b]! - u) * (y[c]! - v) - (x[c]! - u) * (y[b]! - v)) / area, q = ((x[c]! - u) * (y[a]! - v) - (x[a]! - u) * (y[c]! - v)) / area; return [p, q, 1 - p - q]; };
  let twice = 0;
  // First what lies inside, and then what a triangle only touches.
  for (const reach of [0, 1.5]) for (const t of tris) {
    const xs = [0, 1, 2].map((k) => x[index[t * 3 + k]!]!), ys = [0, 1, 2].map((k) => y[index[t * 3 + k]!]!), size = Math.abs((xs[1]! - xs[0]!) * (ys[2]! - ys[0]!) - (xs[2]! - xs[0]!) * (ys[1]! - ys[0]!)), long = Math.max(...[0, 1, 2].map((k) => Math.hypot(xs[k]! - xs[(k + 1) % 3]!, ys[k]! - ys[(k + 1) % 3]!)));
    if (size < 1e-9) continue;
    for (let v = Math.max(top, Math.floor(Math.min(...ys) - reach)); v <= Math.min(height - 1, Math.ceil(Math.max(...ys) + reach)); v++) for (let u = Math.max(0, Math.floor(Math.min(...xs) - reach)); u <= Math.min(width - 1, Math.ceil(Math.max(...xs) + reach)); u++) {
      const least = Math.min(...shares(t, u + 0.5, v + 0.5)), at = v * width + u;
      if (least < -1e-6 - (reach * long) / size) continue;
      if (own[at]! >= 0) { if (reach === 0 && least > 0.05 && Math.min(...shares(own[at]!, u + 0.5, v + 0.5)) > 0.05) twice++; continue; }
      own[at] = t;
    }
  }
  const FINE = 3, c = [0, 0, 0], m = [0, 0, 0, 0], p = [0, 0, 0];
  for (let i = 0; i < own.length; i++) {
    const t = own[i]!;
    if (t < 0) continue;
    const three = [0, 1, 2].map((k) => from[index[t * 3 + k]!]!);
    let there = 0;
    for (let s = 0; s < FINE * FINE; s++) {
      const part = shares(t, (i % width) + ((s % FINE) + 0.5) / FINE, Math.floor(i / width) + (Math.floor(s / FINE) + 0.5) / FINE).map((v) => Math.max(0, v)), sum = part[0]! + part[1]! + part[2]!, get = (a: Float32Array, wide: number, k: number): number => (a[three[0]! * wide + k]! * part[0]! + a[three[1]! * wide + k]! * part[1]! + a[three[2]! * wide + k]! * part[2]!) / sum;
      for (let k = 0; k < 3; k++) { c[k] = get(raw.colour, 3, k); p[k] = get(raw.position, 3, k); }
      for (let k = 0; k < 4; k++) m[k] = get(raw.mask, 4, k);
      if (paint(c, get(raw.kind, 1, 0), m, p[0]!, p[1]!, p[2]!, face)) there++;
      for (let k = 0; k < 3; k++) light[i * 4 + k]! += c[k]! / (FINE * FINE);
    }
    light[i * 4 + 3] = there / (FINE * FINE);
  }
  return { picture: finish(light, own, width, height, top), twice };
}

/** Colours run on into the empty places, or a smaller copy of the picture would mix them with black. */
function finish(light: Float32Array, own: Int32Array, width: number, height: number, top: number): Pixels {
  const full = Uint8Array.from(own, (t) => (t >= 0 ? 1 : 0));
  let edge = Array.from(full.keys()).filter((i) => !full[i] && i >= top * width);
  for (let round = 0; edge.length > 0 && round < 4096; round++) {
    const next: number[] = [], now: number[] = [];
    for (const i of edge) {
      const u = i % width; let n = 0; const sum = [0, 0, 0, 0];
      for (const [k, ok] of [[i - 1, u > 0], [i + 1, u < width - 1], [i - width, i >= (top + 1) * width], [i + width, i < width * (height - 1)]] as const) if (ok && full[k] === 1) { n++; for (let q = 0; q < 4; q++) sum[q]! += light[k * 4 + q]!; }
      if (n) { for (let q = 0; q < 4; q++) light[i * 4 + q] = sum[q]! / n; now.push(i); } else next.push(i);
    }
    if (now.length === 0) break;
    for (const i of now) full[i] = 1;
    edge = next;
  }
  const data = new Uint8Array(width * height * 4).fill(255), shown = (v: number): number => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  for (let i = top * width; i < width * height; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = shown(light[i * 4 + k]!); data[i * 4 + 3] = Math.round(255 * clamp(light[i * 4 + 3]!)); }
  return { data, width, height };
}
