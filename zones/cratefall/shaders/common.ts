// The room's one light and one air, as WGSL every shader here shares (the room: gfx/lighting.ts, gfx/material.ts and three.js's own standard light).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`. Every surface here hands over finished light.
// Each space's own sun, fill and mirrored sky come from its row (zone.ts puts src/light.ts there), so one shader serves the yard and the halls.
import { wgsl, type WgslOptions } from '@engine2/sdk';

const n = (v: number): string => { const s = String(+v.toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const num = n;
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
/** An sRGB colour as linear light. */
export const hex = (c: number): string => v3([c >> 16, c >> 8 & 255, c & 255].map((b) => { const x = b / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }));

/** The engine's haze that comes nearest to the room's: an even part, and one that thins with height. The rest is put right in `end`. */
export const HAZE = { even: .00125, low: .00207 * Math.exp(-.1), height: 20, most: .97, far: 200 } as const;
/** The room's air at this hour (src/light.ts): far things turn to `deep`, the sunward side to `sunward`. */
export const AIR = { fog: [.8393, .6383, .4168], deep: [.3679, .3786, .3827], sunward: [.9675, .6038, .32], rate: .0028 } as const;
export const HAZE_COLOUR = AIR.fog.map((v, i) => v + (AIR.deep[i] - v) * (1 - Math.exp(-HAZE.far * AIR.rate)));

const PIECES = {
  /** The room's tiling noise at a place, blurred to fit the pixel. */
  noise: `
fn @n(m: MaterialRow, q: vec2f, s: vec2f, o: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ws_tex(m, $noise, q * s + o, dx * s, dy * s); }`,
  /** Shade of the clouds overhead, about a quarter of the ground on a clear day. */
  clouds: `
fn @clouds(p: PixelIn, m: MaterialRow, z: ZoneRow) -> f32 {
  if (z.sky_horizon.w > 1000.0) { return 1.0; }
  let uv = (p.pos.xz - z.sun_dir.xz * (p.pos.y / max(z.sun_dir.y, .2))) * .0034 + vec2f(p.time * .0032, p.time * .0018);
  return 1.0 - .5 * smoothstep(.5, .59, ws_tex(m, $noise, uv, p.ddx_pos.xz * .0034, p.ddy_pos.xz * .0034).r);
}`,
  /** A normal map laid over the surface by how its picture runs across it. */
  bump: `
fn @bump(nn: vec3f, t: vec2f, p: PixelIn, ux: vec2f, uy: vec2f) -> vec3f {
  let s = sign(dot(cross(p.ddx_pos, p.ddy_pos), nn));
  let a = cross(p.ddy_pos, nn);
  let b = cross(nn, p.ddx_pos);
  let T = (a * ux.x + b * uy.x) * s;
  let B = (a * ux.y + b * uy.y) * s;
  let det = max(dot(T, T), dot(B, B));
  if (det < 1e-20) { return nn; }
  return normalize(nn + (T * t.x + B * t.y) * inverseSqrt(det));
}`,
  /** three.js's standard light: the sun, the sky's fill, and the sky mirrored by what is smooth or metal. \`open\` is baked shade in corners. */
  lit: `
fn @sky(d: vec3f, rough: f32, z: ZoneRow) -> vec3f {
  let up = mix(z.sky_horizon.rgb, z.sky_zenith.rgb, pow(clamp(d.y * mix(1.5, .6, rough) + rough * .12, 0.0, 1.0), .6));
  return mix(up, z.sky_ground.rgb, smoothstep(.05 + .5 * rough, -.12 - .5 * rough, d.y));
}
fn @lit(alb: vec3f, nn: vec3f, rough: f32, metal: f32, open: f32, sun: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let L = z.sun_dir.xyz;
  let nl = max(dot(nn, L), 0.0);
  let nv = clamp(dot(nn, p.view), .02, 1.0);
  let r = clamp(rough, .06, 1.0);
  let f0 = mix(vec3f(.04), alb, metal);
  let dif = alb * (1.0 - metal);
  let a2 = r * r * r * r;
  let h = normalize(L + p.view);
  let nh = max(dot(nn, h), 0.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let vis = .5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-4);
  let e = 1.0 - max(dot(p.view, h), 0.0);
  let F = f0 + (1.0 - f0) * (e * e * e * e * e);
  let key = z.sun_col.rgb * (nl * sun * mix(1.0, open, .5));
  var c = key * (dif + F * min(vis * a2 / (d * d), 40.0)) * .3183099;
  c += dif * mix(z.amb_down.rgb, z.amb_up.rgb, nn.y * .5 + .5) * (open * .3183099);
  let q = vec4f(1.0 - r, .0425 - .0275 * r, 1.04 - .572 * r, .022 * r - .04);
  let g = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  return c + @sky(reflect(-p.view, nn), r, z) * (f0 * (q.z - 1.04 * g) + (q.w + 1.04 * g)) * open;
}`,
  /** The baked lamps (gfx/lighting.ts): what light lies at a place, and which way and how high its lamp is. \`layer\` 0 the yard, 1 the halls. */
  lamps: `
fn @lamps(m: MaterialRow, p: PixelIn, nn: vec3f, gain: f32, base: f32) -> vec3f {
  let uv = clamp(p.pos.xz * .002 + .5, vec2f(.001), vec2f(.999)) * vec2f(1.0, .5);
  let c = ws_tex(m, $lamp, uv, vec2f(0.0), vec2f(0.0));
  if (c.r + c.g + c.b < .012) { return vec3f(0.0); }
  let o = ws_tex(m, $lamp, uv + vec2f(0.0, .5), vec2f(0.0), vec2f(0.0));
  let off = (o.rg - .50196) * ${n(12 * 2 * 255 / 254)};
  let up = c.a * 96.0 + base - p.pos.y;
  let hl = o.b * 32.0;
  let d2 = dot(off, off);
  var at = min((d2 + hl * hl + .5) / (d2 + up * up + .5), 2.0) * (1.0 - smoothstep(1.5, 6.5, -up));
  let L = normalize(normalize(vec3f(off.x, up, off.y)) + nn * mix(.1, .55, clamp(nn.y * 1.6 + .15, 0.0, 1.0)));
  return c.rgb * c.rgb * (8.0 * gain * at * max(dot(nn, L), 0.0));
}`,
  /** The engine's haze has one colour; the room's is pale close by, bluer far off and peach towards the sun. This adds the difference, undone by the engine's fade. */
  end: `
fn @end(c: vec3f, alpha: f32, nn: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  if (z.sky_horizon.w > 1000.0) { return Surface(max(c, vec3f(0.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0); }
  let s = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let s5 = s * s * s * s * s;
  let own = mix(mix(${v3(AIR.fog)}, ${v3(AIR.deep)}, 1.0 - exp(-p.air * ${n(AIR.rate)})), ${v3(AIR.sunward)}, s5 * s5);
  let x = p.air * ${n(HAZE.even)};
  let a = p.pos.y / ${n(HAZE.height)};
  let b = (p.pos.y + p.view.y * p.air) / ${n(HAZE.height)};
  let run = select((exp(-b) - exp(-a)) / (a - b), exp(-a), abs(a - b) < 1e-3);
  let gone = min(exp(x * x + ${n(HAZE.low)} * p.air * run) - 1.0, 6.0);
  return Surface(max(c + (own - z.fog.rgb) * (gone * (1.0 - smoothstep(170.0, 240.0, p.dist))), vec3f(0.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** What stands on something, or under something, is darker there: metres to its foot and to what hangs over it. */
  corners: `
fn @corners(nn: vec3f, foot: f32, eave: f32) -> f32 {
  let side = clamp(1.0 - nn.y, 0.0, 1.0);
  let f = 1.0 - smoothstep(0.0, 1.0, foot / 1.25);
  let e = 1.0 - smoothstep(0.0, 1.0, eave / .9);
  return (1.0 - .6 * side * f * f) * (1.0 - .5 * side * e * e);
}`,
  /** The one wind: how far a thing leans, for a sway of 0 to 1. */
  wind: `
fn @wind(at: vec3f, own: vec3f, sway: f32, t: f32) -> vec3f {
  let ph = at.x * .13 + at.z * .17 + t * 1.25;
  let g = sin(ph) * .6 + sin(ph * 2.3 + 1.7) * .4;
  return vec3f(.8, 0.0, .6) * ((g * .55 + .5) * sway) + vec3f(0.0, sin(ph * 3.3 + own.x * 3.0 + own.y * 2.0) * .045 * sway, 0.0);
}`,
} as const;
export type Piece = keyof typeof PIECES;
const NEEDS: Partial<Record<Piece, string>> = { noise: 'noise', clouds: 'noise', lamps: 'lamp' };

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, textures = [], ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll('@me', options.name).replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  const more = uses.flatMap((u) => NEEDS[u] ?? []);
  return wgsl({ ...rest, textures: [...new Set([...textures, ...more])], code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)])\.(\d)/g, '0.$1').trim();
