// The room's one painted light and its air, as WGSL every shader here shares (the room: render/look.ts, "cel").
// The land is awake, the sky is clear and the hour is fixed, so most of the room's terms are plain numbers here.
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** The noise is drawn twice as large as the room's (src/maps.ts), which puts it a quarter of the room's 128 texels aside. Every look at it takes this off. */
export const NOISE_ASIDE = 0.25 / 128;
/** The room at half past seven in the morning, the hour at which it begins, with the air of the Hollow. Its light has no 1/pi in it. src/hour.ts reads it from the room's sky, and the build stops if the two part. */
export const DAY = {
  sun: [2.5584, 2.2964, 1.7316], towards: [.7902, .5191, .3257], sky: [.2479, .4298, .737], ground: [.0787, .1219, .0364],
  fog: [.5331, .7273, .8843], fogSun: [1, .9077, .6956], haze: .0015,
  zenith: [.0264, .2001, .6955], horizon: [.5399, .7546, .9282], horizonSun: [.8666, .8778, .7936], disk: [1, .8976, .6768],
  cloudLit: [1, 1, 1], cloudShade: [.42, .543, .7273], cover: .42,
} as const;
/** The room's heights run from 0 to 500 with its gates at 250. The zone's gates are at 0. */
export const UP = 250;

export type V = readonly number[];
const mul = (a: V, b: V): number[] => a.map((v, i) => v * b[i]), add = (a: V, b: V): number[] => a.map((v, i) => v + b[i]), by = (a: V, k: number): number[] => a.map((v) => v * k);
const luma = (c: V): number => c[0] * .299 + c[1] * .587 + c[2] * .114, mix = (a: V, b: V, t: number): number[] => a.map((v, i) => v + (b[i] - v) * t);
/** The air's own colour, away from the sun and towards it. */
export const AIR = mix(mul(DAY.fog, [.31, .49, .68]), by(DAY.sky, .77), .24), WARM = by(mul(add(DAY.fogSun, by(DAY.fog, -1)), [.31, .49, .68]), .76);
export const HAZE = DAY.haze * .83, MOST = .92;
/** How far a low sun reaches in under the outer boughs (the room: render/look.ts `pastureLight`, with the tenth that its lamps take by day). */
export const GRAZING = (() => { const t = Math.min(1, Math.max(0, (DAY.towards[1] - .43) / .39)); return (1 - .8 * t * t * (3 - 2 * t)) * .9; })();

const n = (v: number): string => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const num = n, v3 = (v: V): string => `vec3f(${v.map(n).join(', ')})`;
const srgb = (c: number): number => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
export const rgb = (h: number): [number, number, number] => [srgb(h >> 16 & 255), srgb(h >> 8 & 255), srgb(h & 255)];
export const hex = (h: number): string => v3(rgb(h));

