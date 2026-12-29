// The plain city behind and between the districts (the room: pages/city/look.ts and facade.ts): walls with rain and years on them, homes with a light in every third window, rock and old paving.
import { SUN_AT } from './sun.ts';
import { CELLS, f, HOUR, MIDDLE, shader, SUN, v3 } from './common.ts';
import { FIELDS, ROOF, TONES } from './wall.ts';
import { IS_DEEP, LOW_SKY } from './sky.ts';
import { DEEP } from '../src/heaven.ts';
import river from '../assets/river.json' with { type: 'json' };

const NOISE = /* wgsl */ `
fn @noise(one: WsOnce, q: vec2f, g: f32) -> vec4f { return ws_wide(one, q, g); }
fn @pcg(v: f32) -> f32 { let s = u32(max(v, 0.0)) * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064365386963e-10; }
fn @hash(v: f32) -> f32 { return fract(sin(v * 12.9898 + 4.1) * 43758.5453); }
struct @Years { big: vec4f, mid: vec4f, grit: vec4f, fine: vec4f, stain: f32, patch_: f32, runs: f32, close: f32, by: f32, pores: f32 }
/** What fifty years of rain have left: broad stains, bare patches, runs down the walls; and grit close by. */
fn @years(p: PixelIn, m: MaterialRow, on: vec2f, level: bool) -> @Years {
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let q = vec2f(on.x * .81 - on.y * .59, on.x * .59 + on.y * .81);
  var y: @Years;
  let one = ws_once(m, $noise, 0u);   // (looked up once: finding the picture costs more than reading it)
  y.big = @noise(one, q * .021, g * .021);
  y.mid = @noise(one, q * .13 + vec2f(.31, .17), g * .13);
  y.grit = @noise(one, q * .37 + vec2f(.53, .29), g * .37);
  y.fine = @noise(one, q * 1.9 + vec2f(.17, .71), g * 1.9);
  y.close = 1.0 - smoothstep(6.0, 45.0, p.dist);
  y.by = 1.0 - smoothstep(4.0, 18.0, p.dist);
  y.stain = smoothstep(.4, .68, y.big.r * .6 + y.mid.r * .4 + ((y.grit.g - .5) * y.close + (y.fine.r - .5) * y.by) * .2);
  y.patch_ = smoothstep(mix(.5, .545, y.close), mix(.6, .555, y.close), y.big.g * .7 + y.mid.g * .3 + ((y.grit.r - .5) * y.close + (y.fine.r - .5) * y.by * .8) * .16);
  y.runs = select(smoothstep(.5, .85, @noise(one, vec2f(on.x * .053 + y.mid.g * .012, on.y * .011), g * .053).b) * smoothstep(.42, .62, mix(y.big.g, y.mid.r, .45)), 0.0, level);
  y.pores = mix(1.0, y.grit.a * .34 + .8, y.close) * mix(1.0, y.fine.a * .3 + y.fine.r * .36 + .68, y.by);
  return y;
}
fn @worn(v: vec3f, y: @Years) -> vec3f { return v * mix(vec3f(1.06, 1.05, 1.03), vec3f(.6, .6, .56), y.stain) * ((1.0 - y.runs * .42) * (y.mid.a * .16 + .92) * y.pores); }
/** A line where \`at\` is a whole number, \`wide\` of it, gone before it flickers. */
fn @line(at: f32, wide: f32, w: f32) -> f32 { return (1.0 - smoothstep(wide * .5, w + wide * .5, abs(fract(at - .5) - .5))) * (1.0 - smoothstep(.12, .5, w)); }`;
/** Bare concrete as the room casts it (its pages/city/facade.ts, `concrete`), number for number: boards of 2.4 by 1.2 m, every other row half a board along, joints, four tie holes in each and rust under
 *  some, a tone for every pour of 3.6 m; on high beams a coat of old paint, worn off. Red braces were never cast: thick paint, chalky where the rain runs, and rust where it is off. */
