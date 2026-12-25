// The sea of cloud round the world. Only a line of sight that goes down and leaves the land behind meets it, so where
// no sky shows below the horizon it costs nothing. It hangs on places in the world and on the time, never on the zone or
// the pixel: so all skies that are blended at a border have the same heaps, and so has their small picture.
const SEA_TOP = -26.0;      // metres; the roads lie at 0
const SEA_ROAD = -1.0;      // metres; whatever passes deeper goes under the last road
const SEA_DEEP = 60.0;      // from there down to the deepest gaps, for an eye high above it
const SEA_FAR = 2600.0;     // metres in which 63% of it goes over into the sky at the horizon
const SEA_ENDS = 14000.0;   // from here on it is nothing but that sky
const SEA_SKY = 0.05;       // so far below the horizon, about 3 degrees, one still sees something of it

// How much there is of it in this direction, 0 to 1. Whoever dives under it with noclip loses it softly.
fn ws_sea_share(d: vec3f) -> f32 {
  if ((ws_frame.cam_cell.w & 8) == 0 || d.y >= 0.0) { return 0.0; }
  let over = ws_frame.cam_pos.y - SEA_TOP;
  if (over <= 0.0) { return 0.0; }
  if (all(ws_frame.world.xy < vec2f(0.0)) && all(ws_frame.world.zw > vec2f(0.0))) {
    // Out of the land only over its last road. Below that one looks from a zone that is open downwards, like Sky Reach,
    // and such a zone's sky has a sea of its own there. So the line between the two lies behind the road.
    let ends = select(ws_frame.world.xy, ws_frame.world.zw, d.xz > vec2f(0.0)) / select(d.xz, vec2f(1e-6), abs(d.xz) < vec2f(1e-6));
    if (ws_frame.cam_pos.y + d.y * min(abs(ends.x), abs(ends.y)) < SEA_ROAD) { return 0.0; }
  } else {
    let hit = d.xz * min(over / -d.y, 1e7);
    if (all(hit > ws_frame.world.xy) && all(hit < ws_frame.world.zw)) { return 0.0; }
  }
  return smoothstep(0.0, 4.0, over);
}
// Whether nothing is left of the zone's own sky there, only its one colour of the horizon.
fn ws_sea_hides(d: vec3f, share: f32) -> bool { return share >= 1.0 && -d.y >= SEA_SKY; }
// Where the zone's own sky is looked at instead: level, so that the sea ends in the sky that stands over it.
fn ws_sea_level(d: vec3f, share: f32) -> vec3f { return normalize(vec3f(d.x, min(d.y * (1.0 - share), -1e-5), d.z)); }

// Round heaps with creases between them, 0 to 1. What is finer than `wide`, a pixel's metres, goes over into its mean.
fn ws_sea_heaps(q: vec2f, size: f32, wide: f32) -> f32 {
  let clear = 1.0 - smoothstep(0.12, 0.4, wide / size);
  if (clear <= 0.0) { return 0.36; }
  let n = ws_noise2(q / size) * 2.0 - 1.0;
  return mix(0.36, sqrt(n * n + 0.004), clear);
}
fn ws_sea_broad(q: vec2f, wide: f32) -> f32 {
  let r = vec2f(0.8 * q.x + 0.6 * q.y, 0.8 * q.y - 0.6 * q.x);
  return 0.62 * ws_sea_heaps(q, 460.0, wide) + 0.38 * ws_sea_heaps(r + 71.0, 170.0, wide);
}
fn ws_sea_fine(q: vec2f, wide: f32) -> f32 {
  let r = vec2f(0.6 * q.x - 0.8 * q.y, 0.6 * q.y + 0.8 * q.x);
  return 0.66 * ws_sea_heaps(r, 62.0, wide) + 0.34 * ws_sea_heaps(q + 33.0, 24.0, wide);
}
// `sky` is the zone's own, in the direction `ws_sea_level`.
fn ws_sea(sky: vec3f, d: vec3f, share: f32, z: ZoneRow) -> vec3f {
  if (share <= 0.0) { return sky; }
  let down = max(-d.y, 1e-6);
  // Far off it goes over into the zone's one colour of the horizon. Its sky itself has towers, mountains and the sun
  // there, which would hang down as stripes, so only the last three degrees are that.
  let air = z.sky_horizon.rgb;
  let haze = mix(sky, air, smoothstep(0.0, SEA_SKY, down) * share);
  let over = ws_frame.cam_pos.y - SEA_TOP;
  let first = over / down;
  // The last degrees are haze from any height, or somebody on the road would see a hard line there.
  let near = exp(-first / SEA_FAR) * (1.0 - smoothstep(0.6 * SEA_ENDS, SEA_ENDS, first)) * smoothstep(0.0, 0.06, down);
  if (near <= 0.0) { return haze; }
  let pixel = 2.0 * length(ws_frame.up.xyz) * ws_frame.screen.w;
  let wide = first * pixel / down;
  let time = ws_frame.cam_pos.w;
  let eye = vec2f(ws_frame.cam_cell.xy) * CELL + ws_frame.cam_pos.xz - vec2f(2.6, 1.1) * time;
  // Heaps stand up: two steps towards where the line of sight really meets them. Close above them they are flat, for
  // there two steps would only smear them.
  let deep = min(SEA_DEEP, 0.35 * over) * smoothstep(0.0, 0.25, down);
  var t = first;
  for (var i = 0; i < 2; i++) { t = mix(t, (over + deep * (1.0 - ws_sea_broad(eye + d.xz * t, wide))) / down, 0.7); }
  let at = eye + d.xz * t;
  let broad = ws_sea_broad(at, wide);
  let small = ws_sea_fine(at + vec2f(0.9, -0.5) * time, wide);
  let high = broad + 0.3 * small;
  // Light from the side that the sun is on, and less of it down in the creases.
  let flat = z.sun_dir.xz / max(length(z.sun_dir.xz), 1e-3);
  let slope = broad - ws_sea_broad(at + flat * 38.0, wide);
  let lit = saturate(0.5 + slope * 2.2 + (small - 0.36) * 0.3) * smoothstep(0.08, 0.62, high);
  let sun = z.sun_col.rgb * max(z.sun_dir.y, 0.15);
  let tint = mix(vec3f(1.0), air / max(max(air.r, max(air.g, air.b)), 1e-4), 0.35);
  let bright = (sun + z.amb_up.rgb) * tint * (0.95 / PI) + air * 0.25;
  let shade = air * 0.55 + z.amb_up.rgb * (0.3 / PI);
  return mix(haze, mix(shade, bright, lit), near * share);
}
