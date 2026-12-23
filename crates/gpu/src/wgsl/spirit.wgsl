// A spirit: a body of light in place of one that is lit. First its depth, then its light over what is behind it,
// so nothing has to be sorted. packages/sdk/src/spirit-look.ts draws the same for the export's pictures: whoever
// changes one changes both. It follows hero.wgsl.

const SPIRIT_DEEP = vec3f(0.014, 0.052, 0.19);
const SPIRIT_BODY = vec3f(0.09, 0.33, 0.86);
const SPIRIT_PALE = vec3f(0.52, 0.8, 1.0);
const SPIRIT_ROSE = vec3f(1.0, 0.4, 0.34);
const SPIRIT_WARM = vec3f(1.0, 0.5, 0.16);
const SPIRIT_GOLD = vec3f(1.0, 0.76, 0.4);
const SPIRIT_VEIL = 0.34;
// The most light a head gives. What is over 1 gets a halo, and at night that of the hair would hide the face.
const SPIRIT_HEAD = 1.15;
// Parts, as a paint's w has them: `SPIRIT` in hero.ts, from 2 on.
const SPIRIT_SKIN = 2.0;
const SPIRIT_CLOTH = 3.0;
const SPIRIT_HAIR = 4.0;
const SPIRIT_EYE = 5.0;

