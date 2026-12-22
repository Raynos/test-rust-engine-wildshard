// The room's one long sunset, as WGSL every shader here shares (the room: base/air.ts, base/light.ts, render/atmosphere.ts).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
// Every surface here hands over finished light: the room's shade is its own, and the engine's baked look keeps one colour.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** The room is 0 to 500 on every axis, with its mesa tops and its four gates near 250. The zone's middle is there. */
export const MIDDLE = 250;
const len = Math.hypot(-.8, .235, .45);
/** What lights the room. The sun's gold is pulled a third of the way to grey, as the room does for surfaces. */
export const SKY = {
  towards: [-.8 / len, .235 / len, .45 / len], sun: [5.4, 3, 1.25].map((v) => v + (3.37 - v) * .35), raw: [5.4, 3, 1.25], sky: [.33, .35, .74], ground: [.7, .31, .23],
  fog: [.8, .44, .3], fogDensity: .00046, exposure: .58, zenith: [.27, .17, .45], horizon: [.95, .5, .32],
} as const;
/** The engine's haze that comes nearest to the room's: an even part, and dust that lies in the canyon. */
export const HAZE = { density: .00058, low: .683e-3 * Math.exp((8 - MIDDLE) / 46), height: 46, most: .86 } as const;

/** The zone's block of air: points every 5 m, laid out in one picture, eleven levels to a row. */
export const AIR = { cell: 5, n: 101, wide: 11 } as const;

