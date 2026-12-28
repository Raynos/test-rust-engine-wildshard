// Everything that grows: grass and flowers, leaves, bark, bushes.
import { hex, shader } from './common.ts';

/** The normal the light sees on a blade or a flower (the room's vLeaf): the ground's, leant towards its own facing, which is mostly the eye, and a little against the wind. */
const toEye = (ground: string, turn: string): string => `normalize(${ground} + vec3f(-.08, 0.0, 0.0) + .4 * normalize(vec3f(mix(cos(${turn}), normalize(p.view.xz + vec2f(.0001)).x, .62), 0.0, mix(sin(${turn}), normalize(p.view.xz + vec2f(.0001)).y, .62))))`;
/**
 * Blades and ledge tufts. Point colour times the field's tint; alpha is how far up the plant. Fields carry the greens dark, so they are kept three times brighter.
 * kind: 0 a ledge's tuft, a copy like any other; 1 the meadow's low clumps, 2 its tall ones (the room: world/grass.ts). from: 1 for the far ring, which hides in the near one.
 * aBlade: half its width in metres, with its side; the point's height in the shape; the blade's own number; how far out in the clump it stands.
 */
export const grass = shader({
  name: 'grass', uses: ['shade', 'gust', 'lit', 'end'], extra: ['aBlade'], maxOffset: 2, params: { kind: 0, from: 0 },
  code: /* wgsl */ `
fn move_grass(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let up = v.pos.y - v.origin.y;
  let t = v.col.a;
  let g = @gust(v.origin.xz, v.time);
  let shiver = sin(v.time * (2.6 + v.seed * 2.4) + v.seed * 37.0 + v.pos.x * .7);
  if ($kind < .5) {
    let lean = (.1 + g * .5) * .5 + shiver * .03;
    let k = lean * t * up;
    return vec3f(k, -.4 * lean * k, k * .12);
  }
  let far = distance(v.origin, v.eye);
  let here = mix(1.0, smoothstep(6.0, 10.5, far + (v.seed - .5) * 4.5), $from);
  let size = up / max(v.extra.y, .02);
  // each clump has its own height, and none stands across the lens
  var k = (.62 + .76 * v.seed) * here;
  k *= max(smoothstep(.45, 1.5, distance(v.origin.xz, v.eye.xz)), smoothstep(size * k + .25, size * k + .9, v.eye.y - v.origin.y));
  // a gust lays the whole clump over
  let blow = min((.7 + g * 1.3) * .5 + (shiver * .5 + .5) * .03, 1.0);
  let own = v.seed * 43.0;
  let bend = vec2f(blow, 0.0) + vec2f(cos(own), sin(own)) * select(.18, .08, $kind > 1.5);
  let high = up * k;
  let go = bend * min(high * t, 1.3);
  // drawn wider with distance, so that far off a clump is still one mark; near the lens a blade is a leaf's width
  let wide = (1.0 + far * .012) * (1.0 + far * .022) * mix(.6, 1.0, smoothstep(.6, 3.5, far));
  let side = normalize(vec2f(v.nrm.z, -v.nrm.x) + vec2f(.00001)) * (v.extra.x * (wide - 1.0) * here);
  return (v.pos - v.origin) * (k - 1.0) + vec3f(go.x + side.x, -.5 * blow * blow * t * high, go.y + side.y);
}
fn surface_grass(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = p.col.a;
  // In the meadow the light sees a blade lean towards the eye, as in the room. Straight up, a low look takes the sky's edge at full strength, and the green goes blue.
  let n = select(normalize(vec3f(p.nrm.x * .5, abs(p.nrm.y) + .75, p.nrm.z * .5)), ${toEye('vec3f(p.nrm.x * .25, .75, p.nrm.z * .25)', 'p.extra.z * 6.2831')}, $kind > .5);
  let shadow = p.sun * @clouds(p, m) * mix(.5, 1.0, smoothstep(.05, .8, t));
  var alb = p.col.rgb * .3333333;
  if ($kind > .5) {
    // each clump its own hue, from yellow-green to blue-green, and its own value; a few blades gone to straw, more in the tall grass
    let tall = $kind - 1.0;
    let own = p.extra.z;
    let g = alb * mix(vec3f(1.1, 1.02, .74), vec3f(.84, .98, 1.1), fract(p.seed * 7.31)) * (.7 + p.seed * .42);
    let dry = step(.94 - .14 * tall, fract(own * 17.3 + p.seed * 3.7));
    let straw = mix(${hex(146, 140, 80)}, ${hex(192, 180, 112)}, fract(own * 5.1));
    alb = mix(mix(g, straw * .75, dry), mix(g * vec3f(1.3, 1.24, .92) + vec3f(.02, .02, 0.0), straw, max(dry, tall * .4 * fract(own * 3.3))), smoothstep(.1, 1.0, t));
  }
  var c = @lit(alb, n, .6, .7, .2, mix(.26, 1.0, smoothstep(0.0, .85, t)), shadow, 0.0, p, z);
  // a gust lays the blades over and their sides catch the sun: a band of light that travels across the valley
  let key = clamp((dot(n, z.sun_dir.xyz) + .42) / 1.42, 0.0, 1.0) * shadow;
  c += alb * z.sun_col.rgb * (.3183099 * .14 * smoothstep(.35, .9, @gust(p.origin.xz, p.time)) * t * t * key * step(.5, $kind));
  return @end(c, 1.0, n, p, z);
}`,
});

