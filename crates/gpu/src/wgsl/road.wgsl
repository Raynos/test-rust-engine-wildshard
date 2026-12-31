// The ring road in the painted look: its lines, ruts and kerb stones, for where the zone's own shader isn't made. Only the engine's
// one program for that road has this (`wgsl::road`), so nothing else pays for it. The body is `surface_road_tar` in
// zones/roads/parts/shaders.ts, line for line but for the fine grain of the tar; a test in wgsl.rs holds the two together.

// The points' colour far away, where the zones' own shaders have faded out too. So no line jumps where they give way.
fn ws_road(v: Varying, p: PixelIn, live: f32) -> vec4f {
  if (live <= 0.0) { return v.baked; }
  return vec4f(mix(v.baked.rgb, ws_road_tar(p, ws_materials[v.ids.y].p[0].x), live), v.baked.a);
}
fn road_tar_line(at: f32, middle: f32, wide: f32, soft: f32) -> f32 {
  return clamp((wide * 0.5 + soft - abs(at - middle)) / (2.0 * soft), 0.0, 1.0) * min(1.0, wide / soft);
}
fn road_tar_dash(at: f32, every: f32, middle: f32, long: f32, soft: f32) -> f32 { return road_tar_line(at - floor(at / every) * every, middle, long, soft); }
fn ws_road_tar(p: PixelIn, is_round: f32) -> vec3f {
  let q = p.uv; let a = abs(q);
  let s = (abs(p.ddx_uv) + abs(p.ddy_uv)) * 0.5 + 1e-3;
  let n1 = 0.5; let n4 = 0.5;
  var ruts = 0.4;
  var yellow = 0.0; var white = 0.0;
  if (a.x > 90.0) {
    // A kerb: stones a metre and a quarter long, each of its own grey, with a dark joint between them.
    let stone = q.y / 1.25; let shade = ws_noise2(vec2f(floor(stone), 7.0)); let joint = road_tar_line(fract(stone) * 1.25, 0.0, 0.03, s.y) + road_tar_line(fract(stone) * 1.25, 1.25, 0.03, s.y);
    let grey = vec3f(0.323, 0.332, 0.314) * (0.72 + 0.4 * shade) * (0.9 + 0.2 * n4) * (1.0 - 0.6 * joint);
    return grey;
  }
  if (is_round < 0.5) {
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
  return c;
}
