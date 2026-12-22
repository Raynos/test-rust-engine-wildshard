// The asphalt with its lines, and the ground beside it. Lines are drawn from UVs in metres, so they stay sharp and turn with the piece.
// After the trailer's hub/modules/roads/ground.js at shard-showcase@65485a9eae81.
import { surface, wgsl, type SurfaceMaterial } from '@engine2/sdk';

const tar = wgsl({
  name: 'road_tar', params: { round: 0 },
  code: /* wgsl */ `
fn road_tar_line(at: f32, middle: f32, wide: f32, soft: f32) -> f32 {
  return clamp((wide * 0.5 + soft - abs(at - middle)) / (2.0 * soft), 0.0, 1.0) * min(1.0, wide / soft);
}
fn road_tar_dash(at: f32, every: f32, middle: f32, long: f32, soft: f32) -> f32 { return road_tar_line(at - floor(at / every) * every, middle, long, soft); }
fn surface_road_tar(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.uv; let a = abs(q);
  let s = (abs(p.ddx_uv) + abs(p.ddy_uv)) * 0.5 + 1e-3;
  let near = 1.0 - smoothstep(10.0, 60.0, p.dist);
  let n1 = ws_fbm2(q * 0.31, 3); let n4 = mix(0.5, ws_noise2(q * 41.0), near);
  var ruts = 0.4;
  var yellow = 0.0; var white = 0.0;
  if (a.x > 90.0) {
    // A kerb: stones a metre and a quarter long, each of its own grey, with a dark joint between them.
    let stone = q.y / 1.25; let shade = ws_noise2(vec2f(floor(stone), 7.0)); let joint = road_tar_line(fract(stone) * 1.25, 0.0, 0.03, s.y) + road_tar_line(fract(stone) * 1.25, 1.25, 0.03, s.y);
    let grey = vec3f(0.323, 0.332, 0.314) * (0.72 + 0.4 * shade) * (0.9 + 0.2 * n4) * (1.0 - 0.6 * joint);
    return Surface(grey, 1.0, p.nrm, 0.9, vec3f(0.0), 0.0, 0.0);
  }
  if ($round < 0.5) {
    if (a.x < 7.6) {
      ruts = 0.0;
      for (var k = 0; k < 4; k++) { let d = (a.x - (1.0 + 1.63 * f32(k))) / 0.42; ruts = max(ruts, exp(-d * d)); }
      yellow = road_tar_line(a.x, 0.17, 0.12, s.x);
      white = road_tar_line(a.x, 3.55, 0.12, s.x) * road_tar_dash(q.y - 5.0, 12.0, 1.5, 3.0, s.y);
      var side = road_tar_line(a.x, 7.0, 0.15, s.x);
      if (a.y < 4.0) { side *= road_tar_dash(q.y, 2.0, 0.5, 1.0, s.y); }
      white = max(white, side);
    } else { white = road_tar_line(a.y, 3.75, 0.15, s.y); }
  } else {
    let r = length(q); let far = max(a.x, a.y); let low = min(a.x, a.y); let t = max(s.x, s.y); let arm = step(18.5, r);
    yellow = road_tar_line(low, 0.17, 0.12, t) * arm;
    white = max(road_tar_line(low, 3.55, 0.12, t) * road_tar_dash(far, 12.0, 1.5, 3.0, t) * arm, road_tar_line(low, 7.0, 0.15, t) * step(16.0, r));
    if (low > 7.0) { white = max(white, road_tar_line(r, 15.0, 0.15, t)); }
    white = max(white, road_tar_line(r, 6.45, 0.15, t));
    white = max(white, road_tar_line(r, 10.75, 0.12, t) * road_tar_dash(atan2(q.y, q.x) * 10.75, 6.0, 1.5, 3.0, t));
    let way = select(vec2f(0.0, sign(q.y)), vec2f(sign(q.x), 0.0), a.x > a.y); let lane = dot(q, vec2f(way.y, -way.x));
    if (lane > 0.3 && lane < 7.0) { white = max(white, road_tar_line(far, 16.55, 0.3, t) * road_tar_dash(lane - 0.4, 0.9, 0.3, 0.6, t)); }
  }
  var c = mix(vec3f(0.030, 0.031, 0.034), vec3f(0.062, 0.061, 0.062), n1) * (0.72 + 0.56 * n4);
  c = mix(c, c * 0.72 + 0.004, ruts * 0.55);
  let worn = 0.55 + 0.45 * smoothstep(0.25, 0.6, ws_noise2(q * 2.3) * 0.5 + n4 * 0.5);
  c = mix(c, vec3f(0.62, 0.36, 0.045) * (0.75 + 0.35 * n4), yellow * worn * 0.92);
  c = mix(c, vec3f(0.60, 0.60, 0.56) * (0.75 + 0.35 * n4), white * worn * 0.9);
  return Surface(c, 1.0, p.nrm, 0.85, vec3f(0.0), 0.0, 0.0);
}`,
});
export const tarMaterial = (round: boolean): SurfaceMaterial => surface(tar, { round: round ? 1 : 0 }, { name: round ? 'asphalt, round' : 'asphalt' });

