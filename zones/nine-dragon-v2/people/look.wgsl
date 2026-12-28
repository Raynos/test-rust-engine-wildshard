// How the people of Nine Dragon City are painted: that game's own sums for whoever is six metres off and more (its src/crowd/lite.ts), with the
// creases and hems of its cloth (src/crowd/cloth.ts) and its grey hair (src/hero/grey-hair.ts). The light is finished here, since they stand still:
// light.ts worked out what falls on them where they are. The engine adds only the air, the shade under them and the picture's own tones.
//
// A corner's kind: bit 0 has a place in the picture, bits 1 to 4 what it is made of, bit 5 a lock of hair, bit 6 what they hold.
// Its colour is the root of 1/1.5 of it, and colour.a how open it lies. stuff: on cloth x is how far the hem is, of 12 cm; on a lock
// how far across it and how far along it (y), and z which one it is, of 128; on what they hold x is how rough it is.
// Bit 7: dyed for whoever wears it, and its colour is how much it takes of the coat's dye, the trim's and the legs'.
// Bits 8 and 9: 1, 2 or 3 = something dyed for the coat, the trim or the legs goes over into something that isn't: stuff.z says how far it is dyed,
// stuff.y how much it takes, and both that and its colour fade towards the other side.
// A look's fourth numbers: 0 to 2 the coat, 3 to 5 the trim, 6 to 8 the legs, 9 is 1 for whoever walks: their light is in the picture (walks.wgsl),
// 10 how much they are given beside it and 11 how much of their light is not the lamps' (`given`).
// A look: 0 to 5 = the light at the hips from +x, -x, +y, -y, +z and -z, and 6 to 11 = the same at the face.
// Told to the engine: only what has one of these bits in its kind may have holes, and the light is finished, so that it has nothing to add but air and tones.
// So `there` may be false only for a lock of hair, and color, metal, gloss and sky are never set.
const BODY_HOLES = 32u;
const BODY_LIT = true;
const WOOL = 1u;
const LEATHER = 2u;
const METAL = 4u;
const SKIN = 5u;
const EYE = 6u;
const HAIR = 7u;
const FACE = 10u;
const POLISH = 11u;
const HIPS = 0.8;
const EYES = 1.5;

