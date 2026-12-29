// Draws the shadows of bodies: into the sun's picture, and then onto the ground. And the spot under their feet, which
// everybody has. It follows bodies.wgsl and bodies_sun.wgsl.

struct LivingTile { @builtin(position) clip: vec4f, @location(0) at: vec2f }
// The instance is the tile.
@vertex fn vs_living_sun(v: BodyCorner, @builtin(instance_index) k: u32) -> LivingTile {
  let row = living_who(k) & 511u;
  crowd_is(row);
  let pos = hero_skin(Corner(v.place, v.facing, v.uv, v.bones, v.weights, vec4f(0.0))).pos * crowd_rows[row].board.x;
  let at = living_in_sun(k, pos + living_suns.at[k].xyz).xy;
  let uv = living_uv(k, at * vec2f(0.5, -0.5) + 0.5);
  return LivingTile(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0), at);
}
@fragment fn fs_living_sun(v: LivingTile) -> @location(0) vec4f {
  // Nothing reaches the neighbour's tile.
  if (max(abs(v.at.x), abs(v.at.y)) > 0.98) { discard; }
  return vec4f(1.0);
}
fn living_uv(k: u32, uv: vec2f) -> vec2f {
  return (vec2f(vec2u(k % SUN_TILES.x, k / SUN_TILES.x)) + uv) / vec2f(SUN_TILES);
}

@group(1) @binding(12) var<storage, read> living_fallen: FallsOn;
@group(1) @binding(13) var living_cover: texture_2d<f32>;
@group(1) @binding(14) var living_smooth: sampler;

struct LivingGround {
  @builtin(position) @invariant clip: vec4f,
  @location(0) @interpolate(perspective, centroid) pos: vec3f,          // from the camera
  @location(1) @interpolate(perspective, centroid) nrm: vec3f,
  @location(2) @interpolate(perspective, centroid) light: vec2f,
  @location(3) @interpolate(flat) whose: u32,
}
@vertex fn vs_living_shade(@builtin(vertex_index) i: u32) -> LivingGround {
  let at = i / 3u * 4u;
  var o: LivingGround;
  o.clip = vec4f(2.0, 2.0, 2.0, 1.0);
  // More were found than there is room for.
  if (at + 4u > arrayLength(&living_fallen.corners)) { return o; }
  let index = living_fallen.corners[at + i % 3u];
  let seen = ws_seen[index >> 6u];
  let inst = ws_instances[seen.instance];
  let s = hero_corner(ws_cluster(seen.cluster), index & 63u, f32(seen.material >> 16u) / 65535.0, inst, hero_base(inst));
  o.clip = ws_frame.view_proj * vec4f(s.pos, 1.0);
  o.clip.z *= HERO_RAISED;
  o.pos = s.pos;
  o.nrm = s.nrm;
  o.light = s.light;
  o.whose = living_fallen.corners[at + 3u];
  return o;
}
// How much of the sun a body keeps from there: `soft` is so far apart, in parts of its tile.
fn living_covers(k: u32, at: vec2f, soft: f32) -> f32 {
  let uv = at * vec2f(0.5, -0.5) + 0.5;
  let texel = 0.5 / SUN_TILE;
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let to = clamp(uv + vec2f(f32(x), f32(y)) * soft, vec2f(texel), vec2f(1.0 - texel));
      sum += textureSampleLevel(living_cover, living_smooth, living_uv(k, to), 0.0).x;
    }
  }
  return sum / 9.0;
}
// Where two shadows lie over each other it is no darker than in one: what is there is multiplied by the least.
@fragment fn fs_living_shade(v: LivingGround) -> @location(0) vec4f {
  let n = normalize(v.nrm);
  let light = max(v.light, vec2f(0.0));
  var stays = vec3f(1.0);
  // The sun that is there, as in `fs_fallen`. All of them stand in one zone, so the first asks for the others too.
  var there = light.x;
  var asked = 0xffffffffu;
  for (var left = v.whose; left != 0u; left &= left - 1u) {
    let k = firstTrailingBit(left);
    let s = living_in_sun(k, v.pos);
    let side = max(abs(s.x), abs(s.y));
    // The tile knows no depth, and a large triangle reaches from behind somebody to far before them, where the sun shines.
    let before = SUN_BEFORE * living_suns.to[k].w;
    if (side >= 1.0 || s.z <= -before) { continue; }
    let space = living_who(k) >> 16u;
    if (space != asked) {
      asked = space;
      there = ws_sun(light.x, v.pos, n, space, 0u);
    }
    let z = ws_zones[space];
    let level = dot(living_suns.to[k].xyz, n);
    let sun = z.sun_col.rgb * max(level, 0.0) * there;
    let sky = mix(z.amb_down.rgb, z.amb_up.rgb, n.y * 0.5 + 0.5) * select(light.y, 1.0, z.light.x == 1.0);
    let gone = (1.0 - smoothstep(0.5 * HERO_LONG, HERO_LONG, s.z)) * smoothstep(0.0, 0.1, level) * (1.0 - smoothstep(0.85, 1.0, side))
      * smoothstep(-before, -0.6 * before, s.z);
    // The farther behind the body, the softer.
    let soft = (1.2 + max(s.z - 1.0, 0.0) * 0.9) * SUN_TEXEL / (2.0 * SUN_WIDE * living_suns.to[k].w);
    let shade = living_covers(k, s.xy, max(soft, 0.6 / SUN_TILE)) * gone * living_suns.at[k].w;
    stays = min(stays, 1.0 - sun * shade / max(sun + sky, vec3f(1e-4)));
  }
  return vec4f(stays, 1.0);
}

// ---- the soft spot, as in hero_crowd.wgsl, but wider: it has to show beside a skirt, and on ground that lights itself
const LIVING_SPOT = 0.9;
@vertex fn vs_living_spot(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Spot {
  let who = crowd_order[i];
  let row = crowd_rows[who & 511u];
  let ground = crowd_light[(who >> 9u) & 255u].water;
  let at = vec2f(f32((0x32u >> corner) & 1u), f32((0x2cu >> corner) & 1u)) * 2.0 - 1.0;
  let lies = at * LIVING_SPOT * row.board.x;
  let down = select(0.0, ground.x - row.at.y, ground.w == 1.0);
  var o: Spot;
  o.clip = ws_frame.view_proj * vec4f(vec3f(lies.x, down + 0.015 + dot(lies, ground.yz), lies.y) + row.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.at = at;
  o.who = who;
  return o;
}
@fragment fn fs_living_spot(v: Spot) -> @location(0) vec4f {
  let row = crowd_rows[v.who & 511u];
  let water = crowd_light[(v.who >> 9u) & 255u].water;
  let r = length(v.at);
  let high = max(row.at.y - water.x, 0.0) * water.w;
  let part = f32((v.who >> 24u) & 127u) / 127.0;
  var k = part * water.w * exp(-high * 1.1) * (1.0 - smoothstep(0.75, 1.0, r)) * exp(-length(row.rel.xyz) / 160.0);
  // Nor on ground that the haze of another zone has turned into sky, as in hero_crowd.wgsl.
  var p: PixelIn;
  p.pos = row.at.xyz;
  p.dist = length(row.rel.xyz);
  p.view = -row.rel.xyz / max(p.dist, 1e-4);
  ws_beyond(vec3f(0.0), p, ws_zones[row.place.x]);
  k *= 1.0 - ws_gone;
  return vec4f(vec3f(1.0 - 0.75 * exp(-r * r * 4.6) * k), 1.0);
}
