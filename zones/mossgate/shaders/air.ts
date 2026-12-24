// Chimney smoke and flames. The room throws particles; here each is one upright ribbon that turns to face you.
import { NOISE_ASIDE, shader } from './common.ts';

/** uv.x is -1 to 1 across, uv.y 0 at the foot to 1 at the top. aWide: half the width here in metres, and a number of its own. */
export const vapour = shader({
  name: 'vapour', uses: ['paint', 'end'], textures: ['noise'], extra: ['aWide'], maxOffset: 2, params: { rise: .06, thick: .35, tall: 1, flame: 0 },
  code: /* wgsl */ `
fn move_vapour(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let to = v.eye.xz - v.pos.xz;
  let side = vec2f(to.y, -to.x) / max(length(to), .01);
  let sway = sin(v.time * 1.1 + v.extra.y * 6.3 - v.uv.y * 4.0) * v.uv.y * .22 * v.extra.x;
  return vec3f(side.x, 0.0, side.y) * (v.uv.x * v.extra.x + sway);
}
fn surface_vapour(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let u = vec2f(p.uv.x * .11 + p.extra.y * .37, p.uv.y * $tall - p.time * $rise);
  let k = vec2f(.11, $tall);
  let a = ws_tex(m, $noise, u - ${NOISE_ASIDE}, p.ddx_uv * k, p.ddy_uv * k).r;
  let b = ws_tex(m, $noise, u * 2.3 + vec2f(.31, -p.time * $rise * .7) - ${NOISE_ASIDE}, p.ddx_uv * k * 2.3, p.ddy_uv * k * 2.3).g;
  let puff = a * .6 + b * .4;
  let n = normalize(p.view + vec3f(0.0, .6, 0.0));
  if ($flame > .5) {
    // three flat tones, as the room draws fire: orange, a yellow tongue, a white heart low down, and a red edge
    let f = (1.0 - abs(p.uv.x) / max(.9 * pow(min(p.uv.y * 4.0, 1.0), .6) * pow(max(1.0 - p.uv.y, 0.0), .8), .001) - (a - .3) * 1.1 * p.uv.y);
    let heart = smoothstep(.5, .6, f - p.uv.y * 1.25);
    let mid = smoothstep(.3, .38, f - p.uv.y * .42);
    var c = mix(mix(vec3f(1.0, .3, .04), vec3f(1.0, .62, .1), mid), vec3f(1.0, .93, .6), heart);
    c = mix(c, vec3f(.86, .12, .02), (1.0 - smoothstep(.06, .24, f)) * .7);
    return Surface(c * (1.6 + heart * 1.6 + mid * .5), smoothstep(0.0, .07, f), n, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  let edge = 1.0 - smoothstep(.15, 1.0, abs(p.uv.x) + (puff - .5) * .9);
  let soft = edge * smoothstep(0.0, .08, p.uv.y) * (1.0 - smoothstep(.35, 1.0, p.uv.y)) * smoothstep(.28, .62, puff + .12);
  return @end(@paint(p.col.rgb, n, mix(p.sun, 1.0, .45), p, z), soft * $thick, n, p, z);
}`,
});

/** A flame far away: a small solid shape. While its shader runs it is folded to a line, so it opens just where the ribbon above fades out. aIn: metres back to its middle line. */
export const ember = shader({
  name: 'ember', extra: ['aIn'], maxOffset: 2,
  code: /* wgsl */ `
fn move_ember(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.extra.x, 0.0, v.extra.y); }
fn surface_ember(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }`,
});