/**
 * Flowers and stalks gone to seed: flat shapes that stand up before the eye (the room: world/grass.ts). big: how much larger this kind's head is, over 1 with a dark eye.
 * aPart: across, up, which part (0 stalk, 1 head, 2 seed stalk, 3 seed head), the point's height in the shape. The tint is the head's colour, or for seeds the grass's.
 */
export const flower = shader({
  name: 'flower', uses: ['shade', 'gust', 'lit', 'end'], extra: ['aPart'], maxOffset: 2, params: { big: 1 },
  code: /* wgsl */ `
fn move_flower(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let far = distance(v.origin, v.eye);
  // thick by the feet, and from 6 to 11 m on a third of them
  let vis = clamp((mix(1.0, .317, smoothstep(6.0, 11.0, far)) - fract(v.seed * 57.3)) * 10.0 + 1.0, 0.0, 1.0);
  let two = fract(v.seed * 5.37);
  let size = (v.pos.y - v.origin.y) / max(v.extra.w, .02);
  let own = v.seed * 43.0;
  let face = normalize(mix(vec2f(cos(own), sin(own)), normalize(v.eye.xz - v.origin.xz + vec2f(.0001)), .62));
  let right = vec3f(-face.y, 0.0, face.x);
  let blow = min((.7 + @gust(v.origin.xz, v.time) * 1.3) * .5 + sin(v.time * (2.6 + two * 2.4) + own) * .015 + .015, 1.0);
  let bend = vec3f(blow, 0.0, 0.0) + vec3f(cos(own), 0.0, sin(own)) * .14;
  let open = max(smoothstep(.45, 1.5, distance(v.origin.xz, v.eye.xz)), smoothstep(size + .25, size + .9, v.eye.y - v.origin.y));
  var to = vec3f(0.0);
  if (v.extra.z < 1.5) {
    let high = ((size * (.62 + .76 * v.seed) * .75 + .11) * 1.08 + .04) * clamp(size * 10.0, 0.0, 1.0) * vis * open;
    let half = (.017 + two * .015) * $big * (1.0 + far * .028) * vis;
    let top = bend * (high * .4) + vec3f(0.0, high * (1.0 - .15 * blow * blow), 0.0);
    to = right * (v.extra.x * half) + select(top * v.extra.y, top + vec3f(0.0, v.extra.y * half, 0.0), v.extra.z > .5);
  } else {
    let high = size * (1.02 + .3 * v.seed) * vis * open;
    let half = (.027 + two * .018) * 5.4 * (1.0 + far * .035) * vis * select(1.0, -1.0, fract(v.seed * 7.0) < .5);
    to = right * (v.extra.x * half) + (bend * (high * .5) + vec3f(0.0, high * (1.0 - .2 * blow * blow), 0.0)) * v.extra.y;
  }
  return v.origin + to - v.pos;
}
fn surface_flower(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let part = p.extra.z;
  let r = length(p.extra.xy);
  var alb = vec3f(.066, .092, .026);
  var ao = mix(.3, 1.0, p.extra.y);
  var thin = .7;
  var sheen = .2;
  if (part > 2.5) { alb = mix(${hex(176, 164, 104)}, ${hex(150, 128, 84)}, step(.5, fract(p.seed * 3.7))); ao = 1.0; sheen = .5; }
  else if (part > 1.5) { alb = p.col.rgb * vec3f(.3667, .35, .2667); ao = mix(.45, 1.0, p.extra.y); }
  else if (part > .5) {
    alb = mix(select(vec3f(.9, .62, .08), vec3f(.05, .04, .03), $big > 1.0), p.col.rgb * (.85 + .3 * p.seed) * (.78 + .3 * r), smoothstep(.22, .32, r));
    ao = 1.0;
    thin = .5;
  }
  let n = ${toEye('p.nrm * .75', 'p.seed * 43.0')};
  let shadow = p.sun * @clouds(p, m) * mix(.5, 1.0, smoothstep(.05, .8, p.col.a));
  return @end(@lit(alb, n, .6, thin, sheen, ao, shadow, 0.0, p, z), 1.0, n, p, z);
}`,
});

