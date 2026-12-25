// The islands' ground, the sea's bed, and the floor and roots of the Dry Deep (the room: terrainMesh.ts GROUND_PAINT, groundShade.ts, tiles.ts).
// The point's extra numbers: the stone's colour and how much of the ground is stone. The point colour is the ground's own.
import { on, PLACES } from '../src/room/world/layout.ts';
import { DAY, DEEP, SEA, TRENCH, n, shader, v3 } from './common.ts';

/** The layers a ground may wear, with the metres one painting covers and how hard it is laid on. */
export const SPAN = {
  sand: [5, .65], sandwet: [5, .6], grass: [4.2, 1.1], meadow: [4.2, 1.1], path: [3.5, .85], rock: [4.5, 1.3], cliff: [6, 1.35], planks: [2.2, .8], thatch: [1.8, .9], shingles: [2.2, .85],
  paving: [4.5, .85], mushcap: [3, .5], bark: [1.6, .8], sailcloth: [2, .6], rope: [.7, .7], deepstone: [6, 1.15], coral: [3, .5],
} as const;
export type TileName = keyof typeof SPAN;
/** WGSL that reads one of a shader's own tiles by its number there. */
export const tiles = (list: readonly TileName[]): string => `
fn @span(k: u32) -> vec2f { switch (k) { ${list.map((t, i) => `case ${i}u: { return vec2f(${n(1 / SPAN[t][0])}, ${n(SPAN[t][1])}); }`).join(' ')} default: { return vec2f(.2, 0.0); } } }
fn @slot(k: u32) -> u32 { return $${list[0]} + k; }`;

/** The baked shade where things meet the ground, and the land's own hollows. */
const SHADE = (deep: boolean): string => `
fn @open(m: MaterialRow, p: PixelIn, ny: f32) -> f32 {
  let q = clamp((p.pos.xz + 280.0) / 560.0, vec2f(.001), vec2f(.999));
  let k = vec2f(.5, 1.0) / 560.0;
  return mix(1.0, ws_tex(m, $shade, vec2f(q.x * .5${deep ? ' + .5' : ''}, q.y), p.ddx_pos.xz * k, p.ddy_pos.xz * k).r, smoothstep(-.2, .3, ny));
}`;
/** Stone in slanting planes some three metres across, each turned its own way, about half of them catching the light. */
const PLANES = (sun: readonly number[]): string => `
fn @planes(p: PixelIn, nn: vec3f, w: vec3f) -> f32 {
  let o = vec3f(p.pos.x * .3 + p.pos.y * .2, p.pos.y * .33 + p.pos.z * .12 - p.pos.x * .1, p.pos.z * .3 - p.pos.y * .18) + w * .8;
  let f = fract(o);
  let s = f.x + f.y + f.z - 1.5;
  let h = @hash3(floor(o) + step(0.0, s) * vec3f(.31, .53, .17));
  let l = dot(normalize(nn + (vec3f(h, fract(h * 7.13), fract(h * 13.7)) - .5) * 1.3), ${v3(sun)});
  let j = abs(f - .5);
  let far = 1.0 - smoothstep(90.0, 230.0, p.dist);
  let tone = .62 + .56 * smoothstep(-.03, .03, l - dot(nn, ${v3(sun)})) + .08 * step(.6, h);
  return mix(.9, tone * (1.0 - .22 * max(smoothstep(.46, .49, max(j.x, max(j.y, j.z))), smoothstep(.05, .02, abs(s)))), far);
}
/** Beds and blocks, wider than tall. */
fn @blocks(p: PixelIn, nn: vec3f, w: vec3f) -> f32 {
  let q = p.pos * vec3f(.37, .55, .37) + w * 1.3;
  let h = @hash3(floor(q));
  let l = dot(normalize(nn + (vec3f(h, fract(h * 7.13), fract(h * 13.7)) - .5) * 1.1), ${v3(sun)});
  let j = abs(fract(q) - .5);
  let far = 1.0 - smoothstep(110.0, 260.0, p.dist);
  return mix(.86, (.76 + .2 * smoothstep(.3, .36, l) + .1 * smoothstep(.62, .68, l) + .06 * step(.55, h)) * (1.0 - .2 * smoothstep(.455, .485, max(j.x, max(j.y, j.z)))), far);
}`;

