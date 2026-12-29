// The wall of a house, as the room has it (its pages/city/facade.ts, `wallOf`, and src/look/parts/middle.ts): wash, bare brick where the plaster is off, a darker course at every floor, and what fifty
// years of rain have left. The houses' own faces (city.ts) and the shades on them (front.ts) both ask here, or one would see where the one lies on the other.
export const WALL = /* wgsl */ `
fn @noise(one: WsOnce, q: vec2f, g: f32) -> vec4f { return ws_wide(one, q, g); }
/** three's own hash: a whole number in, 0 to 1 out. The room throws the same dice for the things that hang here. */
fn @pcg(v: i32) -> f32 { let s = u32(v) * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064365386963e-10; }
fn @more(h: f32, k: f32) -> f32 { return fract(h * k); }
fn @soft(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn @box(x: f32, a: f32, b: f32, w: f32) -> f32 { return @soft(a - w, a + w, x) * (1.0 - @soft(b - w, b + w, x)); }
/** thin lines, \`wide\` of the way from one to the next; from afar their mean. \`w\`: how much of \`at\` one dot covers */
fn @lines(at: f32, wide: f32, w: f32) -> f32 { return mix(1.0 - @soft(wide * .5, w + wide * .5, abs(fract(at) - .5)), wide, @soft(.25, .8, w)); }
struct @Old { mid: vec4f, grit: vec4f, stain: f32, patch_: f32, runs: f32, by: f32 }
fn @old(m: MaterialRow, on: vec2f, y: f32, level: bool, g: f32) -> @Old {
  let q = vec2f(on.x * .81 - on.y * .59, on.x * .59 + on.y * .81);
  let one = ws_once(m, $noise, 0u);   // (looked up once: finding the picture costs more than reading it)
  let big = @noise(one, q * .021, g * .021);
  var o: @Old;
  o.mid = @noise(one, q * .13 + vec2f(.31, .17), g * .13);
  o.grit = @noise(one, q * .37 + vec2f(.53, .29), g * .37);
  o.stain = @soft(.4, .68, big.r * .6 + o.mid.r * .4);
  o.patch_ = @soft(.5, .6, big.g * .7 + o.mid.g * .3);
  o.runs = select(@soft(.5, .85, @noise(one, vec2f(on.x * .053 + o.mid.g * .012, y * .011), g * .053).b) * @soft(.42, .62, mix(big.g, o.mid.r, .45)), 0.0, level);
  return o;
}
fn @worn(c: vec3f, o: @Old, pores: f32) -> vec3f { return c * mix(vec3f(1.06, 1.05, 1.03), vec3f(.6, .6, .56), o.stain) * ((1.0 - o.runs * .42) * (o.mid.a * .16 + .92) * mix(1.0, o.grit.a * .34 + .8, pores)); }
/** whose house it is: four windows wide on most walls, and seven storeys high; then another begins */
fn @house(no: i32, storey: i32, own: i32) -> f32 {
  let shift = i32(floor(f32(own) * 1.7));
  return @pcg(i32(floor(f32(no + shift) / 4.0)) * 13 + i32(floor(f32(storey + own * 3) / 7.0)) * 71 + own * 29 + 1700);
}
/** \`high\`: m over the storey's floor; \`along\`: m along the wall; \`soft\`: m that one dot covers; \`near\`: how much one sees of the bricks */
fn @bricks(paint: vec3f, H: f32, high: f32, tall: f32, along: f32, soft: f32, patch_: f32, near: f32) -> vec3f {
  let row = high / .15;
  let odd = floor(row) - 2.0 * floor(floor(row) * .5);
  let joints = max(@lines(row, .16, soft / .15), @lines(along / .42 + odd * .5, .07, soft / .42));
  return mix(paint, mix(vec3f(.2, .105, .075), vec3f(.24, .22, .19), joints * (near * .6 + .2)), patch_ * mix(.45, .8, @more(H, 73.0)));
}
fn @course(high: f32, tall: f32, soft: f32) -> f32 { return max(@box(high, -.1, .14, soft), @box(high, tall - .05, tall + 1.0, soft)); }`;
/** The colours one die or another picks from, all in one table of plain numbers. */
const SETS = {
  washes: [[1.02, .72, .36], [.5, .82, .66], [1, .6, .54], [.52, .72, .96], [1.02, .94, .74], [.86, .42, .32], [.36, .68, .7], [.84, .84, .82]], gay: [[.62, .1, .07], [.08, .36, .3], [.1, .22, .5], [.72, .5, .12], [.72, .7, .64]],
  tubes: [[1, .1, .05], [.1, .95, .72], [1, .55, .12], [1, .2, .5]], grounds: [[.66, .6, .49], [.3, .115, .07], [.13, .3, .3], [.25, .255, .275]], coats: [[.42, .16, .1], [.2, .3, .22], [.21, .2, .19], [.36, .34, .3], [.16, .26, .36], [.44, .3, .17]],
} as const;
const ALL = Object.values(SETS).flat(2);
/** the function that reads them, and one of a set by a die of 0 to 1 */
export const TONES = `fn @tone(k: i32) -> vec3f { let all = array<f32, ${ALL.length}>(${ALL.map((v) => (Number.isInteger(v) ? `${v}.0` : String(v))).join(', ')}); return vec3f(all[k * 3], all[k * 3 + 1], all[k * 3 + 2]); }`;
export const tone = (set: keyof typeof SETS, die: string): string => { const names = Object.keys(SETS) as (keyof typeof SETS)[], first = names.slice(0, names.indexOf(set)).reduce((n, k) => n + SETS[k].length, 0), many = SETS[set].length; return `@tone(${first} + min(${many - 1}, i32(${die} * ${many}.0)))`; };

