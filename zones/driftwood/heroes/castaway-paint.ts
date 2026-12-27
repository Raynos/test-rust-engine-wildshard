// The castaway's picture. The game paints cloth and leather in a picture, and the rest in its shader: the face, the
// shine on the hair and the glint on the gold. This does the same sums once, for each point of a larger picture.
//
// The face gets a square of its own, seen straight from the front, because the game draws it by place on the head.
// All locks of hair share one strip of the game's picture, so each lock that shines gets a copy of the strip.
import { Vector3 } from 'three';
import type { HeroSurface } from '@engine2/sdk/hero-kit';
import type { Pixels } from '@engine2/sdk/png';

type Two = readonly [number, number];
type Three = [number, number, number];
type Four = readonly [number, number, number, number];
/** The game's numbers for a face (its charMat.ts, `SkinUniforms`). */
export interface Face { lids: Four; gaze: Four; brows: Four; mouth: Four; teeth: Four; eye: Four; mouthAt: Four; plaster: Three; iris: readonly [Three, Three]; line: Three; brow: Three; browWide: number }
/** What the game knows of a corner: where it is on the head as it was drawn, and how much it is face, hair, skin and gold. */
export interface Marks { place: Float32Array; mark: Float32Array }

/** The game's picture is square. Ours has that one on top, and below it the face, the locks and a white spot. */
const OLD = 1024, TILE = 512, SPOT = [512, 1476, 512, 60] as const;
export const PICTURE = [1024, 1536] as const, WHITE: Two = [768 / 1024, 1506 / 1536];
/** Metres on the head: the left and lower edge of the square, and its side. */
const LEFT = -0.095, LOW = 1.4215, SIDE = 0.19;
/** Points that a copy of the strip takes, and between which heights hair shines. */
const LOCK = [56, 220] as const, SHINES = [1.6, 1.7] as const;
/** Points round the face that get the colour beside them, for the smaller copies of the picture. */
const ROUND = 24;

const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const shown = (v: number): number => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

// As in GLSL.
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const each = (f: (k: 0 | 1 | 2) => number): Three => [f(0), f(1), f(2)];
const blend = (a: Three, b: Three, t: number): Three => each((k) => mix(a[k], b[k], t)), times = (a: Three, v: number | Three): Three => each((k) => a[k] * (typeof v === 'number' ? v : v[k])), plus = (a: Three, v: number | Three): Three => each((k) => a[k] + (typeof v === 'number' ? v : v[k])), most = (a: Three): Three => each((k) => Math.min(1, a[k]));
const hex = (r: number, g: number, b: number): Three => [r ** 2.2, g ** 2.2, b ** 2.2], inside = (d: number, soft: number): number => step(-soft, soft, d);
/** How far inside a stroke from `a` to `b`, whose half width goes from `wa` to `wb`. */
const stroke = (p: Two, a: Two, b: Two, wa: number, wb: number): number => {
  const d = [b[0] - a[0], b[1] - a[1]] as const, t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1);
  return mix(wa, wb, t) - Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
};

