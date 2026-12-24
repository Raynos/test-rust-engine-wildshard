// Fire in braziers, hearths and furnaces, as the room has it: one soft heap over the coals with a ragged edge, puffs that leave it and shrink as they
// climb, a few sparks and a breath of smoke. The room spawns some twenty puffs a fire; here three crossed sheets each work out theirs from the clock.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

/** Half the width of a sheet, its foot and its top, in sizes of the fire. */
export const SHEET = { half: 0.45, foot: -0.12, top: 1.36 } as const;

const flame: Shader = wgsl({
  name: 'pine_flame',
  code: /* wgsl */ `
/** Four chances at once, without a sine. */
fn pine_flame_h(p: vec2f) -> vec4f { var q = fract(p.xyxy * vec4f(0.1031, 0.103, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
fn surface_pine_flame(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // Where on the sheet, in sizes of this fire, from the coals up. Each sheet of each fire burns in its own time.
  let at = vec2f((p.uv.x - 0.5) * ${(SHEET.half * 2).toFixed(3)}, (1.0 - p.uv.y) * ${(SHEET.top - SHEET.foot).toFixed(3)} + ${SHEET.foot.toFixed(3)}); let own = floor(fract(dot(p.origin, vec3f(0.173, 0.091, 0.237)) + p.extra.x * 0.37) * 977.0); let t = p.time;
  var glow = vec3f(0.0);
  if (at.y < 0.58) {
    // The heap: waves that climb push its edge in and out, and tear it more the higher it gets.
    let up = max(at.y, 0.0) / 0.58; let wave = 0.045 * sin(at.y * 17.0 - t * 9.0 + own) + 0.03 * sin(at.y * 39.0 - t * 15.0 + own * 1.7 + at.x * 9.0);
    let x = (at.x + 0.1 * sin(t * 3.1 + own) * up + wave * (0.5 + up * 0.7)) / (0.235 - 0.146 * up); let foot = max(0.1 - at.y, 0.0) / 0.19;
    let lump = 0.5 + 0.5 * sin(at.x * 27.0 + own * 2.3 + 2.0 * sin(at.y * 13.0 - t * 7.0)) * sin(at.y * 23.0 - t * 11.0 + own);
    let heat = smoothstep(0.0, 1.0, 1.0 - x * x - foot * foot - up * up - lump * (0.12 + 0.75 * up));
    glow = heat * (vec3f(1.0, 0.23, 0.025) + heat * vec3f(0.9, 0.62, 0.09));
  }
  for (var i = 0; i < 4; i++) {
    let k = own + f32(i) * 7.0; let life = t * (1.15 + 0.07 * f32(i)) + f32(i) * 0.27 + own * 0.13; let age = fract(life); let by = pine_flame_h(vec2f(k, floor(life)));
    let d = (at - vec2f((by.x - 0.5) * (0.24 + 0.3 * age) + 0.03 * sin(t * 7.0 + k), 0.2 + age * (0.45 + 0.5 * by.z))) / mix(0.13, 0.033, age);
    glow += vec3f(1.5 + by.y * 0.6, 0.34 + by.y * 0.34, 0.03 + by.y * 0.07) * max(1.0 - dot(d, d), 0.0) * (1.0 - age * age) * min(age * 6.0, 1.0);
  }
  for (var i = 0; i < 2; i++) {
    let k = own + f32(i) * 11.0 + 40.0; let life = t * 0.55 + f32(i) * 0.47 + own * 0.13; let age = fract(life); let by = pine_flame_h(vec2f(k, floor(life)));
    let d = at - vec2f((by.x - 0.5) * (0.25 + 0.5 * age) + 0.03 * sin(t * 5.0 + k), 0.2 + age * 1.1);
    glow += vec3f(3.2, 1.3, 0.25) * (1.0 - smoothstep(0.00001, 0.00015, dot(d, d))) * (1.0 - age);
  }
  // Smoke only lifts the dark a little, as light on it does.
  let drift = (at - vec2f(0.06 * sin(t * 0.4 + own), 0.98 + 0.04 * sin(t * 0.7 + own))) * vec2f(2.6, 2.9); let thin = max(1.0 - dot(drift, drift), 0.0); glow += vec3f(0.026, 0.026, 0.027) * thin * thin;
  // The engine lays haze on whatever isn't clear: an empty sheet would stand there as a pale pane.
  let there = min(max(glow.r, glow.b) * 3.0, 1.0);
  var s: Surface;
  s.color = glow / max(there, 1e-4); s.alpha = there * smoothstep(0.12, 0.55, abs(dot(p.nrm, p.view))) * (0.92 + 0.08 * sin(t * 9.0 + own));   // a sheet seen from its edge would press its puffs flat
  s.nrm = p.nrm; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
  extra: ['aSheet'],
});
export const flameMaterial = (): SurfaceMaterial => surface(flame, {}, { name: 'flames', alpha: 'add', side: 'double' });
