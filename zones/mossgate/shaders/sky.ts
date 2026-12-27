// The sky. Its cloud banks and the ranges round the zone never change at one hour, so src/heavens.ts paints them: the banks are read by direction, the
// ranges as a wall that one walks nearer to.
import { aroundWgsl } from '@engine2/sdk';
import { DAY, num, shader, v3 } from './common.ts';

/** The picture's foot and top, as the sine of how far up you look. Over the top there is only blue. */
export const LOW = -.16, HIGH = .9;
export const sky = shader({
  name: 'sky', textures: ['heavens', 'ranges'], params: { wall: [0, 0, 1, 1], tall: [0, 1, .01, 0] },
  code: /* wgsl */ `${aroundWgsl('sky', 'ranges')}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = p.nrm;
  let flat = max(d.x * d.x + d.z * d.z, .01) * 6.2831853;
  let dx = vec2f((d.x * p.ddx_pos.z - d.z * p.ddx_pos.x) / flat, p.ddx_pos.y * ${num(-1 / (HIGH - LOW))});
  let dy = vec2f((d.x * p.ddy_pos.z - d.z * p.ddy_pos.x) / flat, p.ddy_pos.y * ${num(-1 / (HIGH - LOW))});
  let seen = ws_tex(m, $heavens, vec2f(atan2(d.z, d.x) / 6.2831853 + .5, clamp((${num(HIGH)} - d.y) * ${num(1 / (HIGH - LOW))}, .001, .999)), dx, dy).rgb;
  let s = max(dot(d, z.sun_dir.xyz), 0.0);
  let c = mix(seen, vec3f(.026, .176, .73), smoothstep(${num(HIGH - .1)}, ${num(HIGH)}, d.y));
  let sunny = c + ${v3(DAY.disk)} * (smoothstep(.99905, .99935, s) * 6.0 + pow(s, 900.0) * 1.5);
  if (d.y > .45) { return Surface(sunny, 1.0, -d, 1.0, vec3f(0.0), 0.0, 1.0); }
  let far = sky_around(m, p.pos, d, $wall, $tall, max(length(p.ddx_pos), length(p.ddy_pos)));
  return Surface(mix(sunny, far.rgb, far.a), 1.0, -d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
