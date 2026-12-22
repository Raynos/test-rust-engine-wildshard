// The moonwell's water, from the room's src/world/kit.ts: dark and deep, with slow nets of light in it and the sky on it at a low angle.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

const well: Shader = wgsl({
  name: 'pine_moonwell',
  code: /* wgsl */ `
fn surface_pine_moonwell(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos; let t = p.time;
  let a = sin(q.x * 2.6 + t * 0.5 + sin(q.z * 1.9 - t * 0.31) * 1.6); let b = sin(q.z * 3.1 - t * 0.43 + sin(q.x * 2.3 + t * 0.27) * 1.6);
  let net = pow(1.0 - abs(a * b), 6.0); let swell = 0.5 + 0.5 * sin(q.x * 0.9 + q.z * 0.7 + t * 0.6); let low = pow(1.0 - clamp(p.view.y, 0.0, 1.0), 3.0);
  var s: Surface;
  s.color = vec3f(0.0025, 0.0225, 0.033) * 0.3; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 0.08; s.metal = 0.0; s.lit = 0.0;
  s.glow = vec3f(0.006, 0.05, 0.075) + vec3f(0.07, 0.5, 0.6) * (0.04 + 0.1 * swell + 0.7 * net) * (1.0 - 0.5 * low) + vec3f(0.5, 0.66, 0.78) * low * 0.16;
  return s;
}`,
});
export const moonwellMaterial = (): SurfaceMaterial => surface(well, {}, { name: 'moonwell water' });
