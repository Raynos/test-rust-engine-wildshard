// The ground and the water.
import { aroundWgsl } from '@engine2/sdk';
import { DAY, GRAZING, UP, hex, num, shader, v3 } from './common.ts';

/** `turf`, `far`: the turf's colour near and far. `lay`: road, mud, leaf litter, how deep in the wood. `low`: wash, marsh, hidden sky, broad noise. `earth`: the earth that a country's roads have, and how steep the walls are. `marks`: roots of real trunks, flowering meadow, how much of a road's colour is its country's, wheel tracks. */
export const ground = shader({
  name: 'ground', uses: ['nz', 'luma', 'paint', 'under', 'end'], textures: ['turf', 'far', 'lay', 'low', 'earth', 'noise', 'marks'], params: { granite: 0 },
  code: /* wgsl */ `
fn @map(m: MaterialRow, p: PixelIn) -> array<vec4f, 2> {
  let uv = p.pos.xz * .002 + .5;
  return array<vec4f, 2>(ws_tex(m, $lay, uv, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002), ws_tex(m, $low, uv, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002));
}
/** Split stone within reach of the eye: tilted beds, joints between them, a pale lip, and mineral stains. */
fn @face(m: MaterialRow, w: vec3f, f: f32, r1: f32, r2: f32, bedding: f32) -> vec3f {
  let warp = (r2 - .5) * .28 + (r1 - .5) * .08;
  let dip = dot(w, vec3f(.38, 1.51, -.27)) + warp + .17 * sin(dot(w.xz, vec2f(.19, .13)));
  let bed = floor(dip);
  let crack = dot(w, vec3f(-.89, .23, .66)) + warp * 1.4 + .74 * ws_hash2(vec2f(bed, 57.0));
  let slab = ws_hash2(vec2f(bed, floor(crack)));
  let e = fract(dip);
  let px = clamp(f * 1.6, .002, .11);
  let open = max((1.0 - smoothstep(.015, .072 + px, e)) * smoothstep(.25, .68, r2 + .17 * slab) * .95,
    (1.0 - smoothstep(.008, .035 + px, abs(fract(crack + .5) - .5))) * smoothstep(.59, .82, slab + r1 * .13) * smoothstep(.03, .2, e));
  let lip = smoothstep(.82, .92, e) * (1.0 - smoothstep(.94, 1.0, e)) * smoothstep(.36, .66, r1 + (slab - .5) * .37);
  let q = vec2f(dot(w, vec3f(.65, .34, -.32)), dot(w, vec3f(-.27, .82, .51)));
  let g = @nz(m, q * .37 + vec2f(r1, r2) * .12, f * .37);
  var c = mix(vec3f(.105, .128, .139), vec3f(.29, .246, .167), smoothstep(.28, .75, .48 * r2 + .29 * bedding + .23 * g.r));
  c *= (.94 + .16 * (slab - .5)) * (.9 + .2 * smoothstep(.5, .62, g.r));
  c = mix(c, vec3f(.22, .119, .065), .32 * smoothstep(.54, .69, g.g) * (1.0 - smoothstep(.06, .39, e)));
  return mix(c, vec3f(.062, .081, .094), .74 * open) + vec3f(.092, .082, .055) * lip;
}
fn @hills(v: vec2f) -> vec2f { return vec2f(.8 * v.x + .6 * v.y, .8 * v.y - .6 * v.x); }
/** What the room paints on its turf: fallen leaves under real trunks out to 16 m, and from 8 to 160 m the heads of flowers whose stems stand nearer. Past that the turf is as it was, to the bit: the cook paints from 400 m. */
fn @strew(turf: vec3f, m: MaterialRow, p: PixelIn, w: vec3f, open: f32, slope: f32, wide: f32, n1: f32, wash: f32, bend: vec3f) -> vec3f {
  let px = abs(@hills(p.ddx_pos.xz)) + abs(@hills(p.ddy_pos.xz));
  // how many heads' places a pixel covers: from .7 on nobody can tell them apart, and the far turf's own picture has their mean tone
  let blur = length(px * vec2f(1.19, 2.02));
  if (p.dist > 16.0 && blur > .7) { return turf; }
  let marks = ws_tex(m, $marks, p.pos.xz * .002 + .5, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002).rg;
  let at = @hills(w.xz);
  var c = turf;
  let bed = marks.r * open * smoothstep(.2, .65, bend.x * .62 + bend.z * .38) * (1.0 - smoothstep(5.0, 16.0, p.dist));
  if (bed > .004) {
    let q = at * 3.8 + bend.xy;
    let seed = ws_hash2(floor(q) + 13.8);
    let turn = vec2f(cos(seed * 6.283185), sin(seed * 6.283185));
    let o = fract(q) - .5;
    let leaf = vec2f(turn.x * o.x + turn.y * o.y, turn.x * o.y - turn.y * o.x);
    let edge = abs(leaf.y - .12 * leaf.x * leaf.x) + .095 * pow(abs(leaf.x) / (.19 + .12 * seed), 1.7) - .095;
    let aa = clamp(length(px) * 2.6, .012, .25);
    let tone = mix(vec3f(.205, .104, .041), vec3f(.35, .27, .087), seed) * mix(.63, 1.18, smoothstep(-.035, .035, leaf.y));
    c = mix(c, tone, (1.0 - smoothstep(-aa, aa, edge)) * smoothstep(.48, .76, seed) * bed);
  }
  let colony = smoothstep(.49, .79, marks.g * .64 + .35 * bend.x + .2 * bend.z + .07 * n1) * (1.0 - smoothstep(.18, .33, slope)) * (1.0 - smoothstep(94.0, 160.0, p.dist)) * (1.0 - smoothstep(.35, .7, blur)) * .89;
  if (colony > .004) {
    let q = at * vec2f(1.38, 2.02) + bend.xy * 2.5;
    let cell = floor(q);
    let seed = vec2f(ws_hash2(cell), ws_hash2(cell + 71.3));
    let o = (fract(q) - (.22 + .56 * seed)) * vec2f(.86, 1.0);
    let soft = clamp(blur * .8, .025, .2);
    let size = mix(.075, .21, seed.x);
    let head = (1.0 - smoothstep(size - soft, size + soft, length(o))) * smoothstep(.22, .42, seed.y);
    let petals = mix(mix(vec3f(.89, .73, .27), vec3f(.94, .92, .75), step(.48, wash)), vec3f(.59, .38, .67), smoothstep(.55, .68, n1));
    // the picture of the far turf already holds their mean tone (src/maps.ts): that much comes off again where the heads are drawn
    c = mix(c, petals, colony * (head * smoothstep(8.0, 28.0, p.dist) - .059 * wide));
  }
  return max(c, vec3f(0.0));
}
/** The paint of a cliff: blocks 5.6 m wide and 3.2 m high, each its own tone, with a lip under the one and a split beside it. */
fn @cliff(m: MaterialRow, flank: vec2f, f: f32, bedding: f32, ndl: f32) -> vec3f {
  var j = flank * vec2f(.18, .31);
  j.y += .13 * j.x + .66 * @nz(m, flank * .012, f * .012).r;
  j.x += .18 * j.y + .31 * @nz(m, flank * .019, f * .019).g + ws_hash2(vec2f(floor(j.y), 3.0));
  let block = ws_hash2(floor(j));
  let e = min(fract(j), 1.0 - fract(j));
  let lip = (1.0 - smoothstep(.015, .1, e.y)) * smoothstep(.35, .65, bedding);
  let split = (1.0 - smoothstep(.012, .044, e.x)) * smoothstep(.52, .7, bedding);
  return mix(vec3f(.1, .13, .15), vec3f(.29, .27, .2), smoothstep(-.39, .63, ndl + (block - .5) * .38 + (bedding - .5) * .24)) * (.88 + .2 * block - .2 * lip - .16 * split);
}
/** From afar the land's points know the cliff's colour, but not its blocks: this lays them on, at the same places as below. .965: what blocks, lips and splits come to in the mean. */
fn far_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let n = p.nrm;
  let wall = smoothstep(.23, .57, 1.0 - n.y) * .91;
  if (wall <= 0.0) { return Far(vec3f(0.0), vec3f(1.0), 0.0); }
  let f = @foot(p);
  let flank = select(p.pos.xy + vec2f(0.0, ${num(UP)}), p.pos.zy + vec2f(0.0, ${num(UP)}), abs(n.x) > abs(n.z));
  let ndl = dot(n, z.sun_dir.xyz);
  let plain = mix(vec3f(.1, .13, .15), vec3f(.29, .27, .2), smoothstep(-.39, .63, ndl)) * .965;
  return Far(vec3f(0.0), mix(vec3f(1.0), @cliff(m, flank, f, @nz(m, flank * .043, f * .043).r, ndl) / plain, wall), 0.0);
}
fn surface_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let n = p.nrm;
  let sh = p.sun;
  let f = @foot(p);
  let maps = @map(m, p);
  let lay = maps[0];
  let low = maps[1];
  let uv = p.pos.xz * .002 + .5;
  let dx = p.ddx_pos.xz * .002;
  let dy = p.ddy_pos.xz * .002;
  let soil = ws_tex(m, $earth, uv, dx, dy);
  // The corners' normals, blended, let the grass run up a wall in sharp green points, one from each corner at its foot. So the picture says where the walls are.
  let slope = max(1.0 - n.y, soil.a * (1.0 - $granite));
  let far = smoothstep(12.0, 84.0, p.dist);
  let rp = w.xz + w.y * vec2f(.58, .81);
  let n2 = @nz(m, w.xz * .063, f * .063).g;
  let n3 = @nz(m, w.xz * .41, f * .41).ba;
  let rr = @nz(m, rp * .072, f * .072).rg;
  let n1 = low.a;
  let wash = low.r;
  // Every picture is read only where it shows: a look costs more than all the sums around it. On flat turf that is eight of thirteen.
  var turf = vec3f(0.0);
  if (far < 1.0) { turf = ws_tex(m, $turf, uv, dx, dy).rgb; }
  if (far > 0.0) { turf = mix(turf, ws_tex(m, $far, uv, dx, dy).rgb, far); }
  turf *= .93 + n3.x * .14;
  if (p.dist < 160.0 && $granite < .5) { turf = @strew(turf, m, p, w, (1.0 - lay.r) * (1.0 - lay.g), slope, far, n1, wash, vec3f(n2, rr.y, n3.x)); }

  let bare = max(smoothstep(.24, .4, slope + (rr.y - .5) * .12), $granite);
  let steep = slope > .23;
  var r1 = 0.0;
  if (bare > 0.0 || steep) { r1 = @nz(m, rp * .37, f * .37).b; }
  // As the room lays it: the beds' own tone, turf on the ledges, and over both the slabs at .67. So a third of the turf is left, no green bands. On sheer rock no turf holds.
  var rock = mix(${hex(0x7c7f74)} * (.92 + r1 * .16), mix(${hex(0x6b6f69)} * vec3f(.76, .84, .92), ${hex(0xb3a88c)}, smoothstep(.36, .66, rr.y)), smoothstep(24.0, 97.0, p.dist) * .84);
  let ledge = smoothstep(.7, .77, fract(w.y * .3 + n1 * 1.5 + (w.x - w.z) * .014) + (rr.y - .5) * .6 + (r1 - .5) * .16) * (1.0 - smoothstep(.4, .7, slope)) * (1.0 - $granite);
  rock = mix(rock, mix(${hex(0x5d7f3f)}, turf, .5) * (.85 + n2 * .3), ledge * .9);
  let slab = smoothstep(.4, .58, rr.y * .72 + rr.x * .28 + n.z * .16);
  rock = mix(rock, mix(${hex(0x6b6f69)} * vec3f(.72, .85, 1.02), ${hex(0xb3a88c)} * vec3f(1.04, 1.01, .83), slab), .67);

  // a road frays into the turf: roots bite its shoulders and tongues of grass reach in
  let shoulder = 1.0 - smoothstep(.57, .98, lay.r);
  let tongue = smoothstep(.37, .61, n2 * .65 + n1 * .35 + (n3.x - .5) * .22);
  let laid = smoothstep(.35, .6, lay.r + (n3.x - .5) * .25 + (n3.y - .5) * .16);
  var road = smoothstep(.26, .78, laid + shoulder * (n2 - .5) * .86) * (1.0 - shoulder * (.29 * smoothstep(.42, .66, n3.x * .43 + n2 * .57) + .67 * tongue));
  var dirt = vec3f(0.0);
  if (road > 0.0) {
    // The room's own sums, one after the other. A picture of the finished road had a point every half metre, and its grey cobbles, a hand wide with sharp edges, were gone.
    let marks = ws_tex(m, $marks, uv, dx, dy);
    dirt = mix(${hex(0x77664d)}, ${hex(0x968264)}, smoothstep(.3, .7, n2) * .6 + n3.x * .25);
    dirt = mix(dirt, ${hex(0x9a968a)} * (.85 + .3 * n3.x), smoothstep(.55, .62, @nz(m, w.xz * .23, f * .23).b) * .3 * lay.r);
    dirt *= vec3f(1.225, 1.0, .76);
    // Two wheel ruts, and the darker earth at the sides of the worn crown.
    let edge = 1.0 - smoothstep(.62, .9, lay.r);
    dirt *= 1.0 - .26 * (1.0 - smoothstep(.02, .085, abs(lay.r + (n2 - .5) * .1 - .76))) * (1.0 - smoothstep(60.0, 140.0, p.dist)) * (.55 + .45 * n3.x);
    dirt *= 1.0 + .13 * smoothstep(.87, .98, lay.r);
    dirt *= 1.0 - .12 * edge * smoothstep(.4, .6, n2);
    if (p.dist < 110.0) {
      // Trodden earth in patches a boot wide: ochre, a warm grey where it is packed hard, and a pale dry one.
      let pq = w.xz * 2.7 + (@nz(m, vec2f(.8 * w.x + .6 * w.z, -.6 * w.x + .8 * w.z) * .31, f * .31).rg - .5) * 2.4;
      let which = ws_hash2(floor(pq));
      let off = abs(fract(pq) - .5);
      let k = step(which, .52) * .85 * (1.0 - smoothstep(.4, .5, max(off.x, off.y))) * mix(.45, 1.0, 1.0 - smoothstep(9.0, 30.0, p.dist)) * (1.0 - smoothstep(55.0, 110.0, p.dist)) * mix(.3, 1.0, edge);
      let light = dot(dirt, vec3f(.3, .5, .2));
      dirt = mix(dirt, select(dirt * vec3f(1.12, 1.1, 1.0), mix(dirt, light * vec3f(1.03, .98, .93), .62) * .88, which < .3), k);
    }
    let pc = w.xz * 2.1;
    let ph = ws_hash2(floor(pc));
    let pd = fract(pc) - (vec2f(fract(ph * 7.3), fract(ph * 13.7)) * .6 + .2);
    let size = .05 + .1 * fract(ph * 29.0);
    let pebble = (1.0 - smoothstep(size * .55, size, length(pd * vec2f(1.0, 1.5)))) * step(.45, ph) * (1.0 - smoothstep(16.0, 42.0, p.dist));
    dirt *= mix(vec3f(1.0), mix(vec3f(1.38, 1.34, 1.26), vec3f(.6, .58, .62), step(.84, ph)), pebble);
    // Where a country has an earth of its own, only the light and dark of all this shows on it.
    dirt = mix(dirt, soil.rgb * clamp(dot(dirt, vec3f(.3, .5, .2)) / .17, .55, 1.6), marks.b);
    // The bed: worn along the wheels, darker at the shoulders, trampled in patches.
    let clay = .81 + .33 * smoothstep(.34, .64, n2 * .7 + n1 * .3) - marks.a * (.07 + .24 * smoothstep(.29, .63, n1 * .65 + n2 * .35)) - shoulder * (.07 + .11 * smoothstep(.42, .66, n3.x * .43 + n2 * .57));
    dirt = mix(dirt, (dirt * vec3f(1.29, 1.14, .94) + vec3f(.035, .022, .013)) * clay, smoothstep(.25, .91, lay.r));
    dirt *= mix(vec3f(1.0), mix(vec3f(.82, .72, .75), vec3f(1.06, .97, .93), smoothstep(.42, .64, n1 * .44 + n2 * .56)), .82 * laid);
    dirt *= mix(vec3f(1.0), vec3f(.83, .79, .84), shoulder * (1.0 - tongue));
  }

  var alb = mix(turf, dirt, road * .94);
  let mud = smoothstep(.25, .8, lay.g);
  alb = mix(alb, ${hex(0x4b4630)} * (.8 + n2 * .5), mud * .85);
  alb = mix(alb, rock, bare);
  let flank = select(w.xy, w.zy, abs(n.x) > abs(n.z));
  var bedding = 0.0;
  if (steep) { bedding = @nz(m, flank * .043, f * .043).r; }
  let close = smoothstep(.28, .46, slope) * (1.0 - road) * (1.0 - mud) * (1.0 - smoothstep(13.0, 42.0, p.dist)) * .88;
  if (close > 0.0) { alb = mix(alb, @face(m, w, f, r1, rr.x, bedding), close); }
  var c = @paint(alb, n, sh, p, z);

  // the lie of the land: a cool lee and a warm sunny side
  let ndl = dot(n, z.sun_dir.xyz);
  let open = (1.0 - bare) * (1.0 - lay.g) * (1.0 - road);
  let key = smoothstep(.085, .27, ndl + (wash - .5) * .11) * smoothstep(.25, .83, sh);
  c = mix(c, c * mix(vec3f(.33, .43, .7), vec3f(1.025, .982, .8), key), .9 * open);
  let sunny = .9 * open * smoothstep(.64, .91, n.y) * key;
  let litter = smoothstep(.08, .75, lay.b + (wash - .5) * .09);
  let gap = (1.0 - lay.a) * key * ${num(GRAZING)};
  let swath = smoothstep(.35, .63, wash + .16 * (n2 - .5));
  c += turf * vec3f(.59, .37, .075) * (sunny * (1.0 - litter * (1.0 - gap)) * (.23 + .77 * swath));
  c *= 1.0 + vec3f(.16, .095, -.06) * (litter * gap * sunny * (.25 + .75 * swath));
  c = @under(c, litter * (1.0 - gap) * open * mix(.15, 1.0, key));
  let earth = road * (1.0 - bare);
  c *= mix(vec3f(1.0), vec3f(.78, .83, .94), (1.0 - sh) * earth * .9);
  c += dirt * vec3f(.19, .105, .041) * ((1.0 - smoothstep(33.0, 57.0, length(w.xz))) * earth);
  c = mix(c, mix(c, vec3f(@luma(c)) * vec3f(1.06, .91, 1.12), .56) * vec3f(.6, .64, .79), (1.0 - key) * earth * (1.0 - lay.g) * .9);

  // cliffs: big jointed blocks that turn from slate to straw with the sun
  if (steep) {
    let cliff = @cliff(m, flank, f, bedding, ndl) * (${v3(DAY.sky.map((v) => v * .74))} + ${v3(DAY.sun)} * (.25 + .38 * smoothstep(-.35, .5, ndl)));
    c = mix(c, cliff, smoothstep(.23, .57, slope) * .91 * (1.0 - close));
  }

  // the marsh lies in a cut of blue slate, and its foot sees little sky
  let marsh = low.g * smoothstep(.17, .43, slope) * (1.0 - road) * .9;
  let back = max(dot(n, normalize(vec3f(${num(-DAY.towards[0])}, .7, ${num(-DAY.towards[2])}))), 0.0);
  let shelf = smoothstep(.13, .61, n.y * .38 + back * .48 + (rr.y - .5) * .27);
  let st = fract(dot(w, vec3f(.027, .19, -.043)) + rr.x * .39);
  let bed = smoothstep(.51, .64, st) * (1.0 - smoothstep(.79, .96, st));
  let slate = dot(c, vec3f(.25, .6, .15)) * mix(vec3f(.38, .55, .73), vec3f(.66, .83, .97), smoothstep(-.03, .67, ndl) * sh)
    + ${v3([DAY.sky[0] * .1, DAY.sky[1] * .16, DAY.sky[2] * .205])} * ((.2 + .8 * shelf) * (.48 + .33 * rr.y + .26 * bed));
  c = mix(c, slate, marsh * .91);
  c *= mix(vec3f(1.0), vec3f(.37, .52, .69), low.g * smoothstep(.03, .34, low.b) * .9 * (1.0 - .55 * marsh * shelf));
  return @end(c, 1.0, n, p, z);
}`,
});