/** A steep face stands in its own plane: chiselled stone, while the points keep the round form (the room: terrainMesh.ts tri). A shelf (src/ledges.ts)
 * is told by its full share of stone, and all its sides are flat. A share past 1 is a bank made for the travel version, which stays round. The eye tells
 * which way a side faces: at a shelf's end the round form points along the side, not out of it. A shelf's underside leans further down than its plane, as in the room. */
const STAND = `
fn @stand(p: PixelIn) -> vec3f {
  let n = normalize(p.nrm);
  let f = cross(p.ddx_pos, p.ddy_pos);
  let own = f / max(length(f), 1e-12);
  let face = own * select(-1.0, 1.0, dot(own, p.view) > 0.0);
  let shelf = step(.975, p.extra.w);
  let steep = max(1.0 - smoothstep(.6, .72, abs(face.y)), shelf) * step(p.extra.w, 1.02) * step(1e-12, length(f));
  return normalize(mix(n, face - vec3f(0.0, .4 * shelf * step(face.y, -.4), 0.0), steep));
}`;
/** An island's middle, where this version has it. */
const at2 = (id: string): string => { const o = (PLACES as readonly { id: string; x: number; z: number }[]).find((e) => e.id === id)!; return `vec2f(${n(o.x)}, ${n(o.z)})`; };
const AIR = ['sand', 'sandwet', 'grass', 'meadow', 'path', 'rock', 'cliff', 'paving'] as const;
const at = (list: readonly TileName[], t: TileName): string => `${list.indexOf(t)}u`;
/** Value noise from the room's picture: one of its cells to a unit. */
const VN = `
fn @vn(m: MaterialRow, p: PixelIn, s: f32, o: f32) -> f32 { return ws_tex(m, $noise, (p.pos.xz * s + o) / 32.0, p.ddx_pos.xz * s / 32.0, p.ddy_pos.xz * s / 32.0).b; }`;
/** The numbers the room's fine noise is made of, 32 x 32 cells, four to a word (the room: noiseTex.ts, `grid(32, 3)`). */
const CELLS = (() => {
  const words: number[] = [];
  for (let i = 0, s = 3; i < 1024; i++) { s = (s * 1664525 + 1013904223) >>> 0; words[i >> 2] = (words[i >> 2] ?? 0) + Math.floor(s / 4294967296 * 255) * 256 ** (i & 3); }
  return words;
})();
/** The same noise worked out and not looked up: sand asks for it five times at every pixel, and each look at a picture goes through three tables, twice.
 * Where a pixel covers more than a quarter of a cell the picture's smaller copies get fainter, and so does this: by `.969 / (1 + w * w)` for w cells.
 * (.0038 is .969 / 255, and .472 is .969 of .487, the mean of all the numbers.) */
const VN_SUM = `
const @cells = array<u32, 256>(${CELLS.map((w) => `${w}u`).join(', ')});
fn @cell(x: u32, y: u32) -> f32 { let i = (y & 31u) * 32u + (x & 31u); return f32((@cells[i >> 2u] >> (i % 4u * 8u)) & 255u); }
fn @vn(m: MaterialRow, p: PixelIn, s: f32, o: f32) -> f32 {
  let q = p.pos.xz * s + o - .125;
  let i = floor(q);
  let f = q - i;
  let k = f * f * (3.0 - 2.0 * f);
  let c = vec2u(vec2i(i));
  let d = c + 1u;
  let v = mix(mix(@cell(c.x, c.y), @cell(d.x, c.y), k.x), mix(@cell(c.x, d.y), @cell(d.x, d.y), k.x), k.y);
  return .487 + (v * .0038 - .472) / (1.0 + s * s * max(dot(p.ddx_pos.xz, p.ddx_pos.xz), dot(p.ddy_pos.xz, p.ddy_pos.xz)));
}`;
/** Port Barnacle's quay: a level pad on a wall of dressed stone (the room: tiles.ts QUAY). */
const [QX, QZ] = on('port', 0, -192), PORT = on('port', 0, -212);
const QUAY = { x: QX, z: QZ, hx: 15.5, hz: 10.5, top: 3.7 };

