// The grey city: storeys of 3 m, windows of which one in six burns, and a net of 3 m on every floor, so that one sees how large things are. Until there are lamps, everything glows a little by itself.
import { shader } from '../shaders/common.ts';

const WINDOWS = /* wgsl */ `
fn @chance(v: vec3f) -> f32 { let q = fract(v * vec3f(.1031, .1030, .0973)); let r = q + dot(q, q.yzx + 33.33); return fract((r.x + r.y) * r.z); }
/** Which window a place on a wall belongs to, and where in it: 3 m along and 3 m up. */
fn @wall(p: PixelIn) -> vec4f {
  let side = abs(p.nrm.x) > abs(p.nrm.z);
  let at = vec2f(select(p.pos.x, p.pos.z, side), p.pos.y + 252.0) / 3.0;
  return vec4f(floor(at), fract(at));
}
fn @burns(w: vec4f, n: vec3f) -> f32 { return step(@chance(vec3f(w.xy, 7.0 + dot(round(n * 2.0), vec3f(3.0, 0.0, 11.0)))), .165); }
fn @glass(w: vec4f, soft: vec2f) -> f32 {
  let g = clamp((w.zw - vec2f(.3, .28)) / soft + .5, vec2f(0.0), vec2f(1.0)) * clamp((vec2f(.7, .76) - w.zw) / soft + .5, vec2f(0.0), vec2f(1.0));
  return g.x * g.y;
}
fn @soft(p: PixelIn) -> vec2f { return vec2f(length(vec2f(length(p.ddx_pos.xz), length(p.ddy_pos.xz))), abs(p.ddx_pos.y) + abs(p.ddy_pos.y)) / 3.0 + .02; }`;

export const wall = shader({
  name: 'wall',
  code: WINDOWS + /* wgsl */ `
fn surface_wall(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm;
  if (abs(n.y) > .5) {
    let q = abs(fract(p.pos.xz / 3.0 - .5) - .5) * 3.0;
    let line = (1.0 - smoothstep(.02, .07 + p.dist * .002, min(q.x, q.y))) * (1.0 - smoothstep(40.0, 120.0, p.dist));
    return Surface(p.col.rgb * (1.0 - line * .35), 1.0, n, .9, p.col.rgb * (.12 - line * .05), 0.0, 0.0);
  }
  // What the cook bakes for far away (there no pixel has a place) keeps the windows' mean light, and far_wall lays it out in windows again.
  let near = 1.0 - step(200.0, p.dist) * step(p.px.x + p.px.y, 0.0);
  let homes = step(-190.0, p.pos.y);
  let w = @wall(p);
  let glass = @glass(w, @soft(p)) * near * homes;
  let on = @burns(w, n);
  let sill = (1.0 - smoothstep(.02, .06, w.w)) * near * (1.0 - smoothstep(60.0, 160.0, p.dist));
  let warm = mix(vec3f(1.5, .85, .36), vec3f(.75, .95, 1.1), step(.82, @chance(vec3f(w.yx, 3.0))));
  return Surface(mix(p.col.rgb * (1.0 - sill * .3), vec3f(.03, .035, .05), glass), 1.0, n, .9, p.col.rgb * (.12 - glass * .1) + warm * glass * on + vec3f(.05, .031, .015) * (1.0 - near) * homes, 0.0, 0.0);
}
fn far_wall(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let w = @wall(p);
  let on = @glass(w, @soft(p)) * @burns(w, p.nrm);
  let warm = vec3f(16.0, 12.0, 7.0);
  let mean = .0317;
  let up = abs(p.nrm.y) > .5 || p.pos.y < -190.0;
  return Far(vec3f(0.0), select(mix((1.0 - warm * mean) / (1.0 - mean), warm, on), vec3f(1.0), up), 0.0);
}`,
});
export const plainly = shader({
  name: 'plainly',
  code: /* wgsl */ `
fn surface_plainly(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 1.0, p.nrm, .9, p.col.rgb * .12, 0.0, 0.0); }`,
});
