// Walks a ray through the coverage tree, near to far, and adds up what it meets.
// Lengths inside a zone are in half metres, the size of the finest octant, from the low corner of its roots.
struct Far { size: vec4u, low: vec4f, high: vec4f, look: vec4f }   // roots a side, and where the root's words start; box of the zone in metres; look.x = pixels an octant may have, over the focal length
@group(FAR) @binding(0) var<uniform> far: Far;
@group(FAR) @binding(1) var<storage, read> pool: array<u32>;       // pages of 4,096: see `pages` in bake.rs
struct Got { light: vec3f, left: f32, first: f32, steps: u32 }
const TABLE = 16u;
const EACH = 3624u;
// Where the ray is at each level: the run of words, and which word of it.
var<private> runs: array<u32, 6>;
var<private> stack: array<u32, 6>;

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
    if (level >= 0) {
      let want = (before + t) * far.look.x;
      for (;;) {
        let b = block(runs[level], stack[level]);
        let nth = stack[level] & 7u;
        w = pool[b + 1u + nth];
        bits = u32(5 - level);
        let o = (vec3u(c) >> vec3u(bits)) & vec3u(1u);
        let bit = 1u << (o.x | (o.y << 1u) | (o.z << 2u));
        if ((w & bit) == 0u) { break; }
        if (level == 5 || f32(1u << bits) <= want) { hit = true; break; }
        // The child is as many places along as there are octants before it, in this word and in those before it.
        var n = pool[b] + countOneBits(w & 255u & (bit - 1u));
        for (var k = 0u; k < nth; k++) { n += countOneBits(pool[b + 1u + k] & 255u); }
        let next = pool[runs[level] + n / EACH];
        if (next == 0u) { hit = true; break; }     // its page isn't here
        level++;
        runs[level] = next;
        stack[level] = n % EACH;
      }
    }
    let size = 1i << bits;
    let low = c & vec3i(-size);
    let side = (vec3f(low + select(vec3i(0), vec3i(size), up)) - start) * inv;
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
    let at = clamp(vec3i(floor(start + d * t)), low, low + size - 1);
    c = select(at, select(low - 1, low + size, up), side <= vec3f(next));
    if (any(c < vec3i(0)) || any(c >= whole)) { return; }
    let moved = old ^ c;
    let high = i32(firstLeadingBit(u32(moved.x | moved.y | moved.z)));
    level = select(min(level, 5 - high), -1, high > 5);
  }
}
// One zone whose middle stands at `at`, metres.
fn through(root: u32, eye: vec3f, d: vec3f, at: vec3f, got: ptr<function, Got>) {
  let a = (far.low.xyz + at - eye) / d;
  let b = (far.high.xyz + at - eye) / d;
  let near = max(0.0, max(min(a.x, b.x), max(min(a.y, b.y), min(a.z, b.z))));
  let end = min(max(a.x, b.x), min(max(a.y, b.y), max(a.z, b.z)));
  if (end <= near) { return; }
  let corner = floor(far.low.xyz / 32.0) * 32.0;
  walk(root, (eye - at - corner + d * near) * 2.0, d, (end - near) * 2.0, near * 2.0, got);
}
