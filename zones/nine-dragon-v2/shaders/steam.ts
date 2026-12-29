// Steam over the pots (the room: src/look/parts/steam.ts): soft cards that rise, widen and thin out, torn by the shared noise. It takes its colour from the lamps beside it when it is built.
import { f, shader } from './common.ts';
import { BURNS, MOVES, TONGUE } from './flame.ts';

/** cards over one pot */
export const PUFFS = 7;
/** m that a pot's steam rises, and how wide its foot is, by how much of it there is */
export const RISES = [1.4, .7] as const, FOOT = [.26, .1] as const;
// aPuff: the card's number and half of how much steam there is, and the light over the pot; the colour is the light at its foot
export const steam = shader({
  name: 'steam', textures: ['noise'], params: { most: 1 }, extra: ['aPuff'], maxOffset: 2,
  code: /* wgsl */ `
fn @own(x: f32, seed: f32) -> f32 { return fract(seed * 7.31 + x * 3.17); }
fn @age(x: f32, own: f32, time: f32) -> f32 { return fract(x / ${f(PUFFS)} + time * .16 * (own * .4 + .8)); }
fn move_steam(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {${MOVES}
  let card = floor(v.extra.x);
  let much = (v.extra.x - card) * 2.0;
  let own = @own(card, v.seed);
  let age = @age(card, own, v.time);
  let high = ${f(RISES[0])} + ${f(RISES[1])} * much;
  let foot = ${f(FOOT[0])} + ${f(FOOT[1])} * much;
  // (each card lies folded in the middle of its way, 1 cm wide)
  let off = v.uv - .5;
  let lean = vec3f(sin(age * 5.0 + own * 40.0), 0.0, sin(age * 4.0 + own * 71.0)) * (age * foot * .35);
  let at = vec3f(age * .25 - .125, (age - .5) * high, 0.0) + lean;
  let to = v.eye - v.pos - at;
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0));
  let size = foot * mix(.8, 2.4, age);
  return at + side * (off.x * size) + vec3f(0.0, off.y * size * 1.25, 0.0) - vec3f(off * .01, 0.0);
}
${TONGUE}
fn surface_steam(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${BURNS}
  let card = floor(p.extra.x);
  let own = @own(card, p.seed);
  let age = @age(card, own, p.time);
  let torn = ws_tex(m, $noise, p.uv * .34 + vec2f(own * 7.0, own - age * .35), p.ddx_uv * .34, p.ddy_uv * .34).g;
  let fine = ws_tex(m, $noise, p.uv * .9 + vec2f(own, -age * .6), p.ddx_uv * .9, p.ddy_uv * .9).r;
  let round = 1.0 - smoothstep(.08, .5, length(p.uv - .5));
  let body = smoothstep(.36, .74, torn * .65 + fine * .35 + round * .16);
  // (what is close to the eye fades, or a card fills the picture)
  let much = round * body * smoothstep(0.0, .14, age) * (1.0 - smoothstep(.35, 1.0, age)) * (2.8 * (p.extra.x - card)) * smoothstep(.4, 1.6, p.dist);
  let low = p.col.rgb * p.col.rgb;
  let high = p.extra.yzw;
  let light = mix(low, high * high * 2.2, smoothstep(.05, .45, age)) * ($most * .055) + vec3f(.1, .125, .165);
  return Surface(light, saturate(much), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