fn six(n: vec3f, at: u32) -> vec3f {
  let w = n * n;
  return body_number(at + select(0u, 1u, n.x < 0.0)).rgb * w.x + body_number(at + select(2u, 3u, n.y < 0.0)).rgb * w.y + body_number(at + select(4u, 5u, n.z < 0.0)).rgb * w.z;
}
fn falls(b: BodyIn, n: vec3f) -> vec3f {
  if (body_number(9u).w > 0.5) { return walks(b, n); }
  return mix(six(n, 0u), six(n, 6u), clamp((b.rest.y - HIPS) / (EYES - HIPS), 0.0, 1.0));
}
fn bright(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// How rough, and what the small hollows of its weave take away.
fn made_of(kind: u32) -> vec2f {
  switch kind {
    case 0u: { return vec2f(0.88, 0.93); }
    case 1u: { return vec2f(0.97, 0.87); }
    case 2u, 11u: { return vec2f(0.56, 0.88); }
    case 3u: { return vec2f(0.75, 0.86); }
    case 4u: { return vec2f(0.33, 0.95); }
    case 5u: { return vec2f(0.6, 0.97); }
    case 6u: { return vec2f(0.19, 1.0); }
    case 7u: { return vec2f(0.7, 0.88); }
    case 8u: { return vec2f(0.87, 0.93); }
    case 10u: { return vec2f(0.57, 0.97); }
    default: { return vec2f(0.6, 1.0); }
  }
}

fn dye(at: u32) -> vec3f { return vec3f(body_number(at).w, body_number(at + 1u).w, body_number(at + 2u).w); }

// What the game gives people beside the light that falls on them (its src/look/light/light.ts, `extra`), or dark cloth would be a hole in the picture:
// a part of it as if they were paler, more the darker they are dyed, so that white linen gets hardly any. The look says how much of it at their place.
const SHADE = vec3f(0.09, 0.108, 0.138);
const GREY = vec3f(0.3, 0.55, 0.15);
// what a stuff as rough as cloth mirrors of the light from all round, of the 0.04 that everything has
const GLOSS = 0.02;
fn given(dye: vec3f, n: vec3f, light: vec3f) -> vec3f {
  let much = body_number(10u).w;
  if (much <= 0.0) { return vec3f(0.0); }
  let comes = light * body_number(11u).w;
  let own = dot(dye, GREY);
  let none = 1.0 - smoothstep(0.0, 0.2, dot(comes, GREY) * 3.14159 * own);
  let form = (n.y * 0.5 + 0.5) * 0.62 + n.x * 0.14 + n.z * 0.08 + 0.5;
  return (SHADE * none / 3.14159 + comes * 0.18) * mix(vec3f(own), dye, 0.92) * (0.8 * form * much / (max(max(dye.r, dye.g), dye.b) + 0.06));
}

fn body_look(b: BodyIn) -> BodyOut {
  // Black metal without a shine takes no light from the engine.
  var o = BodyOut(vec3f(0.0), 1.0, 1.0, 1.0, vec3f(0.0), true, 0.0);
  let kind = (b.kind >> 1u) & 15u;
  var base = b.colour.rgb * b.colour.rgb * 1.5;
  if ((b.kind & 128u) != 0u) { base = dye(0u) * base.r + dye(3u) * base.g + dye(6u) * base.b; }
  let over = (b.kind >> 8u) & 3u;
  if (over != 0u) {
    let w = clamp(b.stuff.z, 0.001, 0.999);
    let takes = b.stuff.y / w;
    base = base / (1.0 - w) + dye(over * 3u - 3u) * (takes * takes * 1.5 * w);
  }
  let turn = clamp(1.0 - abs(dot(b.nrm, b.to_eye)), 0.0, 1.0);
  if ((b.kind & 64u) != 0u) {
    let light = falls(b, b.nrm);
    o.glow = base * light + given(base, b.nrm, light) + falls(b, reflect(-b.to_eye, b.nrm)) * ((0.04 + 0.5 * pow(turn, 5.0)) * (1.0 - b.stuff.x));
    return o;
  }
  let cloth = kind <= WOOL;
  if (!b.front && kind != HAIR && !(cloth && b.rest.y > 1.4 && bright(base) > 0.08)) {
    // The inside of cloth and skull is dark, and much of it lies behind what one sees: it asks for one light only.
    o.glow = base * (0.02 * body_number(select(2u, 8u, b.rest.y > 1.2)).rgb);
    return o;
  }
  let face = kind == FACE;
  let made = made_of(kind);
  let across = normalize(cross(vec3f(0.0, 1.0, 0.0), b.to_eye) + vec3f(1e-5, 0.0, 0.0));
  let seen = vec3f(dot(b.nrm, across), dot(b.nrm, cross(b.to_eye, across)), dot(b.nrm, b.to_eye));
  var c = base;
  var open = b.colour.a * 0.6 + 0.4;
  var shed = vec3f(0.0);
  if (cloth) {
    c *= clamp(0.04 / max(bright(c), 1e-4), 1.0, 2.0);
    c = mix(c, c * 1.25 + vec3f(0.016, 0.014, 0.011), (smoothstep(0.75, 0.3, b.rest.y) * 0.6 + 0.09) * 0.55) * 0.95;
    c += (c * (0.036 / max(bright(c), 0.04)) + 0.012) * pow(turn, 1.5);
    // The creases, then the hem: a dark fold where it ends, a band that is double, and a thread along it. Each goes when it is thinner than a dot of the picture.
    let far = smoothstep(9.5, 12.0, b.dist);
    let hem = b.stuff.x * 0.12;
    var creased = 1.0;
    if (far < 1.0) { creased = body_picture(b, b.uv, CREASES, vec2f(1.0)).r * 1.7; }
    let wide = max(b.dist * 0.0009, 1e-5);
    let fold = smoothstep(0.005 + wide, 0.0, hem) * smoothstep(0.03, 0.008, wide);
    let band = smoothstep(0.026 + wide, 0.026 - wide * 0.5, hem);
    let thin = smoothstep(0.016, 0.004, wide);
    let stitch = smoothstep(0.0022 + wide * 0.8, 0.0, abs(hem - 0.021)) * thin;
    let sewn = smoothstep(0.004 + wide * 0.8, 0.0, abs(hem - 0.027)) * thin;
    c *= mix(1.0, mix(creased, 1.0, far), smoothstep(0.004, 0.045, hem)) * (1.0 - fold * 0.72) * (1.0 - band * 0.2) * (1.0 - sewn * 0.34) * (1.0 + stitch * 0.4);
  }
  if (face) {
    c *= body_picture(b, b.uv, vec4f(0.0, 0.0, 1.0, 1.0), vec2f(1.0)).rgb * vec3f(0.89, 0.84, 0.79);
    c *= mix(vec3f(0.63, 0.604, 0.63), vec3f(1.139, 1.123, 1.104), smoothstep(-0.72, 0.89, dot(seen, vec3f(-0.647, 0.706, 0.284)))) * (1.0 - turn * turn * 0.295);
    shed = c * vec3f(0.211, 0.122, 0.095) * (seen.y * -0.33 + 0.55 + turn * 0.46) * b.colour.a;
  }
  if (kind == HAIR) {
    let grey = smoothstep(0.06, 0.2, bright(c));
    c *= mix(vec3f(1.0), vec3f(1.04, 0.87, 0.64), grey) * (1.0 - 0.3 * grey);
    if ((b.kind & 32u) != 0u) {
      let card = b.stuff.z * 128.0;
      let edge = abs(b.stuff.x - 0.5) * 2.0 * smoothstep(63.0, 64.0, card);
      let less = edge * edge * 0.32;
      let v = b.stuff.y;
      let lock = smoothstep(0.92 - less, 0.57 - less, v) * (b.colour.a * 0.67 + mix(0.143, 0.37, smoothstep(42.0, 64.0, card))) * smoothstep(1.04, 0.64, edge) * smoothstep(1.0, 0.79, v);
      if (lock < 0.4) { o.there = false; return o; }
      open = 1.0;
    }
  } else if (!b.front) {
    // The inside of cloth and skull is dark. Not that of a band round the head: one sees into it from in front, and there it is as light as outside.
    open *= select(0.02, 0.7, cloth && b.rest.y > 1.4 && bright(c) > 0.08);
  }
  c *= made.y * open;
  let metal = kind == METAL;
  let f0 = select(vec3f(0.04), c, metal);
  let rough = made.x;
  let edge = (1.0 - rough) * pow(turn, 5.0);
  // (cloth has none, and is most of what one sees of people: it doesn't even ask what it would mirror)
  var shine = vec3f(0.0);
  if (!cloth) { shine = falls(b, reflect(-b.to_eye, b.nrm)) * (f0 * (1.0 - 0.6 * rough) + edge * 0.6) * open; }
  let light = falls(b, b.nrm);
  if (cloth && b.front && body_number(11u).w > 0.0) {
    // Rough cloth throws back a fiftieth of its light whatever it is dyed, and out of its folds too: as much again as black gives. And the light
    // behind somebody runs along the outline, in the game's own strength (FOLK.rim and MOST there), less from near and from afar.
    shed += light * GLOSS;
    let line = pow(turn, 4.0) * ((b.nrm.y * 0.5 + 0.5) * 0.7 + 0.3) * (smoothstep(1.2, 4.0, b.dist) * 0.85 + 0.15);
    if (line > 0.01) {
      let burns = falls(b, -b.to_eye) * (4.0 * line);
      shed += burns / (max(max(burns.r, burns.g), burns.b) / 0.2 + 1.0) * (smoothstep(20.0, 5.0, b.dist) * 0.88 + 0.12);
    }
  }
  let matt = select(c, vec3f(0.0), metal);
  o.glow = matt * light + given(matt, b.nrm, light) + shine + shed;
  if (kind == EYE) {
    // Wet: a small bright point of whatever is above.
    let up = normalize(vec3f(0.0, 0.7, 0.0) + b.to_eye);
    o.glow += falls(b, up) * smoothstep(0.985, 0.998, dot(b.nrm, up)) * 0.5;
  }
  return o;
}
