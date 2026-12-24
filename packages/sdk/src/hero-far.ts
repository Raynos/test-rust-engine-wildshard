// A body from afar: one closed skin around all of it, in a few hundred triangles of one colour each. A body made of many
// parts can't get that light by leaving corners out: it falls apart. So a new surface is laid round it, a cloth that
// closes every gap, and takes its bones and colours from what is under it.
import { Matrix4, Triangle, Vector3 } from 'three';
// @ts-expect-error three.js ships this one without types.
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import type { HeroBone, HeroPaint, HeroSurface } from './hero.ts';
import { skin } from './hero.ts';
import { blank } from './hero-kit.ts';
import type { Pixels } from './png.ts';

/** Metres between the points at which the way to the body is measured, and how thick the cloth is: gaps up to twice this close. */
const CELL = 0.014, THICK = 0.0125;
/** In place of a pattern: this place in the picture is white. With `reuse`, triangles also take paints that are there, if one is near
 *  enough, for a hero whose page has few places left. */
export interface Colours { picture: Pixels; paints: readonly HeroPaint[]; white: readonly [number, number]; reuse?: boolean }

const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

/** The cloth, close: a point for each cell that the surface goes through, pulled onto the body, with what is under it. */
function cloth(surface: HeroSurface, index: Uint32Array): { at: Float32Array; index: Uint32Array; under: { corner: number; uv: [number, number]; finish: [number, number, number] }[] } {
  const P = (v: number): Vector3 => new Vector3().fromArray(surface.position, v * 3), low = new Vector3(9, 9, 9), high = new Vector3(-9, -9, -9);
  for (const v of index) { low.min(P(v)); high.max(P(v)); }
  low.subScalar(CELL * 4);
  const [w, h, d] = high.clone().sub(low).divideScalar(CELL).toArray().map((v) => Math.ceil(v) + 5) as [number, number, number], spot = (x: number, y: number, z: number): number => (z * h + y) * w + x;
  const far = new Float32Array(w * h * d).fill(CELL * 3), nearest = new Int32Array(w * h * d).fill(-1), tri = new Triangle(), at = new Vector3(), to = new Vector3();
  const count = index.length / 3, corners = (t: number): Triangle => tri.set(P(index[t * 3]!), P(index[t * 3 + 1]!), P(index[t * 3 + 2]!));
  for (let t = 0; t < count; t++) {
    const { a, b, c } = corners(t), from = a.clone().min(b).min(c).sub(low).divideScalar(CELL).subScalar(2.5).toArray().map(Math.ceil), end = a.clone().max(b).max(c).sub(low).divideScalar(CELL).addScalar(2.5).toArray().map(Math.floor);
    for (let z = from[2]!; z <= end[2]!; z++) for (let y = from[1]!; y <= end[1]!; y++) for (let x = from[0]!; x <= end[0]!; x++) {
      const away = tri.closestPointToPoint(at.set(x, y, z).multiplyScalar(CELL).add(low), to).distanceTo(at), i = spot(x, y, z);
      if (away < far[i]!) { far[i] = away; nearest[i] = t; }
    }
  }
  // Air is what can be reached from a corner without coming near the body.
  const air = new Uint8Array(far.length), open = [0];
  air[0] = 1;
  for (let i = open.pop(); i !== undefined; i = open.pop()) {
    const x = i % w, y = Math.floor(i / w) % h, z = Math.floor(i / w / h);
    for (const [k, fits] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1], [i - w * h, z > 0], [i + w * h, z < d - 1]] as const) if (fits && !air[k] && far[k]! > THICK) { air[k] = 1; open.push(k); }
  }
  const value = (i: number): number => (air[i] ? far[i]! - THICK : -Math.abs(far[i]! - THICK) - 1e-5);
  const points: number[] = [], under: { corner: number; uv: [number, number]; finish: [number, number, number] }[] = [], own = new Map<number, number>(), q = new Vector3(), bary = new Vector3();
  const point = (x: number, y: number, z: number): number => {
    const cell = spot(x, y, z), had = own.get(cell);
    if (had !== undefined) return had;
    let n = 0;
    q.set(0, 0, 0);
    const seen = new Set<number>();
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = e & 1, v = (e >> 1) & 1, a = [0, 0, 0], b = [0, 0, 0];
      a[(axis + 1) % 3] = b[(axis + 1) % 3] = u; a[(axis + 2) % 3] = b[(axis + 2) % 3] = v; b[axis] = 1;
      const i = spot(x + a[0]!, y + a[1]!, z + a[2]!), k = spot(x + b[0]!, y + b[1]!, z + b[2]!), one = value(i), two = value(k);
      for (const c of [i, k]) if (nearest[c]! >= 0) seen.add(nearest[c]!);
      if (one < 0 === two < 0) continue;
      const t = one / (one - two);
      q.x += x + a[0]! + (b[0]! - a[0]!) * t; q.y += y + a[1]! + (b[1]! - a[1]!) * t; q.z += z + a[2]! + (b[2]! - a[2]!) * t; n++;
    }
    q.divideScalar(n).multiplyScalar(CELL).add(low);
    let best = -1, least = Infinity;
    const on = new Vector3();
    for (const t of seen) { const away = corners(t).closestPointToPoint(q, to).distanceTo(q); if (away < least) { least = away; best = t; on.copy(to); } }
    corners(best).getBarycoord(on, bary);
    const share = [bary.x, bary.y, bary.z], own3 = [0, 1, 2].map((k) => index[best * 3 + k]!), mix = (from: Float32Array, wide: number, k: number): number => own3.reduce((s, v, i) => s + from[v * wide + k]! * share[i]!, 0);
    under.push({ corner: own3[share.indexOf(Math.max(...share))]!, uv: [mix(surface.uv, 2, 0), mix(surface.uv, 2, 1)], finish: [mix(surface.finish, 3, 0), mix(surface.finish, 3, 1), mix(surface.finish, 3, 2)] });
    // A little off the body, or a sheet would have both its sides in one place.
    q.sub(on).normalize().multiplyScalar(0.003).add(on);
    points.push(q.x, q.y, q.z);
    own.set(cell, under.length - 1);
    return under.length - 1;
  };
  const out: number[] = [];
  for (let z = 1; z < d - 1; z++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const here = value(spot(x, y, z)) < 0;
    for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
      if (value(spot(x + dx, y + dy, z + dz)) < 0 === here) continue;
      // The four cells round this edge.
      const ring = dx ? [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]] : dy ? [[-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]] : [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]];
      const [a, b, c, e] = ring.map(([i, k, l]) => point(x + i!, y + k!, z + l!)) as [number, number, number, number];
      if (here) out.push(a, b, c, a, c, e); else out.push(a, c, b, a, e, c);
    }
  }
  return { at: Float32Array.from(points), index: Uint32Array.from(out), under };
}

