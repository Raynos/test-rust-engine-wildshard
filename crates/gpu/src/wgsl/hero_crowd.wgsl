// Many bodies in one call. Here is what hero.wgsl and spirit.wgsl want to know of the body that they draw, which
// hero_own.wgsl says for a single one, and the entry points. It follows those two and hero_crowd_row.wgsl.

@group(1) @binding(0) var<uniform> crowd_kind: CrowdKind;
@group(1) @binding(1) var<storage, read> crowd_rows: array<CrowdRow>;
@group(1) @binding(2) var<storage, read> crowd_out: array<vec4f>;
@group(1) @binding(3) var<storage, read> crowd_light: array<HeroLight>;
// Who is drawn, one after another. Bits 0-8: the row; 9-16 its light; 17-23 and 24-30 from and to which part of the
// pattern, in 127ths; 31: it goes away while another comes.
@group(1) @binding(4) var<storage, read> crowd_order: array<u32>;

var<private> hero_light: HeroLight;
var<private> hero_bones_at: u32;
var<private> crowd_who: u32;

fn hero_bone(row: u32) -> vec4f { return crowd_out[hero_bones_at + row]; }
fn hero_paint(which: u32) -> vec4f { return crowd_kind.paints[min(which, 63u)]; }
// Its shadow would be smaller than a pixel on itself.
fn hero_unshaded(at: vec3f, soft: f32) -> f32 { return 1.0; }
fn hero_shown() -> f32 { return 1.0; }
fn hero_clear() -> f32 { return 1.0; }
fn hero_is_in_the_way(pos: vec3f, px: vec2f) -> bool { return false; }
fn hero_grain(px: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(px), vec2f(0.06711056, 0.00583715)))); }

// From the coarse body into the fine one, and from one body into another, it goes pixel by pixel in a pattern: that
// needs no order and nothing drawn twice.
fn hero_leaves_out(high: f32, px: vec2f) -> bool {
  let grain = hero_grain(px);
  let there = hero_there(high);
  return select(grain >= there, 1.0 - grain > there, hero.change.x > -50.0);
}
fn crowd_leaves_out(px: vec2f) -> bool {
  let grain = hero_grain(px) * 127.0;
  let to = f32((crowd_who >> 24u) & 127u);
  return grain < f32((crowd_who >> 17u) & 127u) || (to < 127.0 && grain >= to);
}

fn crowd_is(who: u32) {
  crowd_who = who;
  let at = who & 511u;
  let bones = u32(crowd_kind.low.w);
  let space = crowd_rows[at].place.x;
  hero.at = crowd_rows[at].at;
  hero.rel = crowd_rows[at].rel;
  hero.change = crowd_rows[at].change;
  hero.low = vec4f(crowd_kind.low.xyz, 1.0);
  hero.size = vec4f(crowd_kind.size.xyz, 1.0);
  hero.sun = vec4f(ws_zones[space].sun_dir.xyz, 1.0);
  hero.place = vec4u(space, 1u, 0u, 0u);
  hero.sky = vec4f(1.0, 0.0, 1.0, 0.0);
  hero_bones_at = crowd_first(at, bones);
}
// What only a pixel needs.
fn crowd_is_lit(who: u32) {
  crowd_is(who);
  let at = hero_bones_at + u32(crowd_kind.low.w) * 3u;
  hero.heart = vec4f(crowd_out[at].xyz, crowd_kind.heart.w);
  hero.face = vec4f(crowd_out[at + 1u].xyz, 0.0);
  hero_light = crowd_light[(who >> 9u) & 255u];
}

struct CrowdBody {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) finish: vec4f,
  @location(4) @interpolate(flat) paint: vec4f,
  @location(5) @interpolate(flat) who: u32,
}
@vertex fn vs_crowd(v: Corner, @builtin(instance_index) i: u32) -> CrowdBody {
  let who = crowd_order[i];
  crowd_is(who);
  let o = hero_vertex(v);
  return CrowdBody(o.clip, o.pos, o.nrm, o.uv, o.finish, o.paint, who);
}
@fragment fn fs_crowd(v: CrowdBody, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  crowd_is_lit(v.who);
  if (crowd_leaves_out(v.clip.xy)) { discard; }
  return hero_body(Body(v.clip, v.pos, v.nrm, v.uv, v.finish, v.paint), front);
}