export const land = shader({
  name: 'land', place: 'air', uses: ['hash', 'noise', 'tile'], extra: ['aRock'], textures: [...AIR, 'noise', 'leaf', 'shade'],
  code: STAND + tiles(AIR) + SHADE(false) + PLANES(DAY.towards) + VN_SUM + /* wgsl */ `
/** One course of blocks: x along it, y up it, both in blocks. */
fn @course(q: vec2f, sz: vec2f, px: f32) -> vec3f {
  let row = floor(q.y);
  let u = q.x + @hash(vec2f(row, 3.7));
  let f = vec2f(fract(u), fract(q.y));
  let e = min(f, 1.0 - f) * sz;
  let h = @hash(vec2f(floor(u), row) + 17.0);
  let j = (1.0 - smoothstep(.05, .05 + px, min(e.x, e.y))) * clamp(.15 / px, .3, 1.0);
  return mix(vec3f(1.0), vec3f((.9 + .2 * floor(h * 4.0) / 3.0) * (1.0 - .42 * j)), 1.0 - smoothstep(.22, .5, px / min(sz.x, sz.y)));
}
/** Sand: brushed patches, the wet margin with its dark line, broad rolls the wind leaves. */
fn @sand(m: MaterialRow, p: PixelIn, ny: f32, sea: f32, px: f32) -> vec3f {
  let w2 = @vn(m, p, .11, 3.1);
  let w3 = @vn(m, p, .3, 1.7);
  let q = p.pos.xz;
  let b = @vn(m, p, .06, 5.3) + (w3 - .5) * .1;
  var c = vec3f(1.0) + vec3f(.085, .085, .08) * smoothstep(.41, .73, b) - vec3f(.085, .095, .11) * smoothstep(.57, .25, b);
  let slope = sqrt(max(1.0 - ny * ny, 0.0)) / max(ny, .2);
  let atoll = 1.0 - smoothstep(40.0, 58.0, length(q - vec2f(70.0, 105.0)));
  let hh = (sea + ((w2 - .5) * .7 + (w3 - .5) * .24) * min(1.0, slope * 4.3)) / (clamp(slope * 9.0, .2, 1.0) * (1.0 - .6 * atoll));
  let wet = (1.0 - smoothstep(.34, .5, hh)) * smoothstep(-.45, -.1, sea);
  let damp = (1.0 - smoothstep(.44, 1.3, hh)) * (1.0 - wet);
  let line = smoothstep(.025, .08, slope) * smoothstep(.31, .4, hh) * (1.0 - smoothstep(.44, .49, hh));
  c *= mix(vec3f(1.0), mix(vec3f(.78, .73, .66), vec3f(.88, .85, .8), atoll), wet) * ((1.0 - .1 * damp) * (1.0 - .12 * line));
  let dune = 1.0 - smoothstep(40.0, 66.0, min(length(q - ${at2('sands')}), length(q - ${at2('wreck')})));
  let field = max(.3, max(dune, .7 * atoll));
  let base = field * smoothstep(.72, .9, ny) * (1.0 - .6 * wet * (1.0 - field));
  let wind = normalize(mix(vec2f(.1, -.995), vec2f(-.88, -.47), dune));
  var w1 = .5;
  if (base > 0.0 && px < 3.6) { w1 = @vn(m, p, .035, 0.0); }
  let qr = q + (vec2f(w1, w2) - .5) * 18.0;
  let s = fract(dot(qr, wind) / 13.0 + .3 * sin(dot(qr, vec2f(-wind.y, wind.x)) * .19) + p.pos.y * .2);
  let ar = base * (.55 + .45 * smoothstep(.3, .6, w2)) * (1.0 - smoothstep(1.3, 3.6, px));
  c *= 1.0 + (vec3f(.1, .095, .075) * (smoothstep(0.0, .56, s) * (1.0 - smoothstep(.56, .78, s))) - vec3f(.21, .215, .195) * (smoothstep(.56, .78, s) * (1.0 - smoothstep(.78, 1.0, s)))) * (ar * mix(.55, .8, dune));
  let sf = fract(dot(q, wind) / 2.6 + (w1 - .5) * 5.0 + (w2 - .5) * 1.1 + p.pos.y * .5);
  let af = base * dune * smoothstep(.3, .62, w3) * (1.0 - smoothstep(.26, .73, px));
  c *= 1.0 + af * (.06 * (smoothstep(0.0, .7, sf) - .5) + .1 * smoothstep(.5, .7, sf) * (1.0 - smoothstep(.7, .76, sf)) - .2 * smoothstep(.7, .76, sf) * (1.0 - smoothstep(.84, 1.0, sf)));
  let grain = 1.0 - smoothstep(.2, .5, px);
  if (grain <= 0.0) { return c; }
  let gc = q * 2.1;
  let gh = @hash(floor(gc));
  let fleck = (1.0 - smoothstep(.07, .16, length(fract(gc) - .5 - (vec2f(fract(gh * 17.3), fract(gh * 41.7)) - .5) * .6))) * step(.78, gh);
  return c * (1.0 + grain * (.14 * (@vn(m, p, 3.3, 11.3) - .5) - .12 * fleck));
}
fn surface_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = @stand(p);
  let gn = ws_tex(m, $noise, p.pos.xz * .021 + p.pos.y * .013, p.ddx_pos.xz * .021, p.ddy_pos.xz * .021).rg;
  // Every picture is read only where it shows: a look costs more than all the sums around it. The fine noise moves the stone's edge by .15 at most.
  let edge = p.extra.w + (gn.r - .5) * .5;
  var gf = .5;
  if (edge > .32) { gf = ws_tex(m, $noise, p.pos.xz * .11 + p.pos.y * .07, p.ddx_pos.xz * .11, p.ddy_pos.xz * .11).r; }
  let rock = smoothstep(.47, .53, edge + (gf - .5) * .3);
  let lean = vec3f(gn.r, gf, gn.g);
  let own = p.col.rgb;
  let green = smoothstep(.05, .16, own.g - max(own.r, own.b));
  var c = own * (.94 + .12 * smoothstep(.38, .62, gn.g));

  // turf near the eye is drawn in the leaves the bushes wear, a spray to a cell, each turned its own way
  let bare = rock < 1.0;
  let turf = green * (1.0 - smoothstep(45.0, 120.0, p.dist));
  if (bare && turf > 0.0) {
    let tq = vec2f(p.pos.x + p.pos.y * .35, p.pos.z - p.pos.y * .35) * .95 + (gn - .5) * 1.6;
    let ta = @hash(floor(tq)) * 6.2832;
    let tr = mat2x2f(cos(ta), sin(ta), -sin(ta), cos(ta));
    let tu = clamp(tr * (fract(tq) - .5) * .86 + .5, vec2f(.01), vec2f(.99));
    let lf = ws_tex(m, $leaf, vec2f(.5 + tu.x * .5, tu.y * .5), tr * p.ddx_pos.xz * .41, tr * p.ddy_pos.xz * .41);
    c *= mix(vec3f(1.0), mix(vec3f(.8, .86, .9), vec3f(1.2, 1.17, 1.0) * (.5 + .66 * lf.r), smoothstep(.45, .55, lf.a)), turf * .85);
  }
  // far off, clumps of lit and shaded grass, and the meadow's flowers as specks in drifts
  let far = green * smoothstep(50.0, 90.0, p.dist);
  if (bare && far > 0.0) {
    let k = @N(m, p, .031, vec2f(0.0)).b;
    c *= 1.0 + far * (vec3f(.15, .12, .03) * smoothstep(.54, .6, k) - .12 * smoothstep(.46, .4, k) + (@N(m, p, .013, vec2f(.61)).r - .5) * .16);
    let fq = p.pos.xz * .62;
    let fh = @hash(floor(fq));
    var speck = (1.0 - smoothstep(.1, .2, length(fract(fq) - .5 - (vec2f(fract(fh * 17.3), fract(fh * 41.7)) - .5) * .5))) * step(.72, fh) * far * (1.0 - smoothstep(200.0, 240.0, p.dist));
    if (speck > 0.0) { speck *= smoothstep(.5, .62, @N(m, p, .009, vec2f(.23)).g); }
    c = mix(c, select(select(vec3f(1.0, .88, .4), vec3f(1.0, .98, .92), fh > .8), vec3f(1.0, .62, .78), fh > .9), speck);
  }
  if (rock > 0.0) { c = mix(c, p.extra.rgb * @planes(p, nn, lean), rock); }
  c *= mix(vec3f(.5, .44, .6), vec3f(1.0), @open(m, p, nn.y));

  // the painted tiles: one to a pixel, picked by the ground's colour, its height over the sea, and its steepness
  let px = length(abs(p.ddx_pos) + abs(p.ddy_pos));
  let sea = p.pos.y - ${n(SEA)};
  let lum = dot(own, vec3f(.3, .55, .15));
  let quay = max(abs(p.pos.x - ${n(QUAY.x)}) - ${n(QUAY.hx)}, abs(p.pos.z - ${n(QUAY.z)}) - ${n(QUAY.hz)}) < 0.0 && p.pos.y < ${n(QUAY.top)} && (rock > .5 || nn.y < .965);
  let stone = rock > .5 || quay;
  let lush = own.g - max(own.r, own.b);
  let grass = !stone && (lush > .11 || (lush > .05 && lush > .08 + (@vn(m, p, .35, 0.0) - .5) * .06));
  let earth = lum < .36 || (own.g > .86 * own.r && lum < .6);
  let paved = !stone && !grass && !earth && !(sea < 1.6 && lum < .6) && lum < .75 && own.r - own.b < .48 * own.r && length(p.pos.xz - vec2f(${n(PORT[0])}, ${n(PORT[1])})) < 66.0;
  let built = paved || quay;
  // near the eye at its painted size; past fifty metres at three times that, so its repeat never shows
  let wide = smoothstep(45.0, 95.0, p.dist) * select(1.0, 0.0, built);
  var t = select(${at(AIR, 'sand')}, ${at(AIR, 'sandwet')}, sea < .42);
  if (paved) { t = ${at(AIR, 'paving')}; }
  if (earth) { t = select(${at(AIR, 'path')}, ${at(AIR, 'sandwet')}, sea < 1.6); }
  // (turf near the eye wears no tile, so nothing is read there to pick one)
  if (grass) { t = ${at(AIR, 'grass')}; if (wide > .5) { t = select(t, ${at(AIR, 'meadow')}, @vn(m, p, .03, 0.0) > .6); } }
  if (stone) { t = select(${at(AIR, 'rock')}, ${at(AIR, 'cliff')}, nn.y < .55 && !quay); }
  if (quay) { c = vec3f(.539, .456, .361); }
  let s = @span(t);
  let near = select(select(1.0 - smoothstep(60.0, 100.0, p.dist), 0.0, grass), 1.0 - smoothstep(220.0, 340.0, p.dist), built);
  let size = select(s.x, s.x * .3, wide > .5);
  let laid = select(near * (1.0 - wide), wide * select(select(1.0, .75, grass), .6, stone) * select(1.0, .35, t < 2u), wide > .5);
  if (laid > 0.0) {
    let paint = @tile(m, p, nn, @slot(t), size, false, false);
    c *= max(mix(vec3f(1.0), select(paint, @stone(paint), stone || (grass && wide > .5)), s.y * laid * select(1.0, .46, quay)), vec3f(0.0));
  }
  if (t < 2u && !stone) { c *= @sand(m, p, nn.y, sea, px); }
  if (quay) {
    let along = select(p.pos.x, p.pos.z, abs(nn.x) > abs(nn.z));
    let row = select(vec2f(along / 2.0, p.pos.y / .88), p.pos.xz / vec2f(1.6, .9), nn.y > .9);
    c *= @course(row, select(vec2f(2.0, .88), vec2f(1.6, .9), nn.y > .9), px) * mix(vec3f(.66, .74, .7), vec3f(1.0), smoothstep(.1, .55, sea));
  }
  return @end(@veil(@cel(c, nn, p, m, .03, 0.0, .35), vec3f(0.0), p, z), 1.0, nn);
}`,
});