/** So many colours that together come nearest to all of them. */
function palette(colours: readonly Vector3[], many: number): Vector3[] {
  const out = [colours[0]!.clone()];
  while (out.length < Math.min(many, colours.length)) { const next = colours.reduce<{ c: Vector3; d: number }>((b, c) => { const d = Math.min(...out.map((o) => o.distanceToSquared(c))); return d > b.d ? { c, d } : b; }, { c: out[0]!, d: -1 }); if (next.d <= 1e-6) break; out.push(next.c.clone()); }
  for (let round = 0; round < 20; round++) {
    const sums = out.map(() => ({ c: new Vector3(), n: 0 }));
    for (const c of colours) { const s = sums[nearestOf(out, c)]!; s.c.add(c); s.n++; }
    sums.forEach((s, i) => { if (s.n) out[i]!.copy(s.c.divideScalar(s.n)); });
  }
  return out;
}
/** The same where some are `there` already and only few may come: each is the one that helps most, all in all. `share`: how much of
 *  the body has each colour. */
function paletteBeside(there: readonly Vector3[], colours: readonly Vector3[], share: readonly number[], many: number): Vector3[] {
  const out: Vector3[] = [], off = colours.map((c) => there.reduce((d, o) => Math.min(d, c.distanceToSquared(o)), Infinity));
  while (out.length < many) {
    let best = colours[0]!, least = Infinity;
    for (const o of colours) { const left = colours.reduce((sum, c, i) => sum + share[i]! * Math.min(off[i]!, c.distanceToSquared(o)), 0); if (left < least) { least = left; best = o; } }
    out.push(best.clone());
    for (let round = 0; round < 20; round++) {
      const all = [...there, ...out], sums = out.map(() => ({ c: new Vector3(), n: 0 }));
      colours.forEach((c, i) => { const k = nearestOf(all, c) - there.length; if (k >= 0) { sums[k]!.c.addScaledVector(c, share[i]!); sums[k]!.n += share[i]!; } });
      sums.forEach((s, i) => { if (s.n) out[i]!.copy(s.c.divideScalar(s.n)); });
    }
    colours.forEach((c, i) => { off[i] = [...there, ...out].reduce((d, o) => Math.min(d, c.distanceToSquared(o)), Infinity); });
  }
  return out;
}
/** Red and blue as far as they aren't grey, and twice as heavy: brown hair may be a little too dark, but not wine red. And back. */
const HUE = 2, toHue = (c: Vector3): Vector3 => { const y = c.x * 0.3 + c.y * 0.59 + c.z * 0.11; return new Vector3(y, (c.x - y) * HUE, (c.z - y) * HUE); };
const fromHue = (h: Vector3): Vector3 => { const x = h.x + h.y / HUE, z = h.x + h.z / HUE; return new Vector3(x, (h.x - x * 0.3 - z * 0.11) / 0.59, z).clampScalar(0, 1); };
const nearestOf = (list: readonly Vector3[], c: Vector3): number => list.reduce((b, o, i) => (o.distanceToSquared(c) < list[b]!.distanceToSquared(c) ? i : b), 0);

