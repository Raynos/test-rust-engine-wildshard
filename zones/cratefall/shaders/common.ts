// The room's one light and one air, as WGSL every shader here shares (the room: gfx/lighting.ts, gfx/material.ts and three.js's own standard light).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`. Every surface here hands over finished light.
// Each space's own sun, fill and mirrored sky come from its row (zone.ts puts src/light.ts there), so one shader serves the yard and the halls.
import { wgsl, type WgslOptions } from '@engine2/sdk';
import { LAMPS, MOST, PATCH, RISE, STEP } from '../src/patches.ts';

const n = (v: number): string => { const s = String(+v.toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const num = n;
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
/** An sRGB colour as linear light. */
export const hex = (c: number): string => v3([c >> 16, c >> 8 & 255, c & 255].map((b) => { const x = b / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }));

/**
 * The engine's haze that comes nearest to the room's at 9.3 (its gfx/material.ts, yardFog: pale near by, bluer far off, warm towards the sun).
 * Fitted on lit and shaded rock and grass from 50 to 460 m, all round and up to 80 m high: off by 4.2 steps of 255 (rms), where one colour was off by 13.
 */
export const HAZE = { colour: [.3558, .3704, .3641], low: .002742, height: 59.1, most: .97, sun: [.6522, .5016, .3322], power: 10 } as const;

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
// The slag yard: its slag and furnace mouths burn by day as well (the room: Environment.slagMix).
fn @slag(at: vec3f) -> f32 { return smoothstep(114.0, 126.0, at.x) * (1.0 - smoothstep(76.0, 88.0, abs(at.z))); }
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
  /** The lamps a wet floor mirrors (src/streaks.ts lists them by patch): each lies on it as a streak from under the lamp towards the eye. */
  streaks: `
fn @streaks(m: MaterialRow, p: PixelIn, nn: vec3f) -> vec3f {
  let patch_ = floor((p.pos.xz - $grid.xy) / ${n(PATCH)});
  if (any(patch_ < vec2f(0.0)) || any(patch_ >= $grid.zw) || p.dist > 84.0) { return vec3f(0.0); }
  let eye = p.pos.xz + p.view.xz * p.dist;
  let run = p.pos.xz - eye;
  let flat_ = max(length(run), .01);
  let fw = run / flat_;
  let sd = vec2f(-fw.y, fw.x);
  let tall = max(p.view.y * p.dist, .4);
  let r = max(flat_, .75) * exp2(-1.54 * dot(nn.xz, fw));
  let lean = dot(nn.xz, sd) * .07;
  let sink = tall / length(vec2f(tall, r));
  let graze = 1.0 - sink;
  let low = atan2(tall, r);
  let size = vec2f(${n(1 / LAMPS)}, .5) / $grid.zw;
  var sum = vec3f(0.0);
  for (var i = 0; i < ${LAMPS}; i++) {
    let at = (vec2f(patch_.x * ${n(LAMPS)} + f32(i), patch_.y * 2.0) + .5) * size;
    let a = ws_tex(m, $streak, at, vec2f(0.0), vec2f(0.0));
    if (a.a < .02) { break; }
    let h = a.b * ${n(255 * RISE)} + $low - p.pos.y;
    let to = $grid.xy + patch_ * ${n(PATCH)} + (round(a.rg * 255.0) - 127.0) * ${n(STEP)} - eye;
    let along = dot(to, fw);
    if (h < .3 || along < 1.5) { continue; }
    let d = length(to);
    let off = lean - dot(to, sd) / along;
    let wide = (a.a * 4.0 + .03 * sink * max(d - r, 0.0)) / d;
    let near = exp(-.5 * off * off / (wide * wide));
    if (near < .01) { continue; }
    let c = ws_tex(m, $streak, at + vec2f(0.0, size.y), vec2f(0.0), vec2f(0.0));
    let tilt = (atan2(h, d - r) - low) * c.a * ${n(.5 / .085)};
    sum += c.rgb * c.rgb * (near * pow(1.0 + tilt * tilt, -1.5) * (1.0 - smoothstep(52.0, 84.0, d)) * (1.0 - .85 * smoothstep(5.0, 8.5, h)));
  }
  return min(sum * (${n(MOST)} * (.06 + 1.3 * graze * graze * graze)), vec3f(4.0));
}`,
  /** Finished light. The air between here and the eye is the engine's (zone.fog), near and far alike. */
  end: `
fn @end(c: vec3f, alpha: f32, nn: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  return Surface(max(c, vec3f(0.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0);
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
const NEEDS: Partial<Record<Piece, string>> = { noise: 'noise', clouds: 'noise', lamps: 'lamp', streaks: 'streak' };

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, textures = [], ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll('@me', options.name).replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  const more = uses.flatMap((u) => NEEDS[u] ?? []);
  return wgsl({ ...rest, textures: [...new Set([...textures, ...more])], code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)])\.(\d)/g, '0.$1').trim();
