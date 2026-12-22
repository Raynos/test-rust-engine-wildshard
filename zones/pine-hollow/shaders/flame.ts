// Fire in braziers, hearths and furnaces. The room lets sparks fly for it; here three crossed sheets carry tongues that climb and tear.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

const flame: Shader = wgsl({
  name: 'pine_flame',
  code: /* wgsl */ `
fn pine_flame_h(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn pine_flame_n(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(pine_flame_h(i), pine_flame_h(i + e.yx), f.x), mix(pine_flame_h(i + e.xy), pine_flame_h(i + e.yy), f.x), f.y);
}
fn surface_pine_flame(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let own = dot(p.origin, vec3f(1.7, 0.9, 2.3)); let h = 1.0 - p.uv.y; let t = p.time;
  let sway = (pine_flame_n(vec2f(own, h * 1.8 - t * 1.3)) - 0.5) * 0.9 * h; let u = (p.uv.x - 0.5) * 2.0 + sway;
  let tear = pine_flame_n(vec2f(u * 2.6 + own, h * 2.6 - t * 2.4)) * 0.62 + pine_flame_n(vec2f(u * 6.0 - own, h * 5.0 - t * 4.1)) * 0.38;
  // Broad at the foot, drawn up to a few points; more of it is torn away the higher it gets.
  let body = 1.0 - smoothstep(0.35, 0.95, abs(u) / (1.05 - 0.75 * h)); let heat = clamp(body * (1.35 - 1.1 * h) - (1.0 - tear) * (0.25 + 1.05 * h), 0.0, 1.0) * smoothstep(0.0, 0.08, h);
  var s: Surface;
  s.color = mix(vec3f(0.9, 0.12, 0.01), vec3f(2.6, 1.25, 0.32), smoothstep(0.1, 0.75, heat)); s.alpha = smoothstep(0.02, 0.4, heat) * 0.8 * (0.9 + 0.1 * sin(t * 9.0 + own));
  s.nrm = p.nrm; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const flameMaterial = (): SurfaceMaterial => surface(flame, {}, { name: 'flames', alpha: 'add', side: 'double' });
