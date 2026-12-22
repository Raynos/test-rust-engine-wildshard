// A groomed coat, from the room's src/world/rigs.ts: hair fine enough to see up close, in patches a hand wide.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';

const coat: Shader = wgsl({
  name: 'pine_coat', extra: ['aRest'],
  code: /* wgsl */ `
fn pine_coat_h(a: vec3f) -> f32 { let p = fract(a * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
fn pine_coat_n(x: vec3f) -> f32 {
  let i = floor(x); var f = fract(x); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(pine_coat_h(i), pine_coat_h(i + e.yxx), f.x), mix(pine_coat_h(i + e.xyx), pine_coat_h(i + e.yyx), f.x), f.y),
             mix(mix(pine_coat_h(i + e.xxy), pine_coat_h(i + e.yxy), f.x), mix(pine_coat_h(i + e.xyy), pine_coat_h(i + e.yyy), f.x), f.y), f.z);
}
fn surface_pine_coat(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let r = p.extra.xyz;
  let k = (0.9 + 0.2 * pine_coat_n(r * vec3f(300.0, 300.0, 60.0))) * (0.9 + 0.2 * pine_coat_n(r * 4.0 + 5.0)) * (0.74 + 0.5 * pine_coat_n(r * 7.0 + 3.0)) * (0.9 + 0.2 * pine_coat_n(r * vec3f(40.0, 14.0, 40.0)));
  var s: Surface;
  s.color = p.col.rgb * 1.104 * k; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 0.6; s.metal = 0.0; s.lit = 0.0;
  s.glow = pow(1.0 - abs(dot(p.nrm, p.view)), 3.0) * vec3f(0.3, 0.34, 0.36) * 0.085;
  ${SKYLIGHT}
  return s;
}`,
});
export const coatMaterial = (): SurfaceMaterial => surface(coat, {}, { name: 'coat', side: 'double' });
