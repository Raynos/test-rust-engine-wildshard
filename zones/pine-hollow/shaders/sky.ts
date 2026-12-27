// A misty morning sky, from the room's src/world/sky.ts, and the room's last colour step from src/core/gfx.ts.
import { tone, wgsl, type Shader } from '@engine2/sdk';

export const HAZE = [0.55, 0.61, 0.6] as const, SCATTER = 1.15;
const haze = `vec3f(${HAZE.join(', ')})`;
export const sky: Shader = wgsl({
  name: 'pine_sky',
  code: /* wgsl */ `
fn surface_pine_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm); let h = max(d.y, 0.0); let sun = z.sun_dir.xyz; let s1 = max(dot(d, sun), 0.0); let s2 = s1 * s1; let s8 = s2 * s2 * s2 * s2; let s32 = s8 * s8 * s8 * s8;
  var c = mix(vec3f(1.056, 1.216, 1.44), vec3f(0.208, 0.468, 1.04), sqrt(h)) + vec3f(1.0, 0.62, 0.3) * (s8 * 0.8 + s32 * 2.2) * ${SCATTER};
  // Soft heaps of cloud, bright on the side of the sun, and thin streaks above them.
  let q = d.xz / (d.y + 0.22); let drift = vec2f(p.time * 0.004, 0.0); var cover = 0.0; var front = 0.0;
  if (d.y > 0.0) {
    let thick = ws_fbm2(q * vec2f(0.9, 1.5) + drift, 4) * 0.9375; let lee = ws_fbm2(q * vec2f(0.9, 1.5) + drift + sun.xz * 0.16, 4) * 0.9375;
    cover = smoothstep(0.5, 0.7, thick) * smoothstep(0.02, 0.25, d.y);
    let lit = clamp((thick - lee) * 5.0 + 0.55, 0.0, 1.0); let high = ws_fbm2(q * vec2f(0.5, 3.4) + 11.0 + drift * 0.5, 4) * 0.9375;
    c = mix(c, mix(vec3f(0.777, 0.84, 0.9975), vec3f(2.2, 1.98, 1.72), lit) * (0.8 + 0.6 * s8), cover * 0.82);
    c = mix(c, vec3f(1.9, 1.8, 1.7), smoothstep(0.55, 0.85, high) * smoothstep(0.2, 0.6, d.y) * 0.3 * (1.0 - cover));
    // A little of the cloud that brings the rain in the room: its dark underside.
    front = smoothstep(0.19, 0.94, 0.18 + (thick - 0.5) * 0.56); c = mix(c, mix(vec3f(0.27, 0.34, 0.43), vec3f(0.72, 0.81, 0.88), 0.42 * lit + 0.58 * high) + s8 * vec3f(0.41, 0.39, 0.33), front);
  }
  c += vec3f(40.0, 28.0, 15.0) * smoothstep(0.99955, 0.9998, s1) * ${SCATTER} * (1.0 - front);
  let fog = ${haze} + vec3f(1.0, 0.62, 0.3) * (s8 * 0.5 + s32 * 0.8) * ${SCATTER};
  c = mix(c, fog * 1.25, exp(-h * 5.5) * 0.92);
  if (d.y < 0.0) { c = mix(c, fog, 1.0 - smoothstep(-0.12, 0.0, d.y)); }
  var s: Surface;
  s.color = c; s.alpha = 1.0; s.nrm = p.nrm; s.rough = 1.0; s.glow = vec3f(0.0); s.metal = 0.0; s.lit = 1.0;
  return s;
}`,
});

const M = [0.842479062253094, 0.0784335999999992, 0.0792237451477643, 0.0423282422610123, 0.878468636469772, 0.0791661274605434, 0.0423756549057051, 0.0784336, 0.879142973793104];
const BACK = [1.19687900512017, -0.0980208811401368, -0.0990297440797205, -0.0528968517574562, 1.15190312990417, -0.0989611768448433, -0.0529716355144438, -0.0980434501171241, 1.15107367264116];
const by = (m: number[], c: readonly number[]): number[] => [0, 3, 6].map((r) => m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2]), smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const cool = [0.97, 1, 1.02], warm = [1.03, 1, 0.9];
/** Cool shadows and warm lights, then the room's own AgX, which gives finished colours without an sRGB step. */
export const grade = (saturation: number) => (light: readonly number[]): readonly number[] => {
  const k = smooth(0.02, 0.9, tone.luma(light)), v = by(M, light.map((c, i) => c * (cool[i] + (warm[i] - cool[i]) * k))).map((c) => {
    const x = (Math.min(4.026069, Math.max(-12.47393, Math.log2(Math.max(c, 1e-10)))) + 12.47393) / 16.5, x2 = x * x, x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  });
  // (the grey is taken after the power: before the room's 72b23b9 it was the other way round, with 1.3)
  const punch = v.map((c) => Math.pow(Math.max(c, 0), 1.34)), l = tone.luma(punch);
  return tone.saturation(by(BACK, punch.map((c) => l + 1.23 * (c - l))).map((c) => Math.min(1, Math.max(0, c))), saturation);
};
