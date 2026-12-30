// What the districts are built of (the room: src/look/scans/material.ts, src/look/green/leaf-material.ts).
import { ATLAS } from '../src/atlas.ts';
import { CODE, LEAF } from '../src/convert.ts';
import lines from '../assets/lines.json' with { type: 'json' };
import lying from '../assets/lying.json' with { type: 'json' };
import { CELLS, f, HOUR, MIDDLE, SHEET, shader, v3 } from './common.ts';
import { SUN_AT } from './sun.ts';
import { SCANS } from './scans.ts';

/** the number of the roofs' tiles */
const ROOF = SCANS.findIndex((s) => s.id === 'roof-tiles');
const C = ATLAS.size + 2 * ATLAS.rim, W = ATLAS.wide * C, H = ATLAS.tall * C;
/** how bright a glow of 1 is */
export const BRIGHTEST = 22;
/** how often a scan is read at most where one looks along it */
const SLANT = 4;
const table = (row: (s: (typeof SCANS)[number]) => readonly number[]): string => `array<f32, 104>(${[...SCANS, { metres: 2, mean: [.2101, .1991, .179], lift: 1, grid: true }, { metres: 2, mean: [.2101, .1991, .179], lift: 1, grid: true }].flatMap((s) => row(s as never).map(f)).join(', ')})`;
/** how brightly the air's light lies in wet ground */
const STREAK = .04;
/** the lamps that lie in the Night Market's floor: place, colour, and half their breadth (tools/lying.ts) */
/** and those that lie in the damp paving of the other streets (tools/lines.ts): eight numbers for each district, the box of its damp ground, its first lamp and how many; and eight for each lamp, its place, its reach, its colour and how wide a thing shines. Every place is counted from 250 m west, down and north of the middle, so that none is below nought */
const STREETS = lines.districts.flatMap((d) => [d.box[0]! + 250, d.box[1]!, d.box[2]! + 250, d.box[3]! + 250, d.box[4]!, d.box[5]! + 250, d.first * 8, (d.first + d.many) * 8].map((v) => +v.toFixed(1))), LINES = lines.lamps.map((v, i) => +(i % 8 === 0 || i % 8 === 2 ? v + 250 : v).toFixed(3));
const LYING_AT = lying.map((v, i) => (i % 7 === 1 ? v - MIDDLE : v)), ON = SHEET.lying;
/** A dot of a scanned surface, with fifty years on it. 't' runs along it and 'b' up; 'pt' and 'pb' are the ways its picture is counted; 'top' and 'foot_': m from its upper and its lower edge */
export const SCAN = /* wgsl */ `
const @LYING = array<f32, ${LYING_AT.length}>(${LYING_AT.map((v) => f(+v.toFixed(4))).join(', ')}); //lines
const @STREETS = array<f32, ${STREETS.length}>(${STREETS.join(',')}); //street
const @LINES = array<f32, ${LINES.length}>(${LINES.join(',')}); //street
const @MEAN = ${table((s) => [...s.mean, s.lift ?? 1])};
fn @mean(k: u32) -> vec4f { let i = min(k, 25u) * 4u; return vec4f(@MEAN[i], @MEAN[i + 1u], @MEAN[i + 2u], @MEAN[i + 3u]); }
const @OWN = ${table((s) => [s.metres, s.grid ? 0 : 1, s.grid ? 0 : s.blotches ? .6 : .12, s.rusts ? 1 : 0])};
fn @own(k: u32) -> vec4f { let i = min(k, 25u) * 4u; return vec4f(@OWN[i], @OWN[i + 1u], @OWN[i + 2u], @OWN[i + 3u]); }
var<private> @coat: f32; //dry
var<private> @thin: f32;
var<private> @boards: f32; //walls
var<private> @pale: f32; //walls
fn @laid(p: PixelIn, m: MaterialRow, layer: u32, wet: f32, n: vec3f, level: bool, t: vec3f, b: vec3f, pt: vec3f, pb: vec3f, dye: vec3f, dirt: f32, top: f32, foot_: f32, soaked: f32) -> Surface {
  let damp_ = soaked > .5;
  // how soaked it is: stone that is hardly damp is stone (3; the room asks for it by 'stone', on the square alone), other damp paving counts as soaked all over
  let light_ = soaked > 2.5; //dry
  let wetness = smoothstep(.15, .6, wet); //dry
  let soak = select(f32(damp_), wetness, light_); //dry
  let own = @own(layer);
  let usual = @mean(layer);
  let P = p.pos;
  // (the room counts heights from the city's foot: only from there do its stains and grain lie where it has them)
  let T = vec3f(P.x, P.y + 250.0, P.z);
  let st = vec2f(dot(T, pt), dot(T, pb)) / own.x;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let dx = vec2f(dot(p.ddx_pos, pt), dot(p.ddx_pos, pb)) / own.x;
  let dy = vec2f(dot(p.ddy_pos, pt), dot(p.ddy_pos, pb)) / own.x;
  let k = ${f(ATLAS.size)} / vec2f(${f(W)}, ${f(H)});
  let plain = layer >= ${CODE.paint}u;
  // (paint borrows its grain from plain concrete)
  let from_ = select(min(layer, 23u), 3u, plain);
  let start = (vec2f(f32(from_ % ${ATLAS.wide}u), f32(from_ / ${ATLAS.wide}u)) * ${f(C)} + ${f(ATLAS.rim)}) / vec2f(${f(W)}, ${f(H)});
  // How much of the picture one dot covers, and which way most of it: a floor seen from a standing man's eye is many times as deep as it is wide
  let la = length(dx);
  let lb = length(dy);
  let wide = max(la, lb);
  let thin_ = max(min(la, lb), 1e-9);
  // (so it is read several times along that way, from the size that fits the narrow one. The reads share out the two sizes between which it lies: none costs more than half a plain one)
  let reads = clamp(ceil(wide / thin_), 2.0, ${f(SLANT)});
  let slant = select(dy, dx, la > lb);
  let finest = max(log2(max(wide / reads, thin_) * ${f(ATLAS.size)}), 0.0);
  let middle = start + fract(st) * k;
  let along = slant * k;
  let upright = select(1.0 - smoothstep(.3, .55, abs(n.y)), 0.0, level); //dry
  // (paint has the grain of plaster only where it stands upright and is coated, and that alone shows its colour scan and the streaks. How rough it is it never takes from a scan. The relief shows on all of it)
  let grained = !plain || upright * @coat > 0.0; //dry
  var c0 = usual.rgb; //dry
  if (grained) { c0 = ws_long(ws_once(m, $colour, 0u), middle, along, finest, reads).rgb; } //dry
  let c0 = ws_long(ws_once(m, $colour, 0u), middle, along, finest, reads).rgb; //lines
  let s0 = ws_long(ws_once(m, $slope, 0u), middle, along, finest, reads);
  // how rough it is, and how open its hollows are
  var w0 = vec2f(.5); //dry
  if (!plain) { w0 = ws_long(ws_once(m, $rough, 0u), middle, along, finest, reads).rg; } //dry
  let w0 = ws_long(ws_once(m, $rough, 0u), middle, along, finest, reads).rg; //lines
  let high = s0.b;
  let on = select(vec2f(dot(P, normalize(vec3f(n.z, 0.0, -n.x) + 1e-4)), T.y), P.xz, level);
  let grain = ws_once(m, $noise, 0u);
  let n1 = ws_wide(grain, on * .071, g * .071);
  let n2 = ws_wide(grain, vec2f(on.x + on.y * .3, on.y) * .61, g * .61);
  let far = smoothstep(7.0, 26.0, p.dist) * own.z;
  let skin = max(mix(c0, usual.rgb, far), usual.rgb * .25) * usual.a;
  let grey = dot(skin, vec3f(.2126, .7152, .0722));
  let tint = dye;
  let cloud = n1.g * .5 + n1.r * .3 + .6;
  // (nothing is read that nought would be multiplied with: a floor has no runs, dry stone no film, and thin rust only where it rusts)
  let runs = upright * dirt > 0.0; //dry
  let runs = false; //lines
  var thin = 0.0;
  if (runs || own.w > 0.0) { thin = ws_wide(grain, vec2f(on.x * .31, T.y * .017), g * .31).b; }
  // (long faint runs down the whole height, and painted ones from the edge that the rain runs off)
  var long = 0.0; //dry
  if (runs) { long = ws_wide(grain, vec2f(on.x * .083, T.y * .0037 + on.x * .002), g * .083).b; } //dry
  let damp = smoothstep(.42, .95, (long + n1.r - .5) * .6 + thin * .4); //dry
  var streak = 0.0; //dry
  if (runs || (plain && grained)) { streak = ws_tex(m, $streaks, vec2f(on.x * .31 + n1.g * .05, clamp(1.0 - top / mix(1.1, 3.6, n1.r), .002, .998)), vec2f(g * .31, 0.0), vec2f(0.0, g * .4)).r; } //dry
  let foot = exp(-foot_ * 3.2) * (n2.g * 1.3 + .15); //dry
  let low = 1.0 - high;
  // (what a wall was made in, seen from across the street: PIECES in the room's scans/material.ts. Boards of cast concrete with a joint and four tie holes, plates of green tin; each has a tone of its own, and dirt runs down from its upper joint) //walls
  var boards = 1.0; //walls
  var weeps = 0.0; //walls
  if (upright * @boards > 0.0) { //walls
    let size = select(vec2f(1.8, 1.2), vec2f(1.5, 2.4), layer == 13u); //walls
    let laid = vec2f(on.x, T.y) / size; //walls
    let q = abs(fract(laid) - .5) * size; //walls
    let line = max(p.dist * .0011, .012); //walls
    let rim_ = size * .5 - q; //walls
    let seam = (1.0 - smoothstep(line, line * 2.2, min(rim_.x, rim_.y))) * (n2.g * .5 + .3); //walls
    let tie = select(0.0, .75 - .75 * smoothstep(line, line * 2.4, length(q - size * vec2f(.27, .25))), layer != 13u); //walls
    let die = fract(sin(dot(floor(laid), vec2f(12.9898, 78.233))) * 43758.5453) - .45; //walls
    let away = @boards * upright; //walls
    boards = mix(1.0, (die * .62 + 1.0) * (1.0 - max(seam, tie)), away); //walls
    weeps = exp((fract(laid.y) - 1.0) * size.y * 2.6) * smoothstep(.35, .75, thin) * .75 * away; //walls
  } //walls
  let soot = clamp((streak * 1.15 + foot + damp * .55 + weeps) * (low * .7 + .65), 0.0, 1.0) * upright * dirt; //walls
  let soot = clamp((streak * 1.15 + foot + damp * .55) * (low * .7 + .65), 0.0, 1.0) * upright * dirt; //pole
  let lying = smoothstep(.35, .8, n1.g + low * .35) * f32(level) * dirt * .6;
  let grime = max(soot, lying); //dry
  let grime = lying; //lines
  let stain = mix(vec3f(.035, .028, .02), vec3f(.085, .045, .02), smoothstep(.45, .7, n1.a));
  var base = mix(vec3f(grey), skin, .8) * vec3f(.95, 1.0, 1.06) * cloud * tint;
  let sore = n1.r * .5 + n2.r * .4 + thin * .12;
  let rust = smoothstep(.565, .63, sore) * own.w;
  base = mix(base, mix(vec3f(.05, .018, .01), vec3f(.32, .13, .05), n2.g) * min(grey * 1.5 + .6, 1.3), rust * .9);
  base = mix(base, stain, grime * .86);
  base *= mix(1.0, smoothstep(-.05, .5, high), select(0.0, .72, level));
  base *= boards; //walls
  base *= 1.0 - wet * mix(.14, .3, n2.b); //lines
  // Water (the room: src/look/near/wet.ts). Down in the city the ground is never quite dry: it stands in hollows some metres wide and in the low parts of the stone. 'soaked': 1 for paving that a district keeps damp, 2 where every slab is soaked and dark
  let least = 1.0 - smoothstep(245.0, 265.0, T.y); //dry
  let film = select(.62 * smoothstep(.2, .38, wet) * least, wet, damp_) * smoothstep(.7, .9, n.y) * f32(!plain); //dry
  let film = wet * f32(n.y > 0.0); //lines
  let pool = smoothstep(0.0, .34, film * .62 + n1.r * .75 + n2.r * .12 - high * .34 - .68) * step(.02, film);
  let on_slab = P.xz / 1.1;
  let in_row = vec2f(on_slab.x + floor(on_slab.y) * .5, on_slab.y);
  let slab = floor(in_row);
  let dice = fract(sin(vec2f(dot(slab, vec2f(41.3, 28.9)), dot(slab, vec2f(17.7, 63.1)))) * vec2f(2371.3, 3517.9));
  // (next to nothing of the stone is left in its joints)
  let edge = fract(in_row); //lines
  let rim = min(edge, 1.0 - edge) * 1.1; //lines
  let dot_ = max(length(abs(p.ddx_pos.xz) + abs(p.ddy_pos.xz)), .004); //lines
  let gap = smoothstep(.009, dot_ + .009, min(rim.x, rim.y)) * .85 + .15; //lines
  let stone = mix(1.0, (fract(sin(dot(slab, vec2f(12.99, 78.23))) * 4375.85) * .5 + .75) * mix(1.0, gap, clamp(.018 / dot_, .25, 1.0)), smoothstep(.0, .2, film)); //lines
  // (the square's is laid three times lighter while its lamps burn, or it is black under them: STONE in the room's src/districts/dragon-gate/square.ts. Hum Street's and the riverside's lie lower, and three times as light they were just that much too bright)
  // (what is only damp, without rain, stays nearly as light as it was, and a wall quite: 'rained' in the room's scans/material.ts)
  base *= (1.0 - film * (smoothstep(.25, .75, w0.r) * .34 + .1) * select(.2, 1.0, damp_)) * (1.0 - pool * select(.42, .2, damp_)) * select(1.0, (.95 - .53 * wetness) * select(1.0, 3.0, light_ && T.y > 235.0), damp_); //dry
  base *= (1.0 - pool * .2) * stone * .34; //lines
  let pores = clamp(dot(c0, vec3f(.2126, .7152, .0722)) / .199, .5, 1.6); //dry
  let painted = mix(tint * mix(1.0, pores, .35) * (n2.r * .16 + .92), stain + tint * .25, clamp(foot * .4 + streak * .22, 0.0, .6) * (dirt + .4)); //dry
  let albedo = min(select(base, mix(tint, painted, upright * @coat), plain), vec3f(.95)); //dry
  let albedo = min(base, vec3f(.95)); //lines
  let near = 1.0 - smoothstep(20.0, 60.0, p.dist);
  // (a film of water follows the stone's grain, which is finer than its picture: that is what makes wet stone glitter, and what breaks a lamp's line in it)
  var fine = vec2f(.5);
  if (damp_ && film * near > 0.0) { fine = ws_wide(grain, on * 3.3, g * 3.3).rg; }
  let bent = (s0.rg * 2.0 - 1.0 + (fine - .5) * (film * .22)) * (near * (1.0 - pool * select(.86, .6, damp_)));
  let bend = bent * select(select(1.0, .25, plain), .32, damp_);
  let nn = normalize(n + t * bend.x + b * bend.y);
  // (the room's own sums: 'rough' and 'flat' in scans/material.ts)
  let steel = layer >= ${CODE.metal}u; //dry
  // (what is half metal keeps the rest of its colour: 25 all metal, and .15 less with each number)
  let metal = select(0.0, 4.75 - f32(layer) * .15, steel); //dry
  // On the plain city's fronts, in that city's light, which lies where the district's does otherwise (zone.ts): what comes from all sides, and what a glossy face gives back of the air along the way it looks
  if ($city > .5) { //either
    let e = 1.0 - max(dot(nn, p.view), 0.0); //city
    let mirror = @plain(m, $air, P + reflect(-p.view, nn) * 2.5).rgb * (${f(HOUR.thrown / Math.PI)} * select(wet * .6 * smoothstep(.2, .6, high), .55, steel)); //city
    return @end(albedo * @falls(@plain(m, $air, P + nn), nn, @shade(m, p, p.nrm)) + mirror * mix(select(vec3f(.04), albedo, steel), vec3f(1.0), e * e * e * e * .7), nn); //city
  } //either
  //only the city's ends here
  @bare = max(metal, .04); //dry
  let flat_ = w0.g * .85 + .15;
  let worn = mix(mix(w0.r, .95, grime * .75), .92, rust);
  let kept = mix(mix(.32, .44, smoothstep(.2, .9, mix(worn, worn * .42 + .05, film))), .28, pool) + (1.0 - soak) * .2; //dry
  let kept = mix(mix(.46, .6, smoothstep(.2, .9, mix(worn, worn * .42 + .05, film))), .4, pool); //lines
  @rough = select(select(mix(mix(worn, worn * .42 + .05, film * .15), .07, pool), kept, damp_), mix(.75, .2, wet), plain); //dry
  @rough = min(@rough + @thin, 1.0); //dry
  @rough = kept; //lines
  // (of what comes from every side, the lamps too far off to be reckoned singly among it, soaked stone takes and mirrors .16, as the room has it: with all of it a floor looked dry, and from 12 m on it was grey)
  let open_ = select(flat_ * (1.0 - .84 * soak), 1.0, plain); //dry
  let open_ = flat_ * .16; //lines
  let dye_ = albedo * (1.0 - metal); //dry
  let dye_ = albedo; //lines
  var got = @lit(m, P, nn, P + p.view * p.dist, p.sun, false);
  // (and what wears the plain city's concrete from afar has that city's light there, as in the room: in its district's own light the western stair stayed nearly black) //street
  if (@pale > 0.0) { got = mix(got, @falls(@plain(m, $air, P + nn), nn, 0.0), @pale); } //street
  let shines = @glossy(m, P, nn, p.view, mix(vec3f(.04), albedo, metal), open_); //dry
  let shines = @glossy(m, P, nn, p.view, vec3f(.04), open_); //lines
  var light = dye_ * (got - @comes * ((1.0 - open_ * @keeps) * ${f(1 / Math.PI)})) + @floor(albedo, nn) + shines;
  if (film > .02) { //lines
  if (film > .02 && !damp_) { //street
  if (film > .02) { //pole
    let much = mix(film * .6, 1.0, pool); //dry
    let level_ = 1.0 - clamp(p.view.y, 0.0, 1.0);
    let eye = mix(.5, 2.6, level_ * level_);
    // The long soft lines that its neon, its lanterns and its lit shops draw in soaked stone, laid by hand (the room: streaks() in src/look/light/lines.ts). No two slabs lie quite level, and that is where a line breaks //lines
    let slope = bent * .45 + (dice - .5) * .045; //lines
    let to = normalize(p.view.xz + 1e-4); //lines
    let soft = @rough * 2.2; //lines
    // (no more than the 24 nearest the eye, and none from 46 m on: they fade, and none jumps) //lines
    let lens = P + p.view * p.dist; //lines
    let last = min(@last(m, lens), 46.0); //lines
    var sum = vec3f(0.0); //lines
    // (which of them reach this square of the floor at all stands in the lamps' picture, a bit for each) //lines
    let square = floor((P.xz - ${`vec2f(${ON.low.map(f).join(', ')})`}) / ${f(ON.side)}); //lines
    let on = last > 0.0 && all(square >= vec2f(0.0)) && all(square < ${`vec2f(${ON.many.map(f).join(', ')})`}); //lines
    for (var i = 0u; i < select(0u, 3u, on); i++) { //lines
     var left = pack4x8unorm(ws_whole_at(m, $lamps, vec2f(square.x * 3.0 + f32(i), square.y) + ${`vec2f(${f(ON.x)}, ${f(ON.y)})`})); //lines
     while (left != 0u) { //lines
      let k = (i * 32u + firstTrailingBit(left)) * 7u; //lines
      left &= left - 1u; //lines
      let at = vec3f(@LYING[k], @LYING[k + 1u], @LYING[k + 2u]); //lines
      let off = distance(at, lens); //lines
      if (off > last) { continue; } //lines
      let way = at - P; //lines
      let far = max(length(way), .5); //lines
      if (far > 26.0) { continue; } //lines
      let half = way / far + p.view; //lines
      let lean = half.xz / max(half.y, .02) - slope; //lines
      let a = (lean.y * to.x - lean.x * to.y) / (soft * .03 + @LYING[k + 6u] / far); //lines
      if (abs(a) > 6.0) { continue; } //lines
      let along = dot(lean, to) / (soft * .3 + .06); //lines
      let d = a * a + along * along + 1.0; //lines
      sum += vec3f(@LYING[k + 3u], @LYING[k + 4u], @LYING[k + 5u]) * (smoothstep(26.0, 12.0, far) * min((46.0 - off) / 12.0, 1.0) * clamp((last - off) / 4.0 + select(0.0, 1.0, last > 45.9), 0.0, 1.0) / (d * d)); //lines
     } //lines
    } //lines
    light += sum * (stone * eye * flat_); //lines
    let tilt = (dice - .5) * .045 + bend * .05; //dry
    let way = reflect(-p.view, normalize(vec3f(tilt.x, 1.0, tilt.y))); //dry
    light += (@open(m, P + way * 3.0).rgb + @open(m, P + way * 7.0).rgb) * (eye * mix(much, much * much, .5) * ${f(STREAK / HOUR.thrown)}); //dry
  }
  // Damp paving shows no picture of the street, but each lamp of its own district lies in it as a long line that runs toward the eye (the room: lines() in src/look/light/lines.ts). The real lights end where they light little, and their shine lies halfway to them, past that end: what they give already is left out //street
  if (damp_ && !plain) { //street
    let Q = P + 250.0; //street
    let eye = Q + p.view * p.dist; //street
    let up = normalize(vec3f(bend.x * 1.7, 1.0, bend.y * 1.7)); //street
    let nv = max(dot(up, p.view), .04); //street
    let own_ = @rough * @rough * .3844; //street
    var sum = vec3f(0.0); //street
    for (var i = 0u; i < ${STREETS.length}u; i += 8u) { //street
      if (any(Q < vec3f(@STREETS[i], @STREETS[i + 1u], @STREETS[i + 2u])) || any(Q > vec3f(@STREETS[i + 3u], @STREETS[i + 4u], @STREETS[i + 5u]))) { continue; } //street
      for (var k = u32(@STREETS[i + 6u]); k < u32(@STREETS[i + 7u]); k += 8u) { //street
        let at = vec3f(@LINES[k], @LINES[k + 1u], @LINES[k + 2u]); //street
        let seen = min((46.0 - distance(at, eye)) / 12.0, 1.0); //street
        if (seen <= 0.0) { continue; } //street
        let to = at - Q; //street
        let dd = max(dot(to, to), .2); //street
        let off = sqrt(dd); //street
        let way = to / off; //street
        let half = normalize(way + p.view); //street
        let nl = clamp(dot(up, way), 0.0, 1.0); //street
        let nh = clamp(dot(up, half), 0.0, 1.0); //street
        // (a big thing shines as if the ground were rougher, and no brighter in all) //street
        let a = clamp(own_ + @LINES[k + 7u] / (off * 2.0), .02, 1.0); //street
        let q = nh * nh * (a * a - 1.0) + 1.0; //street
        let s = a * .5; //street
        let w = min(dd / (@LINES[k + 3u] * @LINES[k + 3u]), 1.0); //street
        let rest = 1.0 - (1.0 - w * w) * (1.0 - w * w); //street
        sum += vec3f(@LINES[k + 4u], @LINES[k + 5u], @LINES[k + 6u]) * (seen * rest * own_ * own_ * nl * (pow(1.0 - max(dot(p.view, half), 0.0), 5.0) * .96 + .04) / (12.566 * q * q * mix(nl, 1.0, s) * mix(nv, 1.0, s) * dd)); //street
      } //street
    } //street
    light += min(sum, vec3f(1.2)) * (mix(.9, 1.6, soak) * mix(flat_ * flat_ * flat_, 1.0, soak)); //street
  } //street
  return @end(light, nn);
}`;
/** Everything built of scanned surfaces, of paint or of metal. Its picture lies where it stands. */
const without = (marks: readonly string[], code: string): string => code.split('\n').filter((l) => !marks.some((mark) => l.includes(`//${mark}`))).join('\n');
/** What each leaves out of the one text above: paving all that is dry, a bar the boards of a wall. A wall is lit either as a district's or as the plain city's, each by a shader of its own (a bar asks), and what only the other needs isn't in it */
const LEAVES = { stuff: ['lines', 'pole', 'either', 'city'], outer: ['lines', 'pole', 'either', 'street'], bar: ['lines', 'walls', 'street'], paved: ['dry', 'street', 'pole', 'walls', 'either', 'city'] } as const;
const cut = (name: keyof typeof LEAVES): string => { const all = without(LEAVES[name], SCAN), [first, rest] = all.split("  //only the city's ends here\n"); return name === 'outer' ? `${first}}` : first! + rest!; };
const built = (name: keyof typeof LEAVES) => shader({
  name, district: name === 'paved', uses: ['air', 'lit', 'falls', 'end'], textures: [...(name === 'paved' ? [] : ['suns']), 'colour', 'slope', 'rough', 'noise', 'streaks'], extra: ['aCode', 'aTop', 'aFoot', 'aYaw'], kinds: ['aCode'],
  code: /* wgsl */ `${name === 'paved' ? '' : SUN_AT}
${cut(name)}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
${name === 'paved' ? `  // (a coarser step of the paving joins corners that are kept differently damp. Between them the number would run through every scan there is, brick and tin across the slabs: so it is always the nearest of the three that the paving has)
  let code = select(select(2130u, 2162u, p.extra.x > -1950.0), 2258u, p.extra.x > -1886.0);` : '  let code = u32(p.extra.x + 4096.5) & 4095u;'}
${name === 'stuff' || name === 'outer' ? `  // (some concrete is stained nearly black close by and pale from afar: src/convert.ts, PALE. And from how far off a wall shows the boards it was made in)
  let turns = (code & 31u) == ${CODE.pale}u;
  let layer = select(code & 31u, 2u, turns);
  let afar = smoothstep(16.0, 34.0, p.dist) * f32(turns);
  @pale = afar;
  @boards = select(smoothstep(3.0, 14.0, p.dist) * f32(layer == 0u || layer == 13u), afar, turns);
  let wet = mix(f32((code / ${CODE.wet}u) & 3u) / 3.0, .33, afar);
  let dye = mix(p.col.rgb * 2.0, ${v3([1.16, 1.145, 1.18])}, afar);
  let dirt = mix(p.col.a, .47, afar);` : `  let layer = code & 31u;
  let wet = f32((code / ${CODE.wet}u) & 3u) / 3.0;
  let dye = p.col.rgb * 2.0;
  let dirt = p.col.a;`}
  let n = p.nrm;
  let level = abs(n.y) > .7;
  let round_ = (code & ${CODE.round}u) != 0u;
  let turned_ = (code & ${CODE.turned}u) != 0u;
  // (the tiles of a hollow roof run down its slope, whichever way it looks)
  let sideways = (!level || layer == ${ROOF}u) && abs(n.x) > abs(n.z);
  let P = p.pos;
  var t = vec3f(1.0, 0.0, 0.0);
  var pt = t;
  var pb = t;
  if (round_) {
    if (sideways) { t = vec3f(0.0, 0.0, -1.0); }
    // (round a pipe the way across turns from dot to dot, and a hundred metres from the middle that would shake the picture: there it lies along the world's own axes)
    pt = abs(t);
    pb = select(vec3f(0.0, 1.0, 0.0), pt.zyx, level);
    t = normalize(t - n * dot(n, t));
    // (what turns away within a few dots, a wire or a thin rail, has no glint of its own: three.js adds to its roughness how far its normal turns from dot to dot. Its fourth number is how thick it is, but a bar that is a copy finds it by itself, since it lies round its own middle)
    @thin = length(p.ddx_pos) / max(${name === 'bar' ? 'dot(P - p.origin, n)' : 'p.extra.w'}, .004);
  } else {
    if (level) { t = normalize(t - n * n.x); } else { t = normalize(vec3f(n.z, 0.0, -n.x)); }
    if (level || (code & ${CODE.askew}u) != 0u) { t = t * cos(p.extra.w) + cross(n, t) * sin(p.extra.w); }
  }
  var b = cross(n, t);
  if (turned_) { let was = t; t = b; b = was; }
  if (!round_) { pt = t; pb = b; } else if (turned_) { let was = pt; pt = pb; pb = was; }
  let more = f32(code / ${CODE.more}u);
  let kept_ = level && !round_;
${name === 'paved' ? `  return @laid(p, m, layer, wet, n, level, t, b, pt, pb, dye, dirt, p.extra.y, p.extra.z, select(0.0, more, kept_));` : `  // (some paint shines a little by itself, as the room's walls under eaves do: src/look/scans/material.ts, 'own')
  let faint = select(more, 0.0, kept_);
  // (and only paint that stands upright, is no flat strip, isn't round and hardly shines has the grain and the dirt of plaster: 'coat' there. All other paint is one clean colour)
  @coat = select(smoothstep(.38, .46, p.extra.y + p.extra.z), 0.0, round_ || faint > 2.5 || layer > ${CODE.paint}u);
  let s = @laid(p, m, layer, wet, n, level, t, b, pt, pb, dye * select(1.0, .15, faint > 2.5 && layer >= ${CODE.paint}u), dirt, p.extra.y, p.extra.z, select(0.0, more, kept_));
  return Surface(s.color + dye * (faint * ${f(BRIGHTEST / 255)}), s.alpha, s.nrm, s.rough, s.glow, s.metal, s.lit);`}
}`,
});
export const stuff = built('stuff');
/** and the same on the plain city's fronts, in that city's light */
export const outer = built('outer');
/** straight bars that stand by the thousand, each as thick as its place asks. They have a shader of their own: who asks where a thing stands can't be joined with others into a block (crates/cook, `Few`), and of the rest there are thousands that stand once or twice */
export const bar = built('bar');
/** the Night Market's paving, in which its lamps lie as long lines */
export const paved = built('paved');
/** Tubes, bulbs and lit paper. */
const shining = (name: 'glow' | 'lantern') => shader({
  name, ...(name === 'lantern' ? { district: true, uses: ['air', 'lit', 'end'] } as const : { uses: ['end'] } as const), extra: ['aGlow'],
  code: /* wgsl */ `
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let into = max(dot(p.nrm, p.view), 0.0);
  let bright = step(.35, p.extra.x);
  let core = into * into * into * bright;
  let tint = p.col.rgb * 2.0;
  return @end(mix(tint, vec3f(1.0), .07 * core) * (mix(1.0, .62 + core * .5, bright) * p.extra.x * ${f(BRIGHTEST)})${name === 'lantern' ? ` + tint * (.15 * @lit(m, p.pos, p.nrm, p.pos + p.view * p.dist, p.sun, false))` : ''}, p.nrm);
}`,
});
/** What shines by itself; and in a district a paper lantern beside a hot lamp is paler, for what shines keeps .15 of its colour for the light of others. */
export const glow = shining('glow'), lantern = shining('lantern');
export const leaf = shader({
  name: 'leaf', district: true, uses: ['air', 'lit', 'end'], textures: ['sheet'], maxOffset: 0,
  code: /* wgsl */ `
fn surface_leaf(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // (a leaf of a round bush looks out of the bush from both its sides: src/convert.ts tells it in what is over of the open air's number)
  let round = step(${f((1 + LEAF.open) / 2 - .25)}, p.col.a);
  let n = select(-p.nrm, p.nrm, p.front || round > .5);
  let face = ws_tex(m, $sheet, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb * 1.4;
  // (green is a leaf, waxy and paler from below; petals and dry leaves are dull and the same from both sides. Far leaves are smaller than a point of the picture: there their shine would only glitter)
  let leafy = smoothstep(0.0, .02, face.g - face.r);
  let under = select(1.0, 0.0, p.front);
  let own = mix(face, mix(face, dot(face, vec3f(.3, .6, .1)) * vec3f(1.05, 1.15, .8), .35), under * leafy);
  @rough = mix(.9, .22, mix(.1, .8, leafy) * mix(1.0, .45, under) * mix(1.0, .45, smoothstep(5.0, 18.0, p.dist)));
  let open = mix(.35, 1.0, clamp((p.col.a - round * ${f(1 - LEAF.open)}) / ${f(LEAF.open)}, 0.0, 1.0));
  // (what has gone through a leaf has lost its blue and much of its red; a petal keeps its own colour)
  let through = face * mix(vec3f(1.05), vec3f(1.7, 1.45, .45), leafy);
  let light = @lit(m, p.pos, n, p.pos + p.view * p.dist, p.sun, true);
  let shines = @glossy(m, p.pos, n, p.view, vec3f(.04), open);
  // (what hides a leaf hides it from the light of all sides, not from a lamp)
  // (the room holds the colours of its city's leaves back: 'calm' there)
  let seen = mix(vec3f(dot(own, vec3f(.3, .6, .1))), own, .62) * .8;
  let lets = mix(vec3f(dot(through, vec3f(.3, .6, .1))), through, .62) * .6;
  return @end(seen * (light - @comes * ((1.0 - open * @keeps) * ${f(1 / Math.PI)})) + lets * @behind * open + @floor(seen, n) + shines, n);
}`,
});
/** Washing, awnings and what lies on the stalls: a painted sheet. */
export const cloth = shader({
  name: 'cloth', uses: ['air', 'lit', 'falls', 'through', 'end'], textures: ['suns', 'sheet', 'form'], params: { through: .6, dim: .95, /* 1: piled goods, whose second sheet tells the slope and the hollows between them */ piled: 0 },
  code: /* wgsl */ `${SUN_AT}
fn surface_cloth(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var n = select(-p.nrm, p.nrm, p.front);
  var own = ws_tex(m, $sheet, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb * (2.0 * $dim);
  var open = mix(.5, 1.0, p.col.a);
  @rough = .9;
  if ($piled > .5) {
    let ux = p.ddx_uv;
    let uy = p.ddy_uv;
    @rough = .8;
    open = p.col.a;
    // (a crate's leaves and stalks have one point of the sheet each, and no picture: they are their paint alone)
    if (dot(abs(ux) + abs(uy), vec2f(1.0)) < 1e-7) { own = p.col.rgb * ${f(.42 * 2 * 1.12)}; } else {
      let form = ws_tex(m, $form, p.uv, ux, uy).rgb;
      let turn = sign(ux.x * uy.y - uy.x * ux.y);
      let slope = (form.rg - .5) * (3.2 * turn * mix(.8, .35, smoothstep(5.0, 20.0, p.dist)));
      n = normalize(n - normalize(p.ddx_pos * uy.y - p.ddy_pos * ux.y + 1e-9) * slope.x - normalize(p.ddy_pos * ux.x - p.ddx_pos * uy.x + 1e-9) * slope.y);
      @rough = mix(mix(.72, .46, smoothstep(.45, .95, form.b)), .8, smoothstep(6.0, 18.0, p.dist));
      open *= mix(.6, 1.0, smoothstep(.1, .6, form.b));
    }
  }
  var light: vec3f;
  var shines = vec3f(0.0);
  if ($city > .5) { light = @there(m, p.pos, n, @shade(m, p, n)); } else { light = @lit(m, p.pos, n, p.pos + p.view * p.dist, p.sun, true); shines = @glossy(m, p.pos, n, p.view, vec3f(.04), open); }
  return @end(own * (light - @comes * ((1.0 - open * @keeps) * ${f(1 / Math.PI)} * step($city, .5))) + own * @behind * ($through * open * mix(1.0, .667, $city)) + @floor(own, n) + shines, n);
}`,
});
/** Old canvas (the room: awningMaterial in src/look/green/leaf-material.ts): each awning lies on another part of one sheet of wear, with its stains, runs and black corners; where that is pale the sun has bleached
 *  the stripes, and where it has a patch sewn on (its alpha) there are none. Its creases are slopes on a sheet that repeats every 2 m. */