/** How fast the ripples of all running water are pushed, metres a second. The stream itself is faster in places, up to `FAST` in its ripples: there its uv lies
 *  as much wider along the current (src/convert.ts). Pushed by each point's own speed they were squeezed together where the speed changes, more with every
 *  second the page ran, into dense white lines. */
export const FLOW = 1.2, FAST = 3.6;
/** Ponds, the bog and the mill stream. uv: metres along and across the current, along it by the time the water takes. aDepth: how deep, murk (0 pond, 1 bog), speed. */
export const water = shader({
  name: 'water', uses: ['nz', 'end'], textures: ['bank'], extra: ['aDepth'],
  // mirrors: 0 nothing but the sky, 1 as the millpond and the tarn do, 2 as the pond in the hollow
  params: { mirrors: 0, wall: [0, 0, 1, 1], tall: [0, 1, .01, 0] },
  code: /* wgsl */ `${aroundWgsl('water', 'bank')}
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let f = @foot(p);
  let depth = p.extra.x;
  let murk = p.extra.y;
  let speed = p.extra.z;
  let run = vec2f(p.time * min(speed, ${FLOW}), 0.0);
  let a = @nz(m, p.uv * .13 - run * .11 + vec2f(p.time * .012, p.time * .007), f * .13).rgb;
  let b = @nz(m, p.uv * .31 - run * .19 - vec2f(p.time * .017, p.time * -.011), f * .31).rgb;
  let rip = (a.rg - .5) * .7 + (b.gb - .5) * .5;
  let n = normalize(vec3f(rip.x * (.26 + speed * .25), 1.0 + p.dist * .035, rip.y * (.26 + speed * .25)));
  let light = ${v3(DAY.sky.map((v, i) => v * .9 + DAY.ground[i] * .1))} + ${v3(DAY.sun.map((v) => v * DAY.towards[1] * .8))} * p.sun;
  let e = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  let fres = e * e * e;
  let r = reflect(-p.view, n);
  let sky = mix(${v3(DAY.fog)}, ${v3(DAY.sky.map((v) => v * 1.25))}, smoothstep(0.0, .6, r.y + (b.r - .5) * .3));
  let still = mix(vec3f(.07, .19, .13), vec3f(.13, .34, .71), smoothstep(.1, .3, r.y + (a.g - .5) * .5));
  let far = @nz(m, vec2f(atan2(p.view.x, p.view.z) * 3.82, p.dist * .48) + rip * .14, f * .5).r;
  let gleam = smoothstep(.55, .6, far) * smoothstep(.41, .56, a.r);
  // a clear pond: a pale shelf, then a deep blue body, with level strokes of sky on it
  let shelf = smoothstep(.32, .75, depth + (a.r - .5) * .24);
  var pond = mix(${hex(0x58c2b4)} * vec3f(.33, .8, .96), ${hex(0x1d5f86)} * vec3f(.78, 1.26, 1.54), shelf) * light;
  pond += sky * (.08 + gleam * .3 + .08 * fres);
  if ($mirrors > 0.0) {
    // What stands round it, as a flat mirror shows it; the ripples push the place on the water about, not the ray, so far things stay calm.
    let calm = 1.0 / (1.0 + p.dist * .035);
    let bank = water_around(m, p.pos + vec3f(rip.x, 0.0, rip.y) * (.26 * calm), vec3f(-p.view.x, abs(p.view.y), -p.view.z), $wall, $tall, f / max(p.dist, .5));
    let warm = smoothstep(.025, .16, bank.r - bank.b) * smoothstep(.11, .42, bank.r);
    let over = vec3f(.13, .34, .71);
    if ($mirrors > 1.5) { pond = mix(pond, mix(over, mix(bank.rgb * vec3f(.46, .68, .82), bank.rgb, warm), bank.a), .44 + .42 * fres + .08 * shelf); }
    else { pond = mix(pond, mix(over, bank.rgb, bank.a) * vec3f(.76, .92, .99), .14 + .41 * fres + .11 * shelf); }
  } else { pond = mix(pond, still, (.44 + .42 * fres + .08 * shelf) * step(speed, .1)); }
  // the bog: peat water, open channels of blue, and rafts of duckweed
  let dz = smoothstep(0.0, .7, depth);
  let weed = smoothstep(.56, .62, @nz(m, p.pos.xz * .045 + p.time * .0015, f * .045).r + (b.r - .5) * .12);
  let leafy = @nz(m, p.pos.xz * .83 + rip * .03, f * .83).g;
  var bog = mix(vec3f(.09, .16, .10), vec3f(.018, .117, .169), dz) * light;
  bog = mix(bog, ${hex(0x7fae3c)} * light * vec3f(.62, .56, .6) * (.8 + .3 * smoothstep(.56, .72, leafy)), weed * .85 * (1.0 - .72 * (1.0 - smoothstep(.27, .36, leafy))));
  bog = mix(bog, sky * .82, fres * .5 * (1.0 - weed));
  let channel = smoothstep(.06, .62, depth) * (1.0 - weed);
  bog = mix(bog, bog * vec3f(.82, .94, 1.0) + ${v3([DAY.sky[0] * .055, DAY.sky[1] * .23, DAY.sky[2] * .39])}, channel * (.49 + .32 * fres));
  var c = mix(pond, bog, murk);
  let sp = pow(max(dot(r, z.sun_dir.xyz), 0.0), 220.0);
  c += ${v3(DAY.sun.map((v) => v * 1.3))} * (smoothstep(.35, .5, sp + (a.b - .5) * .5 * step(.02, sp)) * p.sun * (1.0 - weed * murk));
  let rim = depth + (a.r - .5) * .14;
  var foam = 1.0 - smoothstep(.05, .16, rim) + (1.0 - smoothstep(.3, .34, rim)) * smoothstep(.22, .26, rim) * .5;
  foam += smoothstep(.62, .7, b.r * .6 + a.g * .5) * smoothstep(.8, 2.4, speed);
  foam = clamp(foam, 0.0, 1.0) * (1.0 - murk * .94);
  c = mix(c, vec3f(.95, .98, 1.0) * light, foam * .85);
  let alpha = max(max(mix(.5, .94, smoothstep(0.0, mix(1.7, .7, murk), depth)), foam), max(weed * murk, fres * .8));
  return @end(c, alpha * smoothstep(-.02, .03, depth), n, p, z);
}`,
});