/** Gravel by the kerb that goes over into the land's own colour, which is the copy's tint. `uv.x` is metres from the road, or for a corner the nearer of two. */
const verge = wgsl({
  name: 'road_verge', params: { round: 0 },
  code: /* wgsl */ `
fn surface_road_verge(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz; let a = abs(p.uv); let near = 1.0 - smoothstep(12.0, 70.0, p.dist);
  let n0 = ws_fbm2(q * 0.045, 3); let n1 = ws_fbm2(q * 0.31, 3); let n3 = ws_noise2(q * 9.0); let n4 = mix(0.5, ws_noise2(q * 41.0), near);
  let out = select(a.x, min(a.x, a.y), $round > 0.5);
  let own = smoothstep(8.0, 20.0, out + (n0 - 0.5) * 9.0 + (n1 - 0.5) * 5.0);
  let grit = vec3f(0.185, 0.172, 0.155) * (0.62 + 0.5 * n1 + 0.28 * n3 + 0.3 * (n4 - 0.5));
  let land = p.col.rgb * (0.7 + 0.34 * n1 + 0.16 * ws_noise2(q * 2.3) + 0.2 * (n4 - 0.5));
  // Rock where it is too steep for anything to lie.
  let bed = ws_noise2(vec2f(p.pos.y * 1.3 + n1 * 2.0, (q.x + q.y) * 0.05));
  let rock = mix(vec3f(0.10, 0.075, 0.055), vec3f(0.30, 0.235, 0.175), bed * 0.7 + n3 * 0.3);
  let c = mix(mix(grit, land, own), rock, smoothstep(0.78, 0.6, p.nrm.y));
  return Surface(c, 1.0, p.nrm, 0.96, vec3f(0.0), 0.0, 0.0);
}`,
});
export const vergeMaterial = (round: boolean): SurfaceMaterial => surface(verge, { round: round ? 1 : 0 }, { name: round ? 'verge, round' : 'verge' });

const rock = wgsl({
  name: 'road_cliff',
  code: /* wgsl */ `
fn surface_road_cliff(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let along = p.pos.x + p.pos.z; let n = ws_fbm2(vec2f(along * 0.31, p.pos.y * 0.31), 3); let fine = ws_noise2(vec2f(along, p.pos.y) * 5.0);
  let bed = ws_noise2(vec2f(p.pos.y * 0.9 + n * 2.0, along * 0.05));
  let c = mix(vec3f(0.12, 0.095, 0.075), vec3f(0.34, 0.285, 0.225), bed * 0.7 + fine * 0.3);
  return Surface(mix(c, p.col.rgb * 0.6, 0.25), 1.0, p.nrm * select(-1.0, 1.0, p.front), 0.95, vec3f(0.0), 0.0, 0.0);
}`,
});
export const cliffMaterial = (): SurfaceMaterial => surface(rock, {}, { name: 'cliff', side: 'double' });
