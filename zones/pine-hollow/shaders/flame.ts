// Fire in braziers, hearths and furnaces, as the room has it: soft puffs that leave the coals, shrink as they climb and lose their yellow,
// a few sparks that fly higher, and a breath of smoke. The room spawns them one by one; here three crossed sheets each work out their own from the clock.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

const flame: Shader = wgsl({
  name: 'pine_flame',
  code: /* wgsl */ `
fn pine_flame_h(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn surface_pine_flame(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // Where on the sheet, in sizes of this fire, from the coals up. Each sheet of each fire has its own puffs.
  let at = vec2f((p.uv.x - 0.5) * 1.24, (1.0 - p.uv.y) * 1.62 - 0.12); let own = fract(dot(p.origin, vec3f(0.173, 0.091, 0.237)) + p.extra.x * 0.37) * 50.0; let t = p.time;
  var glow = vec3f(0.0);
  for (var i = 0; i < 5; i++) {
    let k = f32(i) * 7.3 + own; let life = t * (1.25 + 0.5 * pine_flame_h(vec2f(k, 1.0))) + pine_flame_h(vec2f(k, 2.0)); let age = fract(life); let n = vec2f(k, floor(life));
    let side = pine_flame_h(n + 3.1) - 0.5; let hot = pine_flame_h(n + 5.7); let rise = 0.55 + 0.65 * pine_flame_h(n + 9.2);
    let mid = vec2f(side * (0.42 + 0.3 * age) + 0.05 * sin(t * 7.0 + k + age * 5.0), 0.02 + age * rise); let wide = mix(0.19, 0.035, age);
    let d = length((at - mid) * vec2f(1.0, 0.82)) / wide;
    glow += vec3f(1.5 + hot * 0.7, 0.36 + hot * 0.36, 0.03 + hot * 0.07) * (1.0 - smoothstep(0.35, 1.0, d)) * (1.0 - age * age) * smoothstep(0.0, 0.12, age);
  }
  for (var i = 0; i < 2; i++) {
    let k = f32(i) * 3.7 + own + 20.0; let life = t * 0.55 + pine_flame_h(vec2f(k, 4.0)); let age = fract(life); let n = vec2f(k, floor(life));
    let mid = vec2f((pine_flame_h(n) - 0.5) * (0.3 + 0.8 * age) + 0.04 * sin(t * 5.0 + k), 0.2 + age * 1.25);
    glow += vec3f(3.2, 1.3, 0.25) * (1.0 - smoothstep(0.004, 0.016, length(at - mid))) * (1.0 - age);
  }
  // Smoke only lifts the dark a little, as light on it does.
  let drift = at - vec2f(0.08 * sin(t * 0.4 + own), 1.08 + 0.06 * sin(t * 0.7 + own)); glow += vec3f(0.03, 0.033, 0.037) * (1.0 - smoothstep(0.0, 1.0, length(drift * vec2f(2.3, 2.5))));
  var s: Surface;
  // Haze takes light away from a fire. The engine's would lay its own colour on the whole sheet, which adds to what is behind.
  s.color = glow * exp(-0.004 * p.dist); s.alpha = smoothstep(0.12, 0.55, abs(dot(p.nrm, p.view))) * (0.92 + 0.08 * sin(t * 9.0 + own));   // a sheet seen from its edge would press its puffs flat
  s.nrm = p.nrm; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
  extra: ['aSheet'],
});
/** Its shape is the shader's alone: painted, there was no fire in Low. */
export const flameMaterial = (): SurfaceMaterial => surface(flame, {}, { name: 'flames', alpha: 'add', side: 'double', fog: false, painted: false });