/** The game's `drawFace`, for a face without a mark of its own. `aa` is how soft an edge is, in metres. */
function drawFace(col: Three, p: Two, aa: number, f: Face): Three {
  const side = p[0] < 0 ? -1 : 1, q: Two = [p[0] * side, p[1]], [ex, ey, ew, eh] = f.eye;
  // Blush: a soft round and three short hatches.
  const soft = Math.exp(-(((q[0] - ex * 1.4) / 0.019) ** 2 + ((q[1] - ey + 0.03) / 0.0105) ** 2) * 1.3);
  col = blend(col, times(col, [1.06, 0.7, 0.62]), soft * 0.62 * f.gaze[3]);
  let hatch = 0;
  for (let i = 0; i < 3; i++) { const x = ex * 1.34 + i * 0.0058, y = ey - 0.0275; hatch = Math.max(hatch, inside(stroke(q, [x - 0.0016, y - 0.0026], [x + 0.0016, y + 0.0026], 0.0006, 0.0003), aa)); }
  col = blend(col, hex(0.86, 0.38, 0.28), hatch * 0.55 * f.gaze[3] * clamp(1.6 - aa * 900, 0, 1));
  // The nose: a shade on one side of its tip and a touch of light on it.
  col = blend(col, hex(0.7, 0.36, 0.22), inside(stroke(p, [0.006, 1.495], [0.001, 1.4928], 0.0007, 0.0014), aa * 1.4) * 0.75);
  col = blend(col, most(plus(times(col, 1.22), 0.05)), Math.exp(-(((p[0] + 0.0015) / 0.0035) ** 2 + ((p[1] - 1.4995) / 0.003) ** 2)) * 0.55);
  // The mouth.
  {
    const [wide, opens, corners, round] = f.mouth, [teeth, clench, smirk] = f.teeth, sc = f.mouthAt[1], w = Math.max(wide, 0.05) * mix(1, 0.82, round), mx = (p[0] - smirk * 0.005) / sc, my = (p[1] - f.mouthAt[0]) / sc - mx * smirk * 0.2;
    const t = clamp(mx / w, -1, 1), t2 = t * t, beside = w - Math.abs(mx), ma = aa / sc, cor = corners * 0.34 * w * (t2 - 0.45), arch = Math.max(1 - t2, 0) ** mix(0.62, 0.5, round), top = cor + opens * mix(0.1, 0.42, round) * arch, bottom = cor - opens * mix(0.74, 0.52, round) * arch, open = step(0.02, 0.12, opens);
    if (open > 0) {
      let mc = blend(hex(0.36, 0.07, 0.06), hex(0.52, 0.12, 0.1), step(top, bottom, my));
      mc = blend(mc, hex(0.9, 0.4, 0.34), inside(1 - Math.hypot(mx / (w * 0.62), (my - bottom + 0.02) / Math.max(opens * 0.4, 0.02)), 0.08) * (1 - clench));
      mc = blend(mc, times(hex(0.99, 0.97, 0.93), mix(1, 0.86, step(top - 0.09, top, my))), inside(my - (top - mix(Math.min(0.26, opens * 0.46), 9, clench)), ma) * teeth);
      mc = blend(mc, hex(0.66, 0.5, 0.46), inside(0.012 - Math.abs(my - mix(bottom, top, 0.46)), ma) * clench * (1 - step(0.7, 1, Math.abs(t))) * 0.8);
      col = blend(col, mc, inside(Math.min(top - my, my - bottom, beside), ma) * open);
    }
    const lw = 0.048 * (1 - 0.45 * t2), end = Math.sign(mx);
    let line = Math.max(inside(Math.min(lw - Math.abs(my - top), beside + 0.03), ma), inside(Math.min(lw * 0.62 - Math.abs(my - bottom), beside + 0.02), ma) * open);
    line = Math.max(line, inside(stroke([mx, my], [w * end, cor - 0.03], [w * end + end * 0.045, cor + 0.045 * corners + 0.01], 0.032, 0.012), ma) * (1 - round));
    col = blend(col, f.line, line * 0.92);
    col = blend(col, times(col, [0.9, 0.74, 0.68]), Math.exp(-(((my - bottom + 0.24) / 0.07) ** 2)) * (1 - step(0, 0.55, Math.abs(t))) * 0.5);
  }
  // The eyes.
  const e: Two = [(q[0] - ex) / ew, (q[1] - ey) / eh], ea = aa / eh, open = side > 0 ? f.lids[1] : f.lids[0], x = clamp(e[0], -1, 1), ax = Math.abs(x), shut = -0.16 - f.lids[3] * 0.34 * (1 - x * x) + 0.1 * x;
  const high = (1 - ax ** 2.7) * 0.98 + 0.13 * x - 0.06, up = mix(shut, high, clamp(open, 0, 1.3));
  let low = mix(shut, -(1 - ax ** 2.3) * 0.94 + 0.1 * x, clamp(open * 3, 0, 1));
  low = mix(low, Math.max(low, -0.4 + 0.1 * x), open >= 0.05 ? f.lids[2] : 0);
  // The fold over the lid.
  col = blend(col, plus(times(f.line, 1.8), 0.04), inside(Math.min(0.032 - Math.abs(e[1] - (mix(high, up, 0.35) + 0.36 - 0.1 * x * x)), 0.72 - Math.abs(e[0] - 0.12)), ea) * 0.55 * step(0.1, 0.5, open));
  const ix = (e[0] * side - f.gaze[0] + 0.05 * side) / 0.6 / f.gaze[2], iy = (e[1] - f.gaze[1] * 0.8) / 0.87 / f.gaze[2], r = Math.hypot(ix, iy), ia = ea / 0.6, [dark, light] = f.iris;
  let iris = blend(light, dark, step(-0.55, 0.42, iy));
  iris = blend(iris, plus(times(light, 1.45), [0.06, 0.03, 0]), (1 - step(0, 0.62, Math.hypot(ix / 0.78, (iy + 0.56) / 0.46))) * 0.85);
  iris = blend(iris, times(dark, 0.34), inside(0.4 - Math.hypot(ix / 0.92, iy), ia));
  iris = blend(iris, times(dark, 0.42), step(0.8, 0.93, r));
  iris = times(iris, mix(1, 0.55, step(-0.42, 0, e[1] - up)));
  iris = blend(iris, [1, 1, 1], inside(0.3 - Math.hypot((ix + 0.32) / 0.92, iy - 0.38), ia));
  iris = blend(iris, [1, 0.93, 0.82], inside(0.15 - Math.hypot(ix - 0.36, iy + 0.4), ia) * 0.9);
  const white = times(hex(1, 0.985, 0.965), blend([1, 1, 1], [0.7, 0.66, 0.78], step(-0.38, -0.02, e[1] - up)));
  col = blend(col, blend(white, iris, inside(1 - r, ia)), inside(Math.min(up - e[1], e[1] - low, 1 - Math.abs(e[0])), ea));
  // Lashes: a heavy band above with a flick at its outer end, and a light line below.
  const band = mix(0.12, 0.3, step(-1, 0.75, e[0])) * mix(0.62, 1, clamp(open * 1.6, 0, 1)), awake = clamp(open, 0, 1), flick = mix(shut + 0.02, 0.4, awake);
  const lash = Math.max(
    inside(Math.min(e[1] - up + 0.05, up + band - e[1], 0.99 - Math.abs(e[0])), ea),
    inside(stroke(e, [0.8, flick + 0.055], [1.26, flick - 0.06 * awake + 0.03], 0.15, 0.014), ea),
    inside(stroke(e, [-0.98, mix(shut, -0.18, awake)], [-0.86, mix(shut, 0.1, awake)], 0.018, 0.055), ea),
  );
  col = blend(col, times(f.line, 0.75), lash);
  col = blend(col, f.line, inside(Math.min(0.036 - Math.abs(e[1] - low + 0.02), e[0] + 0.35, 0.98 - e[0]), ea) * step(0.1, 0.4, open) * 0.8);
  // The brow.
  {
    const lift = f.brows[0] + (side > 0 ? f.brows[2] : 0), bx = (q[0] - ex - 0.0005) / ew, by = (q[1] - ey - f.mouthAt[2] - lift * 0.0115) / ew, a = f.brows[1] * 0.95, u = Math.cos(a) * bx - Math.sin(a) * by, v = Math.sin(a) * bx + Math.cos(a) * by;
    const t = clamp((u + 1.04) / 2.24, 0, 1), middle = 0.17 * Math.sin(t * 3.1416 * 0.82) - 0.1 * t, half = mix(0.235, 0.045, t ** 1.5) * step(-0.02, 0.1, t + 0.05) * f.browWide;
    col = blend(col, times(f.brow, [1.25, 1.1, 1]), inside(Math.min(half - Math.abs(v - middle), u + 1.04 + (v - middle) * 0.35, 1.2 - u), aa / ew));
  }
  // The plaster on the cheek.
  if (f.plaster[2] > 0.5) {
    const a = 0.3, px = p[0] - f.plaster[0], py = p[1] - f.plaster[1], u = Math.abs(Math.cos(a) * px + Math.sin(a) * py), v = Math.abs(-Math.sin(a) * px + Math.cos(a) * py), hx = u - 0.0118 + 0.0026, hy = v - 0.005 + 0.0026, d = 0.0026 - Math.hypot(Math.max(hx, 0), Math.max(hy, 0)) - Math.min(Math.max(hx, hy), 0);
    let pc = blend(hex(0.95, 0.76, 0.52), hex(0.98, 0.86, 0.66), inside(0.0046 - u, aa));
    pc = blend(pc, hex(0.74, 0.48, 0.3), inside(0.0006 - Math.hypot(Math.abs(u - 0.0078), Math.abs(v - 0.002)), aa));
    col = blend(blend(col, hex(0.62, 0.34, 0.2), inside(d + 0.0009, aa) * 0.85), pc, inside(d, aa));
  }
  return col;
}