const SWAY = /* wgsl */ `
fn @sway(v: VertexIn, bend: f32, limb: f32, flutter: f32) -> vec3f {
  let ph = v.origin.x * .31 + v.origin.z * .17;
  let blow = (.25 + @gust(v.origin.xz, v.time) * .75) * .5;
  let lp = v.extra.z * 6.2831 + ph;
  let whole = (vec2f(blow, 0.0) + vec2f(sin(v.time * 1.7 + ph), cos(v.time * 1.3 + ph * 1.3)) * .2) * (v.extra.x * bend);
  let rock = vec3f(sin(v.time * 1.1 + lp), .35 * sin(v.time * 1.9 + lp * 1.7), cos(v.time * .9 + lp * 1.3)) * (v.extra.y * limb * (.3 + blow));
  let fl = sin(v.time * 5.1 + v.pos.y * 2.0 + lp * 3.0) * v.extra.y * v.extra.y * flutter * (.3 + blow);
  return vec3f(whole.x, 0.0, whole.y) + rock + fl;
}`;
const NEAR = `  // As in the room: leaf cards go within 3 m of the lens, wood within a hand of it, and a card seen on its edge, a smear of stretched leaves, thins out within 16 m.
  if (p.dist < 16.0) {
    let grain = fract(52.9829189 * fract(dot(p.px, vec2f(.06711056, .00583715))));
    let gone = max((1.0 - smoothstep(mix(1.2, 1.6, $snowy), mix(3.0, 2.8, $snowy), p.dist)) * leafy, 1.0 - smoothstep(.35, .8, p.dist));
    let open = abs(dot(normalize(cross(p.ddx_pos, p.ddy_pos)), p.view));
    let edge = (1.0 - smoothstep(.1, .32, open)) * (1.0 - smoothstep(9.0, 16.0, p.dist)) * leafy;
    if (gone > grain || edge > grain * .98 + .01) { alpha = 0.0; }
  }
`;
/** Leaves and needles, cards cut from a picture. aTree: the tree's bend, the limb's sway, its phase, how open to the sky. Point alpha 0 is wood. */
const leaves = (name: string, near: boolean) => shader({
  name, uses: ['shade', 'gust', 'lit', 'end'], textures: ['base', 'detail'], extra: ['aTree'], maxOffset: 1.6, params: { thin: .3, wrap: .45, bend: .5, limb: .05, flutter: .012, snowy: 0, shown: 0 },
  code: SWAY + /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v, $bend, $limb, $flutter); }
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let s = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let leafy = p.col.a;
  let dx = p.ddx_uv * 2048.0;
  let dy = p.ddy_uv * 2048.0;
  let lod = .5 * log2(max(.000001, max(dot(dx, dx), dot(dy, dy))));
  var alpha = mix(1.0, s.a * (1.0 + .3 * clamp(lod - 1.0, 0.0, 4.0)), leafy);
  // What stands for a tree far away hides near by. Each tree changes over at its own distance.
  if (p.dist < $shown * (1.0 + .1 * p.seed)) { alpha = 0.0; }
