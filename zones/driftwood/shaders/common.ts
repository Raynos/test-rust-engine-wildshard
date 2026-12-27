// The room's cel light, its haze and its water, as WGSL every shader here shares (the room: render/toon.ts, look.ts, shade.ts).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
// Every surface hands over finished light. The haze is worked out here as the room does it, and the engine's own is undone,
// so near things look as they do in the room and far, baked ones still get the engine's nearest likeness.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** Still water. The room's tide runs from -3.5 to 1; the zone keeps its middle, a little under the road's height. */
export const SEA = -1.25;
/** The sea is held up here; under it lies the Dry Deep. */
export const CEIL = -80;
/** A quarter past the room's morning: a clear day, the sun some forty degrees up. */
export const DAY_PHASE = .2;

const lin = (hex: number, k = 1): number[] => [16, 8, 0].map((s) => { const c = ((hex >> s) & 255) / 255; return (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * k; });
const mix3 = (a: number[], b: number[], t: number): number[] => a.map((v, i) => v + (b[i] - v) * t);
const unit = (v: number[]): number[] => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const a = (DAY_PHASE / .78) * Math.PI;
/** The hour's colours (the room: render/sky.ts, DAY under the cel look). */
export const DAY = {
  towards: unit([Math.cos(a), Math.max(.16, Math.sin(a) * Math.cos(.33)), Math.max(.2, Math.sin(a)) * Math.sin(.55)]) as [number, number, number],
  sun: lin(0xf7eec2, .76), ambSky: lin(0xbcaaf4, .62), ambGround: lin(0xe0b888, .3), floor: [.026, .016, .042],
  zenith: lin(0x1f74e6), mid: lin(0x55b2f5), horizon: lin(0xc8eefc), fog: mix3(lin(0xc8eefc), lin(0x55b2f5), .3), fogSun: lin(0xfff0d0), rim: lin(0xfff6dc),
  cloudLit: lin(0xffffff), cloudShade: lin(0xa4c0e8), glow: lin(0xfff2c8), disc: lin(0xfffbe8, 3.2), seaZenith: lin(0x2b7fe6), seaHorizon: lin(0xcdeffb),
} as const;
export const DEEP = {
  towards: unit([-.5, 1, -.34]) as [number, number, number], sun: lin(0x9af0ea, .62), ambSky: lin(0x4a66d8, .5), ambGround: lin(0x6a3ab0, .55), fog: lin(0x1f88ae), rim: lin(0x8ff5ee), zenith: lin(0x1a6aa4), mid: lin(0x2590b4),
} as const;
export const WATER = { shallow: [.1, .62, .66], deep: [.02, .1, .3], abyss: [.018, .035, .17] } as const;
/** The engine's haze nearest to the room's, by space. Near the eye the shaders put the room's own in its place. */
export const HAZE = { air: { density: .00125, most: .9 }, sea: { density: .024, most: .94, colour: [.05, .34, .47] }, deep: { density: .0056, most: .92 } } as const;

export const n = (v: number): string => { const s = String(+v.toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
export const srgb = (hex: number, k = 1): string => v3(lin(hex, k));
export type Place = 'air' | 'sea' | 'deep';
export const TRENCH = { x: 160, z: 165, rx: 84, rz: 58 } as const;

const PIECES = {
  /** The engine's haze, undone, so that `want` is what reaches the eye. In the bake (the engine asks from 400 m) there is no haze at all. */
  undo: `
fn @undo(want: vec3f, bare: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  if (p.dist > 300.0) { return bare; }
  let k = z.fog.w * max(0.0, p.air - z.sun_dir.w);
  let keep = max(exp(-k * k), z.amb_up.w);
  return mix((want - z.fog.rgb * (1.0 - keep)) / keep, bare, smoothstep(185.0, 235.0, p.dist));
}`,
  haze: `
fn @haze(col: vec3f, air: f32, p: PixelIn) -> vec3f {
  let cam = p.pos.y + p.view.y * p.dist;
  let t = (p.pos.y - cam) / 140.0;
  let k = select(min((1.0 - exp(-t)) / t, 3.0), 1.0, abs(t) < .01);
  let hf = min(1.0 - exp(-air * air / (air + 160.0) * .0015 * exp(-max(cam, 0.0) / 140.0) * k), .9);
  let s = max(-dot(p.view, ${v3(DAY.towards)}), 0.0);
  let s2 = s * s;
  return mix(col, mix(${v3(DAY.fog)}, ${v3(DAY.fogSun)}, s2 * s2 * s2 * .6), hf);
}`,
  veil_air: `
fn @veil(col: vec3f, glow: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  return @undo(@haze(col, p.air, p) + glow * exp(-p.air * .00068), col + glow, p, z);
}`,
  veil_sea: `
fn @water(col: vec3f, glow: vec3f, path: f32, mid: f32) -> vec3f {
  let down = ${n(SEA)} - mid;
  let abyss = clamp((down - 95.0) / 90.0, 0.0, 1.0);
  let dens = .03 * (1.0 - .5 * abyss);
  let c = mix(mix(${v3(WATER.shallow)}, ${v3(WATER.deep)}, clamp(down / 55.0, 0.0, 1.0)), ${v3(WATER.abyss)}, abyss);
  return mix(c, col, exp(-path * dens)) + glow * exp(-path * dens * .3);
}
fn @veil(col: vec3f, glow: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let deep = ${n(SEA)} - p.pos.y;
  if (p.dist > 300.0) { return @water(col, glow, max(deep, 0.0) * .6, p.pos.y + deep * .5); }
  let eye = p.pos.y + p.view.y * p.dist;
  let part = select(1.0, clamp(deep / max(eye - p.pos.y, .001), 0.0, 1.0), eye > ${n(SEA)});
  let path = p.dist * part;
  let c = @water(col, glow, path, p.pos.y + p.view.y * path * .5);
  return @undo(@haze(c, p.dist - path, p), c, p, z);
}`,
  veil_deep: `
fn @veil(col: vec3f, glow: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let f = ${v3(DEEP.fog)};
  let air = mix(f * vec3f(.8, .42, 1.12), f, smoothstep(-45.0, 12.0, -p.view.y * p.dist));
  let keep = exp(-p.air * .0052);
  return @undo(mix(air, col, keep) + glow * exp(-p.air * .00234), col + glow, p, z);
}`,
  net: `
fn @net(m: MaterialRow, p: PixelIn, q: vec2f, s: f32, t: f32) -> vec2f {
  let gx = p.ddx_pos.xz * s;
  let gy = p.ddy_pos.xz * s;
  let w = .028 * vec2f(sin(q.y * 6.2832 + t * .8), cos(q.x * 6.2832 - t * .63));
  return vec2f(ws_tex(m, $caustic, q + w + t * vec2f(.012, .007), gx, gy).r,
    ws_tex(m, $caustic, vec2f(q.x * .8 + q.y * .6, q.y * .8 - q.x * .6) * .57 - w * .7 - t * vec2f(.008, -.011), gx * .57, gy * .57).r);
}`,
  /** One hard step of light, shade in the sky's violet that keeps its colour, and never black. */
  cel_air: `
fn @cel(alb: vec3f, nn: vec3f, p: PixelIn, m: MaterialRow, wrap: f32, dab: f32, rim: f32) -> vec3f {
  let ndl = dot(nn, ${v3(DAY.towards)}) + dab;
  let e = min(.018 + p.dist * .0004, .1);
  let sh = smoothstep(.3, .7, p.sun);
  return @sum(alb, nn, p, smoothstep(wrap - e, wrap + e, ndl) * sh * (.8 + .2 * smoothstep(.05, .85, ndl)), ${v3(DAY.sun)},
    ${v3(DAY.ambSky)} * (.84 + .16 * nn.y) + ${v3(DAY.ambGround)} * (.5 - .5 * nn.y), ${v3(DAY.floor)}) + @rim(alb, nn, p, ndl, sh) * ${v3(DAY.rim)} * rim;
}`,
  cel_sea: `
fn @cel(alb: vec3f, nn: vec3f, p: PixelIn, m: MaterialRow, wrap: f32, dab: f32, rim: f32) -> vec3f {
  let ndl = dot(nn, ${v3(DAY.towards)}) + dab;
  let e = min(.018 + p.dist * .0004, .1);
  let sh = smoothstep(.3, .7, p.sun);
  let deep = max(${n(SEA)} - p.pos.y, 0.0);
  // the net of light is read only where it lies: on what faces up in the sun, down to fifty metres
  var net = smoothstep(0.0, 1.5, deep) * (1.0 - smoothstep(18.0, 50.0, deep)) * max(nn.y, 0.0) * sh;
  if (net > 0.0) {
    let sn = @net(m, p, (p.pos.xz + p.pos.y * vec2f(.13, .09)) / 8.5, .1176, p.time * .7);
    let a = smoothstep(.14, .42, sn.x);
    let b = smoothstep(.16, .46, sn.y);
    net *= a * .65 + b * .5 + a * b * .7 + smoothstep(.5, .9, sn.x) * .5 + (sn.x + sn.y) * .3;
  }
  let absorb = exp(-deep * vec3f(.045, .014, .008));
  return @sum(alb, nn, p, smoothstep(wrap - e, wrap + e, ndl) * sh * (.8 + .2 * smoothstep(.05, .85, ndl)) + net * .85, ${v3(DAY.sun)} * absorb,
    (${v3(DAY.ambSky)} * (.84 + .16 * nn.y) + ${v3(DAY.ambGround)} * (.5 - .5 * nn.y)) * absorb * vec3f(.8, 1.0, 1.15), ${v3(DAY.floor)}) + @rim(alb, nn, p, ndl, sh) * ${v3(DAY.rim)} * rim;
}`,
  /** The Dry Deep: light through the sea overhead, teal and violet from the sides, pools round the lamps. */
  cel_deep: `
fn @lamp(m: MaterialRow, p: PixelIn, ny: f32) -> vec4f {
  let lm = ws_tex(m, $lamps, vec2f(clamp((p.pos.x + 280.0) / 560.0, .001, .999) * .5 + .5, clamp((p.pos.z + 280.0) / 560.0, .001, .999)), vec2f(0.0), vec2f(0.0));
  let e0 = lm.rgb * 2.0;
  let e = e0 / max(1.0 - .25 * e0, vec3f(.05));
  let dy = p.pos.y + 280.0 - lm.a * 256.0;
  let over = max(dy - 2.5, 0.0);
  let near = 1.0 / ((dy * dy * .012 + 1.0) * (1.0 + over * over * .2 * smoothstep(0.0, .7, ny)));
  let pk = max(e.r, max(e.g, e.b));
  return vec4f(e * ((.75 + .85 * smoothstep(.3, .36, pk)) * near * mix(.4, 1.0, smoothstep(-.7, .7, ny)) * 1.7), pk * near);
}
fn @cel(alb: vec3f, nn: vec3f, p: PixelIn, m: MaterialRow, wrap: f32, dab: f32, rim: f32) -> vec3f {
  let ndl = dot(nn, ${v3(DEEP.towards)}) + dab;
  let e = min(.018 + p.dist * .0004, .1);
  let sh = mix(1.0, smoothstep(.3, .7, p.sun), .65);
  let side = .5 + .5 * dot(nn.xz / max(length(nn.xz), .001), vec2f(.8, .6));
  let amb = ${v3(DEEP.ambSky)} * (.84 + .16 * nn.y) + ${v3(DEEP.ambGround)} * (.5 - .5 * nn.y) + mix(vec3f(.3, .16, .5), vec3f(.1, .4, .48), smoothstep(.25, .75, side)) * ((1.0 - abs(nn.y)) * .85);
  let l = @lamp(m, p, nn.y);
  var c = @sum(alb, nn, p, smoothstep(wrap - e, wrap + e, ndl) * sh * (.8 + .2 * smoothstep(.05, .85, ndl)), ${v3(DEEP.sun)}, amb, ${v3(DAY.floor)});
  let blue = clamp((alb.b - max(alb.r, alb.g)) * 5.0, 0.0, 1.0);
  c = c * mix(.62, 1.0, smoothstep(.06, .34, l.a)) + mix(alb, vec3f(dot(alb, vec3f(.35, .45, .2)) * 1.15), .6 * blue) * l.rgb;
  return c + @rim(alb, nn, p, ndl, sh) * ${v3(DEEP.rim)} * rim;
}`,
  sum: `
fn @sum(alb: vec3f, nn: vec3f, p: PixelIn, lit: f32, sun: vec3f, amb: vec3f, low: vec3f) -> vec3f {
  let dim = 1.0 - clamp(lit, 0.0, 1.0);
  let c = mix(alb, pow(max(alb, vec3f(0.0)), vec3f(1.32)) * 1.16, dim) * mix(vec3f(.94, .97, 1.05), vec3f(1.04, 1.015, .95), nn.y * .5 + .5) * (amb + sun * lit);
  return c + low * (dim * exp(-14.0 * dot(c, vec3f(.3, .5, .2))));
}
fn @rim(alb: vec3f, nn: vec3f, p: PixelIn, ndl: f32, sh: f32) -> vec3f {
  let f = 1.0 - max(dot(nn, p.view), 0.0);
  return (.35 + .65 * alb) * (f * f * f * .2 * (.25 + .75 * smoothstep(-.3, .3, ndl)) * (.3 + .7 * sh));
}`,
  /** A colour past 1 is light of its own, bounded so a lamp stays a lamp. */
  glow: `
fn @glow(c: vec3f, p: PixelIn) -> vec3f {
  let g = max(c - 1.0, vec3f(0.0)) * (2.0 + .5 * sin(p.time * 1.7 + p.pos.x * .37 + p.pos.z * .23));
  return g * min(1.0, 3.0 / max(max(g.r, max(g.g, g.b)), .001));
}`,
  end: `
fn @end(c: vec3f, alpha: f32, nn: vec3f) -> Surface { return Surface(max(c, vec3f(-60.0)), alpha, nn, .9, vec3f(0.0), 0.0, 1.0); }`,
  hash: `
fn @hash(q: vec2f) -> f32 { return fract(sin(dot(q, vec2f(127.1, 311.7))) * 43758.5453); }
fn @hash3(q: vec3f) -> f32 { return fract(sin(dot(q, vec3f(12.9898, 78.233, 37.719))) * 43758.5453); }`,
  /** The room's small noise picture, read flat on the ground. */
  noise: `
fn @N(m: MaterialRow, p: PixelIn, s: f32, o: vec2f) -> vec3f { return ws_tex(m, $noise, p.pos.xz * s + o, p.ddx_pos.xz * s, p.ddy_pos.xz * s).rgb; }`,
  /** A painted tile laid by the place in the world on the faces it looks along, relative to its mean (1 = no change). */
  tile: `
fn @tile(m: MaterialRow, p: PixelIn, nn: vec3f, slot: u32, s: f32, side: bool, top: bool) -> vec3f {
  let a2 = nn * nn;
  let a4 = a2 * a2;
  let w = a4 / (a4.x + a4.y + a4.z);
  let q = p.pos * s;
  let gx = p.ddx_pos * s;
  let gy = p.ddy_pos * s;
  var c = vec3f(0.0);
  var sum = 0.0;
  if (w.y > .05) { c += w.y * ws_tex(m, slot, select(q.xz, q.zx, top), select(gx.xz, gx.zx, top), select(gy.xz, gy.zx, top)).rgb; sum += w.y; }
  if (w.x > .05) { c += w.x * ws_tex(m, slot, select(vec2f(q.z, -q.y), vec2f(-q.y, q.z), side), select(vec2f(gx.z, -gx.y), vec2f(-gx.y, gx.z), side), select(vec2f(gy.z, -gy.y), vec2f(-gy.y, gy.z), side)).rgb; sum += w.x; }
  if (w.z > .05) { c += w.z * ws_tex(m, slot, select(vec2f(q.x, -q.y), vec2f(-q.y, q.x), side), select(vec2f(gx.x, -gx.y), vec2f(-gx.y, gx.x), side), select(vec2f(gy.x, -gy.y), vec2f(-gy.y, gy.x), side)).rgb; sum += w.z; }
  return c * (2.0 / max(sum, .001));
}
fn @stone(c: vec3f) -> vec3f { return mix(vec3f(dot(c, vec3f(.3, .55, .15))), c, .3); }`,
} as const;
export type Piece = 'hash' | 'noise' | 'tile' | 'net' | 'glow';

/** A shader for one of the three places: `@cel` lights a colour there, `@veil` lays that place's air or water over it, `@end` hands it over. */
export function shader(options: WgslOptions & { place: Place; uses?: Piece[] }) {
  const { uses = [], place, code, textures = [], ...rest } = options;
  const pieces: (keyof typeof PIECES)[] = [...new Set<keyof typeof PIECES>([...uses, 'undo', ...(place === 'deep' ? [] : ['haze' as const]), `veil_${place}`, 'end', ...(place === 'sea' ? ['net' as const] : []), 'sum', `cel_${place}`])];
  const all = new Set(textures); if (pieces.includes('noise')) all.add('noise'); if (pieces.includes('net')) all.add('caustic'); if (place === 'deep') all.add('lamps');
  return raw({ ...rest, textures: [...all], code: [...pieces.map((u) => PIECES[u]), code].join('\n') });
}
/** A shader with none of the shared light. */
export function raw(options: WgslOptions) { return wgsl({ ...options, code: tidy(options.code.replaceAll(/@(?=[a-zA-Z])/g, `${options.name}_`)) }); }
export const piece = (k: keyof typeof PIECES): string => PIECES[k];
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)])\.(\d)/g, '0.$1').trim();
