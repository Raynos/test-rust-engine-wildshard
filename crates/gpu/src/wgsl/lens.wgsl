// How bright the picture is, and how far the lens opens for it: `lens.rs`. After the lens of a city that was built before,
// which reads the light before the glow is added, as this does.
struct Reading {
  part: vec2f,       // of the light picture that is drawn on
  exposure: f32,     // times the light, before anything else
  key: f32,          // log2 of the brightness that it would like to see
  share: f32,        // of the way there that it opens or closes
  most: f32,         // stops that it opens or closes at most
  rates: vec2f,      // how much of its way it goes in this picture, opening and closing
}
@group(0) @binding(0) var light: texture_2d<f32>;
@group(0) @binding(1) var smooth_light: sampler;
@group(0) @binding(2) var<uniform> now: Reading;
// x = stops from the picture to the key, which follows slowly; y = what the light is multiplied by for it.
@group(0) @binding(3) var<storage, read_write> eye: vec2f;

const W = 16u;
const H = 10u;
var<workgroup> fields: array<vec2f, W * H>;

@compute @workgroup_size(W, H)
fn main(@builtin(local_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32) {
  let size = vec2f(f32(W), f32(H));
  let here = (vec2f(id.xy) + 0.5) / size;
  const taps = array(vec2f(-0.34, -0.16), vec2f(0.24, -0.31), vec2f(-0.21, 0.36), vec2f(0.31, 0.18));
  var sum = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let seen = textureSampleLevel(light, smooth_light, (here + taps[k] / size) * now.part, 0.0).rgb;
    sum += log2(clamp(dot(seen, vec3f(0.2126, 0.7152, 0.0722)) * now.exposure, 0.0006, 1.2));
  }
  let weight = 1.0 - 0.9 * length(here - 0.5);
  fields[i] = vec2f(sum * 0.25 * weight, weight);
  workgroupBarrier();
  // Every column adds up its own, and then one all of them: one alone for all fields would take three times as long.
  if (i < W) {
    var column = fields[i];
    for (var k = 1u; k < H; k++) { column += fields[k * W + i]; }
    fields[i] = column;
  }
  workgroupBarrier();
  if (i != 0u) { return; }
  var all = fields[0];
  for (var k = 1u; k < W; k++) { all += fields[k]; }
  // What is no number would stay for good: then it starts anew.
  let reads = now.key - all.x / all.y;
  let want = clamp(select(0.0, reads, abs(reads) < 100.0), -3.75, 3.75);
  let old = select(want, eye.x, abs(eye.x) < 100.0);
  let kept = mix(old, want, mix(now.rates.x, now.rates.y, smoothstep(-0.1, 0.1, old - want)));
  eye = vec2f(kept, exp2(clamp(kept * now.share, -now.most, now.most)));
}