/** What the game's shader makes of a colour of its picture. Hair and gold shine as for a viewer who is level with them. */
function shade(col: Three, at: Vector3, n: Vector3, mark: Four, aa: number, face: Face): Three {
  const isFace = mark[0] * step(0.03, 0.052, at.z), flat = Math.sqrt(Math.max(0, 1 - n.y * n.y));
  if (isFace > 0.01) col = blend(col, drawFace(col, [at.x, at.y], aa, face), step(0, 0.4, isFace));
  if (mark[1] > 0.5) {
    const wave = Math.sin(at.x * 95 + at.z * 60) * 0.007 + Math.sin(at.x * 260 - at.z * 190) * 0.003, band = (1 - step(0.006, 0.013, Math.abs(at.y - 1.64 - n.y * 0.03 + wave))) * step(0.15, 0.6, flat);
    col = blend(col, most(plus(times(col, 1.55), [0.13, 0.07, 0.03])), band * 0.72);
  } else if (mark[3] > 0.5) {
    const up = 2 * flat * n.y;
    col = blend(col, most(plus(times(col, 1.35), [0.16, 0.12, 0.03])), step(0.32, 0.4, up) * (1 - step(0.86, 0.92, up)) * 0.75);
    col = blend(col, times(col, [0.66, 0.5, 0.4]), (1 - step(-0.32, -0.16, up)) * 0.7);
  }
  return col;
}

