// Everything that grows: grass and flowers, crowns, bushes, turf roofs.
import { DAY, GRAZING, UP, hex, num, shader, v3 } from './common.ts';

/** Trees: bark and leaf in one mesh. aSway: how loose; over .26 it is leaf. `oak`: painted with leaf sprays; `pasture`: an oak that stands in the open. */
export const tree = shader({
  name: 'tree', uses: ['nz', 'lit', 'paint', 'rim', 'dabs', 'mottle', 'sway', 'end'], textures: ['frond'], extra: ['aSway'], maxOffset: 1, params: { wind: .22, rim: .16, dabs: 1, mottle: .22, oak: 0, pasture: 0 },
  code: /* wgsl */ `
fn move_tree(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v, v.extra.x * $wind); }
fn surface_tree(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = @foot(p);
  let n = p.nrm;
  let sh = @lit(p);
  let alb = p.col.rgb * mix(1.0, @dabs(m, w, p.dist, f), $dabs) * @mottle(m, w, f, $mottle);
  var c = @paint(alb, n, sh, p, z) + @rim(n, sh, $rim, p, z);
  let leaf = smoothstep(.15, .26, p.extra.x) * .9;
  let side = dot(n, z.sun_dir.xyz);
  let broken = @nz(m, w.xz * .53 + w.y * vec2f(.24, -.31), f * .53).g - .5;
  c *= mix(vec3f(1.0), mix(vec3f(.61, .83, .88), vec3f(1.06, 1.09, .84), smoothstep(-.48, .25, side)), leaf);
  c += ${v3([DAY.sun[0] * .135, DAY.sun[1] * .107, DAY.sun[2] * .018])} * (leaf * smoothstep(.33, .48, side + .25 * n.y + .34 * broken) * sh * max(n.y + .26, 0.0));
  let o = vec2f(dot(w.xz, vec2f(.82, .57)), w.y + dot(w.xz, vec2f(-.58, .82)) * .57) * .194;
  let g = ws_tex(m, $frond, o, vec2f(f * .194, 0.0), vec2f(0.0, f * .194)).rg;
  let mark = smoothstep(.18, .66, g.r);
  let shoot = smoothstep(-.15, .48, side + .34 * n.y + .35 * broken);
  var k = c * (1.0 - leaf * .2 * mark * (1.0 - shoot)) + vec3f(.017, .033, .017) * (leaf * mark * (1.0 - shoot * sh));
  k += ${v3([DAY.sun[0] * .29, DAY.sun[1] * .235, DAY.sun[2] * .062])} * (leaf * shoot * sh * mark * (.52 + .48 * g.g));
  let collar = smoothstep(.05, .5, side + .37 * n.y + .37 * broken + .39 * (g.g - .4));
  let notch = smoothstep(.23, .66, g.r + .29 * broken);
  let body = mix(vec3f(.064, .128, .099), vec3f(.162, .245, .139), smoothstep(-.6, .34, side + .22 * n.y)) * (.88 + .27 * smoothstep(.08, .31, p.col.g));
  let inner = smoothstep(.34, .71, g.g);
  var crown = body * ${v3([DAY.sky[0] * .75 + .33, DAY.sky[1] * .75 + .37, DAY.sky[2] * .75 + .34])} + ${v3([DAY.sun[0] * .49, DAY.sun[1] * .398, DAY.sun[2] * .062])} * (collar * mix(.69, 1.14, notch) * sh);
  crown = crown * (.92 + .12 * notch) + vec3f(.022, .032, .019) * (inner * (1.0 - collar)) + ${v3([DAY.sun[0] * .115, DAY.sun[1] * .094, DAY.sun[2] * .021])} * (inner * collar * (.35 + .65 * sh));
  k = mix(k, crown, leaf * .58 * $pasture);
  return @end(mix(c, k, $oak), 1.0, n, p, z);
}`,
});

/** Bushes, ferns, reeds, tall flowers, hay grass, stones by the road: plain painted colour. `thin`: a blade lit alike on both sides.
 *  `from`, `to`: of a kind with two builds, the metres between which this one stands; elsewhere it is drawn into its root. The plain one is only drawn in near by, where shaders always run. */
