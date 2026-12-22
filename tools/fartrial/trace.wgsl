// Walks a ray through the coverage tree, near to far, and adds up what it meets.
// Lengths inside a zone are in half metres, the size of the finest octant, from the low corner of its roots.
struct Far { size: vec4u, low: vec4f, high: vec4f, look: vec4f }   // roots a side, and where the root's words start; box of the zone in metres; look.x = pixels an octant may have, over the focal length
@group(FAR) @binding(0) var<uniform> far: Far;
@group(FAR) @binding(1) var<storage, read> pool: array<u32>;       // pages of 4,096: see `pages` in bake.rs
struct Got { light: vec3f, left: f32, first: f32, steps: u32 }
const TABLE = 16u;
const EACH = 3624u;
// The walk down is written out for each of the six levels, with a fixed place for each: a third faster than a loop.
// The count of children before one is seven masked sums, not a loop of up to seven. Both are Astra's.
fn block(run: u32, word: u32) -> u32 { return run + TABLE + (word >> 3u) * 9u; }
fn unpack(c: u32) -> vec3f { let s = vec3f(f32(c & 1023u), f32((c >> 10u) & 1023u), f32((c >> 20u) & 1023u)) / 1023.0; return s * s * 16.0; }
// How dense a word is along each axis, per half metre of its filled octants.
fn dense(w: u32, octant: f32) -> vec3f {
  let m = w & 255u;
  let wide = vec3f(f32(countOneBits((m | (m >> 1u)) & 0x55u)), f32(countOneBits((m | (m >> 2u)) & 0x33u)), f32(countOneBits((m | (m >> 4u)) & 0x0fu)));
  let cover = vec3f(f32((w >> 8u) & 31u), f32((w >> 13u) & 31u), f32((w >> 18u) & 31u)) / 31.0;
  let deep = f32(countOneBits(m)) / wide;
  return -log(1.0 - min(cover * 4.0 / wide, vec3f(.985))) / (deep * octant);
}
// `root` is the zone's first page. `start` is where the ray meets the zone's box, `before` how far that is from the eye, both in half metres.
fn walk(root: u32, start: vec3f, d: vec3f, len: f32, before: f32, got: ptr<function, Got>) {
  let inv = 1.0 / d;
  let up = d > vec3f(0.0);
  let whole = vec3i(far.size.xyz) * 64;
  var c = clamp(vec3i(floor(start)), vec3i(0), whole - 1);
  var t = 0.0;
  // Where the ray is at each level: the run of words, and which word of it.
  var runs: array<u32, 6>;
  var stack: array<u32, 6>;
  let advance = select(vec3i(-1), vec3i(0), up);
  let dir = select(vec3i(0), vec3i(1), up);
  var level = -1;
  for (var i = 0u; i < 600u; i++) {
    (*got).steps++;
    var bits = 6u;
    var hit = false;
    var w = 0u;
    if (level < 0) {
      let r = vec3u(c) >> vec3u(6u);
      let word = pool[root * 4096u + 512u + (r.y * far.size.z + r.z) * far.size.x + r.x];
      if (word > 0u) { runs[0] = root * 4096u + far.size.w; stack[0] = word - 1u; level = 0; }
    }
    let want = (before + t) * far.look.x;
    if (level == 0) {
      let b = block(runs[0], stack[0]);
      let nth = stack[0] & 7u;
      w = pool[b + 1u + nth];
      bits = 5u;
      let o = (vec3u(c) >> vec3u(5u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
      if (hit && want < 32.0) {
        var n = pool[b] + countOneBits(w & (bit - 1u));
        n += select(0u, countOneBits(pool[b + 1u] & 255u), nth >= 1u);
        n += select(0u, countOneBits(pool[b + 2u] & 255u), nth >= 2u);
        n += select(0u, countOneBits(pool[b + 3u] & 255u), nth >= 3u);
        n += select(0u, countOneBits(pool[b + 4u] & 255u), nth >= 4u);
        n += select(0u, countOneBits(pool[b + 5u] & 255u), nth >= 5u);
        n += select(0u, countOneBits(pool[b + 6u] & 255u), nth >= 6u);
        n += select(0u, countOneBits(pool[b + 7u] & 255u), nth >= 7u);
        let next = pool[runs[0] + n / EACH];
        if (next != 0u) {
          level = 1;
          runs[1] = next;
          stack[1] = n % EACH;
        }
      }
    }
    if (level == 1) {
      let b = block(runs[1], stack[1]);
      let nth = stack[1] & 7u;
      w = pool[b + 1u + nth];
      bits = 4u;
      let o = (vec3u(c) >> vec3u(4u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
      if (hit && want < 16.0) {
        var n = pool[b] + countOneBits(w & (bit - 1u));
        n += select(0u, countOneBits(pool[b + 1u] & 255u), nth >= 1u);
        n += select(0u, countOneBits(pool[b + 2u] & 255u), nth >= 2u);
        n += select(0u, countOneBits(pool[b + 3u] & 255u), nth >= 3u);
        n += select(0u, countOneBits(pool[b + 4u] & 255u), nth >= 4u);
        n += select(0u, countOneBits(pool[b + 5u] & 255u), nth >= 5u);
        n += select(0u, countOneBits(pool[b + 6u] & 255u), nth >= 6u);
        n += select(0u, countOneBits(pool[b + 7u] & 255u), nth >= 7u);
        let next = pool[runs[1] + n / EACH];
        if (next != 0u) {
          level = 2;
          runs[2] = next;
          stack[2] = n % EACH;
        }
      }
    }
    if (level == 2) {
      let b = block(runs[2], stack[2]);
      let nth = stack[2] & 7u;
      w = pool[b + 1u + nth];
      bits = 3u;
      let o = (vec3u(c) >> vec3u(3u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
      if (hit && want < 8.0) {
        var n = pool[b] + countOneBits(w & (bit - 1u));
        n += select(0u, countOneBits(pool[b + 1u] & 255u), nth >= 1u);
        n += select(0u, countOneBits(pool[b + 2u] & 255u), nth >= 2u);
        n += select(0u, countOneBits(pool[b + 3u] & 255u), nth >= 3u);
        n += select(0u, countOneBits(pool[b + 4u] & 255u), nth >= 4u);
        n += select(0u, countOneBits(pool[b + 5u] & 255u), nth >= 5u);
        n += select(0u, countOneBits(pool[b + 6u] & 255u), nth >= 6u);
        n += select(0u, countOneBits(pool[b + 7u] & 255u), nth >= 7u);
        let next = pool[runs[2] + n / EACH];
        if (next != 0u) {
          level = 3;
          runs[3] = next;
          stack[3] = n % EACH;
        }
      }
    }
    if (level == 3) {
      let b = block(runs[3], stack[3]);
      let nth = stack[3] & 7u;
      w = pool[b + 1u + nth];
      bits = 2u;
      let o = (vec3u(c) >> vec3u(2u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
      if (hit && want < 4.0) {
        var n = pool[b] + countOneBits(w & (bit - 1u));
        n += select(0u, countOneBits(pool[b + 1u] & 255u), nth >= 1u);
        n += select(0u, countOneBits(pool[b + 2u] & 255u), nth >= 2u);
        n += select(0u, countOneBits(pool[b + 3u] & 255u), nth >= 3u);
        n += select(0u, countOneBits(pool[b + 4u] & 255u), nth >= 4u);
        n += select(0u, countOneBits(pool[b + 5u] & 255u), nth >= 5u);
        n += select(0u, countOneBits(pool[b + 6u] & 255u), nth >= 6u);
        n += select(0u, countOneBits(pool[b + 7u] & 255u), nth >= 7u);
        let next = pool[runs[3] + n / EACH];
        if (next != 0u) {
          level = 4;
          runs[4] = next;
          stack[4] = n % EACH;
        }
      }
    }
    if (level == 4) {
      let b = block(runs[4], stack[4]);
      let nth = stack[4] & 7u;
      w = pool[b + 1u + nth];
      bits = 1u;
      let o = (vec3u(c) >> vec3u(1u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
      if (hit && want < 2.0) {
        var n = pool[b] + countOneBits(w & (bit - 1u));
        n += select(0u, countOneBits(pool[b + 1u] & 255u), nth >= 1u);
        n += select(0u, countOneBits(pool[b + 2u] & 255u), nth >= 2u);
        n += select(0u, countOneBits(pool[b + 3u] & 255u), nth >= 3u);
        n += select(0u, countOneBits(pool[b + 4u] & 255u), nth >= 4u);
        n += select(0u, countOneBits(pool[b + 5u] & 255u), nth >= 5u);
        n += select(0u, countOneBits(pool[b + 6u] & 255u), nth >= 6u);
        n += select(0u, countOneBits(pool[b + 7u] & 255u), nth >= 7u);
        let next = pool[runs[4] + n / EACH];
        if (next != 0u) {
          level = 5;
          runs[5] = next;
          stack[5] = n % EACH;
        }
      }
    }
    if (level == 5) {
      let b = block(runs[5], stack[5]);
      let nth = stack[5] & 7u;
      w = pool[b + 1u + nth];
      bits = 0u;
      let o = (vec3u(c) >> vec3u(0u)) & vec3u(1u);
      let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
      hit = (w & bit) != 0u;
    }
    let size = 1i << bits;
    let low = c & vec3i(-size);
    let face = low + dir * size;
    let side = (vec3f(face) - start) * inv;
    let next = min(side.x, min(side.y, side.z));
    if (hit) {
      let thick = abs(d) * dense(w, f32(size));
      let all = thick.x + thick.y + thick.z;
      let passes = exp(-all * max(0.0, min(next, len) - t));
      let p = root * 4096u + (w >> 24u) * 2u;
      let colour = mix(unpack(pool[p + 1u]), unpack(pool[p]), thick.y / max(all, 1e-6));
      if ((*got).first < 0.0) { (*got).first = before + t; }
      (*got).light += (*got).left * (1.0 - passes) * colour;
      (*got).left *= passes;
    }
    if (next >= len || (*got).left < .02) { return; }
    t = next;
    let old = c;
    let at = clamp(vec3i(start + d * t), low, low + size - 1);
    c = select(at, face + advance, side <= vec3f(next));
    if (any(vec3u(c) >= vec3u(whole))) { return; }
    let moved = old ^ c;
    let high = i32(firstLeadingBit(u32(moved.x | moved.y | moved.z)));
    level = 5 - high;
  }
}
// One zone whose middle stands at `at`, no further than `most`, metres.
fn through(root: u32, eye: vec3f, d: vec3f, at: vec3f, most: f32, got: ptr<function, Got>) {
  let a = (far.low.xyz + at - eye) / d;
  let b = (far.high.xyz + at - eye) / d;
  let near = max(0.0, max(min(a.x, b.x), max(min(a.y, b.y), min(a.z, b.z))));
  let end = min(most, min(max(a.x, b.x), min(max(a.y, b.y), max(a.z, b.z))));
  if (end <= near) { return; }
  let corner = floor(far.low.xyz / 32.0) * 32.0;
  walk(root, (eye - at - corner + d * near) * 2.0, d, (end - near) * 2.0, near * 2.0, got);
}