${near ? NEAR : ''}  let d = ws_tex(m, $detail, p.uv, p.ddx_uv, p.ddy_uv);
  var c = p.col.rgb * mix(vec3f(1.0), s.rgb, leafy);
  var n = normalize(p.nrm * select(-1.0, 1.0, p.front));
  let tilt = (d.rg - .5) * (1.2 * leafy * (1.0 - smoothstep(1.0, 3.0, lod)));
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), n) + .0001);
  n = normalize(n + side * tilt.x + cross(n, side) * tilt.y);
  let ao = (.3 + .7 * p.extra.w) * mix(1.0, d.b, leafy);
  let line = smoothstep(96.0, 124.0, p.pos.y) * smoothstep(.45, .9, n.y) * .7 * $snowy;
  c = mix(c, ${hex(244, 247, 255)}, line);
  // A crown's shade is flecked, never shut: a quarter of the sun still comes down through it.
  // Its sunward side shades itself only in blotches the room never shows, and far crowns stand in full sun.
  let sunward = smoothstep(-.15, .45, dot(p.nrm * select(-1.0, 1.0, p.front), z.sun_dir.xyz));
  let shadow = mix(.27, 1.0, max(max(p.sun, sunward * .85), smoothstep(60.0, 120.0, p.dist))) * @clouds(p, m);
  return @end(@lit(c, n, $wrap * leafy, $thin * leafy * d.a, 0.0, ao, shadow, 1.0, p, z), alpha, n, p, z);
}`,
});
export const leaf = leaves('leaf', true);
/** The far tree's cards. The kit cuts them along what they show, and a look that hangs on the pixel, as the thinning near the lens does, has no outline to cut along. */
export const far_leaf = leaves('far_leaf', false);

export const bark = shader({
  name: 'bark', uses: ['gust', 'lit', 'end'], textures: ['base', 'detail'], extra: ['aTree'], maxOffset: 1.6, params: { bend: .5, limb: .05 },
  code: SWAY + /* wgsl */ `
fn move_bark(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v, $bend, $limb, 0.0); }
fn surface_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = ws_tex(m, $detail, p.uv, p.ddx_uv, p.ddy_uv);
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), p.nrm) + .0001);
  let n = normalize(p.nrm + side * ((d.r - .5) * 1.8) + vec3f(0.0, (d.g - .5) * 1.8, 0.0));
  let foot = 1.0 - smoothstep(0.0, .9, p.pos.y - p.origin.y);
  let c = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb * mix(1.0, .72, foot);
  return @end(@lit(c, n, 0.0, 0.0, 0.0, p.extra.w * d.b * mix(1.0, .7, foot * foot), p.sun, .6, p, z), 1.0, n, p, z);
}`,
});

/** Juniper, shrub, fern and herb: each card cut by its own sum, not a picture (the room: world/bushes.ts). aKit: sky, kind, own number, sway. Copy colour: tint, number, how open the wood above is. */
export const bush = shader({
  name: 'bush', uses: ['gust', 'lit', 'end'], extra: ['aKit'], maxOffset: .3,
  code: /* wgsl */ `