struct CrowdSpirit {
  @builtin(position) @invariant clip: vec4f,
  @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) finish: vec3f, @location(4) rest: vec3f,
  @location(5) @interpolate(flat) part: f32,
  @location(6) @interpolate(flat) who: u32,
}
@vertex fn vs_crowd_spirit(v: Corner, @builtin(instance_index) i: u32) -> CrowdSpirit {
  let who = crowd_order[i];
  crowd_is(who);
  let o = spirit_vertex(v);
  return CrowdSpirit(o.clip, o.pos, o.nrm, o.uv, o.finish, o.rest, o.part, who);
}
fn crowd_spirit(v: CrowdSpirit) -> Spirit { return Spirit(v.clip, v.pos, v.nrm, v.uv, v.finish, v.rest, v.part); }
@fragment fn fs_crowd_spirit_depth(v: CrowdSpirit) -> SpiritDepth {
  crowd_who = v.who;
  hero.change = crowd_rows[v.who & 511u].change;
  if (crowd_leaves_out(v.clip.xy)) { discard; }
  return spirit_depth(crowd_spirit(v));
}
@fragment fn fs_crowd_spirit(v: CrowdSpirit, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  crowd_is_lit(v.who);
  return spirit_light(crowd_spirit(v), front, textureSample(hero_picture, hero_smooth, v.uv));
}

// ---- the soft spot under the feet: a round piece that lies on the ground and darkens it ----
struct Spot {
  @builtin(position) clip: vec4f,
  @location(0) at: vec2f,                         // 1 at its edge
  @location(1) @interpolate(flat) who: u32,
}
const SPOT = 0.62;
@vertex fn vs_crowd_spot(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Spot {
  let who = crowd_order[i];
  let row = crowd_rows[who & 511u];
  let ground = crowd_light[(who >> 9u) & 255u].water;
  let at = vec2f(f32((0x32u >> corner) & 1u), f32((0x2cu >> corner) & 1u)) * 2.0 - 1.0;
  // Longer along the board.
  let far = at * SPOT * select(vec2f(1.0), vec2f(0.75, 1.55), row.place.z == 1u);
  let c = row.at.w;
  let s = row.rel.w;
  let lies = vec2f(c * far.x + s * far.y, c * far.y - s * far.x);
  let down = select(0.0, ground.x - row.at.y, ground.w == 1.0);
  let pos = vec3f(lies.x, down + 0.015 + dot(lies, ground.yz), lies.y);
  var o: Spot;
  o.clip = ws_frame.view_proj * vec4f(pos + row.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.at = at;
  o.who = who;
  return o;
}
@fragment fn fs_crowd_spot(v: Spot) -> @location(0) vec4f {
  let row = crowd_rows[v.who & 511u];
  let light = crowd_light[(v.who >> 9u) & 255u];
  let r = length(v.at);
  let high = max(row.at.y - light.water.x, 0.0) * light.water.w;
  let part = f32((v.who >> 24u) & 127u) / 127.0;
  // Nothing where the ground isn't known, and less the higher one is.
  var k = part * light.water.w * exp(-high * 1.1) * (1.0 - smoothstep(0.75, 1.0, r)) * exp(-length(row.rel.xyz) / 160.0);
  let z = ws_zones[row.place.x];
  // Nor on ground that the haze of the zone one stands in has turned into sky. Asked at the feet, for all of it.
  var p: PixelIn;
  p.pos = row.at.xyz;
  p.dist = length(row.rel.xyz);
  p.view = -row.rel.xyz / max(p.dist, 1e-4);
  ws_beyond(vec3f(0.0), p, z);
  k *= 1.0 - ws_gone;
  let dark = 0.55 * exp(-r * r * 2.6);
  if (crowd_kind.heart.w == 0.0) { return vec4f(vec3f(1.0 - dark * k), 1.0); }
  // A spirit darkens less, and warms the ground at night.
  let lit = z.sun_col.rgb * light.light.x + z.amb_up.rgb * light.light.y;
  let glow = vec3f(1.0, 0.74, 0.42) * 0.12 * exp(-r * r * 1.4) / max(lit * max(z.sun_col.w, 1e-3), vec3f(0.04));
  return vec4f(1.0 + (min(glow, vec3f(1.6)) - dark * 0.6) * k, 1.0);
}
