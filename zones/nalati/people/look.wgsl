// How the people of Aq Bulaq are coloured: that game's own light and its sums for cloth, skin, hair and eyes, over the
// pictures that each of them has. It has all of its light itself, as the rest of this zone, so it is given as light.
//
// A corner's kind, without its lowest bit: 0 cloth, 1 skin, 2 hair, 3 an eye. The picture has the colours, and beside them
// how much light gets into the folds, or for hair, how much of it is there. SLOPES further down lie the slopes of the skin,
// with how thin it is and how rough. A look: 0 = an eye in the resting head (from the middle, up, forward, its radius);
// 1 = how far it is open to the nose, to the temple, up and down.
const SUN = vec3f(1.9771, 1.2817, 0.629);
const AMB_SKY = vec3f(0.1732, 0.3084, 0.6162);
const AMB_GROUND = vec3f(0.0664, 0.0617, 0.0394);
const WHOLE = vec4f(0.0, 0.0, 1.0, 1.0);

fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sat(v: f32) -> f32 { return clamp(v, 0.0, 1.0); }

struct Matter { albedo: vec3f, n: vec3f, rough: f32, wrap: f32, sheen: f32, ao: f32, shadow: f32, edge: f32 }
fn key_of(s: Matter, to_sun: vec3f) -> f32 { let w = s.wrap * 0.7; return sat((dot(s.n, to_sun) + w) / (1.0 + w)) * s.shadow; }
fn fill_of(s: Matter, ao: f32) -> vec3f {
  let up = s.n.y * 0.5 + 0.5;
  var fill = mix(AMB_GROUND, AMB_SKY, up);
  fill = mix(fill, vec3f(luma(fill)), 0.5 * sat(s.wrap * 2.0));
  return (fill + SUN * vec3f(0.085, 0.105, 0.04) * (1.0 - up * 0.75)) * ao;
}
fn light_of(s: Matter, b: BodyIn) -> vec3f {
  let V = b.to_eye;
  let ndl = dot(s.n, b.to_sun);
  let ndv = sat(dot(s.n, V));
  let key = key_of(s, b.to_sun);
  var col = s.albedo * (fill_of(s, s.ao) + SUN * (key * mix(1.0, s.ao, 0.5)));
  let fres = pow(1.0 - ndv, 4.0);
  let against = sat(dot(-V, b.to_sun) * 0.5 + 0.5);
  col += s.albedo * SUN * (fres * s.sheen * (0.25 + against) * s.shadow);
  col += mix(AMB_SKY, s.albedo * (luma(AMB_SKY) * 1.5), s.edge) * (fres * 0.2 * (1.0 - key) * s.ao);
  // The sun's highlight, and the sky in what is smooth.
  let a = max(s.rough * s.rough, 0.03);
  let H = normalize(V + b.to_sun);
  let ndh = sat(dot(s.n, H));
  let ldh = sat(dot(b.to_sun, H));
  let d = ndh * ndh * (a * a - 1.0) + 1.0;
  let spec = a * a / (12.566 * d * d * max(0.1, ldh * ldh) * (s.rough + 0.5));
  col += SUN * (min(spec, 24.0) * 0.04 * sat(ndl) * s.shadow * mix(1.0, s.ao, 0.5));
  let smooth_ = (1.0 - s.rough) * (1.0 - s.rough);
  let R = reflect(-V, s.n);
  return col + mix(AMB_GROUND, AMB_SKY, sat(R.y * 0.5 + 0.5)) * ((0.04 + 0.96 * fres * (1.0 - ndv)) * smooth_ * s.ao);
}