/** Paints all of it. The face and the locks move to places of their own, so this gives new corners, each `from` an old one. */
export function paint(old: Pixels, surface: HeroSurface, index: Uint32Array, { place, mark }: Marks, face: Face): { picture: Pixels; from: number[]; uv: number[]; index: Uint32Array } {
  if (old.width !== OLD || old.height !== OLD) throw new Error(`The game's picture is ${old.width} by ${old.height} and not ${OLD}`);
  const [W, H] = PICTURE, data = new Uint8Array(W * H * 4).fill(255), n = surface.paint.length;
  data.set(old.data);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const spot = (v: number): Two => [surface.uv[v * 2]! * OLD, surface.uv[v * 2 + 1]! * OLD], at = (v: number): Vector3 => new Vector3().fromArray(place, v * 3), is = (k: number, v: number): number => mark[v * 4 + k]!;

  // ---- what goes where
  const from = Array.from({ length: n }, (_, i) => i), uv = from.flatMap((v) => [spot(v)[0] / W, spot(v)[1] / H]), corners = index.slice(), moved = new Set<number>(), again = new Map<number, number>();
  for (let t = 0; t < index.length; t += 3) {
    const v = [...index.subarray(t, t + 3)], p = v.map(at), looks = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize();
    if (!v.every((i) => is(0, i) > 0.01) || looks.z < 0.3 || p.some((q) => q.z < 0.02 || Math.abs(q.x + 0) > SIDE / 2 - 0.002 || q.y < LOW + 0.002 || q.y > LOW + SIDE - 0.002)) continue;
    moved.add(t);
    v.forEach((i, k) => {
      if (!again.has(i)) { again.set(i, from.length); from.push(i); uv.push((p[k]!.x - LEFT) / SIDE * TILE / W, (OLD + (1 - (p[k]!.y - LOW) / SIDE) * TILE) / H); }
      corners[t + k] = again.get(i)!;
    });
  }
  // A lock is what hangs together.
  const up = Array.from({ length: n }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; } return i; }, locks = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) for (let k = 1; k < 3; k++) up[root(index[t + k]!)] = root(index[t]!);
  for (const v of new Set(index)) if (is(1, v) > 0.5) locks.set(root(v), [...(locks.get(root(v)) ?? []), v]);
  const across = Math.floor((W - TILE) / LOCK[0]);
  let slot = 0;
  for (const lock of locks.values()) {
    const xs = lock.map((v) => spot(v)[0]), ys = lock.map((v) => spot(v)[1]), high = lock.map((v) => at(v).y), x = Math.floor(Math.min(...xs)) - 3, y = Math.floor(Math.min(...ys)) - 5;
    // The cap under the locks has a place of its own already, and the locks at the neck lie below the shine.
    if (Math.max(...xs) - x > LOCK[0] || Math.max(...high) < SHINES[0] || Math.min(...high) > SHINES[1]) continue;
    if (slot >= across * 2) throw new Error('There are more locks than room for them');
    const dx = TILE + (slot % across) * LOCK[0] - x, dy = OLD + Math.floor(slot / across) * LOCK[1] - y;
    slot++;
    for (const v of lock) { uv[v * 2] = (spot(v)[0] + dx) / W; uv[v * 2 + 1] = (spot(v)[1] + dy) / H; }
    for (let j = y; j < y + LOCK[1]; j++) for (let i = x; i < x + LOCK[0]; i++) for (let k = 0; k < 3; k++) data[((j + dy) * W + i + dx) * 4 + k] = old.data[(Math.min(OLD - 1, j) * OLD + Math.max(0, i)) * 4 + k]!;
  }

  // ---- the paint, triangle by triangle. Where two share a point, its colour is the middle of both.
  const sum = new Float32Array(W * H * 3), many = new Uint16Array(W * H), square = new Uint8Array(W * H);
  const read = (x: number, y: number): Three => {
    const u = clamp(x - 0.5, 0, OLD - 1.001), v = clamp(y - 0.5, 0, OLD - 1.001), i = Math.floor(u), j = Math.floor(v), get = (k: number, dx: number, dy: number): number => linear[old.data[((j + dy) * OLD + i + dx) * 4 + k]!]!;
    return each((k) => mix(mix(get(k, 0, 0), get(k, 1, 0), u - i), mix(get(k, 0, 1), get(k, 1, 1), u - i), v - j));
  };
  for (let t = 0; t < index.length; t += 3) {
    const v = [...index.subarray(t, t + 3)], marks = [0, 1, 2, 3].map((k) => v.map((i) => is(k, i)));
    if (marks[0]!.every((m) => m < 0.01) && marks[1]!.every((m) => m < 0.5) && marks[3]!.every((m) => m < 0.5)) continue;
    const xs = v.map((_, k) => uv[corners[t + k]! * 2]! * W), ys = v.map((_, k) => uv[corners[t + k]! * 2 + 1]! * H), [x0, x1, x2] = xs as Three, [y0, y1, y2] = ys as Three, area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-6) continue;
    const p = v.map(at), normal = v.map((i) => new Vector3().fromArray(surface.normal, i * 3)), src = v.map(spot), fine = Math.sqrt(p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).length() / Math.abs(area));
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const b = ((x + 0.5 - x0) * (y2 - y0) - (x2 - x0) * (y + 0.5 - y0)) / area, c = ((x1 - x0) * (y + 0.5 - y0) - (x + 0.5 - x0) * (y1 - y0)) / area, a = 1 - b - c;
      if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
      const one = (q: readonly number[]): number => q[0]! * a + q[1]! * b + q[2]! * c, all = (q: readonly Vector3[]): Vector3 => new Vector3().addScaledVector(q[0]!, a).addScaledVector(q[1]!, b).addScaledVector(q[2]!, c), o = y * W + x;
      const colour = shade(read(one(src.map((s) => s[0])), one(src.map((s) => s[1]))), all(p), all(normal).normalize(), [one(marks[0]!), one(marks[1]!), one(marks[2]!), one(marks[3]!)], fine * Math.SQRT2 * 0.6, face);
      for (let k = 0; k < 3; k++) sum[o * 3 + k]! += colour[k]!;
      many[o]!++;
      if (moved.has(t)) square[o] = 1;
    }
  }
  for (let o = 0; o < W * H; o++) if (many[o]) for (let k = 0; k < 3; k++) data[o * 4 + k] = shown(sum[o * 3 + k]! / many[o]!);
  for (let ring = 0; ring < ROUND; ring++) {
    const next: [number, number][] = [];
    for (let y = OLD + 1; y < OLD + TILE - 1; y++) for (let x = 1; x < TILE; x++) { const o = y * W + x, near = square[o] ? undefined : [o - 1, o + 1, o - W, o + W].find((k) => square[k]); if (near !== undefined) next.push([o, near]); }
    for (const [o, k] of next) { square[o] = 1; data.copyWithin(o * 4, k * 4, k * 4 + 3); }
  }
  const skin = read(200, 60).map(shown);
  for (let y = OLD; y < OLD + TILE; y++) for (let x = 0; x < TILE; x++) if (!square[y * W + x]) data.set(skin, (y * W + x) * 4);
  for (let y = SPOT[1]; y < SPOT[1] + SPOT[3]; y++) data.fill(255, (y * W + SPOT[0]) * 4, (y * W + SPOT[0] + SPOT[2]) * 4);
  return { picture: { data, width: W, height: H }, from, uv, index: corners };
}
