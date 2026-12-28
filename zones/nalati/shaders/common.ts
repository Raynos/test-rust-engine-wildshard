// The room's one light and one air, as WGSL every shader here shares (the room: gfx/light.ts and gfx/globals.ts).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** The one hour it always is here, and all that follows it: sun, shade, sky, haze, far ranges, stones, exposure. 8.7 is when the room begins. Any other hour needs its own row in LIGHT. */
export const HOUR: keyof typeof LIGHT = 8.7;
/** The room's light at an hour, read from its own sky (world/sky.ts); src/hour.ts stops the build if a number parts from it. It has no 1/pi in it. `air` is the engine's haze: the room's, turned blue as it is over a few hundred metres. */
export const LIGHT = {
  8.7: {
    sun: [1.8339, 1.2615, .7595], towards: [.6743, .4905, .5521], up: [.2009, .3588, .7121], down: [.0647, .0685, .0472],
    fog: [.4326, .5758, .7497], fogSun: [1.178, .9342, .6569], zenith: [.0126, .107, .6172], horizon: [.4629, .6524, .876],
    cloudLit: [1, .9437, .8729], cloudShade: [.2743, .3274, .4437], exposure: 1.0359, air: [.372, .526, .758], words: 'morning',
  },
  17: {
    sun: [1.9771, 1.2817, .629], towards: [-.6302, .5277, .5695], up: [.1732, .3084, .6162], down: [.0664, .0617, .0394],
    fog: [.4184, .5363, .6828], fogSun: [1.3333, .9543, .5503], zenith: [.0223, .1247, .5542], horizon: [.6026, .6422, .7228],
    cloudLit: [1, .8366, .6385], cloudShade: [.2508, .296, .4016], exposure: 1.0733, air: [.36, .49, .69], words: 'afternoon',
  },
} as const;
export const DAY = LIGHT[HOUR];
/** How much of the sky is cloud on a clear day (0.4, and what the room's weather adds: read from the running room), and how fast the clouds drift, in texture widths a second. */
export const CLOUDS = { cover: .65, at: [.13, .42], drift: [.0018, 0] } as const;
export const AIR = DAY.air;

const n = (v: number): string => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
const srgb = (c: number): number => { c /= 255; return c * (c * (c * .305306011 + .682171111) + .012522878); };
/** The room's own decode of a painted colour. */
export const hex = (r: number, g: number, b: number): string => v3([srgb(r), srgb(g), srgb(b)]);
export const paintOf = (r: number, g: number, b: number): [number, number, number] => [srgb(r), srgb(g), srgb(b)];

const th = 1 - (.12 + (CLOUDS.cover - .3) * .95), rise = 1 / DAY.towards[1], warm = DAY.fogSun.map((v, i) => (v - AIR[i]) * .75);
const PIECES = {
  /** Shade of the clouds you can look up at. `clouds` is the room's cloud picture. */
  shade: `
fn @clouds(p: PixelIn, m: MaterialRow) -> f32 {
  let uv = (p.pos.xz + vec2f(${n(DAY.towards[0] * rise)}, ${n(DAY.towards[2] * rise)}) * (420.0 - p.pos.y)) * .00042 + vec2f(${n(CLOUDS.at[0])} + p.time * ${CLOUDS.drift[0]}, ${n(CLOUDS.at[1])});
  let c = ws_tex(m, $clouds, uv, p.ddx_pos.xz * .00042, p.ddy_pos.xz * .00042).r;
  return 1.0 - .5 * smoothstep(${n(th - .04)}, ${n(th + .2)}, c);
}`,
  /** The light for everything matte: key, fill, sun through thin things, fuzz, and an edge of sky. */
  lit: `
fn @lit(alb: vec3f, n: vec3f, wrap: f32, thin: f32, sheen: f32, ao: f32, shadow: f32, edge: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let sun = z.sun_col.rgb * .3183099;
  let sky = z.amb_up.rgb * .3183099;
  let ndl = dot(n, z.sun_dir.xyz);
  let w = wrap * .7;
  let key = clamp((ndl + w) / (1.0 + w), 0.0, 1.0) * shadow;
  let up = n.y * .5 + .5;
  let open = ao * (.55 + .45 * p.sky);
  var fill = mix(z.amb_down.rgb * .3183099, sky, up);
  fill = mix(fill, vec3f(dot(fill, vec3f(.2126, .7152, .0722))), .5 * clamp(max(wrap, thin) * 2.0, 0.0, 1.0));
  var c = alb * ((fill + sun * vec3f(.085, .105, .04) * (1.0 - up * .75)) * open + sun * (key * (.5 + .5 * ao)));
  let to = -dot(p.view, z.sun_dir.xyz);
  let ahead = max(to, 0.0);
  c += pow(max(alb, vec3f(.002)), vec3f(.75)) * vec3f(1.0, 1.0, .5) * sun * (thin * clamp((.25 - ndl) * .8, 0.0, 1.0) * (.45 + .55 * ahead * ahead) * shadow * (.6 + .4 * ao));
  let e = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  let fr = e * e * e * e;
  c += alb * sun * (fr * sheen * (.75 + .5 * to) * shadow);
  return c + mix(sky, alb * .45, edge) * (fr * .2 * (1.0 - key) * open);
}`,
  /** The sun's highlight, by roughness, and the sky in what is smooth. */
  shine: `
fn @shine(n: vec3f, rough: f32, ao: f32, shadow: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let a = max(rough * rough, .03);
  let h = normalize(p.view + z.sun_dir.xyz);
  let nh = clamp(dot(n, h), 0.0, 1.0);
  let lh = clamp(dot(z.sun_dir.xyz, h), 0.0, 1.0);
  let d = nh * nh * (a * a - 1.0) + 1.0;
  let spec = min(a * a / (12.566 * d * d * max(.1, lh * lh) * (rough + .5)), 24.0) * .04 * clamp(dot(n, z.sun_dir.xyz), 0.0, 1.0);
  let e = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  let r = 2.0 * dot(n, p.view) * n.y - p.view.y;
  let sky = mix(z.amb_down.rgb, z.amb_up.rgb, clamp(r * .5 + .5, 0.0, 1.0)) * ((.04 + .96 * e * e * e * e * e) * (1.0 - rough) * (1.0 - rough) * ao);
  return (z.sun_col.rgb * (spec * shadow * (.5 + .5 * ao)) + sky) * .3183099;
}`,
  /** The engine's haze has one colour. The room's is warm towards the sun: this adds the difference, undone by the engine's fade. */
  end: `
fn @end(c: vec3f, alpha: f32, n: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  let s = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let a = p.dist * (.00045 + .0000006 * p.dist);
  return Surface(max(c + ${v3(warm)} * (s * s * s * s * s * (exp(a) - 1.0)), vec3f(0.0)), alpha, n, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** The one wind: gust fronts every 150 m rolling east at 9 m/s, 0 to 1. */
  gust: `
fn @gust(xz: vec2f, t: f32) -> f32 {
  let front = .5 + .5 * sin((xz.x + xz.y * .18 - t * 9.0) * .04189 + ws_noise2(xz * .012) * 3.0);
  return clamp(front * front * .75 + ws_noise2(xz * .05 - vec2f(t * .45, 0.0)) * .35, 0.0, 1.0);
}`,
  luma: `
fn @luma(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }`,
} as const;
export type Piece = keyof typeof PIECES;

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, textures = [], ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll('@me', options.name).replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  return wgsl({ ...rest, textures: uses.includes('shade') ? [...textures, 'clouds'] : textures, code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.])\.(\d)/g, '0.$1').trim();