export const plant = shader({
  name: 'plant', uses: ['nz', 'lit', 'paint', 'rim', 'dabs', 'mottle', 'sway', 'end', 'dark'], extra: ['aSway'], maxOffset: 1, params: { cave: 0, wind: .1, rim: 0, dabs: 0, mottle: 0, thin: 0, from: 0, to: 0 },
  code: /* wgsl */ `
fn move_plant(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let far = distance(v.origin, v.eye);
  let away = max((1.0 - smoothstep($from, $from + 2.0, far)) * step(.5, $from), smoothstep($to, $to + 2.0, far) * step(.5, $to));
  return mix(@sway(v, v.extra.x * $wind), v.origin - v.pos, away);
}
fn surface_plant(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = @foot(p);
  let n = p.nrm * select(1.0 - 2.0 * $thin, 1.0, p.front);
  let alb = p.col.rgb * mix(1.0, @dabs(m, w, p.dist, f), $dabs) * @mottle(m, w, f, $mottle);
  if ($cave > .5) { return @dark(alb, n, m, p); }
  return @end(@paint(alb, n, @lit(p), p, z) + @rim(n, @lit(p), $rim, p, z), 1.0, n, p, z);
}`,
});

/** The Great Oak and its kin, and turf roofs: broad islands of sun on a dark, joined mass. */
export const crown = shader({
  name: 'crown', uses: ['nz', 'lit', 'paint', 'rim', 'sway', 'end'], textures: ['frond'], extra: ['aSway'], maxOffset: 1, params: { wind: .12, turf: 0 },
  code: /* wgsl */ `
fn move_crown(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v, v.extra.x * $wind); }
fn surface_crown(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = @foot(p);
  let n = p.nrm;
  let sh = @lit(p);
  let side = dot(n, z.sun_dir.xyz);
  if ($turf > .5) {
    let sod = w.xz + vec2f(.36, -.65) * w.y;
    let soil = @nz(m, sod * .077, f * .077).g;
    let blades = smoothstep(.13, .62, ws_tex(m, $frond, sod * .33, vec2f(f * .33, 0.0), vec2f(0.0, f * .33)).r);
    let meadow = smoothstep(.12, .4, n.y * .56 + side * .27 + (soil - .5) * 1.7);
    let alb = p.col.rgb * mix(vec3f(.47, .72, .73), vec3f(1.22, 1.12, .73), meadow) + mix(vec3f(.025, .048, .022), vec3f(.11, .12, .028), meadow) * blades;
    var c = @paint(alb, n, sh, p, z) + @rim(n, sh, .1, p, z);
    c += alb * ${v3(DAY.sky)} * ((.23 + .17 * blades) * (.25 + .75 * max(n.y, 0.0)));
    c += vec3f(.011, .038, .009) * (smoothstep(.15, .76, n.y) * (.55 + .45 * meadow)) + ${v3([DAY.sun[0] * .09, DAY.sun[1] * .073, DAY.sun[2] * .009])} * (blades * meadow * sh);
    return @end(c, 1.0, n, p, z);
  }
  let o = vec2f(dot(w.xz, vec2f(.82, .57)), w.y + dot(w.xz, vec2f(-.58, .82)) * .57) * .194;
  let g = ws_tex(m, $frond, o * .72, vec2f(f * .14, 0.0), vec2f(0.0, f * .14)).rg;
  let edge = side * .48 + n.y * .48 + (@nz(m, o * .31, f * .06).g - .5) * 1.35;
  let sky = smoothstep(.32, .5, edge + (@nz(m, o * .74 + vec2f(.28, .73), f * .14).r - .5) * 1.66 + (@nz(m, o * 1.23 + vec2f(.11, .47), f * .24).b - .5) * .82);
  let alb = p.col.rgb * mix(vec3f(.33, .57, .71), vec3f(1.13, 1.05, .74), sky) + mix(vec3f(.01, .035, .023), vec3f(.32, .27, .045), smoothstep(.02, .6, edge) * (.55 + .45 * g.g)) * smoothstep(.2, .66, g.r);
  let c = (@paint(alb, n, sh, p, z) + @rim(n, sh, .1, p, z)) * mix(vec3f(.27, .46, .49), vec3f(1.04, .97, .72), sky) + vec3f(.115, .075, .001) * (sky * sh);
  return @end(c, 1.0, n, p, z);
}`,
});