/**
 * What a bare wall shows from across a street, up to 60 m (the room's src/look/near/years.ts): large fields of another plaster, dark runs from under its upper edge,
 * and between them the pale stone that the rain has washed. `up`: from 0 at the wall's foot to 1 at its top, `tall`: how high it is (m).
 */
export const FIELDS = /* wgsl */ `
fn @fields(c: vec3f, p: PixelIn, m: MaterialRow, on: vec2f, own: f32, up: f32, tall: f32, stain: f32, patch_: f32) -> vec3f {
  let much = (1.0 - smoothstep(40.0, 60.0, p.dist)) * smoothstep(1.3, 2.4, tall) * step(abs(p.nrm.y), .35);
  if (much < .01) { return c; }
  let u = on.x / 8.3 + @odd(vec2f(own, 23.0));
  let col = floor(u);
  let h = on.y / 6.1 + @odd(vec2f(col, own));
  let row = floor(h);
  let k = @odd(vec2f(col + 91.0, row + own));
  let off = abs(vec2f(fract(u), fract(h)) - .5) - vec2f(@odd(vec2f(col, row + 5.0)), @odd(vec2f(row, col + 9.0))) * .2 - vec2f(.24, .22);
  let out = max(off.x, off.y * .735) + (patch_ - .5) * .05 + (stain - .5) * .06;
  let most = max(max(c.x, c.y), max(c.z, .001));
  let there = step(.64, k) * much * (1.0 - smoothstep(.4, .62, (most - min(min(c.x, c.y), c.z)) / most));
  let other = dot(c, vec3f(.3, .55, .15)) * select(vec3f(.7, .73, .77), vec3f(1.32, 1.26, 1.14), k >= .82);
  var r = mix(c, other, (1.0 - smoothstep(-.008, .008, out)) * there * .7) * (1.0 - (1.0 - smoothstep(0.0, .018, abs(out))) * there * .2);
  let top = tall * (1.0 - up);
  let reach = mix(1.8, 8.0, @odd(vec2f(own, 3.0))) * (stain * .6 + .6);
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let runs = ws_tex(m, $streaks, vec2f(on.x / 9.7 + @odd(vec2f(own, 7.0)), 1.0 - clamp(top / reach, .02, 1.0)), vec2f(g / 9.7, 0.0), vec2f(0.0, g / reach)).r;
  r *= (1.0 + (exp(top * -.22) * .26 + .03) * much) * (1.0 - exp(tall * up * -1.3) * .3 * much);
  return mix(r, vec3f(.034, .032, .029), smoothstep(.12, .7, runs) * step(top, reach) * .42 * much);
}`;
/** the wall's own small helpers, for whoever lays a roof without it */
const DICE = `fn @roll(v: i32) -> f32 { let s = u32(v) * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064365386963e-10; }
${['more', 'soft', 'lines'].map((k) => WALL.split('\n').find((l) => l.startsWith(`fn @${k}(`))).join('\n')}`;
/** the top of a house, for whoever flies over it (its pages/city/facade.ts, `roofTop`) */
export const ROOF = /* wgsl */ `
${DICE}
fn @roof(at: vec2f, own: f32, base: vec3f, stain: f32, trod: f32, y: f32, cover: vec2f) -> vec3f {
  let R = @roll(i32(own * 17.0) + 4100);
  let up = @soft(70.0, 300.0, y);
  let sheet = at / vec2f(1.1, 4.2);
  let roll = floor(sheet);
  let one = @roll(i32(roll.x * 7.0 + roll.y * 131.0 + own + 9000.0));
  let seam = max(@lines(sheet.x, .035, cover.x / 1.1), @lines(sheet.y, .012, cover.y / 4.2)) * (1.0 - @soft(.1, .5, cover.x + cover.y));
  var c = mix(base * .7, ${tone('coats', '@more(R, 3.0)')} * (one * .45 + .78), up * .5 + .35);
  c = mix(c, vec3f(.13, .13, .135), step(.9, one) * .7) * (1.0 - seam * .45);
  c = mix(c, c * 1.35 + .05, (1.0 - @soft(.015, .06, abs(trod - .5))) * .6);
  return c * (1.0 - @soft(.62, .72, stain * .6 + trod * .45) * .35);
}`;
