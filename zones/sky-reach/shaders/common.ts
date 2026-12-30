// The room's one light and one grade, as WGSL every shader here shares. Its fog is zone.fog.
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** Room height of the zone's y 0. */
export const ROAD = 250;

/** The colour of the far air by how near the sun it is seen, for the sky and what mirrors it. */
const HAZE = /* wgsl */ `
fn @haze(sa: f32) -> vec3f {
  let s = sa * sa;
  return mix(vec3f(.382, .302, .57), vec3f(1.05, .51, .275), s * s * .65 + s * .35);
}`;
/** The room's last colour step, for zone.grade: fitted on 1,790 pixels: one curve on the brightest channel, then a small mix of the three. */
export function roomGrade(c: readonly number[]): [number, number, number] {
  const k = Math.max(c[0], c[1], c[2]), s = (1.41071 * k + .67471) / (k * (.51266 * k + 1.35155) + 1), [r, g, b] = c.map((v) => v * s);
  return [Math.max(0, 1.39936 * r - .0642 * g - .00731 * b + .01818), Math.max(0, -.11776 * r + 1.26517 * g - .01344 * b + .02876), Math.max(0, -.06811 * r - .16494 * g + 1.21816 * b + .04247)];
}
// The air between here and the eye is the engine's (zone.fog): it is there near and far alike, and the
// far look must hold none of it.
const END = /* wgsl */ `
fn @end(col: vec3f, alpha: f32, n: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  return Surface(max(col / z.sun_col.w, vec3f(0.0)), alpha, n, .9, vec3f(0.0), 0.0, 1.0);
}`;
const AMBIENT = /* wgsl */ `
fn @amb(n: vec3f, z: ZoneRow) -> vec3f {
  let a = mix(vec3f(.296, .161, .239), vec3f(.244, .263, .456), smoothstep(.1, .95, n.y * .5 + .5));
  return a + vec3f(.091, .052, .095) * (1.0 - abs(n.y)) + z.sun_col.rgb * (.01432 * max(dot(n.xz, normalize(z.sun_dir.xz)), 0.0));
}`;
const TOON = AMBIENT + /* wgsl */ `
fn @toon(albedo: vec3f, n: vec3f, ao: f32, sss: f32, shadow: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let sun = z.sun_col.rgb / 3.14159;
  let ndl = dot(n, z.sun_dir.xyz);
  let day = max(ndl, 0.0);
  let band = smoothstep(.02, .14, ndl) * .4180 + smoothstep(.42, .6, ndl) * .3420;
  let lit = mix(day, .12 * smoothstep(-.22, .6, ndl) + band, .32) * shadow;
  var col = albedo * (@amb(n, z) * ao + sun * lit);
  let toSun = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let round = clamp((ndl + .38) / 1.38, 0.0, 1.0) - day;
  col += (albedo * sun * (round * .35) + mix(albedo, sqrt(albedo), .22) * vec3f(.1955, .1840, .2261)) * (sss * ao);
  col += albedo * sun * (sss * (.09 + .79 * toSun * toSun) * (.32 + .68 * shadow));
  let edge = 1.0 - max(dot(n, p.view), 0.0);
  let fr = edge * edge * edge * edge;
  col += vec3f(.25, .134, .052) * (fr * shadow * smoothstep(-.14, .54, ndl) * (.46 + toSun));
  return col + sun * (albedo * .6 + .1) * (fr * (.2 + .8 * toSun) * (.3 + .7 * shadow) * smoothstep(-.5, .2, n.y) * .3);
}`;
// Varnish and metal: one sun highlight, and strips of sky, bright horizon and dark deck.
const GLOSS = /* wgsl */ `
fn @gloss(n: vec3f, base: vec3f, shadow: f32, ao: f32, metal: f32, rough: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let sun = z.sun_col.rgb / 3.14159;
  let h = normalize(p.view + z.sun_dir.xyz);
  let nl = max(0.0, dot(n, z.sun_dir.xyz));
  let nh = max(0.0, dot(n, h));
  let nv = clamp(dot(n, p.view), .02, 1.0);
  let r2 = min(1.0, rough * rough + .02);
  let a2 = r2 * r2;
  let t = nh * nh * (a2 - 1.0) + 1.0;
  let spread = a2 / (3.14159 * t * t + .00001) * .5 / max(.001, mix(2.0 * nl * nv, nl + nv, r2));
  let f0 = mix(vec3f(.035), mix(base, sqrt(base), .46), metal);
  let grazing = pow(1.0 - max(0.0, dot(h, p.view)), 5.0);
  let spec = min(vec3f(5.0), (f0 + (1.0 - f0) * grazing) * sun * (spread * nl)) * shadow;
  let r = reflect(-p.view, n);
  let horizon = 1.0 - smoothstep(.05, .21 + rough * .22, abs(r.y - .1));
  let room = mix(vec3f(.1835, .0998, .1482), vec3f(.283, .305, .529), smoothstep(-.19, .28, r.y))
    + horizon * mix(vec3f(.1795, .1419, .2679), vec3f(.9555, .4641, .2503), max(dot(r, z.sun_dir.xyz), 0.0));
  return spec + room * (f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0)) * (ao * .92);
}`;
/** Wind for anything rooted: `sway` is metres at full gust. */
const SWAY = /* wgsl */ `
fn @sway(q: vec3f, sway: f32, t: f32) -> vec3f {
  let wd = vec2f(.86, .5);
  let ph = dot(q.xz, wd) * .16;
  let gust = ws_noise2(q.xz * .035 - wd * (t * .5));
  let a = sin(t * 1.7 - ph) * .5 + sin(t * 3.9 - ph * 2.3 + q.y) * .18;
  let amt = (.25 + gust * 1.25) * sway;
  let flow = wd * ((a * .5 + .55) * amt);
  return vec3f(flow.x, sin(t * 2.6 - ph * 1.6 + q.x) * .12 * amt, flow.y);
}`;
/** The way the triangle itself faces, for faceted rock. */
const FACET = /* wgsl */ `
fn @facet(p: PixelIn) -> vec3f {
  let c = cross(p.ddx_pos, p.ddy_pos);
  return normalize(c) * select(-1.0, 1.0, dot(c, p.view) >= 0.0);
}`;
/** A pixel with its metres across the face. Where a thing stands still they aren't stored: uv.y is 4096 (tools/placed.ts) and uv.x says which two of its three directions the face lies in. */
const ACROSS = /* wgsl */ `
fn @two(v: vec3f, f: f32) -> vec2f {
  let a = select(select(v.xy, v.zy, f < 1.5), v.xz, f < .5);
  let b = select(select(v.zx, v.yz, f < 4.5), v.yx, f < 3.5);
  return select(b, a, f < 2.5);
}
fn @across(q: PixelIn) -> PixelIn {
  var p = q;
  if (q.uv.y > 4000.0) {
    p.uv = @two(q.pos, q.uv.x);
    p.ddx_uv = @two(q.ddx_pos, q.uv.x);
    p.ddy_uv = @two(q.ddy_pos, q.uv.x);
  }
  return p;
}`;
const PIECES = { across: ACROSS, facet: FACET, haze: HAZE, air: HAZE + END, amb: AMBIENT, toon: TOON, gloss: GLOSS, sway: SWAY };
export type Piece = keyof typeof PIECES;

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, ...rest } = options;
  // Which lamps the zone hands over rests on this: src/lamps.ts.
  for (const [line] of code.matchAll(/return Surface\(.*/g)) if (!/, 1\.0\);\s*$/.test(line)) throw new Error(`${options.name} leaves its light to the engine (lit isn't 1), so lamps reach it: count it in src/lamps.ts`);
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll('@me', options.name).replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  return wgsl({ ...rest, code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.])\.(\d)/g, '0.$1').trim();
