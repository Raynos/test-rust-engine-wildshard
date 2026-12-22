// The sky. Its cloud banks and the mountains round the zone never change at one hour, so src/heavens.ts paints them into one picture.
import { DAY, num, shader, v3 } from './common.ts';

/** The picture's top and bottom, as the sine of how far up you look. */
export const LOW = -.16, HIGH = .72;
export const sky = shader({
  name: 'sky', textures: ['heavens'],
  code: /* wgsl */ `
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = p.nrm;
  let v = clamp((${num(HIGH)} - d.y) / ${num(HIGH - LOW)}, .001, .999);
  let wide = p.ddx_uv.x;
  let c = ws_tex(m, $heavens, vec2f(atan2(d.z, d.x) * .15915494 + .5, v), vec2f(.0001, 0.0), vec2f(0.0, .0001)).rgb;
  // over the picture's top there is only blue
  let s = max(dot(d, z.sun_dir.xyz), 0.0);
  let glare = ${v3(DAY.disk)} * (smoothstep(.99905, .99935, s) * 6.0 + pow(s, 900.0) * 1.5);
  return Surface(c + glare + wide * 0.0, 1.0, d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
