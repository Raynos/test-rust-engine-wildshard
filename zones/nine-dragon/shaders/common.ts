// The city's one light, one mist, its ink lines and its colour grade: what every shader here shares.
// The original drew its lines and grade in full-screen passes. Here each surface does its own.
import {
  attribute, eyeDistance, eyePosition, fbm, normalWorld, noise, pointColor, positionWorld, texture, time, uv, vec2, vec3,
  viewDirection, wgslFn, zone, type Node,
} from '@engine2/shader';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;

/** The original's street level 5 stands at 222 m. In the zone the four gates, and so that street, are at 0. */
export const LIFT = 222;
export const GRID = 96, TILES = 3;
/** Beyond this the engine shows a look baked once, so nothing here may depend on distance past it. */
const NEAR = 160, FAR = 240;

/** The place in the original's own metres. */
export const place = positionWorld.add(vec3(0, LIFT, 0)) as V3;
/** A level ends just above its ceiling, which would otherwise shine with the signs of the street on top of it. */
const level = place.y.sub(2.1).div(54).floor().clamp(0, 8) as F;
/** Metres above the street of whichever level this is. */
const above = place.y.sub(level.mul(54).add(6)) as F;
const tile = vec2(level.mod(3), level.div(3).floor());

/** The light of all the signs round a spot: a small picture for each level, painted while the city is built. */
export function neonAt(xz: V2): V3 {
  const at = xz.div(500).add(0.5).clamp(0.006, 0.994), c = texture('neon', tile.add(at).div(TILES) as V2, { level: 0, width: GRID * TILES, height: GRID * TILES }).rgb;
  return c.mul(c).mul(above.mul(above).mul(0.0018).add(1).reciprocal().mul(5)) as V3;
}
const neonHere = neonAt(place.xz);

/** 0 near, 1 where the baked look takes over. */
export const far = eyeDistance.smoothstep(NEAR, FAR);

// ---- the city's own air
/** How much of the view is inside the city. Its mist ends at its walls, or it would be a dark slab from next door.
 *  This is what `airDistance` gives. Switch to it once the renderer and the cook have it: it saves 15 nodes a shader. */
const inCity = wgslFn<'float'>(`
fn city_air(pos: vec3f, view: vec3f, dist: f32) -> f32 {
  let way = select(view, vec3f(1e-6), abs(view) < vec3f(1e-6));
  let out = max((vec3f(-312.0, -240.0, -312.0) - pos) / way, (vec3f(312.0, 330.0, 312.0) - pos) / way);
  return clamp(min(out.x, min(out.y, out.z)), 0.0, dist);
}`);
export const air = inCity(positionWorld, viewDirection, eyeDistance) as F;

// ---- mist: by distance, drifting low over the street, and between levels seen through the wells
/** The original's density. The engine's own fog is another curve, for whoever stands here, and matches it best at 0.75 of this. */
export const FOG_FIT = 0.75;
const density = zone.fogDensity.div(FOG_FIT) as F;
const drift = noise(place.xz.mul(0.03).add(vec2(time.mul(0.025), time.mul(0.011))).add(place.y.mul(0.04)) as V2);
const mistAll = ((): F => {
  const d = air, eye = d.mul(viewDirection.y).abs();       // metres up or down from the eye
  const run = d.mul(density.mul(-1)).exp().oneMinus().mul(drift.mul(0.4).add(0.8));
  const low = above.max(0).div(-5).exp().mul(d.mul(-0.022).exp().oneMinus()).mul(drift.mul(0.7).add(0.25));
  const deep = eye.mul(-0.012).mul(eye.smoothstep(20, 60)).exp().oneMinus();
  const rim = place.x.abs().max(place.z.abs()).smoothstep(150, 250).mul(d.mul(-0.03).exp().oneMinus()).mul(0.92);
  // Only for somebody inside the cube: from the air its edge would be nothing but mist.
  const inside = eyePosition.x.abs().max(eyePosition.z.abs()).smoothstep(250, 262).oneMinus();
  return run.max(low).max(deep).max(rim.mul(inside)).saturate() as F;
})();
/** The share of the view that `mistFar` hides. */
export const mistShare = (fogDensity: number): number => Math.max(0.9, 1 - Math.exp((-400 * fogDensity)));
/** From far off, mostly from the air: one thickness, since the baked look knows neither the way nor the distance. */
const mistFar = density.mul(-400).exp().oneMinus().max(0.9) as F;
export const mist = far.mix(mistAll, mistFar) as F;
/** Up close each level's own mist; from outside the blue of the open air, but no brighter than the level's own. */
const OUTSIDE = [0x2c, 0x3c, 0x60].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4);
/** Lit by the neon 70% of the way to what you look at, so the haze over a street has that street's colours. */
const own = zone.skyGround.dot(vec3(0.299, 0.587, 0.114)).div(OUTSIDE[0] * 0.299 + OUTSIDE[1] * 0.587 + OUTSIDE[2] * 0.114).min(1);
const mistColour = far.mix(zone.skyGround, vec3(OUTSIDE[0], OUTSIDE[1], OUTSIDE[2]).mul(own)).add(neonAt(place.xz.add(viewDirection.xz.mul(eyeDistance.mul(0.3)).mul(far.oneMinus())) as V2).mul(far.mix(0.42, 0.26))) as V3;

