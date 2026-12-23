// Daylight that falls through the Undercroft's bronze grilles, seen in its dusty air. The room draws each grain of dust; here a beam is a
// slanted column of added light, thick in its middle, with the grille's own dark bars, and dust that drifts down through it.
import type { Texture } from 'three';
import { surface, wgsl, type SurfaceMaterial } from '@engine2/sdk';

/** `aBeam`: where it is across its beam (x and z, 1 at the rim), and how high up it (0 at the floor, 1 at the grille). The point's colour is the light. */
const beam = wgsl({
  name: 'under_beam', textures: ['noise'], extra: ['aBeam'],
  code: /* wgsl */ `
fn surface_under_beam(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let h = clamp(p.extra.z, 0.0, 1.0); let q = p.extra.xy; let facing = abs(dot(p.nrm, p.view)); let u = abs(fract((q.x * 0.76 + q.y * 0.44) * 3.57) - 0.5);
  let bars = smoothstep(0.02 * h, 0.24, u); let r = mat3x2f(vec2f(0.21, 0.0), vec2f(0.0, 0.052), vec2f(0.17, 0.0)); let drift = ws_tex(m, $noise, r * p.pos + vec2f(0.0, p.time * 0.006), r * p.ddx_pos, r * p.ddy_pos).r;
  let a = facing * facing * (0.35 + 0.65 * bars) * (0.55 + 0.9 * drift) * smoothstep(0.0, 0.12, h) * (0.45 + 0.55 * h) * smoothstep(0.4, 3.5, p.dist) * exp(-p.dist * 0.011);
  var s: Surface; s.color = p.col.rgb * 0.17; s.alpha = clamp(a, 0.0, 1.0); s.nrm = p.nrm; s.rough = 1.0; s.glow = vec3f(0.0); s.metal = 0.0; s.lit = 1.0; return s;
}`,
});
export const beamMaterial = (noise: Texture): SurfaceMaterial => surface(beam, { noise } as any, { name: 'under beams', alpha: 'add', side: 'double' });