fn move_bush(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let g = @gust(v.origin.xz, v.time);
  let k = v.extra.w * .5;
  return vec3f((.03 + .09 * g) * k + sin(v.time * (1.9 + v.extra.z * 2.3) + v.extra.z * 31.0 + v.origin.x) * (.012 + .02 * g) * k, 0.0, cos(v.time * (1.6 + v.extra.z * 1.7) + v.origin.z) * (.012 + .02 * g) * k);
}
fn @oval(q: vec2f, c: vec2f, r: vec2f, a: f32) -> f32 {
  let d = q - c;
  let s = vec2f(cos(a) * d.x + sin(a) * d.y, cos(a) * d.y - sin(a) * d.x) / r;
  return dot(s, s);
}
fn @cut(k: f32, uv: vec2f, rnd: f32) -> vec2f {
  let x = uv.x - .5;
  let v = uv.y;
  if (k < .5) { return vec2f(1.0, .5); }
  if (k < 1.5) {
    let env = smoothstep(0.0, .18, v) * pow(1.0 - v, .6) * .5;
    let ph = fract(v * 10.0 + select(0.0, .37, x < 0.0) - abs(x) * 1.4 + rnd * 3.0);
    let shoot = step(abs(ph - .5), .26 * (1.0 - abs(x) / max(env, .01)) + .06) * step(abs(x), env);
    return vec2f(max(shoot, step(abs(x), .05 * (1.0 - v)) * step(v, .97)), abs(x) / max(env, .01));
  }
  if (k < 2.5) {
    var e = @oval(uv, vec2f(.5, .86), vec2f(.13, .15), 0.0);
    for (var i = 0; i < 5; i++) {
      let s = f32(i & 1) * 2.0 - 1.0;
      e = min(e, @oval(uv, vec2f(.5 + s * .2, .18 + f32(i) * .15), vec2f(.25, .13), s * .6 + .3 * (rnd - .5)));
    }
    return vec2f(max(step(e, 1.0), step(abs(x), .018) * step(v, .8)), min(e, 1.0));
  }
  if (k < 3.5) {
    let env = smoothstep(.04, .3, v) * pow(1.0 - v, .7) * .5;
    let w = env * (1.0 - .75 * abs(fract(v * 15.0 - abs(x) * 1.6) * 2.0 - 1.0));
    return vec2f(max(step(abs(x), w), step(abs(x), .016)), abs(x) / max(env, .01));
  }
  let d = uv - .5;
  let r = length(d);
  let a = atan2(d.x, -d.y);
  return vec2f(step(r, .43 + .035 * cos(a * 9.0)) * (1.0 - step(abs(a), .22) * step(r, .3)), r / .45);
}
fn surface_bush(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let k = floor(p.extra.y * 255.0 + .5);
  let rnd = p.extra.z;
  let cut = @cut(k, p.uv, rnd);
  let tint = p.col.r;
  var c = mix(${hex(62, 96, 48)}, ${hex(88, 120, 60)}, rnd * .6 + tint * .4);
  var thin = .6;
  if (k < .5) { c = mix(${hex(68, 54, 42)}, ${hex(98, 82, 64)}, rnd); thin = 0.0; }
  else if (k < 1.5) { c = mix(${hex(42, 70, 46)}, ${hex(70, 98, 60)}, rnd * .6 + tint * .4) * mix(vec3f(1.0), vec3f(1.3, 1.35, 1.1), smoothstep(.55, 1.0, p.uv.y) * step(.5, fract(rnd * 7.0))); thin = .35; }
  else if (k < 2.5) { c = mix(${hex(64, 104, 44)}, ${hex(96, 128, 52)}, rnd) * mix(vec3f(1.08, .96, .82), vec3f(.9, 1.0, 1.06), tint) * (.85 + .2 * cut.y); }
  else if (k < 3.5) { c = mix(${hex(48, 90, 34)}, ${hex(80, 122, 44)}, rnd * .7 + tint * .3); thin = .7; }
  let n = p.nrm;
  let ao = mix(.18, 1.0, p.extra.x) * p.col.b;
  return @end(@lit(c, n, select(.5, .15, k < .5), thin, .1, ao, p.sun, .9, p, z), cut.x, n, p, z);
}`,
});