struct Spirit {
  @builtin(position) @invariant clip: vec4f,
  @location(0) pos: vec3f,          // from the feet
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) finish: vec3f,
  @location(4) rest: vec3f,         // on the resting body
  @location(5) @interpolate(flat) part: f32,
}
@vertex fn vs_spirit(v: Corner) -> Spirit { return spirit_vertex(v); }
fn spirit_vertex(v: Corner) -> Spirit {
  let s = hero_skin(v);
  var o: Spirit;
  o.clip = ws_frame.view_proj * vec4f(s.pos + hero.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.pos = s.pos;
  o.nrm = s.nrm;
  o.uv = v.uv;
  o.finish = v.finish.xyz;
  o.rest = hero.low.xyz + vec3f(v.place.xyz) / 65535.0 * hero.size.xyz;
  o.part = hero_paint(v.place.w).w;
  return o;
}
struct SpiritDepth { @location(0) none: vec4f, @builtin(sample_mask) mask: u32 }
@fragment fn fs_spirit_depth(v: Spirit) -> SpiritDepth { return spirit_depth(v); }
fn spirit_depth(v: Spirit) -> SpiritDepth {
  let cover = textureSample(hero_picture, hero_smooth, v.uv).a;
  var o: SpiritDepth;
  o.none = vec4f(0.0);
  o.mask = 15u;
  if (v.part == SPIRIT_HAIR || v.part > SPIRIT_EYE) {
    // A strand is thinner than a pixel from a few metres on: it takes as many of the four samples as it covers.
    // Locks next to each other don't all take the same ones. A pixel of one sample is there from a third on.
    let some = u32(clamp(cover + 0.05, 0.0, 1.0) * 4.0 + 0.5);
    let one = select(8u, 2u, v.finish.x > 0.5);
    o.mask = select(select(select(select(0u, one, some >= 1u), one | 1u, some >= 2u), 15u ^ (10u - one), some >= 3u), 15u, some >= 4u);
    if (o.mask == 0u) { discard; }
  }
  if (hero_leaves_out(v.pos.y, v.clip.xy)) { discard; }
  return o;
}

fn spirit_hash(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn spirit_noise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let e = vec2f(0.0, 1.0);
  return mix(
    mix(mix(spirit_hash(i), spirit_hash(i + e.yxx), u.x), mix(spirit_hash(i + e.xyx), spirit_hash(i + e.yyx), u.x), u.y),
    mix(mix(spirit_hash(i + e.xxy), spirit_hash(i + e.yxy), u.x), mix(spirit_hash(i + e.xyy), spirit_hash(i + e.yyy), u.x), u.y), u.z);
}
// Threads that run from the heart out, `far` metres from it.
fn spirit_thread(rest: vec3f, far: f32, time: f32) -> f32 {
  let a = vec3f(rest.x * 56.0, far * 0.4 - time * 0.2, rest.z * 56.0);
  let n = spirit_noise(a) * 0.65 + spirit_noise(a * vec3f(2.3, 1.7, 2.3) + 7.0) * 0.35;
  return pow(1.0 - abs(n * 2.0 - 1.0), 15.0) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(far * 5.2 - time * 3.1), 3.0));
}
// Light, and w = how much it hides of what is behind it. The light is multiplied by that already.
fn spirit_glow(nv: f32, form: f32, mark: f32, heart: f32, face: f32, thin: f32, thread: f32) -> vec4f {
  let edge = (1.0 - nv) * (1.0 - nv) * (1.0 - nv);
  let band = smoothstep(0.25, 0.75, 1.0 - nv) * (1.0 - edge);
  let near = face * face;
  let heat = max(exp(-pow(heart / 0.122, 1.15)), 0.42 * exp(-near / 0.0049));
  let fire = exp(-heart * heart / 0.001156);
  let l = min(form * exp2(mark * 1.9), 2.2);
  let high = smoothstep(0.12, 0.95, l);
  var c = mix(mix(SPIRIT_DEEP, SPIRIT_BODY, high), SPIRIT_PALE, smoothstep(0.7, 1.5, l) * 0.8);
  // Blue, then rose, then amber, then gold, as you come to the heart.
  let warm = mix(mix(SPIRIT_ROSE, SPIRIT_WARM, smoothstep(0.22, 0.55, heat)), SPIRIT_GOLD, smoothstep(0.55, 1.0, heat)) * (0.25 + 1.1 * high);
  c = mix(c, warm, smoothstep(0.06, 0.5, heat) * 0.9) * 0.9 * (1.0 - 0.42 * band);
  c += mix(SPIRIT_PALE, SPIRIT_GOLD, smoothstep(0.05, 0.3, heat)) * thread * 0.3 * (0.25 + l);
  c += SPIRIT_GOLD * fire * 1.9 * (0.6 + 0.4 * l);
  let lit = (0.22 + 0.78 * smoothstep(0.25, 0.85, form)) * (1.0 - 0.85 * exp(-near / 0.002025));
  c += mix(SPIRIT_PALE, SPIRIT_GOLD, smoothstep(0.04, 0.35, heat) * 0.8) * edge * 2.6 * lit;
  c *= 1.0 + 0.35 * exp(-near / 0.005625);
  // A veil of pale light over all of it, which the film gets from its lens.
  let veil = mix(mix(vec3f(0.36, 0.8, 1.0), vec3f(1.0, 0.72, 0.8), smoothstep(0.02, 0.2, heat)), vec3f(1.0, 0.86, 0.46), smoothstep(0.2, 0.5, heat));
  c = mix(c, veil * (0.55 + 0.45 * form), SPIRIT_VEIL);
  let hides = mix(mix(0.74, 0.6, thin), 0.95, clamp(fire + 1.2 * heat, 0.0, 1.0));
  // It ends in light and not in a line: the last of it lets through what is behind.
  let rim = smoothstep(0.0, 0.34, nv);
  return vec4f(c * hides * (0.35 + 0.65 * rim), hides * rim);
}
// Paler to the tips, with a sheen where it bends.
fn spirit_hair(along: f32, bright: f32, form: f32, nv: f32) -> vec4f {
  let sheen = nv * nv * nv * bright;
  var c = mix(SPIRIT_DEEP * 2.4, SPIRIT_BODY * 1.05, 0.2 + 0.6 * bright);
  c = mix(c, SPIRIT_PALE, clamp(0.3 + 0.5 * sheen + 0.45 * along, 0.0, 1.0));
  c += mix(SPIRIT_PALE, SPIRIT_GOLD, 0.3) * (0.35 * sheen + 0.5 * pow(along, 2.5));
  return vec4f(c * (0.45 + 0.75 * form), mix(0.95, 0.75, along));
}
// A wide iris that is lit from below, a deep pupil and one spark, all as faint as the rest of the face.
fn spirit_eye(at: vec2f) -> vec3f {
  let r = length(at);
  let k = asin(min(r, 1.0)) / 0.68;
  let low = 0.5 - 0.5 * at.y / max(r, 1e-3);
  var iris = mix(vec3f(0.014, 0.085, 0.3), mix(vec3f(0.06, 0.31, 0.8), SPIRIT_GOLD * 0.7, (1.0 - smoothstep(0.46, 0.78, k)) * 0.7), low);
  iris = mix(iris, SPIRIT_DEEP * 0.25, smoothstep(0.74, 1.0, k));
  let c = mix(SPIRIT_DEEP * 0.08, mix(iris, vec3f(0.62, 0.6, 0.76), smoothstep(0.95, 1.12, k)), smoothstep(0.33, 0.43, k)) * mix(1.0, 0.55, smoothstep(0.16, 0.5, at.y));
  let spark = 1.0 - smoothstep(0.1, 0.17, length(at - vec2f(0.17, 0.22)));
  return mix(c, vec3f(0.5, 0.52, 0.8), 0.42) + vec3f(1.0, 0.95, 0.84) * 1.2 * spark;
}

