// An eye that gets used to dark and bright, for zones that ask for one: `eye.rs`. How bright the picture is it measures now and
// then, and in every picture it goes a little of its way, so nobody sees a step. All brightness here is log2 of the light.
struct Reading {
  part: vec2f,       // of the light picture that is drawn on
  rates: vec2f,      // how much of its way it goes in this picture, opening and closing
  bright: vec3f,     // it closes when the picture is brighter than x, or the brightest eighth of it than y, down to z stops
  measures: f32,     // 1: this picture is measured. 0: the last reading counts on
  dark: vec3f,       // it opens when the picture is darker than x, as long as its brightest eighth stays under y, up to z stops
  lens: f32,         // over 0: a lens goes on from here, which goes this share of its way
}
@group(0) @binding(0) var light: texture_2d<f32>;
@group(0) @binding(1) var smooth_light: sampler;
@group(0) @binding(2) var<uniform> now: Reading;
// x = for `now.lens`, the stops as lens.wgsl keeps them; y = what the light is multiplied by, and 0 before the first time;
// zw = the last reading: the picture, and its brightest eighth.
@group(0) @binding(3) var<storage, read_write> eye: vec4f;

const W = 16u;
const H = 10u;
const ALL = W * H;
var<workgroup> fields: array<f32, ALL>;
var<workgroup> sums: array<vec3f, ALL>;

@compute @workgroup_size(W, H)
fn main(@builtin(local_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32) {
  if (now.measures > 0.0) {
    let size = vec2f(f32(W), f32(H));
    let here = (vec2f(id.xy) + 0.5) / size;
    const taps = array(vec2f(-0.34, -0.16), vec2f(0.24, -0.31), vec2f(-0.21, 0.36), vec2f(0.31, 0.18));
    var sum = 0.0;
    for (var k = 0u; k < 4u; k++) {
      let seen = textureSampleLevel(light, smooth_light, (here + taps[k] / size) * now.part, 0.0).rgb;
      // A lamp or the sun's disc is a point and not the place: it counts as a bright wall, no more.
      sum += log2(clamp(dot(seen, vec3f(0.2126, 0.7152, 0.0722)), 0.001, 8.0));
    }
    let own = sum * 0.25;
    fields[i] = own;
    workgroupBarrier();
    var brighter = 0u;
    for (var k = 0u; k < ALL; k++) { brighter += u32(fields[k] > own || (fields[k] == own && k < i)); }
    // One looks at the middle: it counts double.
    let weight = select(1.0, 2.0, all(id.xy >= vec2u(4u, 2u)) && all(id.xy < vec2u(12u, 8u)));
    sums[i] = vec3f(own * weight, weight, select(0.0, own, brighter < ALL / 8u));
    workgroupBarrier();
    if (i < W) {
      var column = sums[i];
      for (var k = 1u; k < H; k++) { column += sums[k * W + i]; }
      sums[i] = column;
    }
    workgroupBarrier();
  }
  if (i != 0u) { return; }
  var seen = eye.zw;
  if (now.measures > 0.0) {
    var all_of_it = sums[0];
    for (var k = 1u; k < W; k++) { all_of_it += sums[k]; }
    let reads = vec2f(all_of_it.x / all_of_it.y, all_of_it.z / f32(ALL / 8u));
    // What is no number would stay for good.
    seen = select(seen, reads, abs(reads) < vec2f(100.0));
  }
  let closes = min(now.bright.x - seen.x, now.bright.y - seen.y);
  let opens = min(now.dark.x - seen.x, now.dark.y - seen.y);
  // Between the two it leaves the picture as it is.
  let want = clamp(clamp(0.0, min(opens, closes), closes), now.bright.z, now.dark.z);
  let old = select(0.0, log2(max(eye.y, 1e-3)), eye.y > 0.0);
  let kept = mix(old, want, select(now.rates.y, now.rates.x, want > old));
  eye = vec4f(select(0.0, kept / max(now.lens, 1e-3), now.lens > 0.0), exp2(kept), seen);
}
