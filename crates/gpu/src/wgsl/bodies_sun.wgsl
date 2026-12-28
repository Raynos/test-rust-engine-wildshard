// The shadows of whatever lives in a zone. The nearest are drawn as the sun sees them, each into a tile of one picture;
// `living_falls` lists every triangle of the zone that a shadow may fall on, once, with a bit for each body whose shadow
// that is; and those are drawn once more to darken what is there, as hero.wgsl does it for a single one. It follows
// hero_row.wgsl and hero_crowd_row.wgsl.

const SUNS = 32u;
const SUN_TILES = vec2u(8u, 4u);
const SUN_TILE = 128.0;     // pixels each way
const SUN_WIDE = 1.3;       // metres to each side of the middle of a body of the usual size
const SUN_MIDDLE = 1.0;
const SUN_BEFORE = 0.8;     // metres that a hand or a hat may reach towards the sun: nothing nearer to it lies in a shadow
const SUN_FAR = 54.0;       // from the eye there is none: `SUN_TO` in bodies.rs, and the longest shadow
const SUN_TEXEL = 0.0074;   // metres: a texel of the hero's picture, so that both are as soft

// `LivingSuns` in bodies.rs. `who`: the row, and the space << 16. `at`: the feet from the camera; w = how much of the shadow
// there is. `to`: the way to the sun; w = how large somebody is, and for a beast how large a person whose shadow needs as much
// room: `Form::shadow_of` in life.rs.
struct LivingSuns { many: vec4u, who: array<vec4u, 8>, at: array<vec4f, SUNS>, to: array<vec4f, SUNS> }
@group(1) @binding(11) var<uniform> living_suns: LivingSuns;

fn living_who(k: u32) -> u32 { return living_suns.who[k >> 2u][k & 3u]; }
// Across the tile, from -1 to 1, and metres behind the middle of the body. `pos` counts from the camera, as `at` does.
fn living_in_sun(k: u32, pos: vec3f) -> vec3f {
  let size = living_suns.to[k].w;
  let to = living_suns.to[k].xyz;
  let right = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(to.y) > 0.99), to));
  let d = pos - living_suns.at[k].xyz - vec3f(0.0, SUN_MIDDLE * size, 0.0);
  return vec3f(vec2f(dot(d, right), dot(d, cross(to, right))) / (SUN_WIDE * size), -dot(d, to));
}
