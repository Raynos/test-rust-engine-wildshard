// The sky over the islands, painted once into a picture (src/sky-picture.ts); the light that fills the sea; and the sheet of water over the
// Dry Deep, which runs on past the zone. The engine draws the zone's first sky wherever the camera is, so this one looks at how high the eye is.
import { CEIL, DAY, DEEP, MOOD, SEA, WATER, n, raw, v3 } from './common.ts';

/** The picture covers all round, and from a little under the horizon to straight up. Its rows lie closest at the horizon, where the clouds are: as
 *  close there as 1,024 even ones, and half as close overhead, where there is only blue. */
export const PANORAMA = { low: -.12, wide: 4096, high: 640 } as const;
const EVEN = PANORAMA.high / 1024, BOW = 1 - EVEN;
/** How far up the picture an even height of 0 to 1 is, and back. */
export const rowAt = (s: number): number => (Math.sqrt(EVEN * EVEN + 4 * BOW * s) - EVEN) / (2 * BOW), heightAt = (v: number): number => v * (EVEN + BOW * v);

/** How far the sky over the islands goes to each place's own (Emberpeak's is rust): 1 as in the room, 0 one blue sky everywhere. The haze stays blue. */
const SKY_BY_PLACE = 1;
export const sky = raw({
  name: 'sky', textures: ['panorama', 'noise', 'mood'],
  code: /* wgsl */ `
fn @place(m: MaterialRow, at: vec2f, k: f32) -> vec3f {
  let q = clamp((at + ${n(MOOD.half)}) / ${n(MOOD.half * 2)}, vec2f(${n(.5 / MOOD.across)}), vec2f(${n(1 - .5 / MOOD.across)}));
  let a = ws_tex(m, $mood, vec2f((k + q.x) / ${MOOD.count}.0, q.y), vec2f(0.0), vec2f(0.0)).rgb;
  return a * a * ${n(MOOD.most)};
}
fn @blue(zenith: vec3f, mid: vec3f, horizon: vec3f, y: f32) -> vec3f {
  let c = mix(mix(horizon, mid, smoothstep(0.0, .22, y)), zenith, smoothstep(.16, .8, y));
  return mix(c, horizon, (1.0 - smoothstep(-.06, 0.0, y)) * .6);
}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm);
  let eye = p.pos;
  var c = vec3f(0.0);
  if (eye.y > ${n(SEA)}) {
    let u = atan2(d.z, d.x) * .15915494 + .5;
    let up = asin(clamp(d.y, -1.0, 1.0));
    let bow = sqrt(${n(EVEN * EVEN)} + ${n(4 * BOW)} * clamp((up - ${n(PANORAMA.low)}) / ${n(Math.PI / 2 - PANORAMA.low)}, 0.0, 1.0));
    let v = (bow - ${n(EVEN)}) / ${n(2 * BOW)};
    // (the sizes across a pixel are worked out here, so the seam behind the picture's edge never shows)
    let s = length(p.ddx_pos) + length(p.ddy_pos);
    let k = vec2f(s * .15915494 / max(length(d.xz), .05), 0.0);
    let t = ws_tex(m, $panorama, vec2f(u, v), k * .5, vec2f(0.0, s * ${n(.5 / (Math.PI / 2 - PANORAMA.low))} / bow));
    // brightness over 1 is kept in the picture as its square root over 2
    let sd = max(dot(d, ${v3(DAY.towards)}), 0.0);
    // each place has a sky of its own (the room: render/palettes.ts): where the picture shows plain sky, its colours make way for theirs
    c = max(t.rgb * t.rgb * 2.0${SKY_BY_PLACE ? ` + t.a * ${n(SKY_BY_PLACE)} * (@blue(@place(m, eye.xz, ${MOOD.zenith}.0), @place(m, eye.xz, ${MOOD.mid}.0), @place(m, eye.xz, ${MOOD.horizon}.0), d.y) - @blue(${v3(DAY.zenith)}, ${v3(DAY.mid)}, ${v3(DAY.horizon)}, d.y))` : ''}, vec3f(0.0)) + ${v3(DAY.glow)} * (pow(sd, 420.0) * .55 + pow(sd, 36.0) * .22 + pow(sd, 6.0) * .1) * smoothstep(-.02, .02, d.y);
    c = mix(c, ${v3(DAY.disc)}, smoothstep(.99905, .99935, sd));
  } else if (eye.y > ${n(CEIL)}) {
    // in the sea every way ends in water, lighter toward the surface
    let deep = clamp((${n(SEA)} - eye.y) / 55.0, 0.0, 1.0);
    c = mix(${v3(WATER.shallow)}, ${v3(WATER.deep)}, clamp(deep - d.y * .5 + .1, 0.0, 1.0));
  } else {
    // the standing sea round the Deep glows, and beams of the ceiling's light lean in it
    let air = @place(m, eye.xz, ${MOOD.air}.0);
    c = mix(air * mix(1.0, 1.12, smoothstep(0.0, .22, d.y)), mix(${v3(DEEP.high)}, air, .6), smoothstep(.16, .8, d.y));
    c = mix(c, vec3f(.018, .046, .22), smoothstep(0.0, -.22, d.y));
    let u = atan2(d.z, d.x) / 6.2832 + d.y * .11;
    let ray = smoothstep(.46, .7, ws_tex(m, $noise, vec2f(u * 3.0, .37 + p.time * .004), vec2f(0.0), vec2f(0.0)).r) * .7 + smoothstep(.5, .7, ws_tex(m, $noise, vec2f(u * 8.0 + .5, .71 - p.time * .003), vec2f(0.0), vec2f(0.0)).g) * .45;
    c += vec3f(.3, .8, .86) * (ray * .3 * smoothstep(-.16, .1, d.y) * (1.0 - smoothstep(.25, .7, d.y)));
    let hp = eye.xz + d.xz * ((${n(CEIL)} - eye.y) / max(d.y, .03));
    let net = ws_noise2(hp * .055) * .6 + ws_noise2(hp * .021 + 3.1) * .4;
    c += vec3f(.55, .95, .95) * (smoothstep(.6, .74, net) * .25 * smoothstep(.03, .12, d.y));
  }
  return Surface(c, 1.0, d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
