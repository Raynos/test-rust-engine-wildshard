// The room's one light, one fog and one grade, as WGSL every shader here shares.
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** Room height of the zone's y 0. */
export const ROAD = 250;

const HAZE = /* wgsl */ `
fn @haze(sa: f32) -> vec3f {
  let s = sa * sa;
  return mix(vec3f(.382, .302, .57), vec3f(1.05, .51, .275), s * s * .65 + s * .35);
}`;
// Directional, height-based air. The engine then adds its own one-colour fog and tone curve, so the
// last lines turn the room's grade into light that comes out right after both.
const AIR = HAZE + /* wgsl */ `
fn @fog(col: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let d = p.dist;
  let sun = z.sun_col.rgb / 3.14159;
  let sa = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let h1 = p.pos.y + 238.0;
  let h0 = h1 + p.view.y * d;
  let e0 = exp(-.0095 * max(h0, -40.0));
  let e1 = exp(-.0095 * max(h1, -40.0));
  let run = select(e0, (e1 - e0) / (.0095 * (h0 - h1)), abs(h1 - h0) > .05);
  let od = d * (z.fog.w / .0011) * (.0045 * run + .00086) * smoothstep(0.0, 26.0, d) * (1.0 - .25 * smoothstep(308.0, 508.0, h1));
  let f = min(.86, 1.0 - exp(-od));
  var c = mix(@haze(sa), vec3f(.93, .406, .418), (1.0 - smoothstep(0.0, 140.0, h1)) * .55);
  c += sun * (pow(sa, 24.0) * .12 * f);
  c = mix(c, vec3f(.44, .37, .59), smoothstep(14.0, 95.0, d) * (1.0 - smoothstep(120.0, 290.0, d)) * .72);
  return mix(col, c, f);
}`;
/** The room's last colour step, fitted on 1,790 pixels: one curve on the brightest channel, then a small mix of the three. */
export function roomGrade(c: readonly number[]): [number, number, number] {
  const k = Math.max(c[0], c[1], c[2]), s = (1.41071 * k + .67471) / (k * (.51266 * k + 1.35155) + 1), [r, g, b] = c.map((v) => v * s);
  return [Math.max(0, 1.39936 * r - .0642 * g - .00731 * b + .01818), Math.max(0, -.11776 * r + 1.26517 * g - .01344 * b + .02876), Math.max(0, -.06811 * r - .16494 * g + 1.21816 * b + .04247)];
}
/** The cook refuses a pack with a grade so far (22 December), so every shader does this step itself. SKY_REACH_GRADE=table
 * hands it to zone.grade instead and looks the same. Make that the only way once the engine reads it. */
export const GRADE_IN_SHADER = process.env.SKY_REACH_GRADE !== 'table';
const GRADE = !GRADE_IN_SHADER ? 'fn @grade(c: vec3f) -> vec3f { return c; }' : /* wgsl */ `
fn @grade(c: vec3f) -> vec3f {
  let k = max(c.r, max(c.g, c.b));
  let g = c * ((1.41071 * k + .67471) / (k * (.51266 * k + 1.35155) + 1.0));
  return max(vec3f(dot(g, vec3f(1.39936, -.0642, -.00731)) + .01818, dot(g, vec3f(-.11776, 1.26517, -.01344)) + .02876,
    dot(g, vec3f(-.06811, -.16494, 1.21816)) + .04247), vec3f(0.0));
}`;
const END = /* wgsl */ `
fn @end(col: vec3f, alpha: f32, n: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  let k = z.fog.w * max(0.0, p.dist - z.sun_dir.w);
  let e = max(exp(-k * k), .05);
  let c = (@grade(@fog(col, p, z)) / z.sun_col.w - z.fog.rgb * (1.0 - e)) / e;
  return Surface(max(c, vec3f(0.0)), alpha, n, .9, vec3f(0.0), 0.0, 1.0);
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
const PIECES = { facet: FACET, haze: HAZE, grade: GRADE, air: AIR + GRADE + END, amb: AMBIENT, toon: TOON, gloss: GLOSS, sway: SWAY };
export type Piece = keyof typeof PIECES;

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll('@me', options.name).replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  return wgsl({ ...rest, code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.])\.(\d)/g, '0.$1').trim();