export const awning = shader({
  name: 'awning', uses: ['air', 'lit', 'falls', 'through', 'end'], textures: ['suns', 'sheet', 'wear', 'creases'], extra: ['aThin', 'aLot'],
  code: /* wgsl */ `${SUN_AT}
fn surface_awning(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // (2 and more, -2 and less: the plain city's own, src/things/cloth.ts there. Then it says how much of its stall's lamp it gets, below 0 for what hangs behind the lamp, 2 more where the lamp shines through to the outside, and lot how clean it is, 2, and whether it is striped, 1)
  let city = abs(p.extra.x) > 1.5;
  let close = step(3.5, abs(p.extra.x));
  let behind = city && p.extra.x < 0.0;
  let light = select(p.extra.x, .6, city);
  // (one lot for a whole thing. Its colour won't do: the folds are in that, so the lot ran on from corner to corner and drew the sheet out into lines)
  let lot = select(p.extra.y, p.seed, city);
  let face = select(-p.nrm, p.nrm, p.front);
  let crease = ws_tex(m, $creases, p.uv * vec2f(3.9, 3.1), p.ddx_uv * vec2f(3.9, 3.1), p.ddy_uv * vec2f(3.9, 3.1)).rgb;
  let slope = (crease.rg - .5) * mix(.32, 1.2, light) * mix(1.0, .35, smoothstep(6.0, 22.0, p.dist));
  let turn = sign(p.ddx_uv.x * p.ddy_uv.y - p.ddy_uv.x * p.ddx_uv.y);
  let right = normalize((p.ddx_pos * p.ddy_uv.y - p.ddy_pos * p.ddx_uv.y) * turn + vec3f(1e-9));
  let down = normalize((p.ddy_pos * p.ddx_uv.x - p.ddx_pos * p.ddy_uv.x) * turn + vec3f(1e-9));
  let n = normalize(face - right * slope.x - down * slope.y);
  let side = step(.5, fract(lot * 5.3)) * 2.0 - 1.0;
  let on = vec2f(fract(p.uv.x * 2.0) * .92 * side + lot * 7.31, fract(p.uv.y * 2.0) * .94 + .03);
  let aged = ws_tex(m, $wear, on, p.ddx_uv * 1.9, p.ddy_uv * 1.9);
  let sewn = smoothstep(.75, .85, aged.a);
  let much = (fract(lot * 3.7) * .45 + .55) * mix(.7, 1.0, light);
  let bleached = smoothstep(.52, .8, dot(aged.rgb, vec3f(.3, .59, .11))) * (fract(lot * 9.1) * .42 + .04);
  let stains = mix(vec3f(1.0), clamp(pow(aged.rgb / vec3f(.507, .406, .307), vec3f(1.25)), vec3f(.08), vec3f(1.2)), much);
  let woven = ws_tex(m, $sheet, p.uv, p.ddx_uv, p.ddy_uv).rgb;
  let tarp = woven / vec3f(.117, .174, .146);
  let across = abs(fract((p.uv.x - .515) * 13.83) * 2.0 - 1.0);
  let dyed = mix(p.col.rgb, vec3f(.5, .46, .39), smoothstep(.42, .58, across) * step(.5, p.extra.y % 2.0));
  let paint = select(woven * p.col.rgb * 1.9, dyed * clamp(mix(vec3f(dot(tarp, vec3f(.3, .59, .11))), tarp, .35), vec3f(.5), vec3f(1.5)), city);
  let grey = dot(paint, vec3f(.3, .59, .11)) * 1.12 + .05;
  let worn = mix(mix(vec3f(.82, .8, .77), vec3f(.6, .57, .53), light), vec3f(1.05), smoothstep(.02, .5, crease.b));
  let kept = select(1.0, select(.8, .2, p.extra.y > 1.5), city);
  let cloth = mix(mix(paint, grey * vec3f(1.05, 1.0, .92), bleached * kept), vec3f(.6, .54, .43), sewn * .9 * kept) * mix(vec3f(1.0), stains, kept) * worn;
  // (its stall's lamp shines through it: little from above, more from below, and brightest inside)
  let hangs = select(1.5, select(6.8, mix(.12, 3.4, close), p.front), behind);
  let gets = abs(p.extra.x) - 2.0 - 2.0 * close;
  let spot = select(gets, gets * gets * .94 + .06, close > .5 && behind && p.front);
  let lamp = select(0.0, spot * mix(hangs, select(mix(.08, 1.1, close), 1.8, p.view.y < 0.0), smoothstep(.35, .7, abs(face.y))) * mix(.75, .9, close), city);
  let least = select(vec3f(.05, .04, .03), vec3f(.19, .15, .1) * clamp(aged.rgb / vec3f(.507, .406, .307), vec3f(.2), vec3f(1.2)), behind);
  // little light comes through it, and through heavy canvas less: its weave scatters it, so it is paler and dimmer than the dye, and neither stains nor creases stand hard in it
  let heavy = mix(vec3f(dot(paint, vec3f(.3, .59, .11))), paint, .6) * mix(vec3f(1.0), clamp(aged.rgb / vec3f(.507, .406, .307), vec3f(.5), vec3f(1.2)), .45) * .144;
  let through = mix(select(heavy, cloth * .12, city), cloth * .3, light) * mix(.35, 1.0, p.col.a);
  let own = cloth * .8;
  @rough = .86;
  let open = mix(.35, 1.0, p.col.a);
  var light_: vec3f;
  var shines = vec3f(0.0);
  if ($city > .5) { light_ = @there(m, p.pos, n, @shade(m, p, face)); } else { light_ = @lit(m, p.pos, n, p.pos + p.view * p.dist, p.sun, true); shines = @glossy(m, p.pos, n, p.view, vec3f(.04), open); }
  let got = light_ - @comes * ((1.0 - open * @keeps) * ${f(1 / Math.PI)} * step($city, .5));
  return @end(own * got + through * @behind + @floor(own, n) + shines + (cloth + least) * vec3f(1.0, .62, .3) * lamp, n);
}`,
});
/** The gorge's rock: one painted wall, laid in patches so that it doesn't repeat (the room: src/look/green/cliff.ts). */
export const rock = shader({
  name: 'rock', uses: ['air', 'falls', 'end'], textures: ['suns', 'sheet'],
  code: /* wgsl */ `${SUN_AT}
fn surface_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let W = p.pos + vec3f(0.0, 250.0, 0.0);
  let drift = sin(W.x * .071 - W.z * .053 + W.y * .09) * .5 + sin(W.y * .047 + W.x * .11 + .6) * .5;
  let patch_ = (sin(W.x * .29 + W.z * .37 + sin(W.y * .23) * 1.3) + sin(W.y * .31 + W.x * .17 - W.z * .13 + 1.7)) * .5;
  let at = patch_ * .9 + drift * 2.6 + 20.0;
  let first = floor(at);
  let one = ws_tex(m, $sheet, p.uv + vec2f(fract(first * .381966), 0.0), p.ddx_uv, p.ddy_uv).rgb;
  let next = ws_tex(m, $sheet, p.uv + vec2f(fract((first + 1.0) * .381966), 0.0), p.ddx_uv, p.ddy_uv).rgb;
  let grey = vec3f(.3, .59, .11);
  let both = mix(one, next, smoothstep(.36, .64, fract(at) + (dot(next, grey) - dot(one, grey)) * .2));
  let moss = smoothstep(.01, .09, both.g - max(both.r, both.b));
  let tone = mix(vec3f(.7, .75, .8), vec3f(1.18, 1.09, .98), sin(W.x * .043 + W.z * .061 - W.y * .052 + 2.1) * .3 + drift * .2 + .5);
  let own = mix(both, vec3f(.92, .98, .46) * dot(both, grey), moss * .75) * tone;
  return @end(own * 1.25 * @falls(@air(m, p.pos, p.nrm, ${f(CELLS.off)}), p.nrm, @shade(m, p, p.nrm)), p.nrm);
}`,
});