const n = (v: number): string => { const s = String(+v.toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
/** An sRGB byte colour as the room decodes it. */
export const rgb = (r: number, g: number, b: number): string => v3([r, g, b].map((c) => (c / 255) ** 2.2));
const SUN = v3(SKY.towards), flat = Math.hypot(SKY.towards[0], SKY.towards[2]), S2 = `vec2f(${n(SKY.towards[0] / flat)}, ${n(SKY.towards[2] / flat)})`;
const steep = 1 / SKY.towards[1];

const PIECES = {
  fall: `
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }`,
  /** The shade of the clouds overhead: one look at the sky's own field, on a sheet 700 m up. */
  clouds: `
fn @clouds(p: PixelIn, m: MaterialRow) -> f32 {
  let q0 = (p.pos.xz + 250.0 + vec2f(${n(SKY.towards[0] * steep)}, ${n(SKY.towards[2] * steep)}) * (450.0 - p.pos.y)) / 260.0;
  let s = ${S2};
  let q = vec2f(dot(q0, s) * .42 + p.time * .006, dot(q0, vec2f(-s.y, s.x)) * .6 + .31);
  let near = 1.0 - smoothstep(150.0, 240.0, p.dist);
  return 1.0 - mix(.22, smoothstep(.52, .68, ws_tex(m, $cloud, q, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002).r), near) * .5;
}`,
  /** The painted ambient: lavender above, warm rock below, and light off the sunlit walls in a canyon. \`land\` is 1 for rock and ground, 0 for what stands on it; \`face\` is the face a block sits in. */
  ambient: `
fn @ambient(nn: vec3f, face: vec3f, sky: f32, land: f32) -> vec3f {
  let up = nn.y * .5 + .5;
  let g = ${v3(SKY.ground)};
  let level = abs(nn.y);
  let to = dot(nn, ${SUN});
  let open = smoothstep(0.0, .1, sky);
  let shut = 1.0 - sky;
  let deep = 1.0 - smoothstep(.25, .5, sky);
  var a = mix(g, vec3f(.62, .41, .54), up * up * (3.0 - 2.0 * up)) + g * (max(-dot(nn.xz, ${S2}), 0.0) * .05 + (1.0 - level) * .06);
  let sideways = mix(.3, 1.0, 1.0 - level) * mix(1.0, mix(.4, mix(.3, .62, deep), land), smoothstep(-.2, .5, to));
  let fill = mix(vec3f(.85, .66, .42), vec3f(.8, .8, .42), deep * land);
  let much = mix(shut * sqrt(max(shut, 0.0)) * 5.2, shut * shut * shut * 30.0, land);
  let relief = mix(1.0, clamp(dot(nn - face, ${v3([.8, -.4 * len, -.45].map((v) => v / Math.hypot(.8, .4 * len, .45)))}) + 1.07, .66, 1.5), land);
  a += (g * .138 + ${v3(SKY.sky.map((v) => v * .045))} + fill * .85) * (open * much * sideways * relief);
  let side = dot(nn, vec3f(.62, -.45, .64)) * .5 + .5;
  let cave = mix(vec3f(.05, .03, .13), vec3f(.12, .095, .21), side * side) * (1.0 - open);
  return (a * (sky + open * .74 * shut) + vec3f(.01, .009, .016) + cave) * 1.8;
}`,
  /** The low sun; and where a far cliff hides it, the whole bright sky round it still shining from that side. */
  sun: `
fn @sun(nn: vec3f, lit: f32, shade: f32, sky: f32, cloud: f32) -> vec3f {
  return ${v3(SKY.sun)} * (vec3f(lit) + vec3f(2.8, 3.0, 3.7) * ((1.0 - lit) * shade)) * (max(dot(nn, ${SUN}), 0.0) * smoothstep(0.0, .03, sky) * cloud);
}`,
  /** The engine's haze has one colour; the room's is gold towards the sun and dusty violet away from it. This adds the difference, undone by the engine's fade. */
  end: `
fn @end(c: vec3f, alpha: f32, nn: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  let d = -p.view;
  let az = clamp(dot(normalize(d.xz + 1e-5), ${S2}) * .5 + .5, 0.0, 1.0);
  let lit = smoothstep(-220.0, -10.0, p.pos.y - d.y * p.dist * .5) * .8 + .2;
  let s = max(dot(d, ${SUN}), 0.0);
  let s4 = s * s * s * s;
  let gold = mix(vec3f(.7, .4, .25), vec3f(1.0, .54, .2), az * az);
  let own = mix(vec3f(.44, .27, .32), gold, lit * (az * .7 + .3)) + vec3f(.39, .195, .06) * (s4 * s4 * s4 * lit);
  let x = p.air * ${n(HAZE.density)};
  let low = ${n(HAZE.low)} * p.air * exp(min(-(p.pos.y - d.y * p.air * .5) / ${n(HAZE.height)}, 5.5));
  let gone = min(exp(x * x + low) - 1.0, 6.0);
  return Surface(max(c + (own - z.fog.rgb) * (gone * (1.0 - smoothstep(170.0, 240.0, p.dist))), vec3f(0.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** The bare sky in a direction, with no sun, cloud or far country. */
  dome: `
fn @az(d: vec3f) -> f32 { return clamp(dot(normalize(d.xz + 1e-5), ${S2}) * .5 + .5, 0.0, 1.0); }
fn @horizon(d: vec3f) -> vec3f {
  let az = @az(d);
  return mix(mix(vec3f(.4, .25, .4), vec3f(.95, .44, .33), smoothstep(.05, .62, az)), vec3f(1.55, .72, .2), az * az * az * az);
}
fn @dome(d: vec3f) -> vec3f {
  let h = max(d.y, 0.0);
  let az = @az(d);
  let mid = mix(vec3f(.4, .26, .5), vec3f(.98, .38, .36), pow(az, 1.4));
  let c = mix(mix(@horizon(d), mid, smoothstep(0.0, .12, h)), mix(vec3f(.195, .1495, .442), vec3f(.351, .195, .468), az), smoothstep(.12, .7, h));
  let sd = max(dot(d, ${SUN}), 0.0);
  return c + vec3f(1.4, .52, .14) * (pow(sd, 7.0) * .12) + vec3f(2.4, .95, .24) * (pow(sd, 60.0) * .3);
}`,
  /** Sky seen, far-cliff shade and lamp light at a point, from the zone's own block of air. */
  air: `
fn @air(p: PixelIn, m: MaterialRow, at: vec3f) -> vec4f {
  let g = clamp((at + 250.0) * ${n(1 / AIR.cell)}, vec3f(0.0), vec3f(${n(AIR.n - 1.001)}));
  let k = floor(g.y);
  let a = ws_tex(m, $air, @cell(k, g.xz), vec2f(0.0), vec2f(0.0));
  return mix(a, ws_tex(m, $air, @cell(k + 1.0, g.xz), vec2f(0.0), vec2f(0.0)), g.y - k);
}
fn @cell(k: f32, q: vec2f) -> vec2f {
  let row = floor((k + .5) / ${n(AIR.wide)});
  return (vec2f(k - row * ${n(AIR.wide)}, row) * ${n(AIR.n)} + q + .5) / ${n(AIR.n * AIR.wide)};
}`,
} as const;
export type Piece = keyof typeof PIECES;

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, textures = [], ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll(/@(?=[a-zA-Z])/g, `${options.name}_`);
  const more = [...(uses.includes('clouds') && !textures.includes('cloud') ? ['cloud'] : []), ...(uses.includes('air') ? ['air'] : [])];
  return wgsl({ ...rest, textures: [...textures, ...more], code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)])\.(\d)/g, '0.$1').trim();
