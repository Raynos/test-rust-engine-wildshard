// The rock and the ground of the mesa. What they look like is the room's own shader code, written down by tools/import-shaders.ts
// (shaders/rock.ts), once for each kind of ground; here it only gets the engine's points and hands over its finished light.
import { shader, SKY, v3 } from './common.ts';
import { ROCK } from './rock.ts';

const SUN = v3(SKY.towards);
/** The point's normal is the ground's rounded one; the true facet comes from the pixel's own slopes. Where sun and shade meet on a rounded face, the facets give way to it. */
const HEAD = /* wgsl */ `
fn @facet(p: PixelIn, sn: vec3f) -> vec3f {
  let c = cross(p.ddx_pos, p.ddy_pos);
  let l = dot(c, c);
  if (l < 1e-24) { return sn; }
  let n = c / sqrt(l);
  return select(-n, n, dot(n, sn) > 0.0);
}
fn @grazed(n: vec3f, sn: vec3f) -> vec3f {
  let a = dot(n, ${SUN});
  let b = dot(sn, ${SUN});
  let lone = (1.0 - smoothstep(-.08, .14, a)) * smoothstep(.02, .24, b) + smoothstep(-.14, .08, a) * (1.0 - smoothstep(-.24, -.02, b));
  return normalize(mix(n, sn, max(1.0 - smoothstep(.1, .42, abs(b)), lone)));
}`;
/** The point colour is the light of the lamps and what the rock throws back, and how open the point stands. `uv.x` is what it is made of: 0 rock, 1 packed earth, 2 the railway's bore, 3 a mine, 4 the Mother Lode, 5 the river's bed. */
export const EXTRA = ['aTone', 'aWest', 'aSky', 'aShade'];
export const lands = Object.fromEntries(Object.entries(ROCK).map(([name, { textures, code }]) => [name, shader({
  name, textures, extra: EXTRA,
  code: HEAD + code + /* wgsl */ `
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let sn = normalize(p.nrm);
  let c = @look(p, m, wp, wp + p.view * p.dist, sn, @grazed(@facet(p, sn), sn));
  return Surface(max(c, vec3f(0.0)), 1.0, sn, .9, vec3f(0.0), 0.0, 1.0);
}`,
})]));