/** The body, or a part of it, in each of so many triangles. `first` is the number that its first new paint gets, of `many` at most.
 *  If its arms hang close to it, give a pose (`poseHero`) in which they don't: the cloth is laid round that one, or it would sew them on. */
export async function fromAfar(surface: HeroSurface, index: Uint32Array, bones: readonly HeroBone[], triangles: readonly number[], { picture, paints, white, reuse }: Colours, first: number, many: number, spread?: readonly Matrix4[]): Promise<{ levels: { surface: HeroSurface; index: Uint32Array; error: number }[]; paints: HeroPaint[] }> {
  if (spread) surface = { ...surface, position: skin(surface, [...spread]).position };
  await MeshoptSimplifier.ready;
  const whole = cloth(surface, index), n = whole.under.length, joint = bones.map((b) => new Vector3().setFromMatrixPosition(b.inverse.clone().invert()));
  // What one sees there: the square root of the light, so that near means that it looks alike.
  const seen = whole.under.map((u) => {
    const x = Math.max(0, Math.min(picture.width - 1, Math.floor(u.uv[0] * picture.width))), y = Math.max(0, Math.min(picture.height - 1, Math.floor(u.uv[1] * picture.height))), at = (y * picture.width + x) * 4, look = paints[surface.paint[u.corner]!]!;
    const f = Math.max(0, Math.min(1, (picture.data[at + 3]! / 255 - 0.02) / 0.88)), painted = look.cut ? 1 : f * f * (3 - 2 * f);
    u.finish[0] = 1 + (u.finish[0] - 1) * painted;
    return new Vector3(...[0, 1, 2].map((k) => Math.sqrt(linear[picture.data[at + k]!]! * (1 + (look.colour[k]! - 1) * painted))));
  });
  const wide = 6, more = new Float32Array(n * wide);
  whole.under.forEach((u, i) => {
    more.set(seen[i]!.toArray(), i * wide);
    for (let k = 0; k < 4; k++) { const b = joint[surface.bones[u.corner * 4 + k]!]!, w = surface.weights[u.corner * 4 + k]!; b.toArray().forEach((v, m) => { more[i * wide + 3 + m]! += v * w; }); }
  });
  const made = triangles.map((most) => {
    const [less, error]: [Uint32Array, number] = MeshoptSimplifier.simplifyWithAttributes(whole.index, whole.at, 3, more, wide, [0.15, 0.15, 0.15, 0.4, 0.4, 0.4], null, most * 3, 1, []);
    const count = less.length / 3, P = (v: number): Vector3 => new Vector3().fromArray(whole.at, v * 3), all = Array.from({ length: count }, (_, t) => new Triangle(P(less[t * 3]!), P(less[t * 3 + 1]!), P(less[t * 3 + 2]!))), sums = all.map(() => ({ c: new Vector3(), n: 0 })), to = new Vector3();
    // Each point of the cloth gives its colour to the triangle that now lies nearest to it.
    for (let i = 0; i < n; i++) { const at = P(i); let best = 0, least = Infinity; all.forEach((t, k) => { const away = t.closestPointToPoint(at, to).distanceToSquared(at); if (away < least) { least = away; best = k; } }); sums[best]!.c.add(seen[i]!); sums[best]!.n++; }
    const colours = sums.map((s, t) => (s.n ? s.c.divideScalar(s.n) : [0, 1, 2].reduce((c, k) => c.add(seen[less[t * 3 + k]!]!), new Vector3()).divideScalar(3)));
    return { less, colours, all, error: error * MeshoptSimplifier.getScale(whole.at, 3) };
  });
  const plain = reuse ? paints.flatMap((p, i) => (p.cut || p.outline || p.spirit ? [] : [{ i, c: toHue(new Vector3(...p.colour.map(Math.sqrt))) }])) : [], there = plain.map((p) => p.c);
  const as = reuse ? toHue : (c: Vector3): Vector3 => c, colours = made.flatMap((m) => m.colours.map(as));
  const own = reuse ? paletteBeside(there, colours, made.flatMap((m) => { const areas = m.all.map((t) => t.getArea()), sum = areas.reduce((a, b) => a + b, 0); return areas.map((a) => a / sum); }), many) : palette(colours, many);
  const every = [...there, ...own], hues = reuse ? own.map(fromHue) : own, paintOf = (k: number): number => (k < plain.length ? plain[k]!.i : first + k - plain.length);
  const levels = made.map(({ less, colours, all, error }) => {
    const up = new Map<number, Vector3>();
    less.forEach((v, i) => { const t = all[Math.floor(i / 3)]!, face = new Vector3().crossVectors(t.b.clone().sub(t.a), t.c.clone().sub(t.a)); up.set(v, (up.get(v) ?? new Vector3()).add(face)); });
    // A triangle has the paint of its first corner, so that one is there once for each paint.
    const own = new Map<string, number>(), list: { v: number; paint: number }[] = [], place = (v: number, paint: number): number => { const key = `${v} ${paint}`; let at = own.get(key); if (at === undefined) { own.set(key, at = list.length); list.push({ v, paint }); } return at; };
    const out = Uint32Array.from(less, (v, i) => place(v, paintOf(nearestOf(every, as(colours[Math.floor(i / 3)]!))))), s = blank(list.length);
    list.forEach(({ v, paint }, i) => {
      const u = whole.under[v]!;
      s.position.set(whole.at.subarray(v * 3, v * 3 + 3), i * 3); s.normal.set(up.get(v)!.clone().normalize().toArray(), i * 3); s.uv.set(white, i * 2);
      s.bones.set(surface.bones.subarray(u.corner * 4, u.corner * 4 + 4), i * 4); s.weights.set(surface.weights.subarray(u.corner * 4, u.corner * 4 + 4), i * 4);
      s.finish.set(u.finish, i * 3); s.paint[i] = paint;
    });
    if (spread) back(s, spread);
    return { surface: s, index: out, error };
  });
  return { levels, paints: hues.map((c, i) => ({ name: `far ${first + i}`, colour: [c.x * c.x, c.y * c.y, c.z * c.z] })) };
}

/** Takes a surface out of a pose again. */
function back(s: HeroSurface, pose: readonly Matrix4[]): void {
  const p = new Vector3();
  for (let i = 0; i < s.paint.length; i++) {
    const m = new Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) pose[s.bones[i * 4 + k]!]!.elements.forEach((v, e) => { m.elements[e]! += v * s.weights[i * 4 + k]!; });
    m.invert();
    s.position.set(p.fromArray(s.position, i * 3).applyMatrix4(m).toArray(), i * 3);
    s.normal.set(p.fromArray(s.normal, i * 3).transformDirection(m).toArray(), i * 3);
  }
}
