// The rock and the ground of the mesa. What they look like is the room's own shader code, written down by tools/import-shaders.ts
// (shaders/rock.ts), once for each kind of ground; here it only gets the engine's points and hands over its finished light.
import { CALM, CALM_ENDS, GROUND, shader, SKY, v3 } from './common.ts';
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
/** How loud the beds are, 0 to 1: the lowest metres of a wall are held calm, over the ground seven metres before it (the room: `overGround` in base/air.ts). Loud where there is no level ground, from far away (`CALM_ENDS`), and while the pictures aren't there yet. */
const LOUD = /* wgsl */ `
fn @loud(m: MaterialRow, wp: vec3f, n: vec3f, dist: f32) -> f32 {
  let far = smoothstep(${CALM_ENDS[0].toFixed(1)}, ${CALM_ENDS[1].toFixed(1)}, dist);
  if (far >= 1.0) { return 1.0; }
  let at = (wp.xz + n.xz / max(length(n.xz), .05) * 7.0 - ${GROUND.from.toFixed(1)}) / ${(GROUND.step * GROUND.wide).toFixed(1)};
  let high = ws_sure(m, $groundHigh, at).r;
  let low = ws_sure(m, $groundLow, at).r;
  if (min(high, low) < 0.0) { return 1.0; }
  let ground = high * ${(255 * GROUND.coarse).toFixed(1)} + low * ${(255 * GROUND.fine).toFixed(6)} + ${GROUND.lowest.toFixed(1)};
  return mix(clamp((wp.y - ground - ${CALM[0].toFixed(1)}) / ${(CALM[1] - CALM[0]).toFixed(1)}, 0.0, 1.0), 1.0, far);
}`;
/** Far away only the colours at the points are known, some twenty metres apart. What is finer comes from the picture of the strata, at the heights where the room lays them, and makes no face brighter or darker as a whole. */
const FAR = /* wgsl */ `
fn far_@(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let w = p.pos + 250.0;
  let v = (w.y - sin(w.x * .042 + w.z * .024) * 1.9 - sin(w.z * .055 - w.x * .028) * 1.15) / 512.0;
  let here = ws_tex(m, $strata, vec2f(.5, v), vec2f(0.0, p.ddx_pos.y / 512.0), vec2f(0.0, p.ddy_pos.y / 512.0)).rgb;
  let round = ws_tex(m, $strata, vec2f(.5, v), vec2f(0.0, .04), vec2f(0.0, .04)).rgb;
  let sun = 3.2 * max(dot(p.nrm, ${SUN}), 0.0);
  return Far(vec3f(0.0), mix(vec3f(1.0), clamp(here / max(round, vec3f(.01)), vec3f(.4), vec3f(2.0)), 1.0 - smoothstep(.5, .9, p.nrm.y)), sun / (sun + .9));
}`;
/** The point colour is the light of the lamps and what the rock throws back, and how open the point stands. `uv.x` is what it is made of: 0 rock, 1 packed earth, 2 the railway's bore, 3 a mine, 4 the Mother Lode, 5 the river's bed. `uv.y` is 1 everywhere (src/convert.ts). */
export const EXTRA = ['aTone', 'aWest', 'aSky', 'aShade'];
export const lands = Object.fromEntries(Object.entries(ROCK).map(([name, { textures, code }]) => [name, shader({
  name, textures: code.includes('@loud(') ? [...textures, 'groundHigh', 'groundLow'] : textures, extra: EXTRA,
  code: HEAD + (code.includes('@loud(') ? LOUD : '') + code + (name === 'wall' || name === 'slope' ? FAR.replace('far_@', `far_${name}`) : '') + /* wgsl */ `
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let sn = normalize(p.nrm);
  let c = @look(p, m, wp, wp + p.view * p.dist, sn, @grazed(@facet(p, sn), sn));
  return Surface(max(c, vec3f(0.0)), 1.0, sn, .9, vec3f(0.0), 0.0, 1.0);
}`,
})]));