const BED = ['sand', 'rock', 'coral'] as const;
/** (A share of stone past 1 is a bank made for the travel version: a wide even face, where the planes would show as tiles, so they are laid on lightly.) */
/** What the land is under the sea: ribbed sand, reef, stone, and the walls of the Trench. */
export const bed = shader({
  name: 'bed', place: 'sea', uses: ['hash', 'noise', 'tile'], extra: ['aRock'], textures: [...BED, 'noise', 'shade'],
  code: STAND + tiles(BED) + SHADE(false) + PLANES(DAY.towards) + VN + /* wgsl */ `
fn surface_bed(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = @stand(p);
  let gn = ws_tex(m, $noise, p.pos.xz * .021 + p.pos.y * .013, p.ddx_pos.xz * .021, p.ddy_pos.xz * .021).rg;
  let rock = smoothstep(.47, .53, p.extra.w + (gn.r - .5) * .6);
  let own = p.col.rgb;
  let lum = dot(own, vec3f(.3, .55, .15));
  let reef = p.pos.y < ${n(SEA - 1.5)} && lum > .3 && (own.g < .5 * own.r || own.b > .75 * own.g);
  // how strongly the swell's ribs show: where they don't, and there is no stone, their noise isn't read
  let px = length(abs(p.ddx_pos) + abs(p.ddy_pos));
  let amp = (1.0 - smoothstep(${n(SEA - 1.8)}, ${n(SEA - .7)}, p.pos.y)) * smoothstep(.6, .85, nn.y) * (1.0 - smoothstep(.44, 1.23, px)) * (1.0 - rock) * select(1.0, 0.0, reef);
  var gf = .5;
  if (rock > 0.0 || amp > 0.0) { gf = @vn(m, p, .11, 3.1); }
  var c = own * (.94 + .12 * smoothstep(.38, .62, gn.g));
  if (rock > 0.0) { c = mix(c, p.extra.rgb * mix(@planes(p, nn, vec3f(gn.r + gf, gf * 1.6, gn.g - gf)), .84 + (gf - .5) * .5, .65 * saturate(p.extra.w - 1.0)), rock); }
  c *= mix(vec3f(.5, .44, .6), vec3f(1.0), @open(m, p, nn.y));
  let t = select(select(${at(BED, 'sand')}, ${at(BED, 'coral')}, reef), ${at(BED, 'rock')}, rock > .5 || lum < .12);
  let s = @span(t);
  if (p.dist < 100.0) {
    let paint = @tile(m, p, nn, @slot(t), s.x, false, false);
    c *= max(mix(vec3f(1.0), select(paint, @stone(paint), t == ${at(BED, 'rock')}), s.y * (1.0 - smoothstep(60.0, 100.0, p.dist))), vec3f(0.0));
  }
  if (amp > 0.0) {
    // smooth ribs the swell leaves, each bowed the other way from the next
    let w1 = @vn(m, p, .035, 0.0);
    let q = p.pos.xz + (vec2f(w1, gf) - .5) * 9.0;
    let u = dot(q, vec2f(.82, .57)) / 4.4;
    let v = dot(q, vec2f(-.57, .82)) / 4.4;
    let f = fract(u + .3 * sin(v * 2.4 + u * 3.1416) + (@vn(m, p, .3, 1.7) - .5) * .5);
    c *= mix(vec3f(1.0), vec3f(.46, .6, .82), amp * smoothstep(.56, .62, f) * (1.0 - smoothstep(.62, 1.0, f))) * (1.0 + .1 * amp * smoothstep(.1, .56, f) * (1.0 - smoothstep(.56, .62, f)));
  }
  return @end(@veil(@cel(c, nn, p, m, .03, 0.0, .35), vec3f(0.0), p, z), 1.0, nn);
}`,
});