const CAST = /* wgsl */ `
fn @cast(at: vec2f, wide: vec2f, level: bool, own: f32, base: vec3f, y: @Years, h: f32, stands: f32, dist: f32) -> vec3f {
  let wall = select(1.0, 0.0, level);
  let row = floor(at.y / 1.2);
  let board = vec2f(at.x / 2.4 + fract(row * .5), at.y / 1.2);
  let w = wide / vec2f(2.4, 1.2);
  let near = dist < 240.0;   // (a point far off keeps the mean)
  let one = select(.5, @pcg(floor(board.x) * 7.0 + row * 113.0 + own + 8200.0), near);
  let pour = select(.5, @pcg(floor(at.y / 3.6) * 31.0 + own + floor(at.x / 9.6) * (17.0 - 17.0 * wall) + 8800.0), near);
  let q = abs(fract(board) - .5);
  let joints = mix(1.0 - smoothstep(vec2f(.006, .012), w + vec2f(.006, .012), q), vec2f(.012, .024), smoothstep(vec2f(.25), vec2f(.8), w));
  let seen = 1.0 - smoothstep(.015, .06, w.x);
  let hole = 1.0 - smoothstep(.035, .055, length((q - vec2f(.32, .27)) * vec2f(2.4, 1.2)));
  let run = smoothstep(.735, .775, q.x * 2.4) * (1.0 - smoothstep(.76, .8, q.x * 2.4)) * step(.62, one) * wall;
  let die = @pcg(own * 19.0 + 6100.0);
  let five = fract(die * 5.0);
  let coat = select(select(vec3f(.4, .15, .09), vec3f(.2, .36, .3), five * 3.0 > 1.0), vec3f(.42, .33, .15), five * 3.0 > 2.0);
  let old = step(.62, fract(die * 11.0)) * smoothstep(120.0, 300.0, h) * wall * (1.0 - y.patch_) * (1.0 - y.stain * .5);
  let open = (1.0 - old) * stands;
  var c = mix(base * (one * .16 + pour * .3 + .78), coat * (pour * .3 + .85), old * .6);
  c *= (1.0 - max(joints.x, joints.y) * .34 * open) * (1.0 - hole * seen * .6 * open);
  c = mix(c, vec3f(.2, .085, .035), run * seen * open * (y.by * .15 + .4));
  let bare = smoothstep(.35, .75, y.patch_ * .75 + y.stain * .45);
  let brace = mix(base * (1.02 - y.stain * .35), mix(vec3f(.1, .035, .018), vec3f(.24, .1, .045), y.stain), bare * (y.by * .25 + .6));
  return select(c, brace, base.x >= 1.6 * max(base.y, .001));
}`;
const FACE = /* wgsl */ `
  let n = p.nrm;
  let level = abs(n.y) > .6;
  let along = select(p.pos.x, p.pos.z, abs(n.x) > abs(n.z));
  let on = select(vec2f(along, p.pos.y + 250.0), p.pos.xz, level);
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let y = @years(p, m, on, level);`;

