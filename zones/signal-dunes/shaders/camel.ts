// The room's riding camel: coat, leather, wool, brass and the diamond rug, from src/render/creatures/beastKit.ts and tackFinish.ts.
import type { Texture } from 'three';
import { surface, wgsl, type SurfaceMaterial } from '@engine2/sdk';
import { SKYH, SUNC } from './common.ts';

/** `aRest` is the place on the standing animal, then what it is made of: 0 coat, 1 leather, 2 wool, 3 brass, 4 eye, 5 rug, 6 rolled blanket. */
export const camel = wgsl({
  name: 'dunes_camel', textures: ['noise'], extra: ['aRest'],
  code: /* wgsl */ `
fn dunes_camel_at(m: MaterialRow, p: PixelIn, r: mat3x2f, q: vec3f, off: f32) -> vec4f { return ws_tex(m, $noise, r * q + off, r * p.ddx_pos, r * p.ddy_pos); }
fn dunes_camel_is(v: f32, k: f32) -> f32 { return max(0.0, 1.0 - abs(v - k)); }
fn surface_dunes_camel(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.extra.xyz; let of_ = p.extra.w; let N = p.nrm; let V = p.view; let L = z.sun_dir.xyz; var c = p.col.rgb;
  let nA = dunes_camel_at(m, p, mat3x2f(vec2f(0.57, 0.0), vec2f(0.0, 0.57), vec2f(0.43, 0.43)), q, 0.0); let nB = dunes_camel_at(m, p, mat3x2f(vec2f(1.85, 0.0), vec2f(0.0, 1.85), vec2f(1.48, -1.11)), q, 0.0); let nC = dunes_camel_at(m, p, mat3x2f(vec2f(8.0, 2.4), vec2f(0.0, 8.0), vec2f(-8.0, 0.0)), q, 0.0);
  let hair = dunes_camel_at(m, p, mat3x2f(vec2f(31.0, 0.0), vec2f(24.8, 1.56), vec2f(-18.6, 2.08)), q, 0.0); let fur = dunes_camel_at(m, p, mat3x2f(vec2f(74.0, 0.0), vec2f(59.2, 3.9), vec2f(-44.4, 5.2)), q, 0.37); let nap = (hair.r - 0.5) * 0.82 + (fur.g - 0.5) * 0.47;
  // How wide a pixel is on it, in metres: hair, thread and cracks go before they are finer than that.
  let px = length(p.ddx_pos) + length(p.ddy_pos); let strand = 1.0 - smoothstep(0.012, 0.045, px); let near = 1.0 - smoothstep(0.002, 0.018, px);
  c *= 0.826 + 0.348 * (0.45 * nA.r + 0.35 * nB.g + 0.2 * nC.b); c = mix(c, vec3f(0.6, 0.44, 0.27), (1.0 - smoothstep(0.0, 0.45, q.y)) * (0.35 + 0.5 * nB.r) * 0.55);
  let coat = 1.0 - smoothstep(0.08, 0.84, of_); let hide = dunes_camel_is(of_, 1.0); let alloy = dunes_camel_is(of_, 3.0); let eye = dunes_camel_is(of_, 4.0); let rug = dunes_camel_is(of_, 5.0); let rolled = dunes_camel_is(of_, 6.0); let wool = dunes_camel_is(of_, 2.0) + rug + rolled;
  let worn = smoothstep(0.32, 0.74, nB.r * 0.55 + nC.b * 0.32 + hair.g * 0.13); let pit = smoothstep(0.55, 0.72, nB.g * 0.47 + nC.g * 0.38 + fur.a * 0.15); let rub = clamp(1.17 - nB.a * 0.73 - pit * 0.71, 0.0, 1.0); 
  let grain = dunes_camel_at(m, p, mat3x2f(vec2f(-25.36, 24.01), vec2f(0.0, 49.0), vec2f(34.0, 11.66)), q, 0.23 * nC.r); let split = (1.0 - smoothstep(0.012, 0.083, abs(grain.a * 0.6 + grain.g * 0.4 - 0.49))) * near; let pore = (grain.b - 0.47) * near; let fold = smoothstep(0.36, 0.68, nC.g * 0.62 + nB.b * 0.38);
  let lint = pore * 0.82 + nap * 0.63 + (nC.a - 0.49) * 0.68; let ragged = 0.14 * nap + 0.23 * (nC.g - 0.51);
  // Laid wool, and the rug's own threads.
  let loom = mix(vec2f(q.z + 0.57 * q.x, q.y + 0.45 * q.x) * vec2f(262.0, 152.0), p.uv * vec2f(220.0, 147.0), rug); let thread = max(max(abs(p.ddx_uv.x) + abs(p.ddy_uv.x), abs(p.ddx_uv.y) + abs(p.ddy_uv.y)) * 220.0 * rug, px * 262.0 * (1.0 - rug));
  let weave = 0.5 * sin(6.28318 * loom.x) * cos(6.28318 * loom.y) * (1.0 - smoothstep(0.07, 0.47, thread));
  c *= mix(vec3f(1.0), mix(vec3f(0.26, 0.52, 0.46), vec3f(1.0), rub), alloy);
  c *= 1.0 + coat * (0.59 * ragged + 0.28 * (smoothstep(0.48, 0.61, nB.a * 0.67 + nC.g * 0.33) - 0.5) + 0.18 * nap * strand) + hide * (0.23 * (fold - 0.5) + 0.51 * (worn - 0.62) + 0.36 * pore - 0.21 * pit - 0.117 * split) + wool * (weave * 0.34 + lint * 0.48 - 0.11 * pit); c = mix(c, vec3f(0.53, 0.304, 0.148), hide * worn * (0.029 + 0.073 * split));
  let indigo = vec3f(0.014, 0.042, 0.084); let flax = vec3f(0.589, 0.34, 0.123);
  let t = p.uv; let w = clamp(length(p.ddx_uv) + length(p.ddy_uv), 0.0016, 0.1); let fine = 1.0 - smoothstep(0.004, 0.026, w);
  // The rug: paired diamonds, a dark middle, a bound edge with its ticks.
  if (rug > 0.5) {
    let seam = min(min(t.x, 1.0 - t.x), t.y * 0.88); let d = dot(abs(fract(vec2f(7.0 * t.x, 4.4 * (t.y - 0.082))) - 0.5), vec2f(1.0)); let da = w * 3.2;
    let ring = smoothstep(0.34 - da, 0.34 + da, d) - smoothstep(0.435 - da, 0.435 + da, d); let stud = 1.0 - smoothstep(0.082 - da, 0.142 + da, d);
    var b = mix(c, c * 0.51, 0.34 * (0.5 + 0.5 * cos(39.0 * t.y))); b = mix(b, flax, 0.76 * (ring + stud) * fine); b = mix(b, indigo, 0.7 * (1.0 - smoothstep(0.16 - da, 0.31 + da, d)) * (1.0 - stud) * fine);
    b = mix(b, indigo, 0.78 * (1.0 - smoothstep(0.048 - w, 0.048 + w, abs(t.y - 0.451)))); let needle = abs(fract(t.x * 18.0) - 0.5) * 0.087; b = mix(b, flax, (1.0 - smoothstep(0.004, 0.011 + w, abs(abs(t.y - 0.451) + needle - 0.037))) * fine * 0.87);
    let line = min(1.0, 2.0 - smoothstep(0.004, 0.007 + w, abs(seam - 0.064)) - smoothstep(0.004, 0.009 + w, abs(seam - 0.022))); let tick = step(0.5, fract(89.0 * (t.x + t.y)));
    b = mix(b, mix(indigo, mix(flax, vec3f(0.934, 0.798, 0.489), tick), line * fine), 1.0 - smoothstep(0.083 - w, 0.083 + w, seam)); b = mix(b, vec3f(0.381, 0.067, 0.027), (1.0 - smoothstep(0.006, 0.011 + w, abs(seam - 0.044))) * fine);
    c = b * clamp(0.91 + lint * 0.39 + weave * 0.39 + 0.31 * (worn - 0.5) - 0.16 * pit, 0.32, 1.55) * (1.0 - 0.49 * smoothstep(0.51, 0.825, t.y) * (1.0 - smoothstep(0.21, 0.42, abs(t.x - 0.51)))) * (1.0 - 0.39 * (1.0 - smoothstep(0.01, 0.17, length(max(abs(q.zy - vec2f(0.342, 1.453)) - vec2f(0.17, 0.19), vec2f(0.0))))));
  } else if (rolled > 0.5) {
    let a = abs(q.x); let band = 1.0 - smoothstep(0.021, 0.032, abs(a - 0.143)); c = mix(c, indigo, band * 0.95); c = mix(c, flax, (1.0 - smoothstep(0.004, 0.007, abs(abs(a - 0.143) - 0.041)) + 1.0 - smoothstep(0.003, 0.006, abs(a - 0.079))) * 0.74 * fine); c *= clamp(0.93 + lint * 0.36 - 0.1 * split, 0.45, 1.34);
  }
  c *= 1.0 - coat * 0.53 * (1.0 - smoothstep(0.018, 0.19, q.y)); c = max(c, vec3f(0.0));
  let edge = 1.0 - clamp(dot(N, V), 0.0, 1.0); let graze = edge * edge;
  var g = ${SKYH} * (alloy * mix(vec3f(0.48), normalize(c + 0.001), 0.65) * (0.088 + 0.346 * graze) * rub + eye * (0.018 + 0.156 * graze) + graze * (0.043 * coat + 0.019 * wool) * (0.37 + c));
  g += ${SUNC} * mix(vec3f(0.35), c * 2.2, 0.75) * pow(edge, 4.0) * max(dot(-V, L) * 0.5 + 0.5, 0.0) * 0.3 * (0.13 + 0.87 * p.sun);
  var s: Surface; s.color = c; s.alpha = 1.0; s.nrm = N; s.rough = clamp(0.94 - hide * (0.21 + 0.35 * worn - 0.09 * split) - 0.08 * wool + alloy * (-0.37 - 0.29 * rub) - 0.82 * eye + 0.08 * ragged, 0.095, 1.0); s.glow = g; s.metal = 0.0; s.lit = 0.0; return s;
}`,
});
export const camelMaterial = (noise: Texture): SurfaceMaterial => surface(camel, { noise } as any, { name: 'camel', side: 'double' });
