// Smoke, the waterfall's mist and flames. The room throws particles; here each is one upright ribbon that turns to face you.
import { shader } from './common.ts';

/** uv.x is -1 to 1 across, uv.y 0 at the foot to 1 at the top. aWide: half the width here in metres, and a number of its own. */
export const vapour = shader({
  name: 'vapour', uses: ['lit', 'end'], extra: ['aWide'], maxOffset: 2, params: { rise: .06, thick: .35, tall: 1, flame: 0 },
  code: /* wgsl */ `
fn move_vapour(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let to = v.eye.xz - v.pos.xz;
  let side = vec2f(to.y, -to.x) / max(length(to), .01);
  let sway = sin(v.time * 1.1 + v.extra.y * 6.3 - v.uv.y * 4.0) * v.uv.y * .22 * v.extra.x;
  return vec3f(side.x, 0.0, side.y) * (v.uv.x * v.extra.x + sway);
}
// The room's soft noise, reckoned here and not read from its picture: a ribbon stretches 256 texels so far that the 4 x 4 blocks they are packed in stood in the mist as steps and upright bands. Two octaves: soft round billows, like the room's puffs.
fn vapour_cloud(q: vec2f) -> f32 { return ws_noise2(q) * .7 + ws_noise2(q * 2.0 + 17.3) * .3; }
fn surface_vapour(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let u = vec2f(p.uv.x * .11 + p.extra.y * .37, p.uv.y * $tall - p.time * $rise);
  let a = min(vapour_cloud(u * 4.0) * 1.15, 1.0);
  let b = clamp(vapour_cloud((u * 2.3 + vec2f(.31, -p.time * $rise * .7)) * 8.0) * 1.1 - .03, 0.0, 1.0);
  let puff = a * .6 + b * .4;
  let edge = 1.0 - smoothstep(.15, 1.0, abs(p.uv.x) + (puff - .5) * .9);
  let n = normalize(p.view + vec3f(0.0, .6, 0.0));
  let soft = edge * smoothstep(0.0, .08, p.uv.y) * (1.0 - smoothstep(.35, 1.0, p.uv.y)) * smoothstep(.28, .62, puff + .12);
  if ($flame > .5) {
    let tongue = (1.0 - smoothstep(.1, .85, abs(p.uv.x) * (1.0 + p.uv.y * 1.6) + (puff - .5) * 1.5)) * (1.0 - smoothstep(.3, .95, p.uv.y + (b - .5) * .9));
    return Surface(mix(vec3f(2.8, .85, .1), vec3f(4.2, 3.0, .9), tongue * (1.0 - p.uv.y * .8)), tongue * .92, n, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  return @end(@lit(p.col.rgb, n, .8, .6, 0.0, 1.0, mix(p.sun, 1.0, .45), 0.0, p, z), soft * $thick, n, p, z);
}`,
});

/** The soft shaft of light over what lies there to be found (the room: play/worldviews.ts). aOut: which way out from its middle line, and how far up, 0 to 1. At rest it is that line. */
export const shaft = shader({
  name: 'shaft', extra: ['aOut'], maxOffset: 2,
  code: /* wgsl */ `
fn move_shaft(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.extra.x, 0.0, v.extra.y) * mix(.3, .75, v.extra.z); }
fn surface_shaft(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let out = vec3f(p.extra.x, 0.0, p.extra.y) / max(length(p.extra.xy), .01);
  let a = pow(clamp(1.0 - p.extra.z, 0.0, 1.0), 1.5) * pow(abs(dot(out, p.view)), 1.3) * (.75 + .25 * sin(p.time * 2.3 + p.origin.x * .37 + p.origin.z * .61));
  return Surface(p.col.rgb * (a * a * 2.2), 1.0, vec3f(0.0, 1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** A flame far away: a small solid shape. While its shader runs it is folded to a line, so it opens just where the ribbon above fades out. aIn: metres back to its middle line. */
export const ember = shader({
  name: 'ember', extra: ['aIn'], maxOffset: 2,
  code: /* wgsl */ `
fn move_ember(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.extra.x, 0.0, v.extra.y); }
fn surface_ember(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }`,
});
