// The paint of the houses behind the districts (src/towers.ts), all of it reckoned from metres on the house: the room's own formula (its src/look/towers/paint.ts, houseColour, and mesh.ts), dice for dice, so
// that a window is lit here where it is lit there. Left out is only what none of the 3,523 blocks is: terraces, awnings, and a sun of their own.
import { DISTRICT, f, MIDDLE, shader, v3 } from './common.ts';
import list from '../assets/towers.json' with { type: 'json' };

/** what a block can be (the room: src/look/towers/clothe.ts) */
export const KINDS: Record<number, string> = { 0: 'plain', 1: 'homes', 3: 'shop', 5: 'tin', 6: 'cloth', 7: 'glow', 8: 'cage', 10: 'leaves' };
export const FACE = { round: 6 } as const;
/** What a corner says, in whole numbers of 12 bits stored 2,048 lower, as in shaders/front.ts. The lowest bits first: kind (4), face (3: +x -x +y -y +z -z, round), how broad its floor is (2), whether this is a window (1); the lower 12 bits of
 *  its house's number; the upper 2 of those and its lamp (6, 0: none); half its height in 1/64 m */
export interface Says { kind: number; face: number; /** m, the lesser of its half sizes along the ground */ broad: number; house: number; lamp: number; high: number; /** a window of `openings`, just before its wall */ pane?: boolean }
const SMALLER = 2048;
export function packed(s: Says): [number, number, number, number] {
  const t = Math.min(1, Math.max(0, (s.broad - 1) / .8)), broad = Math.round(t * t * (3 - 2 * t) * 3), high = Math.round(s.high * 64);
  for (const [v, most] of [[s.kind, 15], [s.face, 6], [s.house, 9173], [s.lamp, 63], [high, 4095]] as const) if (!Number.isInteger(v) || v < 0 || v > most) throw new Error(`a tower says ${JSON.stringify(s)}: ${v} is over ${most}`);
  return [s.kind + s.face * 16 + broad * 128 + (s.pane ? 512 : 0), s.house % 4096, Math.floor(s.house / 4096) + s.lamp * 4, high].map((v) => v - SMALLER) as [number, number, number, number];
}
const fround = Math.fround, fract = (v: number): number => fround(v - Math.floor(v)), clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** the shader's own dice, number for number */
export function die(v: number): number { const s = (Math.imul(Math.trunc(v) >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul((((s >>> ((s >>> 28) + 4)) ^ s) >>> 0), 277803737) >>> 0; return fround(fround(((w >>> 22) ^ w) >>> 0) / 4294967296); }
/** what tells a wall's dice from those of the house's other walls, by face (the room counts: its own x times two and z times five) */
const WAY = [10.5, 6.5, 8.5, 8.5, 13.5, 3.5] as const;
/** m: of a window at a wall's edge no less than this is a face */
const LEAST = .25;
/** The windows of one wall of a block of homes, dark ones too: from where to where, along the wall and up, both from the block's middle. Just where `surface_tower` paints them, by the same dice.
 *  A look of a zone gives way from 112 m on and is gone at 168 m (crates/stream/src/shaders.rs), and what is left are the colours of the corners: a wall 50 m high was a blank board there. With a face for each window it keeps them.
 *  `middle`: m, how high the block stands as the room counts; `along`, `up`: its half sizes on this wall */
export function openings(house: number, face: number, middle: number, along: number, up: number): [number, number, number, number][] {
  const seed = fround(house / 9173), broad = die(house + 5) * 1.6 + 1.8, room = broad * .5 - .16, side = Math.floor(WAY[face]!), own = (x: number, y: number, k: number): number => die((x + 400) * 37 + (y + 400) * 517 + house + side * 71 + k), out: [number, number, number, number][] = [];
  for (let i = Math.floor(-along / broad + seed * 17); i <= Math.floor(along / broad + seed * 17); i++) {
    if (own(i, 3, 31) < .12) continue; const column = own(i, 7, 61), small = column <= .17, tall = column >= .86, large = column >= .6 && !tall;
    for (let j = Math.floor((middle - up) / 3); j <= Math.floor((middle + up) / 3); j++) {
      if (own(i, j, 83) < .07) continue; const w1 = own(i, j, 0), w2 = fract(w1 * 97.3), w3 = fract(w1 * 391.7);
      const hx = Math.min(small ? .25 : tall ? .42 : large ? room * (w3 * .2 + .76) : w3 * .12 + .48, room), hy = small ? .27 : tall ? .98 : w2 * .16 + .6;
      const x = (i + .5 - seed * 17) * broad - (w2 - .5) * Math.max(room - hx, 0) * 1.5, y = j * 3 + (small ? 2.02 : tall ? 1.16 : 1.62) - middle, at = [clamp(x - hx, -along, along), clamp(y - hy, -up, up), clamp(x + hx, -along, along), clamp(y + hy, -up, up)] as [number, number, number, number];
      if (at[2] - at[0] >= LEAST && at[3] - at[1] >= LEAST) out.push(at);
    }
  }
  return out;
}
/** 1.6 times the open sky, as the room lights them all (its behind(..., CLOCK, 1.6)); from below comes .3 of that */
const K = 2 / Math.PI * 1.6, SKY = DISTRICT.sky.map((v) => v * K), LAMPS = list.lamps as number[][];

export const tower = shader({
  name: 'tower', uses: ['end'], extra: ['aWhat', 'aWide', 'aHigh', 'aOut'], params: { lit: .75, power: 1 },
  code: /* wgsl */ `
fn @die(v: f32) -> f32 { let s = u32(v) * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return f32((w >> 22u) ^ w) / 4294967296.0; }
// from 0 at a to 1 at b, whichever is more
fn @s(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn @r(x: vec4u, k: u32) -> vec4u { return (x << vec4u(k)) | (x >> vec4u(32u - k)); }
// four corners of the noise's cell: a slope out of the dice of each
fn @four(x: vec4i, y: vec4i, z: i32, f: vec3f) -> vec4f {
  let s = 3735928584u;
  var a = vec4u(x) + s;
  var b = vec4u(y) + s;
  var c = vec4u(s + u32(z));
  c = (c ^ b) - @r(b, 14u);
  a = (a ^ c) - @r(c, 11u);
  b = (b ^ a) - @r(a, 25u);
  c = (c ^ b) - @r(b, 16u);
  a = (a ^ c) - @r(c, 4u);
  b = (b ^ a) - @r(a, 14u);
  c = (c ^ b) - @r(b, 24u);
  let h = c & vec4u(15u);
  let X = f.x - vec4f(0.0, 1.0, 0.0, 1.0);
  let Y = f.y - vec4f(0.0, 0.0, 1.0, 1.0);
  let Z = vec4f(f.z);
  let u = select(Y, X, h < vec4u(8u));
  let v = select(select(Z, X, (h == vec4u(12u)) | (h == vec4u(14u))), Y, h < vec4u(4u));
  return select(u, -u, (h & vec4u(1u)) != vec4u(0u)) + select(v, -v, (h & vec4u(2u)) != vec4u(0u));
}
// MaterialX's noise, as the room has it
fn @noise(p: vec3f) -> f32 {
  let c = floor(p);
  let q = p - c;
  let t = q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  let x = vec4i(i.x) + vec4i(0, 1, 0, 1);
  let y = vec4i(i.y) + vec4i(0, 0, 1, 1);
  let g = mix(@four(x, y, i.z, q), @four(x, y, i.z + 1, q - vec3f(0.0, 0.0, 1.0)), t.z);
  let h = mix(g.xz, g.yw, t.x);
  return mix(h.x, h.y, t.y) * .982;
}
// a line every n metres, t wide; its mean where that is finer than a pixel
fn @line(v: f32, n: f32, t: f32, soft: f32, wide: f32, a: f32, b: f32, mean: f32) -> f32 { return mix(@s(t + soft, t, abs(fract(v / n) - .5)), mean, @s(a, b, wide / n)); }
fn @joint(v: f32, n: f32, wide: f32) -> f32 { return @s(.1, .04, abs(abs(fract(v / n) - .5) - .5)) * @s(.6, .15, wide / n); }
fn @box(at: vec2f, size: vec2f, soft: f32) -> f32 { let d = abs(at) - size; return @s(soft, -soft, max(d.x, d.y)); }
fn @bar(v: f32, thick: f32, soft: f32) -> f32 { return @s(thick + soft * .6, thick - soft * .6, abs(v)); }
// the light of the one lamp that lights it most
fn @neon(k: u32, pos: vec3f, n: vec3f) -> vec3f {
  if (k == 0u) { return vec3f(0.0); }
  let all = array<f32, ${LAMPS.length * 5}>(${LAMPS.flatMap(([x, y, z, high, , g]) => [x!, y! - MIDDLE, z!, high!, g! > 100 ? 1 : 0]).map(f).join(', ')});
  let i = (k - 1u) * 5u;
  let to = vec3f(all[i], all[i + 1u], all[i + 2u]) - pos;
  let way = vec3f(to.x, to.y - clamp(to.y, -all[i + 3u], all[i + 3u]), to.z);
  let r = dot(way, way);
  return mix(vec3f(1.0, .102, .161), vec3f(1.0, .553, .239), all[i + 4u]) * (@s(-.6, .4, dot(n, way / sqrt(r + .05))) / (r / 13.0 + 1.0) * @s(324.0, 60.0, r) * 2.2);
}
struct @Wall { house: f32, side: f32 }
fn @own(w: @Wall, a: vec2f, k: f32) -> f32 { return @die((a.x + 400.0) * 37.0 + (a.y + 400.0) * 517.0 + w.house + w.side * 71.0 + k); }

fn @leaves(p: PixelIn, tint: vec3f, y: f32, falls: vec3f, sky: vec3f, high: f32) -> Surface {
  let q = vec3f(p.uv.x, y, p.pos.z);
  let clump = max(@noise(q * 2.6) * .5 + @noise(q * 7.0) * .35 + .75, .15);
  let rim = abs(dot(p.nrm, p.view));
  let holes = @noise(q * 3.1) * .6 + @noise(q * 8.5) * .5;
  let c = mix(vec3f(dot(tint, vec3f(.2126, .7152, .0722))), tint, .6) * 1.5 * falls * clump * (@s(-.9, .8, p.nrm.y) * .75 + .3);
  var s = @end(c + tint * sky * (@s(1.4, .2, high - p.uv.y) * step(abs(p.nrm.y), .5) * .16), p.nrm);
  s.alpha = step(.62 - rim + holes * .9, .18);
  return s;
}
// under and over a broad floor: beams, pipes, damp, and a lamp in some of its bays, or puddles of light on patched felt
fn @floor(p: PixelIn, m: MaterialRow, paint: vec3f, falls: vec3f, house: f32, seed: f32, up: bool, wide: vec2f) -> vec3f {
  let bays = p.uv / 5.2;
  let at = (fract(bays) - .5) * 5.2;
  let die = @die((floor(bays.x) + 900.0) * 91.0 + (floor(bays.y) + 900.0) * 733.0 + house);
  let tight = @s(.35, .1, max(wide.x, wide.y) / 5.2);
  let lamp = mix(vec3f(1.0, .56, .24), vec3f(.75, .92, 1.0), step(die, .07));
  let damp = @s(0.0, .45, @noise(vec3f(p.uv.x * .35, seed * 9.0, p.uv.y * 1.1))) * .5;
  if (up) {
    let to = at - vec2f(fract(die * 17.0) - .5, fract(die * 71.0) - .5) * 2.6;
    let hatch = step(.62, die) * $power * mix(.05, exp(length(to) * -1.15), tight);
    return paint * mix(.62, .95, @die(floor(p.uv.x / 2.7) * 37.0 + floor(p.uv.y / 3.9) * 311.0 + house)) * (falls + lamp * (hatch * 2.6)) * (1.0 - damp * .6);
  }
  let hangs = step(die, .5) * $power;
  let pool = lamp * (mix(.1, exp(length(at) * -.85), tight) * hangs);
  let beams = @line(p.uv.x, 2.6, .07, .03, wide.x, .12, .45, .14) * .55;
  let pipes = @line(p.uv.y, 3.4, .035, .03, wide.y, .12, .45, .07);
  return paint * (falls + pool * 2.4) * ((1.0 - beams) * (1.0 - damp)) + vec3f(.3, .16, .1) * pipes * (falls + pool * 2.0) + lamp * (hangs * @s(.2, .12, length(at)) * tight * 4.0);
}
fn @shop(m: MaterialRow, w: @Wall, across: f32, y: f32, seed: f32, wide: f32) -> vec4f {
  let bays = across / 2.9 + seed * 31.0;
  let bay = floor(bays);
  let open = step(.2, @own(w, vec2f(bay, 1.0), 7.0));
  let b1 = @own(w, vec2f(bay, 2.0), 9.0);
  let b2 = fract(b1 * 61.0);
  let up = y - floor(y / 3.0) * 3.0;
  let shelf = floor(up * 2.6);
  let rack = across * (shelf * .9 + 2.1) + shelf * .37;
  let ware = @own(w, vec2f(floor(rack) + 40.0, shelf), 17.0);
  let stands = @s(.06, -.06, fract(up * 2.6) - (ware * .5 + .22)) * @s(.03, -.03, abs(fract(rack) - .5) - (ware * .2 + .2)) * step(.25, fract(ware * 31.0));
  let close = @s(.3, .1, wide / 2.9);
  let goods = mix(vec3f(1.0), mix(mix(vec3f(1.0, .35, .22), vec3f(.55, .9, .5), step(.4, ware)), vec3f(1.0, .85, .5), step(.65, ware)), close * .5 * stands) * mix(.85, mix(.95, ware * .5 + .25, stands), close);
  let glow = mix(mix(vec3f(1.0, .52, .2), vec3f(1.0, .78, .5), b2), vec3f(.75, 1.0, .92), step(.86, b1)) * goods * ((@s(.1, 1.7, up) * .7 + .3) * step(abs(fract(bays) - .5), .44) * open * (b2 * 1.5 + .9) * $power * 1.15);
  return vec4f(glow, open);
}
fn surface_tower(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let said = vec4u(p.extra + ${f(SMALLER + .5)});
  let kind = said.x & 15u;
  let face = (said.x >> 4u) & 7u;
  let house = f32(said.y | ((said.z & 3u) << 12u));
  let seed = house / 9173.0;
  let high = f32(said.w) / 64.0;
  let tint = p.col.rgb * p.col.rgb;
  let n = p.nrm;
  let y = p.pos.y + ${f(MIDDLE)};
  let SKY = ${v3(SKY)};
  let day = mix(SKY * .3, SKY, n.y * .5 + .5) * mix(.7, 1.0, abs(n.x));
  let falls = day + @neon(said.z >> 2u, p.pos, n) * $power;
  if (kind == 7u) { return @end(tint * ($power * 2.6), n); }
  if (kind == 10u) { return @leaves(p, tint, y, falls, SKY, high); }
  let level = face == 2u || face == 3u;
  let wall = select(1.0, 0.0, level);
  let wide = abs(p.ddx_uv) + abs(p.ddy_uv);
  let across = p.uv.x;
  let top = select(high - p.uv.y, select(high * 2.0, 0.0, face == 2u), level);
  let homes = select(0.0, wall, kind == 1u);
  let blank = select(0.0, 1.0, kind == 0u);
  // (the room counts: its own x times two and z times five)
  let w = @Wall(house, floor(array<f32, 6>(${WAY.join(', ')})[face]));

  // ---- what the wall is made of
  let stuff = @die(house + 77.0);
  let tiled = step(.42, stuff) * step(stuff, .6) * homes;
  let plaster = step(.6, stuff) * step(stuff, .92) * homes;
  let sheet = max(select(0.0, 1.0, kind == 5u), step(.92, stuff) * homes);
  let stain = @noise(vec3f(across * .11, y * .1, seed * 40.0));
  let drip = @noise(vec3f(across * .9, y * .06, seed * 9.0));
  var spots = 0.0;
  if (plaster + sheet + blank > .001) { spots = @noise(vec3f(across * .55, y * .5, seed * 23.0)); }
  let broad = @die(house + 5.0) * 1.6 + 1.8;
  let cell = vec2f(across / broad + seed * 17.0, y / 3.0);
  let id = floor(cell);
  let g = fract(cell);
  let blur = max(wide.x / broad, select(wide.y / 3.0, 0.0, level));
  let fine = @s(.9, .3, blur);
  let off = @s(.16, .24, spots + stain * .5) * plaster;
  let mend = step(.9, @own(w, vec2f(floor(id.x / 2.0), id.y), 41.0)) * homes * .35;
  let rust = @s(.02, .4, spots + drip * .6) * sheet * .6;
  let paint = mix(mix(mix(tint, vec3f(dot(tint, vec3f(.2126, .7152, .0722)) * .75 + .06), off), tint * vec3f(.7, .95, 1.15), mend), vec3f(.2, .085, .045), rust);
  let ribs = sin(select(across, across + p.uv.y, level) / .36 * 6.2832) * @s(.9, .3, wide.x / .36) * sheet * .2;
  // (on a level face the wall's height stands still, so its joints there are one tone)
  let tiles = max(@joint(across, .3, wide.x), @joint(y, .3, select(wide.y, 0.0, level))) * tiled * .16;
  let slabs = max(@joint(across, 2.4, wide.x), @joint(select(y, p.uv.y, level), 3.0, wide.y)) * .13 + @s(.05, .5, drip + spots * .5) * .3;
  let wash = @s(-.1, .5, drip) * exp(top * -.16) * wall * .5;
  var stone = paint * ((stain * .42 + drip * .2 + .96) * (1.0 - wash) * (1.0 - tiles) * (1.0 + ribs) * (1.0 - blank * slabs));
  let great = f32((said.x >> 7u) & 3u) / 3.0;
  var c = stone * falls;
  if (homes > .5) {
    let w1 = @own(w, id, 0.0);
    let w2 = fract(w1 * 97.3);
    let w3 = fract(w1 * 391.7);
    let w4 = fract(w1 * 1553.9);
    let column = @own(w, vec2f(id.x, 7.0), 61.0);
    // each column of rooms has its own sort of window: a bathroom's small one, an ordinary one, a broad one, a door on to a sill
    let small = step(column, .17);
    let tall = step(.86, column);
    let large = step(.6, column) * (1.0 - tall);
    let room = broad * .5 - .16;
    let half = vec2f(min(mix(mix(mix(w3 * .12 + .48, room * (w3 * .2 + .76), large), .42, tall), .25, small), room), mix(mix(w2 * .16 + .6, .98, tall), .27, small));
    let q = vec2f((g.x - .5) * broad + (w2 - .5) * max(room - half.x, 0.0) * 1.5, g.y * 3.0 - mix(mix(1.62, 1.16, tall), 2.02, small));
    let soft = max(blur * 1.4, .012);
    let near = @s(.05, .014, blur);
    let there = step(.12, @own(w, vec2f(id.x, 3.0), 31.0)) * step(.07, @own(w, id, 83.0));
    let pane = @box(q, half, soft) * there;
    let hole = @box(q + vec2f(.03, -.05), half + .09, soft) * there;
    let posts = @bar((fract(q.x / .62) - .5) * .62, .025, soft) * large;
    let frame = max(max(max(@bar(q.x, .025, soft), posts), @bar(q.y - half.y * .46, .025, soft)), 1.0 - @box(q, half - .05, soft)) * near;
    let drawn = step(w4, .46);
    let hand = mix(-1.0, 1.0, step(.5, w2));
    let cloth = max(drawn * step(half.x * (fract(w4 * 7.0) * 1.5 - .6), q.x * hand), step(.7, w4) * step(fract(w4 * 11.0) * .9 - .3, q.y));
    let fold = sin(q.x * 46.0 + w2 * 9.0) * .12 * drawn * near + 1.0;
    let d0 = fract(w4 * 37.0);
    let dye = mix(mix(vec3f(1.0, .93, .8), vec3f(1.0, .42, .3), step(.55, d0)), mix(vec3f(.5, .85, .72), vec3f(1.0, .75, .3), step(.88, d0)), step(.74, d0));
    // blocks of five by three homes are bright or dark together, some houses are dark or awake from top to bottom, and here and there a whole floor is lit
    let awake = @die(house + 613.0);
    let much = mix(.18, max(awake - .26, 0.0) * 1.7 + .7, step(.26, awake));
    let floors = step(.965, @own(w, vec2f(9.0, id.y), 51.0)) * step(.2, awake) * step(.1, $lit);
    let crowd = @own(w, floor(id / vec2f(5.0, 3.0)), 21.0) * min(much, 1.3);
    let on = max(step(w1, $lit * (crowd * .62 + .09) * (much * .35 + .75)), floors);
    let slab = (@s(.94, 1.0, g.y) + @s(.05, 0.0, g.y)) * fine * step(.35, @die(house + 19.0));
    let tongue = @s(.55, 0.0, abs(q.x)) * @s(-half.y - .02, -half.y - .2, q.y) * there * (w3 * .45) * fine;
    stone *= (1.0 - slab * .35) * (1.0 - @s(.62, .92, g.y) * .3 * fine) * (1.0 - tongue);
    // the room: brightest under its lamp. Most have a warm bulb, some a cold tube, a few a red, a green or a pink one
    let cold = step(.83, w3) * (1.0 - floors);
    let hue = mix(mix(vec3f(1.0, .53, .24), vec3f(1.0, .74, .48), w2), mix(mix(mix(vec3f(.57, .82, 1.0), vec3f(1.0, .29, .19), step(.925, w3)), vec3f(.55, 1.0, .62), step(.945, w3)), vec3f(1.0, .41, .63), step(.96, w3)), cold);
    let lx = q.x - (w4 - .5) * .5;
    let ly = q.y - .35;
    let lamp = exp(lx * lx * -3.0 - ly * ly * 1.6) * .9 + .35;
    let at = vec2f(q.x - (w2 - .5) * half.x, q.y + half.y * .5);
    let person = max(@s(.15, .12, length((at - vec2f(0.0, .28)) * vec2f(1.15, 1.0))), @s(.02, -.02, max(abs(at.x) - .24, at.y - .08))) * step(.86, fract(w2 * 53.0)) * @s(.12, .04, blur);
    let inside = hue * (w3 * w3 * 2.0 + .55) * mix(vec3f(lamp), dye * (.5 * fold), cloth) * ((1.0 - frame * .85) * (1.0 - person * .88));
    let caged = step(@own(w, id, 97.0), @die(house + 29.0) * .7) * there * (1.0 - small);
    let bars = max(max(@bar((fract(q.x / .15) - .5) * .15, .013, soft), @bar((fract(q.y / .55) - .5) * .55, .016, soft)) * near, @s(.014, .05, blur) * .25) * @box(q + vec2f(0.0, .1), half + vec2f(.14, .2), soft) * caged * .85;
    // a lamp on the wall here and there, and its warm cone down the wall
    let to = vec2f(q.x - (half.x + .28) * hand, q.y - (half.y + .12));
    let bulb = step(.92, @own(w, id, 131.0)) * ($lit * .5 + .5) * $power * fine;
    let edge = @s(0.0, .12, g.x) * @s(1.0, .88, g.x);
    let lamped = vec3f(1.0, .58, .27) * (bulb * exp(length(to * vec2f(1.5, mix(3.0, .75, step(to.y, 0.0)))) * -1.7) * edge * @s(0.0, .12, g.y) * 3.2);
    let windows = mix(vec3f(1.0, .6, .3) * ($lit * (crowd * .13 + .015 + floors * .2)), inside * (on * pane * (1.0 - bars)), fine) * 2.5;
    let spill = hue * (on * there * exp(length(max(abs(q) - half, vec2f(0.0))) * -3.2) * edge * @s(0.0, .1, g.y) * @s(1.0, .9, g.y) * fine * 1.5);
    // a pane with nobody home: some hold the sky, behind some hangs a pale curtain
    let glass = mix(SKY * ((w3 * w3 * .42 + .05) * (q.y * .5 + .9)), dye * falls * (.34 * fold), cloth * step(.35, w2)) * (pane * (1.0 - on) * (1.0 - frame * .6) * (1.0 - bars) * fine);
    let ac = vec2f(q.x - hand * .12, q.y + half.y + .36);
    let unit = @box(ac, vec2f(.38, .23), soft) * step(@own(w, id, 113.0), .3) * there * fine;
    let fan = @s(.19, .16, length(ac + vec2f(.12, 0.0))) * (near * .6 + .2);
    c = mix(stone, vec3f(.5, .49, .45) * (1.0 - fan * .75), unit * .85) * (falls + spill + lamped) * (mix(1.0, .34, hole * fine) * (1.0 - pane * fine * (1.0 - frame) * .9)) + windows + glass + vec3f(1.0, .7, .4) * (bulb * @s(.11, .05, length(to)) * 4.0);
    // Past this shader a wall keeps what lies between its windows, and each window (src/towers.ts) its own mean: a lit room behind its curtain, or dark glass with a little sky in it
    if (p.dist > 240.0) {
      let hangs = mix(step(.7, w4) * saturate((fract(w4 * 11.0) * .9 - .3) / half.y * .5 + .5), saturate(.8 - fract(w4 * 7.0) * .75), drawn);
      let burns = hue * ((w3 * w3 * 2.0 + .55) * 2.1) * mix(vec3f(.7), dye * .5, hangs);
      let dark = mix(SKY * (w3 * w3 * .38 + .045), dye * falls * .2, hangs * step(.35, w2)) + stone * falls * .08;
      c = select(stone * falls * .92, mix(dark, burns, on), ((said.x >> 9u) & 1u) == 1u);
    }
  }
  if (level && great > 0.0 && kind < 2u) { c = mix(c, @floor(p, m, paint, falls, house, seed, face == 2u, wide), great); }
  // a cage: bars before a dark room that has a little light of its own
  if (kind == 8u && !level) {
    let grid = max(@line(across, .17, .09, .06, wide.x, .25, .7, .198), @line(y, .5, .045, .06, wide.y, .25, .7, .099));
    c = mix(tint * .3 * falls + vec3f(1.0, .6, .3) * (step(.5, fract(seed * 57.0)) * $lit * .42 * @s(.3, 1.2, top)), stone * falls, grid);
  }
  if (kind == 3u && !level) { let s = @shop(m, w, across, y, seed, wide.x); c = c * (1.0 - s.a * .6) + s.rgb; }
  // cloth lets a little light through; tin catches the shops' lamps from beneath
  let soft0 = select(0.0, .28, kind == 6u && face != 3u);
  let beneath = select(0.0, .5 * $power, (kind == 5u || kind == 6u) && face == 3u);
  c += paint * (SKY * (@s(1.4, .2, top) * wall * .16 + soft0) + vec3f(1.0, .55, .26) * beneath);
  return @end(c, n);
}`,
});
