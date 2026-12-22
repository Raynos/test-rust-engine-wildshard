// The noise every zone shader may call, and the plain sky. crates/gpu puts this very file in front
// of each group, and the CPU evaluator runs it too, so the two can't drift. Don't move or rename
// anything here without changing crates/gpu. Noise is 0 to 1.

fn ws_pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn ws_unit(h: u32) -> f32 { return f32(h >> 8u) * 5.9604644775390625e-8; }
// A number's own box, 1/4096 wide and centred on it, so rounding can't change its hash.
fn ws_cell(p: f32) -> u32 { return bitcast<u32>(i32(floor(p * 4096.0 + 0.5))); }

fn ws_hash2(p: vec2f) -> f32 { return ws_unit(ws_pcg(ws_cell(p.x) + ws_pcg(ws_cell(p.y)))); }
fn ws_hash3(p: vec3f) -> f32 { return ws_unit(ws_pcg(ws_cell(p.x) + ws_pcg(ws_cell(p.y) + ws_pcg(ws_cell(p.z))))); }

fn ws_corner2(i: vec2i, y: u32) -> f32 { return ws_unit(ws_pcg(bitcast<u32>(i.x) + y)); }
fn ws_noise2(p: vec2f) -> f32 {
  let c = floor(p);
  let f = p - c;
  let u = f * f * (3.0 - 2.0 * f);
  let i = vec2i(c);
  let y0 = ws_pcg(bitcast<u32>(i.y));
  let y1 = ws_pcg(bitcast<u32>(i.y + 1));
  let lo = mix(ws_corner2(i, y0), ws_corner2(i + vec2i(1, 0), y0), u.x);
  let hi = mix(ws_corner2(i, y1), ws_corner2(i + vec2i(1, 0), y1), u.x);
  return mix(lo, hi, u.y);
}
fn ws_noise3(p: vec3f) -> f32 {
  let c = floor(p);
  let f = p - c;
  let u = f * f * (3.0 - 2.0 * f);
  let i = vec3i(c);
  let z0 = ws_pcg(bitcast<u32>(i.z));
  let z1 = ws_pcg(bitcast<u32>(i.z + 1));
  let y = bitcast<u32>(i.y);
  let y00 = ws_pcg(y + z0);
  let y10 = ws_pcg(y + 1u + z0);
  let y01 = ws_pcg(y + z1);
  let y11 = ws_pcg(y + 1u + z1);
  let a = i.xy;
  let b = i.xy + vec2i(1, 0);
  let near = mix(mix(ws_corner2(a, y00), ws_corner2(b, y00), u.x), mix(ws_corner2(a, y10), ws_corner2(b, y10), u.x), u.y);
  let far = mix(mix(ws_corner2(a, y01), ws_corner2(b, y01), u.x), mix(ws_corner2(a, y11), ws_corner2(b, y11), u.x), u.y);
  return mix(near, far, u.z);
}
// Up to 8 octaves, each half as strong and about twice as fine, scaled back to 0 to 1.
fn ws_fbm2(p: vec2f, octaves: i32) -> f32 {
  var q = p;
  var sum = 0.0;
  var weight = 0.5;
  var total = 0.0;
  for (var i = 0; i < 8; i++) {
    let on = select(0.0, weight, i < octaves);
    sum += on * ws_noise2(q);
    total += on;
    q = vec2f(1.616 * q.x + 1.212 * q.y, 1.616 * q.y - 1.212 * q.x) + vec2f(17.1, 9.2);
    weight *= 0.5;
  }
  return sum / max(total, 1e-6);
}

// The space's plain sky in a direction. ws_screen returns this where there is no picture to read.
fn ws_sky(zenith: vec3f, horizon: vec3f, ground: vec3f, dir: vec3f) -> vec3f {
  let up = 1.0 - pow(1.0 - clamp(dir.y, 0.0, 1.0), 3.0);
  let down = 1.0 - pow(1.0 - clamp(-dir.y, 0.0, 1.0), 6.0);
  return mix(mix(horizon, zenith, up), ground, down);
}
