const NEARLY_NOTHING = 1e-20;
// How far the root of the light may bend from one texel of the small picture to the next, where it still serves: about 2 of 255 levels.
const SKY_BENDS = 0.006;

// Fills the open sky from a smaller picture, which the skies' own shaders drew just before in their shares. Only where that
// is smooth, so that nobody sees that it is smaller. It writes a depth a little above nothing there, so the skies that are
// drawn after it, where the depth is still nothing, work out the rest in full: the sun, stars, the edge of a cloud, far mountains.
// So a small picture may cost time but not looks.
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, NEARLY_NOTHING, 1.0);
}

// Catmull-Rom, without the corners, as in tone.wgsl.
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = at.xy / SKY_SMALLER - 0.5;
  let first = floor(p);
  // At the edge of the picture nothing says how the light goes on.
  if (any(first < vec2f(1.0)) || any((first + 2.5) * SKY_SMALLER >= ws_frame.screen.xy)) { discard; }
  let f = p - first;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let x = vec4f(w0.x, w1.x, w2.x, w3.x);
  let y = vec4f(w0.y, w1.y, w2.y, w3.y);
  var root: array<vec3f, 16>;
  var sum = vec4f(0.0);
  for (var i = 0; i < 16; i++) {
    let to = vec2i(i & 3, i >> 2u);
    if ((to.x == 0 || to.x == 3) && (to.y == 0 || to.y == 3)) { continue; }
    let c = textureLoad(ws_sky_picture, vec2i(first) + to - 1, 0).rgb;
    let low = c / (1.0 + max(c.r, max(c.g, c.b)));
    root[i] = sqrt(low);
    sum += vec4f(low, 1.0) * (x[to.x] * y[to.y]);
  }
  var bends = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let i = 5 + (k & 1) + (k >> 1u) * 4;
    bends = max(bends, abs(root[i - 1] + root[i + 1] - 2.0 * root[i]));
    bends = max(bends, abs(root[i - 4] + root[i + 4] - 2.0 * root[i]));
  }
  if (!(max(bends.r, max(bends.g, bends.b)) < SKY_BENDS)) { discard; }
  let low = max(sum.rgb / sum.a, vec3f(0.0));
  return vec4f(low / max(1.0 - max(low.r, max(low.g, low.b)), 1e-4), ws_frame.blend.z);
}
