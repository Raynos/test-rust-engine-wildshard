// The dusk that every shader here shares (the room: pages/city/hours.ts, pages/city/day.ts, src/look/light).
// A zone's helpers must carry the shader's own name, so `@` becomes `<name>_`. All of them hand over finished light.
import { wgsl, type WgslOptions } from '@engine2/sdk';

/** The room's streets enter at 250 m, so there is the zone's 0. */
export const MIDDLE = 250;
const DIR = [-.9720740551769455, .1908089953765448, .13661609910710593] as const;
/** The room's evening, as it stands in pages/city/hours.ts. */
export const HOUR = {
  towards: DIR, sun: [9, 3.9, 1.35], sky: [1.46, 1.53, 2.06], ground: [.95, .68, .56], zenith: [.14, .19, .38], skyline: [.5, .38, .6], glow: [1.04, .38, .11], strip: [1.88, .71, .22], under: [.22, .2, .31],
  cloud: .8, lit: 1.15, thrown: 5.5, far: .6, dusk: .75, least: .3, most: 12,
} as const;
/** The room's hour in its districts, by its own clock (18.64 in src/zone/city/open.ts, read off src/look/light/hours.ts): another sky than the plain city's, less from the ground, more sun.
 * `least`: so much of the sky everywhere; `thrown`: what counts of the light that walls throw back; `round`: and once more of it, from the side it comes from; `shade`: the darkest that anything looks there (its src/zone/city/dress.ts) */
export const DISTRICT = {
  towards: [-.993231, .113781, .023349], sun: [14.632, 6.828, 2.244], sunk: [17.415, 8.127, 2.67], sky: [1.1239, .72517, .64958], ground: [.14669, .09792, .07863], least: .1562, thrown: .5, round: [.27867, .16392, .09835], lift: 1.1902, shade: [.09, .108, .138], shine: .4,
} as const;
/** The blocks of light (tools/light.ts): cells of 2 m, in bricks of `side` cells a side whose outermost lie in the next one too. `n` places of 14 m a side of the city; `wide` bricks stand in a row of the picture, `across` levels in a row of the one that says where each lies */
export const BRICK = { cell: 2, side: 8, n: 37, wide: 64, across: 6, low: [-256, 0, -256] } as const;
/** The plain city's light, as the room bakes and draws it (its tools/city-light.ts and pages/city/day.ts): cells of `cell` m, `n` a side, `across` levels in a row of our picture. `off`: so far off a wall it is asked, or a wall would read its own inside; `holds`: so much is taken from what is right before a lamp */
export const CELLS = { cell: 4, n: 128, across: 16, low: [-256, 0, -256], off: 2.4, holds: .35 } as const;
/** what the districts' pictures hold at most, and how their lamps count where the cells have them (the room: `gain` in src/look/light/light.ts) */
export const OWN = { back: 3, far: 192, gain: .4 } as const;
/** The districts' lamps one by one. Lists by places of `side` m (`places` a side of the city, `across` levels in a row of their picture), `row` names in a row and `most` for a place (the room lets itself have 24 in 4 m); `before`: m before a place from which its lamps' metres count;
 * `fine`: a list says where a lamp hangs in steps of so many metres, and the table how far on from there; `reach` and `bright`: the most there is; `wide` lamps in a row of their table and `maps` of their pictures; `eyes` places a side for how far from an eye they are reckoned at all; `least`: what adds less than this share of the light anywhere in a place is left out */
export const LAMPS = { side: 7, places: 74, across: 9, row: 480, most: 32, before: 28, cell: 2.5, fine: .3125, steps: 28, reach: 32, bright: 512, wide: 120, maps: 85, eyes: 64, least: .02 } as const;
/** Where the lamps' numbers lie in the one picture that is always whole on the card (src/air.ts puts it together), in its texels of four numbers: the list of each place, two to a texel; how far the lamps reach from an eye, by layers; behind the last of
 *  those the lamps themselves, two texels one under the other; what each lamp sees, four lamps to a square; and from row $rows on the names in the lists, two texels each again */
