// The room's own low sun on the whole city: which places it reaches, as V2 worked it out (tools/suns.ts). For materials with `ownLight: true`, whose faces the cook neither
// shades nor cuts at the edges of shadows: there `p.sun` is 1, but where the page's own picture of the sun is nearer, so both count.
//   textures: ['suns', ..], `${SUN_AT}` before the shader's own functions, and in its material `...suns()`
import { image } from '@engine2/sdk';
import type { Texture } from 'three';
import { f, HOUR, MIDDLE, v3 } from './common.ts';

/** `n` cells of 4 m each way, in slices along x and z that lie `across` in a row of the picture, one for each cell of height */
export const SUNS = { cell: 4, n: 128, across: 16, low: [-256, 0, -256] } as const;
/** `@sun(m, p, n, dist)`: how much of the sun a wall at p that looks along n has, 0 to 1. It is asked 2.4 m before the wall, or that reads its own inside; past 160 m walls have less, as in the room. */
export const SUN_AT = /* wgsl */ `
fn @slice(m: MaterialRow, on: vec2f, k: f32) -> f32 {
  let row = floor((k + .5) / ${f(SUNS.across)});
  return ws_tex(m, $suns, (on / ${f(SUNS.n)} + vec2f(k - row * ${f(SUNS.across)}, row)) / vec2f(${f(SUNS.across)}, ${f(SUNS.n / SUNS.across)}), vec2f(0.0), vec2f(0.0)).r;
}
fn @sun(m: MaterialRow, p: vec3f, n: vec3f, dist: f32) -> f32 {
  let g = clamp((p + n * 2.4) / ${f(SUNS.cell)} + ${v3([SUNS.n / 2, MIDDLE / SUNS.cell, SUNS.n / 2])}, vec3f(.5), vec3f(${f(SUNS.n - .6)}));
  let k = floor(g.y - .5);
  return smoothstep(.08, .7, mix(@slice(m, g.xz, k), @slice(m, g.xz, k + 1.0), g.y - .5 - k)) * mix(1.0, ${f(HOUR.dusk)}, smoothstep(55.0, 160.0, dist));
}
// The same with the page's own picture of shadows, for what is near. That picture is drawn by the DISTRICTS' sun, 4 degrees lower than the plain city's: over 30 m a house
// throws its shadow some metres too high by it, and the flags and signs at the end of a street stood dark where the room has them in the evening sun. So from 24 m on it gives way to the cells
fn @shade(m: MaterialRow, p: PixelIn, n: vec3f) -> f32 { return mix(p.sun, 1.0, smoothstep(24.0, 48.0, p.dist)) * @sun(m, p.pos, n, p.dist); }`;
export function suns(): { suns: Texture } { const t = image('assets/suns.png', { srgb: false, wrap: 'clamp' }); t.flipY = false; return { suns: t }; }