// The fill light is a line in how far a face looks up, so two numbers say it: at 0 and what is added at 1.
const fill = (up: number): number[] => { const f = mix(DAY.ground, DAY.sky, .35 + up * .65); return mix(by([.8, .95, 1.12], luma(f)), f, .43); };
const F0 = fill(0), F1 = add(fill(1), by(F0, -1));
const PIECES = {
  /** One look at the room's painter's noise. `f`: metres a pixel covers, times the scale of `uv`. */
  nz: `
fn @nz(m: MaterialRow, uv: vec2f, f: f32) -> vec4f { return ws_tex(m, $noise, uv - ${NOISE_ASIDE}, vec2f(f, 0.0), vec2f(0.0, f)); }
fn @foot(p: PixelIn) -> f32 { return max(length(p.ddx_pos), length(p.ddy_pos)); }`,
  /** Which way the ground faces at a place, 0 to 1 across the zone. A plant of a field stands upright, but the room lights it as the ground it stands on. */
  ground: `
fn @ground(m: MaterialRow, uv: vec2f) -> vec3f {
  let g = ws_tex(m, $lean, uv, vec2f(.002, 0.0), vec2f(0.0, .002)).rg * 2.0 - 1.0;
  return vec3f(g.x, sqrt(max(1.0 - dot(g, g), 0.0)), g.y);
}`,
  luma: `
fn @luma(c: vec3f) -> f32 { return dot(c, vec3f(.299, .587, .114)); }`,
  /** The sun on what stands. The room's shadow picture ends 60 to 75 m from the player (`uShadow`), and what stands beyond has the whole sun: only grass and turf keep the trees' shade there. */
  lit: `
fn @lit(p: PixelIn) -> f32 { return mix(p.sun, 1.0, smoothstep(60.0, 75.0, p.dist)); }`,
  /** Two painted tones: a cool shade that keeps its colour, and the sun. */
  paint: `
fn @paint(c: vec3f, n: vec3f, shadow: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let l = dot(c, vec3f(.299, .587, .114));
  let a = mix(c, mix(vec3f(l), c, .78) * vec3f(.89, .79, .83), smoothstep(.025, .16, c.g - max(c.r, c.b)));
  let up = n.y * .5 + .5;
  let ndl = dot(n, z.sun_dir.xyz);
  let fill = ${v3(F0)} + ${v3(F1)} * up;
  let shade = fill * .77 + ${v3(mul(DAY.sun, [.035, .042, .063]))} + ${v3(mul(DAY.sun, [.12, .12, .095]))} * (up * up);
  let lit = fill * .74 + ${v3(mul(DAY.sun, [.78, .76, .69]))} * mix(.69, 1.0, smoothstep(.35, .79, ndl));
  return a * mix(shade, lit, smoothstep(-.045, .21, ndl) * smoothstep(.18, .78, shadow));
}`,
  /** A light edge on what turns away from you. */
  rim: `
fn @rim(n: vec3f, shadow: f32, amount: f32, p: PixelIn, z: ZoneRow) -> vec3f {
  let e = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  return (${v3(DAY.sun)} * (smoothstep(-.2, .5, dot(n, z.sun_dir.xyz)) * shadow) + ${v3(by(DAY.sky, .35))}) * (e * e * e * amount * .5);
}`,
  /** Under the trees the turf goes fern green and cool. */
  under: `
fn @under(c: vec3f, cover: f32) -> vec3f { return mix(c, c * vec3f(.23, .51, .78) + vec3f(.036, .055, .092) * dot(c, vec3f(.25, .62, .13)), cover * .9); }`,
  /** The engine's haze has one colour. The room's is warm towards the sun: this adds the difference, undone by the engine's fade. */
  end: `
fn @end(c: vec3f, alpha: f32, n: vec3f, p: PixelIn, z: ZoneRow) -> Surface {
  let s = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let s2 = s * s;
  return Surface(max(c + ${v3(WARM)} * (s2 * s2 * s2 * (min(exp(p.dist * ${n(HAZE)}), ${n(1 / (1 - MOST))}) - 1.0)), vec3f(0.0)), alpha, n, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** Under the hills. The point's colour already holds the light (src/caves.ts), its alpha how much of that is cave light; here come the broken pools on the rock and the dark air. That stops growing at 60 m, because paint is baked as seen from 400 m, where it would hide everything. */
  dark: `
fn @dark(c: vec3f, n: vec3f, m: MaterialRow, p: PixelIn) -> Surface {
  let b = @nz(m, (p.pos.xz + (p.pos.y + ${n(UP)}) * vec2f(.47, .21)) * vec2f(.078, .096), .004).g;
  let tone = mix(vec3f(1.0), mix(vec3f(.55, .7, .85), vec3f(1.06), smoothstep(.38, .58, b)), p.col.a);
  return Surface(mix(c * tone, vec3f(.016, .034, .052), (1.0 - exp(-min(p.dist, 60.0) * .01)) * p.col.a), 1.0, n, .9, vec3f(0.0), 0.0, 1.0);
}`,
  /** Dabs of a lighter and a darker green that run down leaf, turf and thatch. */
  dabs: `
fn @dabs(m: MaterialRow, w: vec3f, dist: f32, f: f32) -> f32 {
  let du = dot(w.xz, vec2f(.8, .6));
  let dv = w.y + dot(w.xz, vec2f(-.6, .8)) * .6;
  let fine = 1.0 - smoothstep(30.0, 80.0, dist);
  let q = vec2f(du, dv * .3);
  let a = @nz(m, vec2f(.8 * q.x + .6 * q.y, -.6 * q.x + .8 * q.y) * .23, f * .23).r * .6 + @nz(m, vec2f(.47 * q.x - .88 * q.y, .88 * q.x + .47 * q.y) * .31 + .3, f * .31).g * .4;
  let b = @nz(m, vec2f(.92 * q.x - .39 * q.y, .39 * q.x + .92 * q.y) * .07 + .5, f * .07).b;
  let straw = smoothstep(.52, .6, @nz(m, vec2f(du * .9, dv * .045), f * .9).g) * (1.0 - smoothstep(18.0, 50.0, dist));
  return (1.0 + (.24 * smoothstep(.56, .6, a) - .32 * (1.0 - smoothstep(.4, .44, a))) * fine) * (1.0 - .2 * straw) * (.9 + .2 * smoothstep(.35, .65, b));
}`,
  mottle: `
fn @mottle(m: MaterialRow, w: vec3f, f: f32, k: f32) -> f32 { return 1.0 + (@nz(m, w.xz * .09 + w.y * .05, f * .09).r + @nz(m, w.xy * .31 + w.z * .17, f * .31).g * .5 - .75) * k; }`,
  /** The room's wind: every leaf at once, by where it stands and how loose it is. */
  sway: `
fn @sway(v: VertexIn, k: f32) -> vec3f {
  let ph = v.time * 1.5 + v.pos.x * .09 + v.pos.z * .12;
  let g = (sin(ph) * .6 + sin(ph * 2.3 + 1.7) * .28 + sin(ph * 5.3 + v.pos.y) * .1) * k;
  return vec3f(.6 * g, -.12 * abs(g), .45 * g);
}`,
} as const;
export type Piece = keyof typeof PIECES;

/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. */
export function shader(options: WgslOptions & { uses?: Piece[] }) {
  const { uses = [], code, textures = [], ...rest } = options;
  const full = [...uses.map((u) => PIECES[u]), code].join('\n').replaceAll(/@(?=[a-z])/g, `${options.name}_`);
  return wgsl({ ...rest, textures: uses.includes('nz') && !textures.includes('noise') ? [...textures, 'noise'] : textures, code: tidy(full) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.])\.(\d)/g, '0.$1').trim();
/** Metres: below the weir the mill stream is nowhere deeper. */
export const BROOK = 1.6;
