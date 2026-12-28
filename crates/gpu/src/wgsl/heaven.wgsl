// The one sky of the whole world: the same blue, the same heaps of cloud in the same place, one sun. What a zone adds to it, a little of its own
// colours and its haze at the horizon, the client has worked out in `ws_frame.heaven`: heaven.rs in crates/client. It is light with every
// exposure in it, for the engine's own curve, wherever the camera is.
@group(0) @binding(23) var ws_clouds: texture_2d<f32>;   // roots of sunlight, skylight, haze before the cloud and cover; tools/shaders/heaven.ts

// The clouds in a direction: sunlight, skylight, haze, cover. `s`: how far apart two pixels look.
fn ws_heaps(d: vec3f, s: f32) -> vec4f {
  let flat = max(length(d.xz), 1e-4);
  // They stand on a ring 7 km away, which the wind moves past the eye.
  let at = d.xz / flat * 7000.0 - vec2f(2.2, 0.8) * ws_frame.heaven[0].w;
  let up = clamp(atan(d.y / flat * 7000.0 / max(length(at), 1.0)) * 0.63661977, 0.0, 1.0);
  let bow = sqrt(0.36 + 1.6 * up);
  let size = vec2f(textureDimensions(ws_clouds));
  let u = atan2(at.y, at.x) * 0.15915494 + 0.5;
  let v = clamp((bow - 0.6) * 1.25, 1.0 / size.y, 1.0 - 1.0 / size.y);
  let mip = log2(max(max(s * 0.079577 / max(flat, 0.05) * size.x, s * 0.31830989 / bow * size.y), 1.0));
  // Its sides meet behind one's back, and the sampler ends at the edge: so near them it looks from both.
  let x = u * size.x;
  let edge = exp2(ceil(mip));
  var k = textureSampleLevel(ws_clouds, ws_linear, vec2f(u, v), mip);
  if (x < edge || x > size.x - edge) {
    let other = textureSampleLevel(ws_clouds, ws_linear, vec2f(select(0.0, 1.0, x < edge), v), mip);
    k = mix(k, other, 0.5 - 0.5 * min(x, size.x - x) / edge);
  }
  // A grain that stands still on the cloud, as fine as the picture: without it a smooth grey belly shows the squares it was packed in.
  let light = max(k.rgb + (ws_noise2(vec2f(u, v) * size * 0.8) - 0.5) * vec3f(0.03, 0.03, 0.0), vec3f(0.0));
  return vec4f(light * light * vec3f(1.6, 1.6, 1.0), k.a * k.a);
}

fn ws_heaven(d: vec3f, s: f32) -> vec3f {
  let zenith = ws_frame.heaven[0].rgb;
  let horizon = ws_frame.heaven[1].rgb;
  let sun = ws_frame.heaven[3];
  let glow = ws_frame.heaven[4];
  let sd = max(dot(d, sun.xyz), 0.0);
  let az = dot(d.xz, sun.xz) / max(length(d.xz) * length(sun.xz), 1e-4) * 0.5 + 0.5;
  // Warm is only a belt at the horizon, below the sun: over it and beside it the sky stays blue.
  let down = 1.0 - clamp(d.y, 0.0, 1.0);
  let low = mix(horizon, ws_frame.heaven[2].rgb, pow(az, 16.0) * down * down * down);
  var c = mix(low, zenith, 1.0 - pow(down, 2.6));
  c += glow.rgb * (pow(sd, 20.0) * 0.16 + pow(sd, 90.0) * 0.5 + pow(sd, 1400.0) * 2.2);
  var cover = 0.0;
  if (d.y > 0.012) {
    let k = ws_heaps(d, s);
    let far = mix(c, low, 0.4);
    // Before the sun a cloud is thin and lets some of it through.
    c = mix(c, ws_frame.heaven[5].rgb * k.x + ws_frame.heaven[6].rgb * k.y + far * k.z + glow.rgb * (pow(sd, 60.0) * 0.5), k.a);
    cover = k.a;
  }
  c += glow.rgb * (smoothstep(0.99935, 0.99965, sd) * glow.w * (1.0 - cover));
  // The haze that the land goes over into lies along the horizon, and all is haze below it.
  let haze = ws_frame.heaven[7];
  let warm = ws_frame.heaven[8];
  let there = mix(haze.rgb, warm.rgb, pow(sd, max(warm.w, 1.0)));
  let thick = select(max(haze.w, smoothstep(0.0, 0.2, -d.y)), haze.w * exp(-d.y * ws_frame.heaven[1].w), d.y > 0.0);
  return mix(c, there, thick);
}