/** Grass, as fields. The field's tint is the turf's colour. aBlade: how far up, the blade's own tone, its side of the fold, its height in the shape. */
export const blade = shader({
  name: 'blade', uses: ['nz', 'ground', 'paint', 'under', 'end'], textures: ['lay', 'lean'], extra: ['aBlade'], maxOffset: 1.2,
  code: /* wgsl */ `
/** Which way each of a tuft's three blades points, by its tone. */
fn @bearing(tone: f32) -> f32 { return select(select(.24, 2.35, tone > .515), 4.28, tone > .785); }
/** Tussocks comb one way, with some spread. */
fn @comb(clump: f32, seed: f32) -> f32 { return clump * 3.1 + seed * 2.7; }
/** One tuft in fourteen of a thick tussock is a stalk with a pale seed head, half as tall again. */
fn @plume(clump: f32, seed: f32) -> f32 { return step(.93, fract(seed * 91.7)) * smoothstep(.35, .7, clump); }
fn move_blade(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let t = v.extra.x;
  let near = distance(v.origin, v.eye);
  // the tuft's size is its tussock's height. (.367: the room's mean where the turf is of common thickness.) Its own is .57 to 1.43 of that; right under the eye it shrinks away
  let size = max(v.pos.y - v.origin.y, 0.0) / max(v.extra.w, .02);
  let clump = clamp((size / .367 - .55) / .85, 0.0, 1.0);
  let tall = size * mix(.571, 1.429, v.seed) * (1.0 + .55 * @plume(clump, v.seed)) * smoothstep(.5, 3.2, near);
  let up = tall * v.extra.w;
  // low grass is broader for its height, and close to the eye a blade is drawn half as broad
  let wide = select(1.0, (.42 + .5 * tall) / (1.5 * max(size, .05)), v.extra.w > .02) * step(.004, tall + step(v.extra.w, .02)) * mix(.5, 1.0, smoothstep(2.5, 11.0, near));
  let turn = @comb(clump, v.seed) + @bearing(v.extra.y) - atan2(-v.nrm.x, v.nrm.z);
  let flat = v.pos.xz - v.origin.xz;
  let to = mat2x2f(cos(turn), sin(turn), -sin(turn), cos(turn)) * flat * wide - flat;
  let g = ws_noise2(v.origin.xz * .07 - vec2f(.8, .6) * (v.time * .33));
  let k = ((g - .35) * 1.5 + sin(v.time * 3.1 + v.seed * 40.0 + v.origin.x * .7) * .12) * t * up * .9;
  return vec3f(.8 * k + to.x, up - (v.pos.y - v.origin.y) - .25 * abs(k), .6 * k + to.y);
}
fn surface_blade(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = p.extra.x;
  let at = p.origin.xz;
  let uv = at * .002 + .5;
  let wash = @nz(m, at * .023, .001).g;
  let clump = smoothstep(.36, .7, @nz(m, at * .047, .001).b * .62 + @nz(m, at * .19, .001).r * .5);
  let body = p.col.rgb * mix(vec3f(.54, .82, .72), vec3f(.95, 1.01, .72), smoothstep(.37, .66, wash));
  let deep = body * mix(vec3f(.6, .74, .68), vec3f(.36, .54, .5), clump);
  var alb = mix(mix(deep, body, smoothstep(0.0, .5, t)), body * vec3f(1.55, 1.38, .8) + vec3f(.03, .03, 0.0), smoothstep(.45, 1.0, t) * (.35 + .65 * p.extra.y));
  let way = @comb(clump, p.seed) + @bearing(p.extra.y);
  let side = vec2f(-sin(way), cos(way));
  let facet = smoothstep(-.2, .3, dot(side, z.sun_dir.xz) * p.extra.z);
  alb *= mix(vec3f(.65, .77, .78), vec3f(1.18, 1.14, .96), facet * smoothstep(0.0, .42, t));
  alb = mix(alb, vec3f(.86, .74, .44), @plume(clump, p.seed) * smoothstep(.72, .86, t));
  let lay = ws_tex(m, $lay, uv, vec2f(.002, 0.0), vec2f(0.0, .002));
  let n = @ground(m, uv);
  var c = @paint(alb, n, p.sun, p, z);
  let key = smoothstep(.085, .27, dot(n, z.sun_dir.xyz) + (wash - .5) * .11) * smoothstep(.25, .83, p.sun);
  c *= mix(vec3f(.397, .487, .73), vec3f(1.02, .984, .82), key);
  let litter = smoothstep(.08, .75, lay.b + (wash - .5) * .09);
  let gap = (1.0 - lay.a) * key * ${num(GRAZING)};
  c = @under(c, litter * (1.0 - gap) * mix(.15, 1.0, key));
  c *= 1.0 + vec3f(.18, .115, -.065) * (litter * gap * facet * smoothstep(.12, .82, t));
  return @end(c, 1.0, n, p, z);
}`,
});
/** Meadow flowers, as fields. The field's tint is the petal. aPart: petal, heart, tone, a spike's bells (src/convert.ts). */
export const flower = shader({
  name: 'flower', uses: ['ground', 'paint', 'end'], textures: ['lean', 'hue'], extra: ['aPart'], maxOffset: 2, params: { close: 0 },
  code: /* wgsl */ `
// the blue spikes of the downs: near the eye the room draws their bells smaller still and darker
fn @corn(c: vec3f) -> f32 { return step(c.r, .25) * step(.8, c.b); }
fn move_flower(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let far = distance(v.origin, v.eye);
  let up = v.pos.y - v.origin.y;
  // Each point brings its height and how far out it lies in the shape itself. So its plant's size is known, and how much wider the engine has drawn it: .62 to 1.65, so that a
  // meadow stays closed where it thins out. This one doesn't before it is gone, and one flower in seven had nearly three times the room's area. So that goes again.
  let known = v.uv.x > .05;
  let size = select(1.0, up / max(v.uv.x, .05), known);
  let out = v.pos.xz - v.origin.xz;
  let wide = select(1.0, clamp(length(out) / max(size * v.uv.y, .001), .6, 1.7), known && v.uv.y > .004);
  let at = vec3f(v.origin.x + out.x / wide, v.pos.y, v.origin.z + out.y / wide);
  // the flat heads are kept smaller beside the eye, and what stands right under it folds away
  let slim = (v.origin - at) * (1.0 - (1.0 - $close * (1.0 - smoothstep(5.0, 17.0, far))) * smoothstep(.9, 3.1, far));
  // Near the eye a spike's bells hang small with air between them, the blue ones smallest and for longest (src/convert.ts builds them swollen by 1.4). As in the room it goes by how
  // large a bell is in the picture. There a blue one in shade stays small for longer still; the shade isn't known here, and the numbers are those of .8 of the sun.
  let bell = floor(v.extra.w * .25 + .5);
  let seen = size * 1.732 / max(far, .05);
  let small = @corn(v.col.rgb) * smoothstep(.0108, .0226, .058 * seen);
  let swell = smoothstep(1.2, 3.4, 1.0 / seen) * (1.0 - small);
  let less = select(vec2f(0.0), select(1.0 - mix(vec2f(1.0), vec2f(.82, .89), small) * mix(1.0, 1.4, swell) / 1.4, vec2f(1.0 - swell), bell > 1.5), bell > .5);
  let shrink = vec3f((v.origin.x - at.x) * less.x, up * (v.extra.w - 4.0 * bell) * less.y, (v.origin.z - at.z) * less.x);
  let k = ((ws_noise2(v.origin.xz * .07 - vec2f(.8, .6) * (v.time * .33)) - .35) * 1.2 + sin(v.time * 2.3 + v.seed * 30.0) * .15) * up * .25;
  // The room's stand in a square of 68 m round a place up to 20 m ahead of the camera. By there they are gone, and the far turf has their colour.
  // (Measured over the ground, as the room does. From a hill the straight line is longer, and the meadow below lost its flowers.)
  return mix(vec3f(.8 * k, 0.0, .6 * k) + at - v.pos + slim + shrink, v.origin - v.pos, smoothstep(43.5, 52.4, distance(v.origin.xz, v.eye.xz)));
}
fn surface_flower(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let petal = mix(p.col.rgb, vec3f(.205, .235, .64), .68 * @corn(p.col.rgb) * step(2.0, p.extra.w) * (1.0 - smoothstep(6.0, 12.0, p.dist)));
  let uv = p.origin.xz * .002 + .5;
  let n = normalize(@ground(m, uv) + vec3f(0.0, 1.0, 0.0));
  let stalk = ws_tex(m, $hue, uv, vec2f(.002, 0.0), vec2f(0.0, .002)).rgb * .85;
  let alb = mix(mix(stalk, petal, p.extra.x), vec3f(1.0, .72, .12), p.extra.y);
  let hue = alb / max(max(alb.r, max(alb.g, alb.b)), .001);
  let tone = p.extra.z;
  let c = @paint(alb, n, p.sun, p, z) * (1.0 + p.extra.x * .15) * tone * mix(vec3f(1.0), hue * hue, clamp((1.0 - tone) * 1.6, 0.0, 1.0));
  return @end(c, 1.0, vec3f(0.0, 1.0, 0.0), p, z);
}`,
});