// The film's colours are those on the screen, and the last step of a frame (`aces` in tone.wgsl) makes strong ones pale.
// This is the light that comes out of it as `c`: that step backwards, up to nine tenths of white.
fn spirit_shown(c: vec3f) -> vec3f {
  let y = min(mat3x3f(0.64304, 0.05927, 0.00596, 0.31119, 0.93144, 0.06393, 0.04578, 0.00929, 0.93012) * c, vec3f(0.9));
  let a = 1.0 - 0.983729 * y;
  let b = 0.4329510 * y - 0.0245786;
  let v = (b + sqrt(b * b + 4.0 * a * (0.000090537 + 0.238081 * y))) / (2.0 * a);
  return max(mat3x3f(1.05884, -0.08822, -0.0218, -0.40547, 0.69615, -0.09746, -0.05338, -0.00793, 0.71926) * v, vec3f(0.0));
}

@fragment fn fs_spirit(v: Spirit, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  return spirit_light(v, front, textureSample(hero_picture, hero_smooth, v.uv));
}
// Where another body takes its place.
@fragment fn fs_spirit_edge(v: Spirit, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let seen = textureSample(hero_picture, hero_smooth, v.uv);
  let there = hero_there(v.pos.y);
  if (there <= 0.0 || there >= 1.0) { discard; }
  return spirit_light(v, front, seen) * (there * select(1.0, seen.a, v.part == SPIRIT_HAIR || v.part > SPIRIT_EYE));
}
fn spirit_light(v: Spirit, front: bool, seen: vec4f) -> vec4f {
  let z = ws_zones[hero.place.x];
  let to_eye = -(v.pos + hero.rel.xyz);
  let dist = length(to_eye);
  let view = to_eye / max(dist, 1e-4);
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), view));
  let hair = v.part == SPIRIT_HAIR;
  var n = normalize(v.nrm);
  // A lock has one outer side, whichever way its card lies. Cloth has two, and in a crease a normal may lean away.
  if (!hair && v.part == SPIRIT_CLOTH && !front) { n = -n; }
  let turn = dot(n, view);
  if (!hair && turn < 0.0) { n = normalize(n - view * turn); }
  let facing = vec3f(dot(n, side), dot(n, cross(view, side)), dot(n, view));
  let round = 0.5 + 0.5 * dot(facing, vec3f(0.4208, 0.6613, 0.6212));
  let form = 0.1 + 0.9 * round * (round * 0.35 + 0.65);
  let nv = clamp(abs(facing.z), 0.0, 1.0);

  // How far the line of sight passes by the heart, over the height of the body.
  let heart = length(cross(view, hero.heart.xyz + hero.rel.xyz)) / hero.heart.w;
  let far = v.uv.x * 1.6;
  var c: vec4f;
  if (hair) {
    c = spirit_hair(v.finish.y, seen.r, form, nv);
  } else if (v.part > SPIRIT_EYE) {
    c = vec4f(0.5, 0.36, 0.5, 0.95);
  } else if (v.part == SPIRIT_EYE) {
    c = vec4f(spirit_eye(v.uv * 2.0 - 1.0), 1.0);
  } else if (v.part == SPIRIT_CLOTH) {
    let thread = spirit_thread(v.rest, far, ws_frame.cam_pos.w);
    c = spirit_glow(nv, max(form, select(0.5, 0.45, front)), max((v.finish.x - 0.5) * 1.2, -0.22), heart, 9.0, 0.25, thread * 0.25);
    // A woven edge: two pale lines along the hem.
    let d = v.finish.y * 0.25;
    let hem = smoothstep(0.016, 0.019, d) * (1.0 - smoothstep(0.026, 0.029, d))
      + 0.6 * smoothstep(0.033, 0.035, d) * (1.0 - smoothstep(0.037, 0.039, d)) + 0.5 * (1.0 - smoothstep(0.002, 0.008, d));
    c += vec4f(mix(SPIRIT_PALE, SPIRIT_GOLD, 0.35) * hem * 0.42 * (0.4 + form), 0.0);
  } else {
    let skull = v.finish.z;
    let middle = length(cross(view, hero.face.xyz + hero.rel.xyz)) / hero.heart.w;
    let face = mix(9.0, middle, smoothstep(0.2, 0.6, skull));
    // No edges in the middle of a face or under a jaw.
    let soft = mix(nv, max(nv, 0.55), skull * max(1.0 - smoothstep(-0.45, 0.1, facing.y), exp(-middle * middle / 0.0012)));
    let thin = 1.0 - smoothstep(0.06, 0.5, v.finish.y);
    let thread = spirit_thread(v.rest, far, ws_frame.cam_pos.w);
    c = spirit_glow(soft, form, (v.finish.x - 0.5) * mix(2.0, 1.5, skull), heart, face, thin * (1.0 - skull), thread * (1.0 - 0.8 * skull));
    c = mix(c * mix(1.0, 1.25, skull), spirit_hair(0.1, 0.55, form, nv), v.uv.y);
    c.w = min(c.w, 1.0);
  }
  // The sun catches the side that is turned to it.
  let sun = z.sun_col.rgb * z.sun_col.w * hero_gets().x;
  c += vec4f(SPIRIT_GOLD * sun * (0.05 * pow(1.0 - nv, 2.4) * smoothstep(-0.1, 0.7, dot(n, z.sun_dir.xyz)) * c.w), 0.0);

  c += vec4f(hero_seam(v.pos.y) * c.w, 0.0);

  let head = select(select(v.finish.z, 1.0, v.part > SPIRIT_CLOTH), 0.0, v.part == SPIRIT_CLOTH);
  c = vec4f(min(spirit_shown(c.rgb), vec3f(mix(8.0, SPIRIT_HEAD, head))), c.w);

  // Haze in between, over as much as the body hides.
  let at = v.pos + hero.at.xyz;
  var p: PixelIn;
  p.pos = at;
  p.nrm = n;
  p.view = view;
  p.dist = dist;
  p.air = ws_air(at, view, dist, z.box_min.xyz, z.box_max.xyz);
  let haze = ws_fog(vec3f(0.0), p, z);
  let clear = ws_fog(vec3f(1.0), p, z) - haze;
  return vec4f(c.rgb * clear + haze * z.sun_col.w * c.w, c.w) * hero_clear();
}
