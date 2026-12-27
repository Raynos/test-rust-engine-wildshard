// How the people of the dunes are coloured: the sums of that game's own shaders for woven cloth, hide, skin, brass and
// eyes, and for what people carry. The light's numbers (SUN, AMB_SKY, AMB_GROUND, HORIZON) are written before this by
// index.ts, out of that game's own golden evening.
//
// A corner's kind: 0 a body, 2 a thing. Its colour is as the eye sees it. stuff.x: for a body what it is, in eighths
// (0 cloth, 1 leather, 2 bright metal, 3 skin, 4 glass, 5 an eye, 6 chased metal), for a thing its surface, in sixteenths.
// The picture: that game's noise on the left, its hide on the right.
const NOISE = vec4f(0.0, 0.0, 0.5, 1.0);
const HIDE = vec4f(0.5, 0.0, 0.5, 1.0);
// Sand on whoever has come a way, as that game gives everybody but the traveller.
const JOURNEY = 0.21;

var<private> ddx_rest: vec3f;
var<private> ddy_rest: vec3f;
// One look into the picture, at a place that is a sum of the resting body's x, y and z.
fn grain(b: BodyIn, tile: vec4f, u: vec3f, v: vec3f, off: f32) -> vec4f {
  let p = vec3f(-b.rest.x, b.rest.y, -b.rest.z);
  var c = b;
  c.du = vec2f(dot(ddx_rest, u), dot(ddx_rest, v));
  c.dv = vec2f(dot(ddy_rest, u), dot(ddy_rest, v));
  return body_picture(c, vec2f(dot(p, u), dot(p, v)) + off, tile, vec2f(1.0));
}
fn grey(c: vec3f) -> f32 { return dot(c, vec3f(0.26, 0.63, 0.11)); }

fn body_look(b: BodyIn) -> BodyOut {
  // That game looks to -z, and the engine to +z.
  ddx_rest = dpdx(b.rest) * vec3f(-1.0, 1.0, -1.0);
  ddy_rest = dpdy(b.rest) * vec3f(-1.0, 1.0, -1.0);
  let c = pow(clamp(b.colour.rgb, vec3f(0.0), vec3f(1.0)), vec3f(2.2));
  var o: BodyOut;
  if (b.kind == 0u) { o = worn(b, c); } else { o = thing(b, c); }
  // The low sun behind somebody draws their edge.
  let edge = pow(1.0 - max(dot(b.nrm, b.to_eye), 0.0), 4.0) * max(dot(-b.to_eye, b.to_sun) * 0.5 + 0.5, 0.0);
  o.glow += SUN * mix(vec3f(0.35), o.color * 2.2, 0.75) * edge * select(0.12, 0.2, b.kind == 0u) * (0.13 + 0.87 * b.sun);
  return o;
}

