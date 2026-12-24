// One body with buffers of its own: its row, its light, and its picture as the sun sees it. hero_crowd.wgsl says the same
// for one of many. hero.wgsl and spirit.wgsl follow, and draw both.

@group(1) @binding(0) var<uniform> hero: HeroRow;
@group(1) @binding(1) var<uniform> hero_light: HeroLight;
@group(2) @binding(2) var hero_shadow: texture_depth_2d;
@group(2) @binding(3) var hero_nearer: sampler_comparison;

fn hero_bone(row: u32) -> vec4f { return hero.bones[row]; }
fn hero_paint(which: u32) -> vec4f { return hero.paints[min(which, 63u)]; }

const HERO_TEXEL = 1.0 / 512.0;
// How much sun passes the body: 1 where nothing is in between. `soft` in texels.
fn hero_unshaded(at: vec3f, soft: f32) -> f32 {
  let uv = vec2f(at.x, -at.y) * 0.5 + 0.5;
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      sum += textureSampleCompareLevel(hero_shadow, hero_nearer, uv + vec2f(f32(x), f32(y)) * soft * HERO_TEXEL, at.z);
    }
  }
  return sum / 9.0;
}
// Fades in a pattern, so that it needs no order.
fn hero_grain(px: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(px), vec2f(0.06711056, 0.00583715)))); }
fn hero_shown() -> f32 { return hero.low.w; }
// Where a sail would hide whoever the camera follows one sees through it, in the same pattern: all round them, as far
// as the tangents of these angles, and whatever is right before the lens. So much of it is left.
const HERO_HOLE = vec2f(0.17, 0.36);
const HERO_VEIL = 0.12;
fn hero_is_in_the_way(pos: vec3f, px: vec2f) -> bool {
  let c = hero.clear;
  if (c.w <= 0.0 || pos.y < c.w) { return false; }
  let far = max(length(c.xyz), 0.01);
  let at = pos + hero.rel.xyz;
  let along = dot(at, c.xyz) / far;
  let aside = length(at - c.xyz * (along / far));
  let before = 1.0 - smoothstep(far - 1.3, far - 0.3, along);
  let round = 1.0 - smoothstep(HERO_HOLE.x, HERO_HOLE.y, aside / max(along, 0.1));
  let open = before * max(round, 1.0 - smoothstep(1.5, 3.0, along));
  return hero_grain(px) >= 1.0 - open * (1.0 - HERO_VEIL);
}
// Others change into the ones of a crowd (`place.y`), and then a spirit has to do it in that pattern too. One's own
// gets clearer.
fn hero_clear() -> f32 { return select(hero.low.w, 1.0, hero.place.y == 1u); }
// Where it fades into another body it is drawn without a depth, after everything else: `fs_body_edge` and
// `fs_spirit_edge` do that.
fn hero_leaves_out(high: f32, px: vec2f) -> bool {
  return hero_there(high) < 1.0 || (hero.place.y == 1u && hero_grain(px) >= hero.low.w);
}
