// The room's one long sunset, as WGSL every shader here shares (the room: base/air.ts, base/light.ts, render/atmosphere.ts).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
// Every surface here hands over finished light: the room's shade is its own, and the engine's baked look keeps one colour.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** The room is 0 to 500 on every axis, with its mesa tops and its four gates near 250. The zone's middle is there. */
/** Up to so many metres over the ground before it the rock's beds lie calm, and from so many on they have their full colour. */
export const CALM = [5, 9] as const;
/** Metres from the eye between which the calm goes: beyond the second all beds are loud. A few metres of wall are a few pixels there, and the cook, which looks from 400 m, gets one rule for all land: with the calm in the far colours, shapes that meet at the zone's edge came apart there. */
export const CALM_ENDS = [150, 300] as const;
/** The two pictures of the ground (src/light.ts, `groundPictures`), in the room's metres: where they begin, metres and number of their steps, the lowest height they know, and what one step of each is worth. */
export const GROUND = { from: -111, step: 2, wide: 360, lowest: -512, coarse: 4, fine: 1 / 64 } as const;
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
  if (near <= 0.0) { return .89; }
  return 1.0 - mix(.22, smoothstep(.52, .68, ws_tex(m, $cloud, q, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002).r), near) * .5;
}`,
  /** The painted ambient of what stands on the ground: lavender above, warm rock below, and down in a canyon the burning haze at its end. `built` is 1 for walls and roofs, whose
   *  uprights and undersides have less of the sky; painted boards give a little of it back whatever their paint. The sunlight that has bounced there is in the lamps' light. */
  ambient: `
fn @ambient(nn: vec3f, sky: f32, built: f32) -> vec3f {
  let up = nn.y * .5 + .5;
  let open = smoothstep(0.0, .1, sky);
  let shut = 1.0 - sky;
  let a = mix(${v3(SKY.ground)}, vec3f(.62, .41, .54), up * up * (3.0 - 2.0 * up));
  let share = mix(1.0, mix(mix(.28, .45, smoothstep(-.9, -.1, nn.y)), 1.0, smoothstep(.3, .9, nn.y)), built);
  let along = dot(nn, ${v3([SKY.towards[0], .35, SKY.towards[2]].map((v, _, q) => v / Math.hypot(...q)))}) * .5 + .5;
  let deep = mix(vec3f(.34, .2, .36), vec3f(1.5, .76, .52), along * along) * (open * shut * shut * 5.5);
  let side = dot(nn, vec3f(.62, -.45, .64)) * .5 + .5;
  let cave = mix(vec3f(.05, .03, .13), vec3f(.12, .095, .21), side * side) * (1.0 - open);
  return (a * ((sky + open * .5 * shut) * share) + vec3f(.01, .009, .016) + cave) * 1.8 + deep;
}`,
  /** The low sun; and where a far cliff hides it, some of the bright sky round it still shining from that side, less of it under an open sky. */
  sun: `
fn @sun(nn: vec3f, lit: f32, shade: f32, sky: f32, cloud: f32) -> vec3f {
  return ${v3(SKY.sun)} * (vec3f(lit) + vec3f(.6, .7, 1.1) * ((1.0 - lit) * shade * mix(1.0, .45, smoothstep(.5, .85, sky)))) * (max(dot(nn, ${SUN}), 0.0) * smoothstep(0.0, .03, sky) * cloud);
}`,
  /** Finished light. The air between here and the eye is the engine's (zone.fog), near and far alike. */
  end: `
fn @end(c: vec3f, alpha: f32, nn: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  return Surface(max(c, vec3f(0.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** The bare sky in a direction, with no sun, cloud or far country. */
  dome: `
fn @az(d: vec3f) -> f32 { return clamp(dot(normalize(d.xz + 1e-5), ${S2}) * .5 + .5, 0.0, 1.0); }
fn @horizon(d: vec3f) -> vec3f {
  let az = @az(d);
  return mix(mix(vec3f(.4, .25, .4), vec3f(.95, .44, .33), smoothstep(.05, .62, az)), vec3f(1.5, .74, .27), pow(az, 7.0));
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
/** The sunlight that has bounced to a point, as a face that looks this way takes it (the room: base/light.ts, \`bounceTo\`). */
fn @thrown(p: PixelIn, m: MaterialRow, at: vec3f, nn: vec3f) -> vec3f {
  let g = clamp((at + 250.0) * ${n(1 / AIR.cell)}, vec3f(0.0), vec3f(${n(AIR.n - 1.001)}));
  let c = ws_tex(m, $thrown, @cell(floor(g.y + .5), g.xz), vec2f(0.0), vec2f(0.0)).rgb;
  let away = max(-dot(nn.xz, ${S2}), 0.0);
  let down = max(-nn.y, 0.0);
  return vec3f(4.1, 2.0, 1.45) * dot(c * c, vec3f(away * away, down * down, 1.0 - away * away - down * down));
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
  const more = [...(uses.includes('clouds') && !textures.includes('cloud') ? ['cloud'] : []), ...(uses.includes('air') ? ['air', 'thrown'] : [])];
  return wgsl({ ...rest, textures: [...textures, ...more], code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)])\.(\d)/g, '0.$1').trim();
