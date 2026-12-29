// What the room's builders make things from: photographed wood, stone and metal, tinted, with lamp light baked on the points.
import type { Color, Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { BUMP } from './tree.ts';
import { SKYLIGHT } from './light.ts';

const kit: Shader = wgsl({
  name: 'pine_kit', params: { tint: '#ffffff', rough: 1, metal: 0, keep: 1 }, textures: ['map', 'nra'], extra: ['aLampLit'],
  code: /* wgsl */ `${BUMP('pine_kit')}
fn surface_pine_kit(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var a = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * $tint * p.col.rgb; let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv);
  // Dressed stone has most of its photograph's tan taken out.
  a = mix(dot(a, vec3f(0.3333)) * vec3f(1.0, 0.985, 0.94), a, $keep);
  let l = dot(p.extra.xyz, vec3f(0.3333)); let lamps = mix(l * vec3f(1.12, 0.9, 0.66), p.extra.xyz, 0.3) / (1.0 + l * 0.5);
  var s: Surface;
  s.color = a * mix(1.0, k.a, 0.5); s.nrm = pine_kit_bump(p, k.xy * 2.0 - 1.0); s.alpha = 1.0; s.rough = k.b * $rough; s.metal = $metal; s.lit = 0.0; s.glow = a * lamps * 0.6;
  ${SKYLIGHT}
  return s;
}`,
});
/** Whatever has no picture: its colour stands on the points, with what shines on it or from it, how rough it is and (in uv) how much of a metal. */
const bare: Shader = wgsl({
  name: 'pine_bare', params: {}, textures: [], extra: ['aGlow'],
  code: /* wgsl */ `
fn surface_pine_bare(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface;
  s.color = p.col.rgb; s.nrm = p.nrm; s.alpha = 1.0; s.rough = p.extra.w; s.metal = p.uv.x; s.lit = 0.0; s.glow = p.extra.xyz;
  ${SKYLIGHT}
  return s;
}`,
});
export const plainMaterial = (double: boolean): SurfaceMaterial => surface(bare, {}, { name: double ? 'plain colours, both sides' : 'plain colours', side: double ? 'double' : 'front' });
/** `boards`: a floor of planks. Low graphics paint a wide deck at its few points, and it was one brown sheet, so it keeps its picture there. */
export const kitMaterial = (name: string, o: { map: Texture; nra: Texture; tint: Color; rough: number; metal: number; keep: number }, boards = false): SurfaceMaterial => surface(kit, o, { name, ...(boards ? { painted: false } : {}) });