fn worn(b: BodyIn, own: vec3f) -> BodyOut {
  let fin = b.stuff.x * 8.0;
  let cloth = 1.0 - smoothstep(0.3, 0.7, fin);
  let leather = smoothstep(0.3, 0.7, fin) * (1.0 - smoothstep(1.3, 1.7, fin));
  let chased = smoothstep(5.3, 5.7, fin);
  let metal = smoothstep(1.3, 1.7, fin) * (1.0 - smoothstep(2.3, 2.7, fin)) + chased;
  let skin = smoothstep(2.3, 2.7, fin) * (1.0 - smoothstep(3.3, 3.7, fin));
  let eye = smoothstep(4.3, 4.7, fin) - chased;
  let glass = smoothstep(3.3, 3.7, fin) - eye - chased;
  let U = vec3f(1.0, 0.0, 0.6);
  let V = vec3f(0.0, 1.0, 0.0);
  let a = grain(b, NOISE, vec3f(2.3, 0.0, 1.7), vec3f(0.0, 2.3, 1.7), 0.0);
  let s = grain(b, NOISE, U * 13.0, V * 1.1, 0.0);
  let t = grain(b, NOISE, U * 1.4, V * 19.0, 0.0);
  let g = grain(b, NOISE, U * 46.0, V * 46.0, 0.0);
  let hide_u = vec3f(1.0, 0.0, 0.7);
  let hide_v = vec3f(0.0, 1.0, -0.37);
  let pores = grain(b, HIDE, hide_u * 6.4, hide_v * 5.2, 0.0);
  let scuff = grain(b, HIDE, hide_v * 2.4, hide_u * 2.9, 0.29);
  // Threads, only while one is wider than a pixel.
  let p = vec3f(-b.rest.x, b.rest.y, -b.rest.z);
  let thread = vec2f(dot(p, U), p.y) * 2300.0;
  let across = max(abs(dot(ddx_rest, U)) + abs(dot(ddy_rest, U)), abs(ddx_rest.y) + abs(ddy_rest.y)) * 2300.0;
  let weave = sin(thread.x) * sin(thread.y) * (1.0 - smoothstep(0.5, 1.6, across));

  var c = own * (1.0 + cloth * (-0.07 + 0.07 * a.r + 0.13 * (s.g - 0.5) + 0.1 * (t.b - 0.5) + 0.045 * weave));
  let rub = smoothstep(0.56, 0.91, pores.a * 0.55 + scuff.a * 0.65);
  c *= mix(1.0, (1.13 + 0.53 * (pores.a - 0.5) + 0.43 * (scuff.a - 0.5)) * pores.b * scuff.b, leather);
  c += vec3f(0.075, 0.041, 0.021) * rub * leather;
  c *= 1.0 + cloth * (0.19 * (scuff.a - 0.42) + 0.19 * (s.r - 0.42));
  c *= 1.0 + skin * 0.1 * (g.g - 0.5);
  c *= 1.0 + metal * 0.16 * (g.b - 0.5);
  let oxide = smoothstep(0.49, 0.745, 0.31 * a.g + 0.43 * g.r + 0.32 * pores.a);
  let scour = smoothstep(0.54, 0.73, scuff.a * 0.69 + s.g * 0.35);
  c *= mix(vec3f(1.0), vec3f(0.46, 0.63, 0.74), chased * oxide);
  c += vec3f(0.11, 0.079, 0.044) * scour * chased;
  // Sand gathers low.
  let height = b.rest.y + 0.056 * (scuff.a - 0.46) + 0.02 * (g.g - 0.5);
  let dark = smoothstep(0.024, 0.12, dot(c, vec3f(0.25, 0.65, 0.1)));
  let sand = (1.0 - smoothstep(0.008, 0.31 + 0.27 * JOURNEY, height)) * (0.023 + 0.213 * JOURNEY)
    * (0.36 + 0.65 * pores.a + t.b * 0.27) * (0.36 + 0.64 * scuff.b) * (1.0 - metal);
  c = mix(c, vec3f(0.46, 0.285, 0.14) * (0.56 + 0.44 * dark), sand);

  var o = BodyOut(max(c, vec3f(0.0)), 0.0, 0.9, 1.0, vec3f(0.0), true, 1.0);
  o.rough = mix(o.rough, 0.62 + 0.3 * (pores.a - 0.5) - 0.14 * rub, leather);
  o.rough = mix(o.rough, 0.62, skin);
  o.rough = mix(o.rough, 0.3, metal);
  o.rough = mix(o.rough, 0.47 + 0.27 * oxide - 0.24 * scour, chased);
  o.rough = mix(o.rough, 0.12, glass);
  o.rough = mix(o.rough, 0.24, eye);
  o.metal = clamp(0.9 * metal - (0.27 + 0.27 * oxide) * chased, 0.0, 1.0);
  let fill = (AMB_SKY + AMB_GROUND) * 0.5;
  o.glow = (leather * 0.38 + cloth * 0.16) * o.color * mix(vec3f(grey(fill)), fill, 0.37)
    + (skin * 0.39 + eye * 0.27) * o.color * mix(vec3f(grey(fill)), fill, 0.28);
  // What an eye and a glass show of the sky: a band at the horizon, blue above, sand below. Metal has it from the engine.
  if (eye + glass > 0.5) {
    let way = reflect(-b.to_eye, b.nrm);
    let sky = mix(HORIZON * 1.25, select(AMB_GROUND * 1.6, ZENITH, way.y > 0.0), select(min(1.0, -way.y * 3.0), pow(max(way.y, 1e-4), 0.45), way.y > 0.0));
    o.glow += eye * (pow(max(dot(way, b.to_sun), 0.0), 142.0) * SUN * 0.27 + sky * (0.012 + 0.12 * pow(max(way.y, 0.0), 4.0)));
    o.glow += vec3f(0.045, 0.084, 0.092) * glass * sky;
  }
  return o;
}