/** what is left of a colour under the dirt of fifty years, in the mean */
const WORN = 'vec3f(.88, .88, .86)';
export const block = shader({
  name: 'block', uses: ['air', 'falls', 'dayed', 'odd', 'end', 'comes'], textures: ['line', 'down', 'clouds', 'suns', 'noise', 'streaks'], extra: ['aKind', 'aAcross', 'aUp', 'aOwn'], kinds: ['aKind'],
  code: NOISE + CAST + FIELDS + ROOF + IS_DEEP + LOW_SKY + lodged() + /* wgsl */ `${SUN_AT}
${TONES}
fn surface_block(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // (a point far off keeps the mean, and far_block lays the sky out in it)
  if (@deep(p)) { return @end(select(@low(p, m), ${v3(DEEP.mean)}, p.dist > 240.0), p.nrm); }
${FACE}
  let kind = u32(p.extra.x + .5) % 16u;
  let own = p.extra.w;
  let paint = p.col.rgb;
  var q = paint;
  var shine = vec3f(0.0);
  var mirror = 0.0;
  let house = p.extra.x > 63.5;
  if (house) {
    q = @roof(p.pos.xz, own, paint, y.stain, y.mid.r, p.pos.y + 250.0, abs(p.ddx_pos.xz) + abs(p.ddy_pos.xz)) * select(1.0, .35, n.y < 0.0);
  } else if (kind == 0u) {
    let dx = select(select(p.ddx_pos.xy, p.ddx_pos.zy, abs(n.x) > abs(n.z)), p.ddx_pos.xz, level);
    let dy = select(select(p.ddy_pos.xy, p.ddy_pos.zy, abs(n.x) > abs(n.z)), p.ddy_pos.xz, level);
    q = @cast(on, abs(dx) + abs(dy), level, floor(own + .5), paint, y, p.pos.y + 250.0, select(smoothstep(.45, .7, p.extra.z), 0.0, level), p.dist);
  } else if (kind == 2u && n.y > .6) {
    let s = p.pos.xz / vec2f(1.35, .9);
    let r = floor(s.y);
    let u = s.x + @hash(r) * .7;
    let gap = max(@line(u, .02, g / 1.35), @line(s.y, .03, g / .9));
    q = paint * ((@odd(vec2f(floor(u), r)) - .5) * .26 + 1.0) * (1.0 - gap * .5);
    // the ground down there is never quite dry (the room: src/look/near/wet.ts, by its numbers): worn pale where the stone stands high, and dark water in what lies low, joints first; that mirrors the air over it, which is dark under a wall (with the dusk's own colour every terrace was lilac)
    let wet = (1.0 - smoothstep(245.0, 265.0, p.pos.y + 250.0)) * (1.0 - smoothstep(150.0, 225.0, p.dist));
    let high = (y.grit.r * .6 + mix(.5, y.fine.r, y.by) * .4) * (1.0 - gap);
    let pool = smoothstep(0.0, .34, y.big.r * .75 + y.mid.r * .12 - high * .34 - .06);
    let pale = smoothstep(.38, .66, y.mid.g * .55 + y.grit.g * .45);
    q = mix(q, q * vec3f(1.05, 1.0, .92) * (mix(.72, 1.75, pale) * (1.0 - pool * .62)), wet);
    let e = 1.0 - saturate(dot(p.view, n));
    mirror = wet * pool * (e * e * e * e * .7 + .04) * ${f(HOUR.thrown / Math.PI)};
  } else if (kind == 3u || kind == 6u) {
    q = paint * (1.0 - @line(select(along, p.pos.x, level) / .5, .3, g / .5) * .2);
    q = mix(q, mix(vec3f(.17, .07, .03), vec3f(.26, .12, .05), y.mid.a), y.patch_ * .45 + y.runs * .3);
  } else if (kind == 9u && !level) {
    let afar = smoothstep(20.0, 60.0, p.dist);
    let frame = step(.1, fract((p.pos.y + 250.0) / 3.8)) * (1.0 - @line(along / 1.6, .08, g / 1.6));
    let desk = @odd(vec2f(floor(along / 3.2), floor((p.pos.y + 250.0) / 3.8)) + own);
    let all = p.dist > 240.0;
    q = mix(paint, vec3f(.02, .026, .04), select(frame, .83, all) * .9);
    shine = select(mix(vec3f(1.0, .55, .25), vec3f(.6, .85, 1.0), step(.6, fract(desk * 57.0))) * (step(.88, desk) * frame * .45), vec3f(.038, .03, .025), all);
  } else if (kind == 11u && !level) {
    q = paint * (1.0 - @line(along / 1.5, .08, g / 1.5) * .45);
  } else if (kind == 13u) {
    q = select(paint, paint * .16, level);
    shine = mix(paint, vec3f(1.0, .62, .3), .4) * select(2.6, .12, level);
  } else if (kind == 14u) { shine = paint * .07; }
  let lamp = !house && (kind == 13u || kind == 14u);
  // Past this shader a point keeps the mean of its dirt, which is smooth, and far_block lays the runs and the pours out in it.
  let c = select(mix(@fields(@worn(q, y), p, m, on, floor(own + .5), p.extra.y, p.extra.z, y.stain, y.patch_), q * ${WORN}, smoothstep(225.0, 245.0, p.dist)), q, lamp);
  let air = @air(m, p.pos, n, ${f(CELLS.off)});
  return @ends(@end(c * @dayed(@falls(air, n, p.sun * @sun(m, p.pos, n, p.dist)), p.pos, n) * (n.y * .4 * step(250.01, max(abs(p.pos.x), abs(p.pos.z))) + 1.0) + air.rgb * mirror + shine * (${f(HOUR.lit)} * mix(1.0, 3.5, smoothstep(55.0, 160.0, p.dist))), n), p, m);
}
fn far_block(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  if (@deep(p)) { return Far(vec3f(0.0), @low(p, m) / ${v3(DEEP.mean)}, 0.0); }
${FACE}
  let pours = (@pcg(floor((p.pos.y + 250.0) / 3.6) * 31.0 + floor(along / 26.0) * 17.0 + 8800.0) - .5) * .3;
  // (a lit pane over what lies there in the mean, rock in the city's dusk)
  let lit = @lodged(p, along, g);
  return Far(vec3f(0.0), @worn(vec3f(1.0 + select(pours, 0.0, level)), y) / ${WORN} * (1.0 - lit.a * .55) + lit.rgb * vec3f(16.0, 19.0, 28.0), 0.0);
}`,
});
/** Boards with a shop's name on them (the room: pages/city/look.ts): four of ten are dark with letters of glass tube, two are boxes with a lamp inside, the rest are painted. */
export const sign = shader({
  name: 'sign', uses: ['air', 'falls', 'odd', 'end', 'comes'], textures: ['suns', 'noise', 'sheet'], extra: ['aKind', 'aAcross', 'aUp', 'aOwn'],
  // (a board's sides are another kind than its face, src/plain.ts, and no two boards are one: joined from afar, those on the bridges had lost their names)
  kinds: ['aKind', 'aOwn'],
  code: NOISE + /* wgsl */ `${SUN_AT}
fn surface_sign(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
${FACE}
  let kind = u32(p.extra.x + .5) % 16u;
  let paint = p.col.rgb;
  var q = paint * .3;
  var shine = vec3f(0.0);
  let no = floor(p.extra.w + .5);
  let form = floor(p.col.a * 63.75 + .5);
  let U = p.extra.y;
  let V = p.extra.z;
  let tall = form > 31.5;
  let long = max((form - select(0.0, 32.0, tall)) / 6.0, 1.0);
  let count = select(select(4.0, 2.0, long < 2.4), 1.0, long < 1.45);
  let run = clamp(select(U, 1.0 - V, tall), 0.0, .999) * count;
  let nth = floor(run);
  let cell = long / count;
  let size = min(cell, 1.0) * .84;
  let along_ = (fract(run) - .5) * cell / size + .5;
  let lx = select(along_, (U - .5) / size + .5, tall);
  let ly = select((V - .5) / size + .5, 1.0 - along_, tall);
  let on_ = step(0.0, lx) * step(lx, 1.0) * step(0.0, ly) * step(ly, 1.0) * step(.5, form);
  let letter = (no - floor(no / 8.0) * 8.0) * 4.0 + 4.0 - count + nth;
  let row = floor((letter + .5) / 12.0);
  let k = 80.0 / 2048.0;
  let place = vec2f(.5 + (letter - row * 12.0 + clamp(lx, .02, .98)) * k, 1804.0 / 3072.0 + (row + 1.0 - clamp(ly, .02, .98)) * (80.0 / 3072.0));
  let soft = max(length(p.ddx_pos), length(p.ddy_pos)) * k * .8;
  let ink = select(ws_tex(m, $sheet, place, vec2f(soft, 0.0), vec2f(0.0, soft * .6667)).r * on_, .24 * step(.5, form), p.dist > 240.0);   // (far off: the mean of a letter)
  if (kind == 4u) {
    let chance = @pcg(no * 17.0 + form);
    let other = @pcg(no * 3.0 + form * 7.0 + 40.0);
    let tubes = chance < .42;
    let boxed = chance > .8;
    let tube = select(select(select(paint, vec3f(.16, .8, .62), other < .62), vec3f(1.0, .1, .05), other < .5), vec3f(1.0, .36, .08), other < .3);
    let rim = min(max(max(abs(U - .5), abs(V - .5)) - .46, 0.0) * 25.0, 1.0) * step(.5, form);
    let plank = mix(mix(paint, vec3f(dot(paint, vec3f(.2126, .7152, .0722))), .55) * .22, vec3f(.055, .035, .025), @pcg(no + 300.0));
    let cream = mix(vec3f(.5, .42, .28), vec3f(.42, .2, .07), step(.5, other));
    q = select(select(mix(plank, cream, ink), mix(vec3f(.42, .36, .25), vec3f(.16, .02, .012), ink), boxed), mix(vec3f(.022, .022, .026), tube * .3 + .06, ink), tubes);
    q = mix(q, vec3f(.05, .045, .04), rim * .8);
    shine = select(select(vec3f(0.0), mix(vec3f(1.0, .7, .36), vec3f(.16, .015, .01), ink) * (.55 * (1.0 - y.stain * .5) * (1.0 - rim)), boxed), tube * (ink * (1.0 - step(.8, @pcg(no * 5.0 + nth + 90.0)) * .95) * 4.2), tubes);
  }
  return @ends(@end(q * @falls(@air(m, p.pos, n, ${f(CELLS.off)}), n, p.sun * @sun(m, p.pos, n, p.dist)) + shine * (${f(HOUR.lit)} * mix(1.0, 3.5, smoothstep(55.0, 160.0, p.dist))), n), p, m);
}`,
});
/** Who looks in from another zone sees houses on every steep face inside, cliffs and plain blocks alike: V2 has no outside, and by day these were its largest dark slabs. One rule for both, by the place alone, as from afar
 * the land wears the block's look (a look has one shader, the first that names it). In pieces of 26 m, one in five without any. Colour of the lit panes, and how much of a point is pane. They go out by themselves as one comes nearer than 40 m to the border: from inside nothing changes.
 * And only what is more than 260 to 340 m away has them: nearer, one saw them on the beams of bridges and on the red temple too. */
