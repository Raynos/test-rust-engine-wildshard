// The haze of a zone on what stands past its border, for low graphics: `wgsl::HAZE_READ` puts it where the whole `ws_beyond` of
// shade.wgsl stands. It is as thick as there. What is all but gone goes into the haze's colour, as the zone's own far things do.
// Only a haze so thick that nothing is seen across its zone gives the sky back there, `haze_at[i].w`: such a colour is far from
// the sky's, and all that stands around would stay as a flat shape.
fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  if (ws_frame.up.w == 0.0) { return color; }
  let look = -p.view;
  // The middle of the zone that this belongs to. What is a hazy zone's own has its haze already.
  let home = ws_frame.cam_pos.xz + look.xz * p.dist - p.pos.xz;
  if (ws_frame.up.w == 1.0 && all(abs(home - ws_frame.haze_at[0].xy) < vec2f(10.0))) { return color; }
  let over = 1.0 / select(look.xz, vec2f(1e-6), abs(look.xz) < vec2f(1e-6));
  var gone = 0.0;
  var hazy = vec3f(0.0);   // its light, after exposure
  // One but for the road between two such zones.
  for (var i = 0u; i < u32(ws_frame.up.w); i++) {
    let here = ws_frame.haze_at[i];
    if (all(abs(home - here.xy) < vec2f(10.0))) { continue; }
    // The part of the line of sight inside the zone's square.
    let sides = ws_frame.haze_sides[i];
    let a = sides.xy * over;
    let b = sides.zw * over;
    let into = min(a, b);
    let out = max(a, b);
    let from_there = max(max(into.x, into.y), 0.0);
    let way = min(min(out.x, out.y), p.dist) - from_there;
    if (way <= 0.0) { continue; }
    let haze = ws_frame.beyond[i];
    let y0 = ws_frame.cam_pos.y + look.y * from_there;
    let rise = look.y * way;
    let is_level = abs(rise) < 0.05;
    let thick = select((ws_haze_below(y0 + rise, haze.w) - ws_haze_below(y0, haze.w)) / select(rise, 1.0, is_level),
                       clamp(2.0 - 2.0 * y0 / haze.w, 0.0, 1.0), is_level);
    let depth = haze.y * max(0.0, way * thick - haze.z);
    // `ws_low_fog`, with a fraction for (1 - exp(-x)) / x.
    let valley = ws_frame.haze_low[i];
    var low = 0.0;
    if (valley.x > 0.0 && valley.y > 0.0) {
      let x = abs(rise) / valley.y;
      low = valley.x * way * exp(min(-min(y0, y0 + rise) / valley.y, 40.0)) / (1.0 + x * (0.5 + x / 12.0));
    }
    let to_sun = ws_frame.haze_sun[i];
    let left = ws_left(depth, low, to_sun.w);
    let fog = ws_frame.haze_light[i];
    let warm = ws_frame.haze_warm[i];
    var tint = fog.rgb;
    if (warm.w > 0.0) {
      // In place of pow(toward, warm.w).
      let t = max(1.0 - (1.0 - dot(look, to_sun.xyz)) * warm.w * 0.125, 0.0);
      let tt = t * t;
      tint = mix(tint, warm.rgb, tt * tt * tt * tt);
    }
    tint *= fog.w;
    if (here.w > 0.0 && left < 0.015) {
      // As in the whole one, with the same bend for the disc of a sun or moon.
      let clip = ws_frame.view_proj * vec4f(look * p.dist, 1.0);
      let sky = ws_sky_behind((vec2f(clip.x, -clip.y) / max(clip.w, 1e-6) * 0.5 + 0.5) * ws_frame.screen.xy).rgb;
      let brightest = max(tint.r, max(tint.g, tint.b)) * max(2.0, 0.002 / max(left, 1e-6));
      let more = max(sky.r, max(sky.g, sky.b)) / max(brightest, 1e-6);
      tint = mix(tint, sky / sqrt(sqrt(1.0 + min(more * more * more * more, 1e30))), 1.0 - smoothstep(0.002, 0.015, left));
    }
    let part = haze.x * (1.0 - left);
    gone += part;
    hazy += part * tint;
  }
  if (gone <= 0.0) { return color; }
  ws_gone = min(gone, 1.0);
  if (ws_adds) { return color * (1.0 - ws_gone); }
  // Whoever calls this multiplies by the exposure of its own zone afterwards. Haze and sky have theirs already.
  return color * (1.0 - ws_gone) + hazy / max(z.sun_col.w, 1e-6);
}
