// Dyed silk and the tails that ripple behind it, from the room's src/world/dressing/saltKites.ts.
import type { Texture } from 'three';
import { surface, wgsl, type SurfaceMaterial } from '@engine2/sdk';
import { SUNC, WIND, f } from './common.ts';

/** `aTail`: how far down a tail (0 at the kite, 1 at its end), which one (0: not a tail), its length, and where its wave starts. */
export const kite = wgsl({
  name: 'dunes_kite', matt: true, textures: ['print'], extra: ['aTail'], maxOffset: 1.9,
  code: /* wgsl */ `
fn dunes_kite_wave(w: f32, u: f32, long: f32) -> vec2f { return long * vec2f(0.0331 * (cos(w * 0.68 - 8.16 * u) - cos(w * 0.68)), 0.0342 * (cos(w - 12.0 * u) - cos(w))); }
fn move_dunes_kite(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let e = v.extra; if (e.y == 0.0) { return vec3f(0.0); }
  let d = dunes_kite_wave(e.w + e.y + v.time * 4.4, e.x, e.z) - dunes_kite_wave(e.w + e.y, e.x, e.z); let o = vec3f(${f(-WIND.z)} * d.x, d.y, ${f(WIND.x)} * d.x); return o * min(1.0, 1.85 / max(length(o), 0.001));
}
fn surface_dunes_kite(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let c = p.col.rgb * ws_tex(m, $print, p.uv, p.ddx_uv, p.ddy_uv).rgb; let L = z.sun_dir.xyz; let n = p.nrm;
  let rim = pow(1.0 - max(dot(n, p.view), 0.0), 4.0) * max(dot(-p.view, L) * 0.5 + 0.5, 0.0) * 0.21;
  var s: Surface; s.color = c; s.alpha = 1.0; s.nrm = n; s.rough = 1.0; s.glow = ${SUNC} * mix(vec3f(0.35), c * 2.2, 0.75) * rim * (0.13 + 0.87 * p.sun); s.metal = 0.0; s.lit = 0.0; return s;
}`,
});
export const kiteMaterial = (print: Texture, name = 'silk'): SurfaceMaterial => surface(kite, { print } as any, { name, side: 'double' });