function lodged(): string { return /* wgsl */ `
fn @lodged(p: PixelIn, along: f32, g: f32) -> vec4f {
  let eye = p.pos + p.view * p.dist;
  let away = smoothstep(250.0, 290.0, max(abs(eye.x), abs(eye.z))) * smoothstep(260.0, 340.0, p.dist);
  if (away <= 0.0) { return vec4f(0.0); }
  let face = cross(p.ddx_pos, p.ddy_pos);
  let h = p.pos.y + 250.0;
  // (none on the border itself, nor in the two road gates and the rock round them)
  if (abs(face.y) > .45 * length(face) || max(abs(p.pos.x), abs(p.pos.z)) > 249.9 || (abs(p.pos.z) < 22.0 && abs(p.pos.x) > 190.0 && h < 300.0)) { return vec4f(0.0); }
  let room = vec2f(along / 2.9, h / 3.0);
  let cell = floor(room);
  let house = @odd(vec2f(floor(along / 26.1) + 30.0, floor(h / 39.0)));
  let dice = @odd(cell + 11.0);
  let soft = min(vec2f(g) / vec2f(5.8, 6.0), vec2f(.2));
  let q = 1.0 - smoothstep(vec2f(.25) - soft, vec2f(.25) + soft, abs(fract(room) - vec2f(.5, .48)));
  let pane = q.x * q.y * step(.2, house) * step(.12, dice) * away;
  return vec4f(mix(vec3f(1.0, .58, .27), vec3f(.7, .86, 1.0), step(.8, fract(dice * 37.0))) * (pane * step(.9 - house * .45, dice) * (fract(dice * 91.0) * .6 + .4)), pane);
}`; }
/** the rock's mean colour, and the mean light of its caves */
const ROCK = 'vec3f(.13, .117, .09)', /** the outer wall is of the city's grey concrete */ POURED = 'vec3f(.18, .167, .158)', CAVES = 'vec3f(.03, .02, .011)', /** day on the wall that looks out: little, or its foot is by far the brightest thing at dusk */ OUTSIDE = 'vec3f(.04, .0412, .0436)';
export const land = shader({
  name: 'land', uses: ['air', 'falls', 'odd', 'end'], textures: ['suns', 'noise', 'sheet'],
  code: NOISE + lodged() + /* wgsl */ `${SUN_AT}
struct @Rock { colour: vec3f, shine: vec3f }
fn @rock(p: PixelIn, m: MaterialRow) -> @Rock {
  // (by the face itself: the corners of this land share their normals, so at the foot of a wall they look half up, and there the rock was drawn out into long smears)
  let q = cross(p.ddx_pos, p.ddy_pos);
  let side = select(p.nrm, normalize(q), dot(q, q) > 1e-20);
  let by_x = abs(side.x) > abs(side.z);
${FACE.replace('abs(n.y) > .6', 'abs(side.y) > .6').replace('abs(n.x) > abs(n.z)', 'by_x')}
  let h = p.pos.y + 250.0;
  let layer = y.big.r * 3.0 + h * .55 + y.mid.r * .9;
  let stone = mix(vec3f(.115, .11, .1), vec3f(.235, .215, .18), abs(fract(layer) - .5) * 2.0) * ((y.mid.a * .5 + .7) * (1.0 - y.runs * .25) * (1.0 - y.stain * .35));
  let scrub = mix(vec3f(.062, .066, .03), vec3f(.125, .115, .055), y.mid.r);
  let earth = mix(vec3f(.115, .088, .06), vec3f(.21, .175, .125), y.mid.g) * (mix(y.mid.a, y.grit.g, y.close) * .7 + .62);
  let moss = smoothstep(.45, .78, n.y + (y.mid.r - .5) * .7);
  let broad = fract(y.big.r * 1.9 + h * .083 + y.mid.g * .25);
  let shelf = smoothstep(.8, .94, broad) * (1.0 - smoothstep(.94, 1.0, broad));
  let face = mix(stone * ((1.0 - shelf * .55) * (y.big.g * .6 + .72)), scrub, smoothstep(0.0, .12, broad) * (1.0 - smoothstep(.12, .26, broad)) * smoothstep(.42, .56, y.mid.r) * .8);
  let rough = mix(earth, scrub, smoothstep(.47, .6, y.big.r * .45 + y.mid.r * .55));
  let room = vec2f(along / 2.7, h / 3.1);
  let cell = floor(room);
  let dug = @odd(cell);
  let tier = floor(cell.y / 3.0);
  let among = step(.76 - smoothstep(348.0, 358.0, tier * 9.3) * .32 + smoothstep(424.0, 434.0, tier * 9.3) * .28, @odd(vec2f(floor(cell.x / 5.0) + 90.0, tier * 4.7)));
  let at = fract(room);
  // (none in the wall right on the border, src/edges.ts: from outside the city stands on plain rock; and none in the two road gates, src/gates.ts, nor in the rock round them: over the station's roof the lit ones hung in the dark like windows without a house)
  let mouth = step(abs(at.x - .5), .17) * step(abs(at.y - .45), .19) * among * step(.35, dug) * step(abs(n.y), .45) * step(max(abs(p.pos.x), abs(p.pos.z)), 249.99) * (1.0 - step(abs(p.pos.z), 22.0) * step(190.0, abs(p.pos.x)) * step(h, 300.0));
  var c = mix(mix(face, vec3f(.03, .03, .035), mouth) * y.pores, rough, moss);
  // Up close it wears the room's own painted rock on its steep faces, laid in patches as the rock of things.ts does: the lower part of the sheet, 14 m wide, again every 8.64 m
  let near = (1.0 - smoothstep(110.0, 170.0, p.dist)) * (1.0 - smoothstep(.55, .8, abs(side.y))) * (1.0 - @outer(p.pos));
  if (near > 0.0) {
    let drift = sin(p.pos.x * .071 - p.pos.z * .053 + h * .09) * .5 + sin(h * .047 + p.pos.x * .11 + .6) * .5;
    let lies = (sin(p.pos.x * .29 + p.pos.z * .37 + sin(h * .23) * 1.3) + sin(h * .31 + p.pos.x * .17 - p.pos.z * .13 + 1.7)) * .45 + drift * 2.6 + 20.0;
    let on_sheet = vec2f(along / 14.0, fract(h / 8.64) * .4655);
    let dx = vec2f(select(p.ddx_pos.x, p.ddx_pos.z, by_x) / 14.0, p.ddx_pos.y / 18.56);
    let dy = vec2f(select(p.ddy_pos.x, p.ddy_pos.z, by_x) / 14.0, p.ddy_pos.y / 18.56);
    let one = ws_tex(m, $sheet, on_sheet + vec2f(floor(lies) * .381966, 0.0), dx, dy).rgb;
    let next = ws_tex(m, $sheet, on_sheet + vec2f((floor(lies) + 1.0) * .381966, 0.0), dx, dy).rgb;
    let grey = vec3f(.3, .59, .11);
    let both = mix(one, next, smoothstep(.36, .64, fract(lies) + dot(next - one, grey) * .2));
    let tone = mix(vec3f(.7, .75, .8), vec3f(1.18, 1.09, .98), sin(p.pos.x * .043 + p.pos.z * .061 - h * .052 + 2.1) * .3 + drift * .2 + .5);
    let own = mix(both, vec3f(.92, .98, .46) * dot(both, grey), smoothstep(.01, .09, both.g - max(both.r, both.b)) * .75) * tone * (1.25 * y.pores);
    // (its caves are for afar: near by they were yellow squares on the rock)
    c = mix(c, own, near);
  }
  // (the outer wall: cast in storeys and panels, with their joints, and streaks of rain)
  let joint = max(step(.95, at.y), step(.975, fract(along / 5.4))) * saturate(1.4 - g * 3.0);
  let poured = ${POURED} * ((1.0 - joint * .45) * (y.big.r * .5 + .82) * (1.0 - y.runs * .35) * (1.0 - y.stain * .3) * (@odd(floor(vec2f(along / 5.4, h / 3.1)) + 7.0) * .16 + 1.0));
  let lodged = @lodged(p, along, g);
  return @Rock(mix(c, poured, @outer(p.pos)) * (1.0 - lodged.a * .7), (mix(vec3f(1.0, .5, .2), vec3f(1.0, .7, .4), fract(dug * 37.0)) * (mouth * step(.55, dug) * (1.0 - near)) + lodged.rgb) * ${f(.9 * HOUR.lit)});
}
// The wall right on the border (src/edges.ts) looks out of the city: day falls on it and no lamp of the city, and broad layers of rock can be told apart from the neighbours' far ends.
fn @outer(at: vec3f) -> f32 { return step(249.99, max(abs(at.x), abs(at.z))); }
fn @mean(at: vec3f) -> vec3f { let a = at.x + at.z; return mix(${ROCK}, ${POURED} * (1.0 + .16 * sin(at.y * .13 + 1.8 * sin(a * .037)) + .12 * sin(a * .091 + at.y * .024)), @outer(at)); }
fn surface_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let r = @rock(p, m);
  // Past this shader a point keeps the mean of all rock, which is smooth (a point in a lit cave would smear it over many metres), and far_land lays rock and caves out in it.
  let gone = smoothstep(225.0, 245.0, p.dist);
  return @end(mix(r.colour, @mean(p.pos), gone) * mix(@falls(@air(m, p.pos, p.nrm, ${f(CELLS.off)}), p.nrm, p.sun * @sun(m, p.pos, p.nrm, p.dist)), ${OUTSIDE}, @outer(p.pos)) + mix(r.shine, ${CAVES}, gone), p.nrm);
}
fn far_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let r = @rock(p, m);
  let light = mix(@falls(@air(m, p.pos, p.nrm, ${f(CELLS.off)}), p.nrm, @sun(m, p.pos, p.nrm, 200.0)), ${OUTSIDE}, @outer(p.pos));
  return Far(vec3f(0.0), (r.colour * light + r.shine) / (@mean(p.pos) * light + ${CAVES}), 0.0);
}`,
});
/** The lamps that lie in the river of the west quay (the room: src/districts/riverside/river.ts and look.ts): place, colour, and half their size; two at one place are one. The first three are the fires of its fishing rafts, each before the bow of ours: the brightest of all */
const RIVER = river.map((v, i) => (i % 7 === 1 ? v - MIDDLE : v)), RIVER_ENDS = river.filter((_, i) => i % 7 === 2);
export const water = shader({
  name: 'water', uses: ['air', 'end'],
  code: /* wgsl */ `
fn @wave(at: vec2f, way: vec2f, k: f32, high: f32, t: f32, g: f32) -> vec2f { return way * (cos(dot(at, way) * k + t * sqrt(k) * 1.5) * high * (1.0 - smoothstep(.6, 2.4, g * k))); }
const @LAMPS = array<f32, ${RIVER.length}>(${RIVER.map((v) => f(+v.toFixed(3))).join(', ')});
/** one swell of the stream, by its way, its length, its pace and its height */
fn @swell(s: vec2f, way: vec2f, long: f32, pace: f32, high: f32, t: f32) -> vec2f { return way * (sin((dot(s, way) - t * pace) / long * 6.283 + sin(s.y * .9 / long + s.x * .17) * 1.6) * high * .06); }
/** The lamps on its banks lie in it as long broken bars, reckoned and not mirrored (its src/look/water.ts, 'lampsIn', number for number) */
fn @bars(P: vec3f, v: vec3f, dist: f32, t: f32) -> vec3f {
  // along the stream, and across it from its middle
  let s = vec2f(P.z, P.x + 46.3 + 34.0 * smoothstep(-100.0, 10.0, P.z));
  let k = (@swell(s, vec2f(.94, .34), 3.4, .9, 1.0, t) + @swell(s, vec2f(.8, -.6), 1.7, 1.2, .7, t) + @swell(s, vec2f(.99, .12), .83, 1.5, .5, t) + @swell(s, vec2f(.5, .86), .47, 1.1, .4, t) + @swell(s, vec2f(.7, -.71), .29, .8, .3, t)) * (smoothstep(90.0, 10.0, dist) * .8 + .2) * .95;
  let ray = reflect(-v, normalize(vec3f(-k.y, 1.0, -k.x)));
  let ahead = -v.xz / max(length(v.xz), .05);
  let across = vec2f(-ahead.y, ahead.x);
  let push = dot(-k.yx, across) * .22;
  let wide = .03 - smoothstep(45.0, 8.0, dist) * .014;
  var sum = vec3f(0.0);
  for (var i = 0u; i < ${RIVER.length}u; i += 7u) {
    let to = vec3f(@LAMPS[i], @LAMPS[i + 1u], @LAMPS[i + 2u]) - P;
    let far = max(length(to), .4);
    let flat_ = max(length(to.xz), .05);
    let front = dot(to.xz, ahead) / flat_;
    if (far > 60.0 || front < 0.0) { continue; }
    let size = @LAMPS[i + 6u] / far;
    let u = ray.y - to.y / far;
    let q = (dot(to.xz, across) / flat_ - push) / (wide + size);
    let d = u / (size * 1.6 + .085);
    sum += vec3f(@LAMPS[i + 3u], @LAMPS[i + 4u], @LAMPS[i + 5u]) * ((exp(-(q * q + d * d)) + exp(-(abs(q) * .6 + u * u * 30.0)) * .05) * smoothstep(0.0, .2, front) * smoothstep(60.0, 24.0, far));
  }
  // small waves break every bar into thin strokes that wander
  let stroke = sin(s.y * 11.0 + sin(s.x * .9 + t * .35) * 2.2 - t * .9) + sin(s.x * 5.3 - t * 1.1 + s.y * 3.1) * .55;
  return sum * ((pow(1.0 - clamp(v.y, 0.0, 1.0), 3.0) * 1.9 + .22) * mix(.55, smoothstep(-.1, .75, stroke) * 1.05 + .04, smoothstep(60.0, 14.0, dist)));
}
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let at = p.pos.xz;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let s = @wave(at, vec2f(.31, .95), .9, .055, p.time, g) + @wave(at, vec2f(-.72, .69), 1.7, .05, p.time, g) + @wave(at, vec2f(.93, -.37), 2.9, .045, p.time, g) + @wave(at, vec2f(-.24, -.97), 5.1, .04, p.time, g) + @wave(at, vec2f(.6, .8), 8.7, .035, p.time, g);
  let n = normalize(vec3f(-s.x, 1.0, -s.y));
  let much = pow(1.0 - max(dot(n, p.view), 0.0), 4.0) * .86 + .04;
  let r = reflect(-p.view, n);
  let sky = mix(vec3f(.623, .323, .352), vec3f(.091, .093, .209), smoothstep(0.0, .55, max(r.y, 0.0))) * (smoothstep(40.0, 200.0, p.pos.y + 250.0) * .85 + .15);
  let air = @air(m, p.pos, vec3f(r.x, max(r.y, .1), r.z), 7.0);
  // (the river deep down has a sheet of its own in the room, nearly black and with less of the sky in it: src/districts/riverside/river.ts)
  // (and a cold shine of its own where one looks along it: with the lamps' warm air alone the river was brown)
  let deep = 1.0 - smoothstep(100.0, 160.0, p.pos.y + 250.0);
  let low = mix(vec3f(.006, .031, .042), vec3f(.004, .019, .029), deep);
  let top = mix(vec3f(.012, .061, .08), vec3f(.009, .027, .042), deep);
  var bars = vec3f(0.0);
  if (deep > .5 && p.pos.z > ${f(Math.min(...RIVER_ENDS) - 60)} && p.pos.z < ${f(Math.max(...RIVER_ENDS) + 60)}) { bars = @bars(p.pos, p.view, p.dist, p.time); }
  return @end(mix(low, top, clamp(s.x * 4.0 + .5, 0.0, 1.0)) * (air.a * .6 + .2 + air.rgb) + (sky + air.rgb * (${f(HOUR.thrown * .32)} * mix(1.0, .3, deep))) * (much * mix(1.0, .22, deep)) + vec3f(.007, .018, .029) * (deep * pow(1.0 - clamp(p.view.y, 0.0, 1.0), 3.0)) + bars, n);
}`,
});
void SUN; void v3;
