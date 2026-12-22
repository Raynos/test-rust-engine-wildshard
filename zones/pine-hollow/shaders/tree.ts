// Trees: bark and boughs, from the room's src/world/forest.ts, and the wind both share.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

/** The whole tree leans with slow gusts, the more the higher; twigs flutter on top. `extra.x` says how loose a point is. */
const sway = (name: string, leaf: boolean): string => /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let phase = v.origin.x * 0.13 + v.origin.z * 0.17; let up = v.pos.y - v.origin.y;
  let gust = sin(v.time * 0.55 + phase) * 0.6 + sin(v.time * 1.3 + phase * 2.3) * 0.3;
  let high = clamp(up / $tall, 0.0, 1.0); var lean = high * high * gust * 0.35 * $tall * 0.012 + gust * v.extra.x * ${leaf ? '0.042' : '0.035'};
  var lift = 0.0;
  ${leaf ? `let flutter = sin(v.time * 2.6 + up * 0.8 + v.pos.x * 1.1 + phase * 3.0) + 0.5 * sin(v.time * 4.3 + v.pos.z * 1.7 + phase);
  lift = flutter * v.extra.x * 0.0245; lean += flutter * v.extra.x * 0.0175;` : ''}
  return vec3f(lean, lift, 0.0);
}`;

const bough: Shader = wgsl({
  name: 'pine_bough', params: { tall: 30, size: 2048, through: 0.6 }, textures: ['map'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_bough', true)}
fn surface_pine_bough(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv);
  // A thin spray is lit by the sky through it, and glows yellow-green when the sun stands behind it.
  var n = normalize(p.nrm + vec3f(0.0, max(0.5 - p.nrm.y, 0.0), 0.0)); let sun = z.sun_dir.xyz; let d = dot(n, sun);
  var col = t.rgb * p.col.rgb * min(0.62 + 11.0 * dot(t.rgb, vec3f(0.3, 0.59, 0.11)), 1.5);
  if (d < 0.0) { n = normalize(n - 2.0 * d * sun); col *= vec3f(0.78, 0.749, 0.328); }
  // Smaller copies of the picture blur needles into gaps: give the cover back, or far crowns go bald.
  let step = max(dot(p.ddx_uv, p.ddx_uv), dot(p.ddy_uv, p.ddy_uv)) * $size * $size;
  var s: Surface;
  s.color = col; s.alpha = t.a * (1.0 + 0.16 * clamp(0.5 * log2(max(step, 1.0)), 0.0, 6.0)); s.nrm = n; s.rough = 0.82; s.metal = 0.0; s.lit = 0.0;
  // The room casts no crown shadows past 110 m, so its far crowns stay bright: here light comes through them instead.
  s.glow = col * z.sun_col.rgb * max(dot(n, sun), 0.0) * (1.0 - p.sun) * smoothstep(70.0, 170.0, p.dist) * $through * 0.3183;
  return s;
}`,
});
export const boughMaterial = (map: Texture, tall: number): SurfaceMaterial => surface(bough, { map, tall, through: tall > 100 ? 1.4 : 0.6, size: (map.image as { width: number }).width }, { name: `bough ${tall}`, alpha: 'mask', cutoff: 0.42, side: 'double' });

/** Tilts a normal by a picture's red and green, in the directions the picture lies on the surface. */
export const BUMP = (name: string): string => /* wgsl */ `
fn ${name}_bump(p: PixelIn, xy: vec2f) -> vec3f {
  let a = cross(p.ddy_pos, p.nrm); let b = cross(p.nrm, p.ddx_pos);
  let t = -(a * p.ddx_uv.x + b * p.ddy_uv.x); let u = -(a * p.ddx_uv.y + b * p.ddy_uv.y); let big = max(dot(t, t), dot(u, u));
  if (big < 1e-20) { return p.nrm; }
  return normalize((t * xy.x + u * xy.y) / sqrt(big) + p.nrm * sqrt(clamp(1.0 - dot(xy, xy), 0.05, 1.0)));
}`;

const bark: Shader = wgsl({
  name: 'pine_bark', params: { tall: 30, bump: 1.8 }, textures: ['map', 'nra'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_bark', false)}${BUMP('pine_bark')}
fn surface_pine_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv);
  var s: Surface;
  // In shade bark is lit evenly, so its cracks have to be in its colour.
  s.color = a * mix(0.42, 1.2, smoothstep(0.66, 0.93, k.a)) * (0.7 + 2.2 * min(dot(a, vec3f(0.3, 0.59, 0.11)), 0.25)) * mix(1.0, k.a, 0.5);
  s.nrm = pine_bark_bump(p, (k.xy * 2.0 - 1.0) * $bump); s.alpha = 1.0; s.rough = k.b; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const barkMaterial = (name: string, map: Texture, nra: Texture, tall: number): SurfaceMaterial => surface(bark, { map, nra, tall }, { name });

const birch: Shader = wgsl({
  name: 'pine_birch', params: { tall: 15 }, textures: ['map'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_birch', false)}
fn surface_pine_birch(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface;
  s.color = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 0.75; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const birchMaterial = (map: Texture): SurfaceMaterial => surface(birch, { map }, { name: 'bark birch' });