fn body_look(b: BodyIn) -> BodyOut {
  let part = b.kind >> 1u;
  let q0 = -dpdx(b.to_eye * b.dist);
  let q1 = -dpdy(b.to_eye * b.dist);
  let base = body_picture(b, b.uv, WHOLE, vec2f(1.0));
  let slope = body_picture(b, b.uv * vec2f(1.0, SLOPES_HIGH) + vec2f(0.0, SLOPES), WHOLE, vec2f(1.0, SLOPES_HIGH));
  if (part >= 4u) { return horse_look(b, base, part == 5u); }
  var N = normalize(b.nrm);
  let V = b.to_eye;
  let albedo = base.rgb;
  var out = BodyOut(vec3f(0.0), 0.0, 1.0, 0.0, vec3f(0.0), true, 0.0);

  // The way across the surface in which the picture goes to the right, and down.
  let c1 = cross(q1, N);
  let c0 = cross(N, q0);
  let T = c1 * b.du.x + c0 * b.dv.x;
  let B = c1 * b.du.y + c0 * b.dv.y;
  let H = normalize(V + b.to_sun);

  if (part == 2u) {
    // Cards of hair, and shells of fur. From further off a lock is narrower than a pixel, and stays as wide as it is.
    if (base.a < mix(0.45, 0.25, smoothstep(3.0, 14.0, b.dist))) { out.there = false; return out; }
    let soft = normalize(mix(N, vec3f(N.x * 0.5, abs(N.y) * 0.6 + 0.55, N.z * 0.5), 0.8));
    let s = Matter(albedo, soft, 0.8, 0.3, 0.15, 1.0, b.sun, 0.8);
    let key = key_of(s, b.to_sun);
    let strand = normalize(B + vec3f(1e-9));
    let th = dot(strand, H);
    out.glow = light_of(s, b) + (min(albedo, vec3f(0.12)) * 1.5 + vec3f(0.002)) * SUN * (pow(sqrt(max(1.0 - th * th, 0.0)), 48.0) * 1.6 * smoothstep(0.0, 0.3, key));
    return out;
  }

  let ao = base.a;
  let against = sat(dot(-V, b.to_sun) * 0.5 + 0.5);
  if (part == 1u) {
    var m = slope.xyz * 2.0 - 1.0;
    m = normalize(vec3f(m.x, -m.y, sqrt(max(0.05, 1.0 - m.x * m.x - m.y * m.y))));
    let long = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    N = normalize(T * (m.x * long) + B * (m.y * long) + N * m.z);
    let rough = slope.a;
    let thin = smoothstep(0.75, 1.0, slope.b);
    let s = Matter(albedo, N, rough, 0.35, 0.1, ao, b.sun, 0.8);
    var col = light_of(s, b);
    let key = key_of(s, b.to_sun);
    let ndl = dot(N, b.to_sun);
    // The blood's red in the folds, the warm light from one's own coat and the ground, the red edge of the light.
    col += albedo * (fill_of(s, 1.0) + SUN * key * 0.5) * vec3f(0.15, 0.065, 0.05) * (1.0 - ao);
    col += albedo * SUN * vec3f(0.1, 0.07, 0.055) * (smoothstep(0.3, -0.4, N.y) * 0.9 * mix(1.0, ao, 0.5));
    col += albedo * SUN * vec3f(0.11, 0.074, 0.054) * ((1.0 - key) * mix(0.55, 1.0, ao) * (0.6 + 0.4 * sat(-N.y + 0.3)));
    col += albedo * SUN * vec3f(0.3, 0.07, 0.03) * (smoothstep(0.0, 0.22, key) * (1.0 - smoothstep(0.22, 0.6, key)));
    col += albedo * fill_of(s, ao) * vec3f(0.18, 0.02, -0.1);
    let nh = sat(dot(N, H));
    let d2 = nh * nh * (0.075 * 0.075 - 1.0) + 1.0;
    col += SUN * (min(0.075 * 0.075 / (12.566 * d2 * d2), 8.0) * 0.018 * sat(ndl) * b.sun * ao * sat(1.6 - 2.0 * rough));
    col += albedo * SUN * vec3f(0.5, 0.1, 0.05) * (thin * sat(-ndl) * 0.2);
    out.glow = max(col + rim(albedo, N, against, ndl, ao, b), vec3f(0.0));
    return out;
  }
  if (part == 3u) {
    // An eye in its socket: the lids keep the sky off its edges, the upper one most.
    let eye = body_number(0u);
    let wide = body_number(1u);
    let sx = abs(b.rest.x) - eye.x;
    let sy = b.rest.y - eye.y;
    let ex = sx / select(wide.y, wide.x, sx < 0.0);
    let ey = sy / select(wide.w, wide.z, sy > 0.0);
    let d = length(vec2f(ex * 0.9, ey));
    var socket = mix(1.0, 0.5, smoothstep(0.5, 1.1, d)) * mix(1.0, 0.68, smoothstep(-0.2, 0.95, ey));
    let close = 1.0 - smoothstep(1.4, 3.0, b.dist);
    socket *= mix(1.0, mix(1.0, 0.72, smoothstep(0.3, 0.92, ey)) * mix(1.0, 0.86, smoothstep(0.55, 1.0, abs(ex))), close);
    let shadow = b.sun * mix(1.0, socket, 0.85) * mix(1.0, ao, 0.8);
    let s = Matter(albedo, N, 0.5, 0.5, 0.0, ao * socket * 0.55, shadow, 0.8);
    var col = light_of(s, b) * mix(0.6, 1.0, close);
    // The wet front of it: the sun's glint, a window of sky, and the tear along the lower lid.
    let R = reflect(-V, N);
    let ball = Matter(vec3f(0.0), N, 0.85, 0.0, 0.0, 1.0, b.sun, 0.0);
    var wet = SUN * (pow(sat(dot(N, H)), 520.0) * 3.2 * sat(key_of(ball, b.to_sun) * 4.0));
    let Lw = normalize(b.to_sun + vec3f(-0.25, 0.2, 0.1));
    let rx = normalize(cross(vec3f(0.0, 1.0, 0.0), Lw));
    let w = vec2f(dot(R, rx), dot(R, cross(Lw, rx))) / max(dot(R, Lw), 0.001);
    let pane = (1.0 - smoothstep(0.1, 0.16, abs(w.x))) * (1.0 - smoothstep(0.16, 0.24, abs(w.y))) * step(0.0, dot(R, Lw));
    wet += (SUN * 0.25 + AMB_SKY * 0.9) * (pane * mix(0.6, 1.0, b.sun) * 0.4);
    wet += AMB_SKY * ((0.03 + 0.97 * pow(1.0 - sat(dot(N, V)), 5.0)) * smoothstep(-0.1, 0.7, R.y) * 0.4);
    let tear = smoothstep(-1.1, -0.96, ey) * (1.0 - smoothstep(-0.96, -0.8, ey)) * (1.0 - smoothstep(0.7, 1.0, abs(ex))) * close;
    wet += (AMB_SKY * 0.55 + SUN * (0.3 * b.sun)) * (tear * (0.4 + 0.6 * smoothstep(-0.2, 0.6, R.y)));
    out.glow = col + wet * (socket * (1.0 - 0.85 * (1.0 - close)));
    return out;
  }
  let s = Matter(albedo, N, 0.86, 0.2, 0.1, ao, b.sun, 0.0);
  out.glow = light_of(s, b) + rim(albedo, N, against, dot(N, b.to_sun), ao, b);
  return out;
}
// A horse. Its corners say how much of the coat's colour is there, how much of the points', where white may be, and what it is:
// 1 coat, 0.8 mane and tail, 0.6 horn, 0.4 an eye. Then the coat's tone, how much light gets into its folds, and its dark skin.
// A look: 0 = the coat's colour, and from where on the white shows; 1 = the colour of the points.
fn horse_look(b: BodyIn, base: vec4f, hair: bool) -> BodyOut {
  var out = BodyOut(vec3f(0.0), 0.0, 1.0, 0.0, vec3f(0.0), true, 0.0);
  let coat = body_number(0u);
  let points = body_number(1u).rgb;
  var N = normalize(b.nrm);
  if (hair) {
    if (base.a < mix(0.45, 0.25, smoothstep(6.0, 24.0, b.dist))) { out.there = false; return out; }
    N = normalize(vec3f(N.x * 0.5, abs(N.y) * 0.6 + 0.55, N.z * 0.5));
    let lock = (points * (0.6 + 1.4 * base.r) + vec3f(0.050, 0.026, 0.014) * (base.r * base.r)) * mix(1.0, base.g, 0.85);
    out.glow = light_of(Matter(lock, N, 0.9, 0.5, 0.1, mix(0.6, 1.0, smoothstep(-0.9, 0.15, N.y)), b.sun, 1.0), b);
    return out;
  }
  let kind = b.colour.a;
  var hide = coat.rgb * b.colour.r + points * b.colour.g;
  hide = mix(hide, vec3f(0.9, 0.88, 0.84), smoothstep(coat.a - 0.025, coat.a + 0.025, b.colour.b) * step(0.001, b.colour.b));
  hide = mix(hide * (0.542 + 1.1 * b.stuff.x), points * 0.55, b.stuff.z);
  let albedo = select(b.colour.rgb, hide, kind > 0.8) * mix(1.0, b.stuff.y, 0.85);
  let horn = select(0.0, 1.0, kind > 0.5 && kind < 0.7);
  let eye = select(0.0, 1.0, kind > 0.35 && kind <= 0.5);
  let s = Matter(albedo, N, 0.8 - 0.38 * horn - 0.6 * eye, 0.2, 0.3, mix(0.6, 1.0, smoothstep(-0.9, 0.15, N.y)), b.sun, 1.0);
  let glint = normalize(b.to_eye + normalize(vec3f(b.to_sun.x * 0.6, 0.9, b.to_sun.z * 0.6)));
  let sheen = pow(sat(dot(N, normalize(b.to_eye + b.to_sun))), 9.0) * smoothstep(0.0, 0.35, dot(N, b.to_sun)) * 0.42 * b.sun * select(0.0, 1.0, kind > 0.8);
  out.glow = light_of(s, b) + albedo * SUN * sheen + (vec3f(0.5) + SUN * 0.5) * (eye * pow(sat(dot(N, glint)), 300.0) * key_of(s, b.to_sun));
  return out;
}
// With the sun behind somebody its light runs round their edge.
fn rim(albedo: vec3f, n: vec3f, against: f32, ndl: f32, ao: f32, b: BodyIn) -> vec3f {
  return mix(albedo, vec3f(1.0), 0.2) * SUN * (pow(1.0 - sat(dot(n, b.to_eye)), 1.6) * against * against * smoothstep(-0.55, 0.15, ndl) * 3.0 * mix(1.0, b.sun, 0.5) * ao);
}