// What people carry. That game lays its noise on the place in the world; here it goes with the thing.
fn thing(b: BodyIn, own: vec3f) -> BodyOut {
  let surface = u32(b.stuff.x * 16.0 + 0.5);
  let broad = grain(b, NOISE, vec3f(0.11, 0.0, 0.05), vec3f(0.0, 0.11, 0.05), 0.4);
  let fine = grain(b, NOISE, vec3f(0.71, 0.0, 0.3), vec3f(0.0, 0.71, 0.3), 0.2);
  let close = grain(b, NOISE, vec3f(5.5, 0.0, 3.3), vec3f(0.0, 5.5, 2.1), 0.0);
  let long = grain(b, NOISE, vec3f(23.0, 0.0, 13.0), vec3f(0.0, 2.0, 0.0), 0.0);
  // Painted things are dull there. Only leather, tools and brushed metal shine.
  var o = BodyOut(own, 0.0, 0.9, 1.0, vec3f(0.0), true, select(0.0, 1.0, surface >= 7u));
  if (surface == 0u) {
    o.color *= (0.8 + 0.36 * broad.r) * (0.9 + 0.2 * fine.g);
  } else if (surface == 1u) {
    o.color *= (0.78 + 0.4 * long.g) * (0.9 + 0.2 * fine.r);
  } else if (surface == 2u) {
    o.color *= (0.72 + 0.5 * broad.r) * (0.88 + 0.24 * fine.b);
  } else if (surface == 3u) {
    o.color *= (0.84 + 0.22 * broad.g) * (0.9 + 0.2 * long.b);
  } else if (surface == 4u) {
    o.color *= (0.8 + 0.34 * (close.r * 0.6 + long.g * 0.4)) * (0.9 + 0.16 * broad.b);
    o.glow = o.color * SUN * max(dot(-b.nrm, b.to_sun), 0.0) * b.sun * 0.34;
  } else if (surface == 5u) {
    o.color *= 0.7 + 0.4 * fine.r;
    o.glow = (0.4 + o.color * 2.0) * SUN * pow(max(dot(reflect(-b.to_eye, b.nrm), b.to_sun), 0.0), 22.0) * 0.45 * b.sun;
  } else if (surface == 7u) {
    o.rough = 0.86;
  } else if (surface == 8u) {
    o.rough = 0.44;
  } else if (surface == 9u) {
    // Brushed along its length.
    let brush = grain(b, NOISE, vec3f(41.0, -33.0, 0.0), vec3f(0.0, 0.0, 1.54), 0.0);
    let used = smoothstep(0.31, 0.64, brush.g);
    o.color *= 0.83 + 0.27 * brush.r + 0.07 * used;
    o.rough = clamp(0.34 + 0.21 * (brush.r - 0.46) + 0.11 * (used - 0.52), 0.22, 0.54);
    o.metal = 0.74;
  }
  return o;
}