// ---- the grade
/** The engine's tone curve the other way round: which light comes out as this colour. */
const A = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const B = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
type M3 = number[][];
export function inverse(m: M3): M3 {
  const c = (r: number, k: number): number => { const [a, b] = [0, 1, 2].filter((i) => i !== r), [d, e] = [0, 1, 2].filter((i) => i !== k); return (m[a][d] * m[b][e] - m[a][e] * m[b][d]) * ((r + k) % 2 ? -1 : 1); };
  const det = m[0][0] * c(0, 0) + m[0][1] * c(0, 1) + m[0][2] * c(0, 2);
  return [0, 1, 2].map((r) => [0, 1, 2].map((k) => c(k, r) / det));
}
const Ai = inverse(A), Bi = inverse(B), times = (m: M3, v: number[]): number[] => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const rows = (m: M3): string => m.map((r) => `dot(vec3f(${r.map((v) => v.toFixed(6)).join(', ')}), c)`).join(',\n    ');
export const grade = wgslFn<'vec3'>(`
fn film(x: vec3f) -> vec3f {
  let c = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  let l = dot(c, vec3f(0.299, 0.587, 0.114));
  let s = mix(vec3f(l), c, 1.08);
  return mix(s, s * vec3f(0.9, 0.97, 1.1) + vec3f(0.012, 0.018, 0.04), 0.6 * (1.0 - smoothstep(0.0, 0.7, l)));
}
fn unscreen(c: vec3f) -> vec3f {
  let y = clamp(vec3f(${rows(Bi)}), vec3f(0.0), vec3f(0.985));
  let a = 1.0 - 0.983729 * y;
  let b = 0.0245786 - 0.432951 * y;
  let v = (sqrt(b * b + 4.0 * a * (0.000090537 + 0.238081 * y)) - b) / (2.0 * a);
  return v;
}
// The original's screen used a plain power of 2.2; the engine's uses the real curve.
fn relight(c: vec3f) -> vec3f { let s = pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.2)); return select(pow((s + 0.055) / 1.055, vec3f(2.4)), s / 12.92, s <= vec3f(0.04045)); }
fn unmix(c: vec3f) -> vec3f { return max(0.6 * vec3f(${rows(Ai)}), vec3f(0.0)); }
fn grade(light: vec3f) -> vec3f { return unmix(unscreen(relight(film(light)))); }`);
/** The same sums for a colour known while building: the fog and halo each space hands the engine. */
export function gradeOf(rgb: readonly number[]): [number, number, number] {
  const film = rgb.map((x) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))));
  const l = film[0] * 0.299 + film[1] * 0.587 + film[2] * 0.114, t = Math.min(1, Math.max(0, l / 0.7)), k = 0.6 * (1 - t * t * (3 - 2 * t));
  const wash = film.map((c, i) => { const s = l + (c - l) * 1.08; return s + (s * [0.9, 0.97, 1.1][i] + [0.012, 0.018, 0.04][i] - s) * k; }).map((c) => { const s = Math.max(0, c) ** (1 / 2.2); return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const v = times(Bi, wash).map((q) => { const y = Math.min(0.985, Math.max(0, q)), a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y; return (Math.sqrt(b * b + 4 * a * (0.000090537 + 0.238081 * y)) - b) / (2 * a); });
  return times(Ai, v).map((q) => Math.max(0, 0.6 * q)) as [number, number, number];
}

// ---- ink
/**
 * A dark line along the edges of every face. The mesh stores how far across its face each point is, 0 to 1 both
 * ways; round things store 2 + their radius instead and get a line where they turn away from the eye.
 */
export function inkLine(at: V2 = uv(), wide = 1.4): F {
  const across = (v: F): F => {
    const step = v.ddx().mul(v.ddx()).add(v.ddy().mul(v.ddy())).sqrt().max(1e-6) as F;       // how much of the face one pixel covers
    return v.min(v.oneMinus()).div(step).smoothstep(wide - 0.5, wide + 0.7).oneMinus().mul(step.smoothstep(0.5, 2).mul(-0.4).add(1)) as F;   // thin things are all line, as in the original
  };
  const metre = positionWorld.ddx().length().min(positionWorld.ddy().length()), bend = metre.div(at.x.sub(2).max(0.02)) as F;
  const rim = viewDirection.dot(normalWorld).abs().div(bend.mul(2.4).sqrt().clamp(1e-4, 0.12)).smoothstep(0.7, 1.1).oneMinus().max(bend.smoothstep(0.3, 1).mul(0.6)) as F;
  return at.x.greaterThan(1.5).select(rim.max(across(at.y)), across(at.x).max(across(at.y))) as F;
}
const INK = vec3(0.00152, 0.00243, 0.00478);

// ---- light
const KEY = [0.35, 0.8, 0.45].map((v) => v / Math.hypot(0.35, 0.8, 0.45));
export const lightOn = (n: V3 = normalWorld): V3 => {
  const w = n.dot(vec3(KEY[0], KEY[1], KEY[2])).smoothstep(-0.4, 0.8), band = w.mul(3).add(0.5).floor().div(3).mul(0.55).add(w.mul(0.45));
  const up = n.y.mul(0.5).add(0.5) as F;
  return up.mix(zone.ambientDown, zone.ambientUp).add(zone.sunColor.mul(band)).add(neonHere.mul(up.oneMinus().add(0.5))) as V3;
};

/** Mottling of the ink wash, the same on every wall and beam. */
export const wash = ((): F => {
  const flat = normalWorld.y.abs().greaterThan(0.5).select(place.xz, vec2(place.x.add(place.z), place.y));
  return fbm(flat.mul(0.35) as V2, { octaves: 3 }).mul(0.394).add(0.8) as F;
})();

export interface Finish { /** Light bounced off it. */ body: V3; /** Light of its own. */ glow?: V3; ink?: F }
/** Mist, ink and grade. Every material here says `fog: false`: this mist is the only one. */
export function finish({ body, glow, ink }: Finish): V3 {
  const veil = mist.mix(body, mistColour), shown = glow ? veil.add(glow.mul(mist.oneMinus().pow(0.55))) as V3 : veil;
  const lined = ink ? ink.mul(0.92).mul(mist.smoothstep(0.35, 0.95).oneMinus()).mul(far.oneMinus()).mix(shown, INK) as V3 : shown;
  return grade(lined);
}

/** Point data: flicker and sway. */
export const fx = attribute('fx', 'vec2', { min: 0, max: 2 });
export const paint = pointColor.rgb as V3;
/** How strongly the point glows; below 0 marks the ribs of a rolled shutter. */
export const power = pointColor.w as F;
/** Broken tubes: on, off, on. */
export const flicker = (f: F, speed: number, low: number): F => {
  const t = time.mul(f.mul(speed * 0.55).add(speed)).add(f.mul(31)).floor() as F;
  return f.greaterThan(0.5).select(noise(vec2(t.mul(1.7), f.mul(9))).step(0.4).mul(1 - low).add(low), 1) as F;
};
