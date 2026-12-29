// Dark lines where things meet: a post on the ground, a book on a shelf, a stair and the next. The last step of a picture, tone.wgsl,
// calls this in zones that ask for it, and only there: `wgsl::contact`. Each pixel looks at the depth of a few beside it, always
// two that lie across from each other. On a flat surface, however tilted, the two cancel; in a corner both are nearer.
@group(0) @binding(7) var ws_depth: texture_depth_multisampled_2d;
// x = how strong, 1 is plain; y = the near plane; z = how many pixels a thing of one metre is large at one metre.
@group(0) @binding(8) var<uniform> ws_contact_row: vec4f;

const CONTACT_WIDE = 0.24;         // metres it reaches, but 3 to 20 pixels
const CONTACT_ENDS = vec2f(12.0, 42.0);   // metres from the eye: from here on less, and none
const CONTACT_BRIGHT = vec2f(0.57, 2.72); // light that is so bright has less of it, and none
const CONTACT_MOST = 0.53;

fn ws_metres(at: vec2i, last: vec2i) -> f32 {
  return ws_contact_row.y / max(textureLoad(ws_depth, clamp(at, vec2i(0), last), 0), 1e-6);
}
// How much a corner is in the way between two pixels, `by` to both sides of `at`.
fn ws_corner(at: vec2i, by: vec2i, last: vec2i, z: f32, foot: f32) -> f32 {
  let r = length(vec2f(by)) * foot;
  let nearer = z - vec2f(ws_metres(at + by, last), ws_metres(at - by, last));
  let slope = nearer / sqrt(nearer * nearer + r * r);
  // What is far in front, or the sky behind an edge, throws nothing. Both sides count as much as the one that counts less, or
  // ground that lies nearly along the view would get darker the flatter one sees it: there the far side is further off than the near one.
  let counts = 1.0 - smoothstep(0.08, 0.42 + 2.0 * r, max(abs(nearer.x), abs(nearer.y)));
  return max((slope.x + slope.y) * counts - 0.075, 0.0);
}
// What the light of this pixel is multiplied by.
fn ws_contact(at: vec2i, light: vec3f) -> vec3f {
  let bright = 1.0 - smoothstep(CONTACT_BRIGHT.x, CONTACT_BRIGHT.y, dot(light, vec3f(0.2126, 0.7152, 0.0722)));
  if (bright <= 0.0) { return vec3f(1.0); }
  let last = vec2i(ws_looks[PICTURE].xy) - 1;
  let z = ws_metres(at, last);
  if (z >= CONTACT_ENDS.y) { return vec3f(1.0); }
  let foot = z / ws_contact_row.z;
  let reach = clamp(CONTACT_WIDE / foot, 3.0, 20.0);
  let a = max(vec2i(1), vec2i(reach * vec2f(0.48, 0.34) + 0.5));
  let b = max(vec2i(1), vec2i(reach * vec2f(0.91, 0.24) + 0.5));
  let shade = ws_corner(at, vec2i(1, 0), last, z, foot) + ws_corner(at, vec2i(0, 1), last, z, foot)
    + ws_corner(at, a, last, z, foot) + ws_corner(at, vec2i(-a.y, a.x), last, z, foot)
    + ws_corner(at, vec2i(b.x, -b.y), last, z, foot) + ws_corner(at, b.yx, last, z, foot);
  let far = 1.0 - smoothstep(CONTACT_ENDS.x, CONTACT_ENDS.y, z);
  return 1.0 - min(CONTACT_MOST, 0.94 * ws_contact_row.x * shade / 6.0) * far * bright * vec3f(1.0, 0.96, 0.9);
}