const LOW = ['sand', 'rock', 'cliff'] as const;
const NEAR = (id: [number, number, number], k0 = .75, k1 = 1.25): string => `smoothstep(${n(id[2] * k0)}, ${n(id[2] * k1)}, length(p.pos.xz - vec2f(${n(id[0])}, ${n(id[1])})))`;
/** Places of the Deep that treat the net of light their own way: x, z, radius. */
const at_ = (id: string): [number, number, number] => { const p = (PLACES as readonly { id: string; x: number; z: number; r: number }[]).find((e) => e.id === id)!; return [p.x, p.z, p.r]; };
const place = { falls: at_('falls'), dunes: at_('dunes'), lanternroot: at_('lanternroot'), throne: at_('throne') };
export const floor = shader({
  name: 'floor', place: 'deep', uses: ['hash', 'noise', 'tile', 'net'], extra: ['aRock'], textures: [...LOW, 'noise', 'shade', 'caustic', 'lamps'],
    code: STAND + tiles(LOW) + SHADE(true) + PLANES(DEEP.towards) + VN + /* wgsl */ `
fn surface_floor(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = @stand(p);
  let gn = ws_tex(m, $noise, p.pos.xz * .021 + p.pos.y * .013, p.ddx_pos.xz * .021, p.ddy_pos.xz * .021).rg;
  let edge = p.extra.w + (gn.r - .5) * .5;
  var gf = .5;
  if (edge > .32) { gf = ws_tex(m, $noise, p.pos.xz * .11 + p.pos.y * .07, p.ddx_pos.xz * .11, p.ddy_pos.xz * .11).r; }
  let rock = smoothstep(.47, .53, edge + (gf - .5) * .3);
  let own = p.col.rgb;
  let lum = dot(own, vec3f(.3, .55, .15));
  let open = @open(m, p, nn.y);
  var c = mix(own * (.94 + .12 * smoothstep(.38, .62, gn.g)), p.extra.rgb * @blocks(p, nn, vec3f(gn.r, gf, gn.g)), rock) * mix(vec3f(.5, .44, .6), vec3f(1.0), open);
  let td = p.pos.xz - vec2f(${n(place.throne[0])}, ${n(place.throne[1])});
  let throne = length(td) < 76.0;
  let flags = nn.y > .8 && length(p.pos.xz - vec2f(-80.0, 95.0)) < 48.0;
  let stone = rock > .5 || throne || flags || lum < .22;
  let t = select(${at(LOW, 'sand')}, select(${at(LOW, 'rock')}, ${at(LOW, 'cliff')}, nn.y < .55 && !throne), stone);
  let s = @span(t);
  let wide = p.dist > 75.0 && !throne && !flags;
  let paint = @tile(m, p, nn, @slot(t), select(s.x, s.x * .3, wide), false, false);
  c *= max(mix(vec3f(1.0), select(paint, @stone(paint), stone), s.y * select(1.0, .46, throne || flags || wide)), vec3f(0.0));
  let px = length(abs(p.ddx_pos) + abs(p.ddy_pos));
  var w1 = .5;
  var w2 = .5;
  if (!stone || throne || flags) { w1 = @vn(m, p, .035, 0.0); w2 = @vn(m, p, .11, 3.1); }
  if (!stone) {
    // steep dunes with a broad dark lee
    let f = fract(dot(p.pos.xz, vec2f(.1, -.995)) / 11.0 + (w1 - .5) * 2.2 + (w2 - .5) * .45 + p.pos.y * .34);
    let amp = (.75 + .25 * w2) * smoothstep(.5, .7, nn.y) * (1.0 - smoothstep(1.1, 3.0, px));
    c *= mix(vec3f(1.0), vec3f(.34, .36, .48), amp * smoothstep(.6, .64, f) * (1.0 - smoothstep(.84, 1.0, f))) * (1.0 - amp * .3 * (1.0 - smoothstep(0.0, .6, f)));
  }
  if (throne || flags) {
    // the Throne's terraces are dressed stone in rings; Lanternroot's square is flagged
    let r = length(td);
    let a = atan2(td.y, td.x) / 6.2832 + .5;
    let ring = select(p.pos.y / .8, r / 2.6, nn.y > .7);
    let row = floor(ring);
    let count = max(5.0, floor(6.2832 * select(r, (row + .5) * 2.6, nn.y > .7) / 3.6 + .5));
    let q = select(p.pos.xz / vec2f(3.4, 2.6) + vec2f(.5 * floor(p.pos.z / 2.6), 0.0) + (vec2f(w2, w1) - .5) * .9, vec2f(a * count + .37 * row, ring), throne);
    let f = fract(q);
    let e = min(f, 1.0 - f) * vec2f(select(3.4, 3.6, throne), 2.6);
    let h = @hash(floor(q) + 17.0);
    c *= mix(1.0, (.9 + .2 * floor(h * 4.0) / 3.0) * (1.0 - .4 * (1.0 - smoothstep(.05, .05 + px, min(e.x, e.y)))), 1.0 - smoothstep(.6, 1.3, px));
  }
  var o = @cel(c, nn, p, m, .03, 0.0, .35);
  // the net of light the sea throws on what faces up: broad soft cells with a fine sparkle in them, in patches
  let up = smoothstep(.84, .95, nn.y) * smoothstep(.62, .84, dot(nn, ${v3(DEEP.towards)}));
  var spot = mix(.36, .6, ${NEAR(place.falls)});
  spot = mix(0.0, spot, ${NEAR(place.dunes)});
  spot = mix(0.0, spot, ${NEAR(place.lanternroot, 1, 1.5)});
  spot = mix(1.0, spot, ${NEAR(place.throne)});
  if (spot * up * smoothstep(.3, .7, p.sun) > 0.0) {
    let l = @lamp(m, p, nn.y);
    let q = p.pos.xz + p.pos.y * vec2f(.31, .17);
    let a = @net(m, p, q / 12.5 + .37, .08, p.time * .3);
    let b = @net(m, p, q / 4.4, .227, p.time * .55);
    let broad = smoothstep(.08, .5, a.x) * .46 + smoothstep(.1, .56, a.y) * .38 + smoothstep(.5, .92, a.x) * .36 + smoothstep(0.0, .5, a.x) * .36 + smoothstep(0.0, .55, a.y) * .3;
    let fine = smoothstep(.14, .4, b.x) * .3 + smoothstep(.16, .44, b.y) * .26 + smoothstep(.5, .9, b.x) * .42 + (b.x + b.y) * .16;
    o += (c * .6 + .4) * vec3f(.52, .95, 1.0) * ((broad * 1.05 + fine * (.14 + .3 * min(broad, 1.0))) * (.1 + 1.35 * smoothstep(.34, .66, @N(m, p, .0075, vec2f(p.time * .0015, 0.0)).g)) * mix(.5, 1.0, smoothstep(10.0, 45.0, p.dist)) * spot * up * smoothstep(.3, .7, p.sun) * (1.0 - .9 * smoothstep(.55, 1.05, l.a)) * open * open);
  }
  return @end(@veil(o, vec3f(0.0), p, z), 1.0, nn);
}`,
});