export const SHEET = { wide: 2040, lists: { wide: Math.ceil(LAMPS.places / 2), across: 55, y: 0 }, eyes: { across: 31, y: 148 }, lamps: { x: 128, wide: 1856, y: 148 + 128 }, maps: { across: 85, y: 148 + 192 }, names: 1920,
  /** which of the lamps that lie in the Night Market's floor reach a square of it: squares of `side` m from `low` on (x, z), `many` of them, three texels of bits each. Right of the last lists */
  lying: { x: 1024, y: 74, side: 8, low: [-76, 36], many: [21, 18], reach: 26 },
  /** and which brick of light lies at each place (`BRICK`), two to a texel: a level of them, `wide` texels, beside the other. Right of that */
  ours: { x: 1100, y: 74, wide: Math.ceil(BRICK.n / 2) } } as const;

const n = (v: number): string => { const s = String(+v.toPrecision(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const f = n;
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`;
export const SUN = v3(DIR);

/** from the zone's own middle to the city's low corner, and back: a place counted from there is never below 0 */
const UP = [-BRICK.low[0], MIDDLE - BRICK.low[1], -BRICK.low[2]], P = LAMPS.places, E = LAMPS.eyes, /** m: half a step of `fine` through its corners, and a bit */ SPARE = LAMPS.fine * .87 + .01;
const PIECES = {
  /** Light at a place. The districts' lies in bricks: two looks at where its brick lies, and two into it. Where none was kept that is brick 0: no lamps, half the sky */
  air: `
struct @Spot { lo: vec2f, hi: vec2f, t: f32 }
// where number k stands in rows of so many
fn @in_rows(k: f32, wide: f32) -> vec2f { let row = floor((k + .5) / wide); return vec2f(k - row * wide, row); }
// where its pictures lie on the card, looked up once for a dot: it asks them up to forty times. Whoever asks for light calls @take first; @lit does
var<private> @kept: array<WsOnce, 3>;
fn @take(m: MaterialRow) {
  @kept[0] = ws_once(m, $ours, 0u); //tiles
  @kept[1] = ws_once(m, $back, 0u); @kept[2] = ws_once(m, $far, 0u); }
fn @one(o: WsOnce, uv: vec2f) -> vec4f { return ws_near(ws_spot(o, uv), uv); }
// a whole number from two texels side by side; below 0 while they aren't on the card, since a smaller picture of numbers holds wrong ones
fn @number(at: vec2f, size: vec2f) -> f32 { let a = (at + .5) / size; let s = ws_spot_sure(@kept[0], a); let low = ws_near(s, a).r; let high = ws_near(s, a + vec2f(1.0 / size.x, 0.0)).r; return round((low + high * 256.0) * 255.0); }
fn @cell(start: vec2f, k: f32, tall: f32) -> vec2f { let s = step(4.0, k); return (start + vec2f(k - 4.0 * s, s) * 8.0) / vec2f(${n(BRICK.wide * 32)}, tall); }
fn @two(o: WsOnce, q: @Spot) -> vec4f { return mix(@one(o, q.lo), @one(o, q.hi), q.t); }
fn @spot(m: MaterialRow, tall: f32, p: vec3f) -> @Spot {
  let g = clamp((p + ${v3(UP)}) * .5 - .5, vec3f(0.0), vec3f(254.99));
  let place = floor(g / ${n(BRICK.side - 1)});
  let pair = ws_whole_at(m, $lamps, vec2f(place.y * ${n(SHEET.ours.wide)} + floor(place.x * .5), place.z) + vec2f(${n(SHEET.ours.x)}, ${n(SHEET.ours.y)})); //whole
  let no = round(dot(select(pair.zw, pair.xy, fract(place.x * .5) < .25), vec2f(255.0, 65280.0))); //whole
  let no = max(@number((@in_rows(place.y, ${n(BRICK.across)}) * ${n(BRICK.n)} + place.xz) * vec2f(2.0, 1.0), vec2f(${n(BRICK.across * BRICK.n * 2)}, ${n(Math.ceil(BRICK.n / BRICK.across) * BRICK.n)})), 0.0); //tiles
  let r = g - place * ${n(BRICK.side - 1)};
  let start = @in_rows(no, ${n(BRICK.wide)}) * vec2f(32.0, 16.0) + .5 + r.xz;
  let k = min(floor(r.y), 6.0);
  return @Spot(@cell(start, k, tall), @cell(start, k + 1.0, tall), r.y - k);
}
fn @level(o: WsOnce, at: vec2f, j: f32) -> vec4f { return @one(o, (@in_rows(j, ${n(CELLS.across)}) * ${n(CELLS.n)} + at) * vec2f(${n(1 / (CELLS.n * CELLS.across))}, ${n(CELLS.across / (CELLS.n * CELLS.n))})); } //city
// the light on the plain city at a place (rgb), and how much sky stands open there (a): the room's own cells of 4 m, a level of them beside the other in the picture, and its own hold on what is right before a lamp
fn @plain(m: MaterialRow, slot: u32, p: vec3f) -> vec4f { //city
  let g = clamp((p + ${v3([-CELLS.low[0], MIDDLE - CELLS.low[1] - CELLS.cell / 2, -CELLS.low[2]])}) * ${n(1 / CELLS.cell)}, vec3f(.5, 0.0, .5), vec3f(${n(CELLS.n - .501)}, ${n(CELLS.n - 1.001)}, ${n(CELLS.n - .501)})); //city
  let j = floor(g.y); //city
  let o = ws_once(m, slot, 0u); //city
  let c = mix(@level(o, g.xz, j), @level(o, g.xz, j + 1.0), g.y - j); //city
  let l = c.rgb * c.rgb; //city
  return vec4f(l / (max(l.r, max(l.g, l.b)) * ${n(CELLS.holds)} + ${n(1 / HOUR.most)}), c.a); //city
} //city
// what a face at p that looks along n has of it, asked off metres before it
fn @air(m: MaterialRow, p: vec3f, n: vec3f, off: f32) -> vec4f { return @plain(m, $air, p + n * off); } //city`,
  /** The light in a district, as the room has it there: its lamps one by one up to where the 128 nearest to the eye end, then as the cells have them; what walls throw back; the open sky; the low sun. With $city it is the plain city's */
  lit: `
var<private> @comes: vec3f; // what came to the face last asked for, but for the lamps close by and the sun
var<private> @behind: vec3f; // what lamps and the sun threw on its other side
// for where the eye is: how far from it lamps are reckoned one by one, and how far the last of the lines lies that lamps draw in the Night Market's floor. Nothing while the lamps' numbers aren't on the card
fn @eyes(m: MaterialRow, eye: vec3f) -> vec2f {
  if (!ws_whole(m, $lamps)) { return vec2f(0.0); }
  let g = clamp((eye + ${v3(UP)}) * ${n(E / 512)} - .5, vec3f(0.0), vec3f(${n(E - 1.01)}));
  let k = floor(g.y);
  let s = ws_whole_between(m, $lamps, @in_rows(k, ${n(SHEET.eyes.across)}) * ${n(E)} + g.xz + vec2f(.5, ${n(SHEET.eyes.y + .5)}));
  return mix(s.xz, s.yw, g.y - k);
}
fn @ends(m: MaterialRow, eye: vec3f) -> f32 { return max(@eyes(m, eye).x * 56.0 * $near, .01); }
fn @last(m: MaterialRow, eye: vec3f) -> f32 { return @eyes(m, eye).y * 64.0; }
// how much of lamp q gets to a point v from it, d away: the room's own sum (its src/look/light/round.ts)
fn @sees(m: MaterialRow, q: f32, v: vec3f, d: f32, reach: f32) -> f32 {
  let s = v / (abs(v.x) + abs(v.y) + abs(v.z) + 1e-5);
  let fold = (1.0 - abs(s.yx)) * select(vec2f(-1.0), vec2f(1.0), s.xy >= vec2f(0.0));
  let at = select(s.xy, fold, s.z < 0.0) * 11.5 + 12.0;
  let four = floor(q * .25);
  let seen = ws_whole_between(m, $lamps, @in_rows(four, ${n(SHEET.maps.across)}) * 24.0 + at + vec2f(0.0, ${n(SHEET.maps.y)}));
  let far = seen[u32(q - four * 4.0)] * reach;
  let slack = d * .07 + .12;
  return clamp(1.0 - (d - far - slack) / (slack + .1), 0.0, 1.0);
}
// How a lamp shines in a face, as three.js's standard material has it (GGX, Smith's shade, Schlick's edge). A surface says how rough it is before it asks for light; what is left for its matt part comes back
var<private> @rough: f32 = .9;
var<private> @bare: f32 = .04; // the most it throws back seen straight on: 1 for metal
var<private> @shine: vec3f; // times the colour it has seen straight on
var<private> @edge: vec3f; // and white, along its edge
fn @glints(gives: vec3f, way: vec3f, nl: f32, n: vec3f, v: vec3f) -> f32 {
  let r = max(@rough, .045);
  let a2 = r * r * r * r;
  let half = normalize(way + v);
  let nh = clamp(dot(n, half), 0.0, 1.0);
  let vh = clamp(dot(v, half), 0.0, 1.0);
  let nv = clamp(dot(n, v), 0.0, 1.0);
  let white = exp2((-5.55473 * vh - 6.98316) * vh);
  // (where even the brightest point of the shine is under half a step of the picture with the lens wide open, it is left out)
  if (max(gives.r, max(gives.g, gives.b)) * (@bare + white) * .16 < .00003 * a2 * r * r * max(nv, .02)) { return .96 * (1.0 - white); }
  let k = 1.0 - nh * nh * (1.0 - a2);
  let much = gives * (a2 * .5 / (3.14159265 * k * k * max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6)));
  @shine += much * (1.0 - white);
  @edge += much * white;
  return .96 * (1.0 - white);
}
fn @near(m: MaterialRow, p: vec3f, n: vec3f, eye: vec3f, ends: f32, thin: bool) -> vec3f {
  let g = clamp(p + n * .5 + ${v3(UP)}, vec3f(0.0), vec3f(511.9)) / ${n(LAMPS.side)};
  let place = floor(g);
  let pair = ws_whole_at(m, $lamps, @in_rows(place.y, ${n(SHEET.lists.across)}) * vec2f(${n(SHEET.lists.wide)}, ${n(P)}) + vec2f(floor(place.x * .5), place.z));
  let first = round(dot(select(pair.zw, pair.xy, fract(place.x * .5) < .25), vec2f(255.0, 65280.0)));
  var sum = vec3f(0.0);
  if (first < .5) { return sum; }
  let start = @in_rows((first - 1.0) * 4.0, ${n(SHEET.names)}) * vec2f(1.0, 2.0) + vec2f(0.0, $rows);
  let v = normalize(eye - p);
  let corner = (floor((place * ${n(LAMPS.side)} - ${n(LAMPS.before)}) / ${n(LAMPS.cell)}) - 1.0) * ${n(LAMPS.cell)} - ${v3(UP.map((v) => v - LAMPS.fine / 2))};
  // (first in a list stand eight texels, one for each eighth of the place: whose bit is set there reaches into it)
  let eighth = floor((g - place) * 2.0);
  var left = pack4x8unorm(ws_whole_at(m, $lamps, start + vec2f(eighth.x * 2.0 + eighth.z, eighth.y)));
  while (left != 0u) {
    let i = f32(firstTrailingBit(left)) + 4.0;
    left &= left - 1u;
    let a = ws_whole_at(m, $lamps, start + vec2f(i, 0.0));
    // where the lamp hangs, up to ${LAMPS.fine / 2} m each way: enough to leave out nearly all that give nothing before anything more is read
    let hangs = corner + a.rgb * ${n(LAMPS.fine * 255)};
    let about = hangs - p;
    let most = a.a * ${n(LAMPS.reach)} + ${n(SPARE)};
    if (dot(about, about) > most * most || distance(hangs, eye) > ends + ${n(SPARE)}) { continue; }
    if (!thin && dot(about, n) < -${n(SPARE)}) { continue; }
    let q = round(dot(ws_whole_at(m, $lamps, start + vec2f(i, 1.0)).xy, vec2f(255.0, 65280.0)));
    let where_ = @in_rows(q, ${n(SHEET.lamps.wide)}) * vec2f(1.0, 2.0) + vec2f(${n(SHEET.lamps.x)}, ${n(SHEET.lamps.y)});
    let c = ws_whole_at(m, $lamps, where_);
    let lamp = hangs + (c.rgb - .5) * ${n(LAMPS.fine)};
    let to = lamp - p;
    let dd = dot(to, to);
    let reach = c.a * ${n(LAMPS.reach)};
    let on = dot(to, n);
    let w = dd / (reach * reach);
    if (w >= 1.0) { continue; }
    if (!thin && on <= 0.0) { continue; }
    let d = max(sqrt(dd), .01);
    let falls = 1.0 - w * w;
    let much = falls * falls * abs(on) / (max(dd, 1.3) * d) * (1.0 - smoothstep(ends * .7, ends, distance(lamp, eye)));
    if (much < .0004) { continue; }
    let e = ws_whole_at(m, $lamps, where_ + vec2f(0.0, 1.0)).rgb;
    let gives = e * e * (much * ${n(LAMPS.bright)} * @sees(m, q, -to, d, reach));
    if (on < 0.0) { @behind += gives; continue; }
    sum += gives * @glints(gives, to / d, on / d, n, v);
  }
  return sum;
}
fn @lit(m: MaterialRow, p: vec3f, n: vec3f, eye: vec3f, sun: f32, thin: bool) -> vec3f {
  let up = n.y * .5 + .5;
  let away = distance(p, eye);
  // (the cook asks from 400 m for the colour that a surface wears from where this shader ends on, 40 m where detail is short. There every lamp counts one by one, as it does from close by: the cells hold little of a lamp right over a wall, and the wall went dark)
  let ends = select(@ends(m, eye), 1e6, away > 399.0);
  @take(m);
  let q = @spot(m, $high, p + n * 1.2);
  let a = @two(@kept[1], q);
  let way = @two(ws_once(m, $way, 0u), q).rgb * 2.0 - 1.0;
  let long = clamp(length(way), .001, 1.0);
  let to_ = dot(n, way);
  let shape = mix(.55, max(to_ / long * .75 + .25, 0.0) * 1.3 + .06, long);
  var rest = smoothstep(ends * .7, ends, away);
  var lamps = vec3f(0.0);
  @behind = vec3f(0.0);
  if (ends > .01 && away < ends + 20.0) { lamps = @near(m, p, n, eye, ends, thin); }
  // (close to the eye nothing asks for the lamps afar)
  var far = vec3f(0.0);
  if (rest > 0.0) { let l = @two(@kept[2], q); far = l.rgb * l.rgb * (${n(OWN.far * OWN.gain)} * rest * shape); }
  let pale = mix(${v3(DISTRICT.ground)}, ${v3(DISTRICT.sky)}, up) * (a.a + ${n(DISTRICT.least)});
  let half = a.rgb * a.rgb * (mix(1.0, shape, .7) * ${n(DISTRICT.thrown * OWN.back)} + ${v3(DISTRICT.round.map((v) => v * OWN.back))} * max(to_ * 2.0 + 1.0, 0.0));
  @comes = far + half + pale;
  // (its cells say whether the sun gets there at all, and past its shadow picture they are all it has. They are asked close to the face, as the room does at the face itself: over a floor that a low sun grazes they say twice as much a step higher)
  var at_sun = 0.0;
  let turned = dot(n, ${v3(DISTRICT.towards)});
  // (a face that looks away from the sun has no use for them, unless it lets light through)
  if (sun > 0.0 && (thin || turned > 0.0)) { at_sun = @two(@kept[2], @spot(m, $high, p + n * .3)).a; }
  let there = sun * mix(smoothstep(.03, .25, at_sun), at_sun, smoothstep(43.5, 56.0, away));
  let low = max(turned, 0.0) * there;
  // (through a leaf or a cloth comes what a lamp or the sun throws on its other side, and nothing of what comes from everywhere: the room's leaf-material.ts)
  @behind = (@behind + ${v3(DISTRICT.sun)} * (max(-turned, 0.0) * there)) * ${n(1 / Math.PI)};
  var sunny = ${v3(DISTRICT.sun)} * low;
  if (low > .001) { sunny *= @glints(sunny, ${v3(DISTRICT.towards)}, low, n, normalize(eye - p)); }
  return (@comes + lamps + sunny) * ${n(1 / Math.PI)};
}
// the darkest a thing may look, whatever its colour and whatever falls on it: cool, a little less from below and on every second side (the room: src/look/light/light.ts)
fn @floor(dye: vec3f, n: vec3f) -> vec3f {
  let own = dot(dye, vec3f(.3, .55, .15));
  let none = 1.0 - smoothstep(0.0, .2, dot(@comes, vec3f(.3, .55, .15)) * own);
  return ${v3(DISTRICT.shade)} * dye * (none * (n.y * .2 + n.x * .16 + n.z * .09 + .8) / (own + .03) * ${n(1 / Math.PI)});
}
// the light of the open air at a place, from all sides, and its sky
fn @open(m: MaterialRow, p: vec3f) -> vec4f {
  let q = @spot(m, $high, p);
  let a = @two(@kept[1], q);
  let l = @two(@kept[2], q).rgb;
  return vec4f(l * l * ${n(OWN.far)} + a.rgb * a.rgb * ${n(OWN.back / DISTRICT.lift)}, a.a);
}
// All that shines in a face, after @lit: its lamps, and what it mirrors of the air. 'f0': its colour seen straight on; 'open': how much of what comes from all sides gets there. And @keeps: what that leaves for the matt part
// (three.js takes two numbers for it out of a small picture; here they are reckoned, as it did itself before, by Karis)
var<private> @keeps: f32;
fn @glossy(m: MaterialRow, p: vec3f, n: vec3f, v: vec3f, f0: vec3f, open: f32) -> vec3f {
  let nv = clamp(dot(n, v), 0.0, 1.0);
  let r = @rough * vec4f(-1.0, -.0275, -.572, .022) + vec4f(1.0, .0425, 1.04, -.04);
  let two = vec2f(-1.04, 1.04) * (min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y) + r.zw;
  let all = two.x + two.y;
  let plain = two.x * .04 + two.y;
  @keeps = 1.0 - plain - plain * .085714 / (1.0 - (1.0 - all) * .085714) * (1.0 - all);
  let shut = clamp(open - 1.0 + pow(nv + open, exp2(-16.0 * @rough - 1.0)), 0.0, 1.0);
  // (most of what is dull or shut in mirrors less than one can see, and the air is dear to ask)
  let gives = (f0 * two.x + two.y) * shut;
  var seen = vec3f(0.0);
  if (dot(gives, vec3f(1.0)) > .008) { seen = @mirrors(m, p, reflect(-v, n), @rough) * gives; }
  return seen + (@shine * f0 + @edge) * (1.0 + f0 * (1.0 / all - 1.0));
}
// what a glossy face mirrors: the light of the air along the way it looks, soft. (The room asks at 2.6 and at 7.5 m. One place between them is within 1 to 3 steps of 255 of that, and half as dear)
fn @mirrors(m: MaterialRow, p: vec3f, r: vec3f, rough: f32) -> vec3f {
  let air = @open(m, p + r * 5.0);
  return air.rgb * (${n(DISTRICT.shine / Math.PI)} * mix(1.0, .6, rough)) + ${v3(DISTRICT.sky)} * (air.a * clamp(r.y * 1.5 + .25, 0.0, 1.0) * ${n(1 / Math.PI)});
}`,
  /** The same for what stands in the plain city too, and lets light through */
  through: `
fn @there(m: MaterialRow, p: vec3f, n: vec3f, sun: f32) -> vec3f {
  let air = @air(m, p, n, ${n(CELLS.off)});
  @comes = vec3f(1e6);
  @behind = @falls(vec4f(@air(m, p, -n, ${n(CELLS.off)}).rgb, air.a), -n, 0.0);
  return @falls(air, n, sun);
}`,
  /** What falls on a face that looks along n: the sky's light by how much of it is seen, the lamps', and the low sun. */
  falls: `
fn @falls(air: vec4f, n: vec3f, sun: f32) -> vec3f {
  let all = mix(${v3(HOUR.ground)}, ${v3(HOUR.sky)}, n.y * .5 + .5) * mix(${n(HOUR.least)}, 1.0, air.a);
  return (all + air.rgb * ${n(HOUR.thrown)} + ${v3(HOUR.sun)} * (max(dot(n, ${SUN}), 0.0) * sun)) * ${n(1 / Math.PI)};
}`,
  /** The level way along a wall, in steps of 1.4 degrees. A normal comes to the shader in half floats, right to a 2,000th: straight from it, a place 200 m from the city's middle lay up to 10 cm off along its wall, each dot by another bit, and whatever is
   *  painted there by metres was torn to grains */
  along: `
fn @along(n: vec3f) -> vec3f {
  let turn = round(atan2(n.x, n.z) * ${n(128 / Math.PI)}) * ${n(Math.PI / 128)};
  return vec3f(cos(turn), 0.0, -sin(turn));
}`,
  /** The light on what stands past the border (src/outside.ts): the city's cells end there. So much day that its walls are as dark as the city behind them: with .25 they stood pale before it. Its faces to the city keep the city's own. */
  dayed: `
fn @dayed(light: vec3f, at: vec3f, n: vec3f) -> vec3f {
  let a = abs(at + n);
  return select(light, vec3f(.05), max(a.x, a.z) > 251.1);
}`,
  /** A number from two. */
  odd: `
fn @odd(v: vec2f) -> f32 { return fract(sin(dot(v, vec2f(12.9898, 78.233))) * 43758.5453); }`,
  /** What stands in for a district comes in dot by dot, before the district leaves ($stands 1). What the plain city lets go goes the same way ($stands: m by which it is gone; below 0 it comes in as well), each dot by its own distance: many boxes are one body, and the engine lets that go by
   *  drawing it together to its middle, so beams 60 m long flew through the air. 1 where it is there.
   *  (`ws_missing 138` is for the page: it puts 1 there where a thing that leaves from 138 m on isn't loaded yet, so the stand-in is there meanwhile) */
  comes: `
fn @comes(p: PixelIn, m: MaterialRow) -> f32 {
  if ($stands == 0.0) { return 1.0; }
  let by = abs($stands);
  let there = min(max(smoothstep(118.0, 138.0, p.dist), /*ws_missing 138*/0.0) + step(2.0, $stands), max((by - p.dist) * 5.0 / by, step(by, 2.0)));
  return step(fract(52.9829189 * fract(dot(p.px, vec2f(.06711056, .00583715)))), there);   // (never exactly 0 at the middle of a dot)
}
fn @ends(s: Surface, p: PixelIn, m: MaterialRow) -> Surface { return Surface(s.color, @comes(p, m), s.nrm, s.rough, s.glow, s.metal, s.lit); }`,
  /** Finished light. The haze is the engine's. */
  end: `
fn @end(c: vec3f, n: vec3f) -> Surface { return Surface(max(c, vec3f(0.0)), 1.0, n, .9, vec3f(0.0), 0.0, 1.0); }`,
} as const;
export type Piece = keyof typeof PIECES;

/** what a surface in a district asks beside the plain city's light */
const DISTRICTS = ['ours', 'back', 'far', 'way', 'lamps'];
/** A shader whose code may use `@` for its own prefix, and any of the shared pieces. (`lit` asks for both sides of what light comes through: `thin`.) `district`: it stands nowhere else, so it does without the plain city's light (lines marked //city). */
export function shader(options: WgslOptions & { uses?: Piece[]; district?: boolean }) {
  // (where a brick lies whoever has the lamps' picture reads there, in one look and with no tile to find first: lines marked //whole. The others go by the picture of its own: //tiles)
  const { uses = [], district = false, code, textures = [], params = {}, ...rest } = options, air = uses.includes('air') && !district, lit = uses.includes('lit'), full = [...uses.map((u) => PIECES[u]), code].join('\n').replace(lit ? /\n[^\n]*\/\/tiles(?=\n)/g : /\n[^\n]*\/\/whole(?=\n)/g, '').replace(district ? /\n[^\n]*\/\/city[^\n]*/g : /$^/, '').replaceAll(/@(?=[a-zA-Z])/g, `${options.name}_`);
  // (what several shaders ask lies at the same places in each, so that the cook finds their shared helpers alike and writes them once: crates/cook/src/shader.rs)
  const shared: Record<string, number> = air || lit ? { high: 16, rows: 8, near: 1, city: 0, stands: 0 } : uses.includes('comes') ? { stands: 0 } : {};
  return wgsl({ ...rest, params: { ...shared, ...params }, textures: [...(lit ? DISTRICTS : []), ...(air ? ['air'] : []), ...textures], code: asked(options.name, tidy(full)) });
}
const tidy = (s: string): string => s.replace(/\/\/[^\n]*/g, '').replace(/\n\s*\n+/g, '\n').replace(/(?<![\w.)\]])\.(\d)/g, '0.$1').trim();
/** without the helpers that nothing calls: they would count as steps, and be compiled */
function asked(name: string, code: string): string {
  const parts = code.split(/\n(?=fn |struct |var<|const )/), of = (t: string): string | undefined => /^fn (\w+)/.exec(t)?.[1], used = new Set<string>(), left = [`surface_${name}`, `move_${name}`, `far_${name}`, `haze_${name}`];
  for (let fn = left.pop(); fn !== undefined; fn = left.pop()) { if (used.has(fn)) continue; used.add(fn); left.push(...(parts.find((t) => of(t) === fn)?.match(/\w+(?=\()/g) ?? [])); }
  const kept = parts.filter((t) => { const fn = of(t); return !fn || used.has(fn); });
  // (nor variables that none of the rest names)
  return kept.filter((t) => { const v = /^var<private> (\w+)/.exec(t)?.[1]; return !v || kept.some((k) => k !== t && new RegExp(`\\b${v}\\b`).test(k)); }).join('\n');
}