/** What hangs over the Deep under an island: thick strands wound over darker ones, moss on their lit flanks, and the bright ceiling behind lining the edge. */
export const roots = shader({
  name: 'roots', place: 'deep', uses: ['noise'], textures: ['noise', 'lamps'],
  code: /* wgsl */ `
fn surface_roots(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm);
  let w = @N(m, p, .0036, vec2f(.21)).rg - .5;
  let s = @N(m, p, .021, vec2f(p.pos.y * .008 + .6)).gb - .5;
  let a = dot(p.pos.xz, vec2f(.5, .24)) + p.pos.y * .5 + w.x * 17.0 + s.x * .7;
  let b = dot(p.pos.xz, vec2f(-.26, .56)) + p.pos.y * .6 + w.y * 11.0 + s.y * .9 + 1.3;
  let e = clamp(length(abs(p.ddx_pos) + abs(p.ddy_pos)) * .7, .02, .25);
  let s1 = sin(a);
  let up = smoothstep(-.05 - e, -.05 + e, s1);
  let crown = smoothstep(.62 - e, .62 + e, s1);
  let low = smoothstep(-e, e, sin(b)) * (1.0 - up);
  let edge = up * (1.0 - smoothstep(.1, .3, s1)) * step(0.0, cos(a));
  let fibre = smoothstep(.7, .95, sin(mix(b, a, up) * 6.0 + s.x * 5.0)) * max(up, low) * (1.0 - smoothstep(60.0, 140.0, p.dist));
  let c = p.col.rgb;
  let moss = smoothstep(.55, .62, @N(m, p, .017, vec2f(.4)).b) * crown;
  var o = @cel(c, nn, p, m, .03, 0.0, .35) * vec3f(.62, .66, 1.2) * (mix(.2 + .3 * low, .92, up) * (1.0 - .2 * fibre));
  o += ((mix(c, vec3f(.2, .5, .46), moss * .45) * .7 + .06) * vec3f(.56, .7, 1.0) * (up * .3 + crown * .8) + vec3f(.36, .5, .9) * (edge * .2));
  let f = 1.0 - max(dot(nn, p.view), 0.0);
  o += vec3f(.24, .8, .9) * (smoothstep(.62, .8, f) * .34 + f * f * f * .2);
  return @end(@veil(o, vec3f(0.0), p, z), 1.0, nn);
}`,
});
export const AIR_TILES = AIR, BED_TILES = BED, LOW_TILES = LOW;
export { QUAY, TRENCH };
