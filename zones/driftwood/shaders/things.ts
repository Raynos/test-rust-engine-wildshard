// What stands on the land, on the sea's bed and in the Dry Deep: built things and stones, plants, leaves and prints in the sand
// (the room: sites.ts, kit/atlas.ts, tiles.ts, scatter.ts, veg.ts, leafCards.ts, shore.ts).
import { SEA, lin, n, raw, shader, v3, type Place } from './common.ts';
import { SPOTS, tiles, type TileName } from './land.ts';
import { CROWNS, KINGS, SHAFT } from '../src/room/render/deep/descent.ts';
import { on } from '../src/room/world/layout.ts';

/** The tiles a built thing may wear in each place. */
export const WORN: Record<Place, readonly TileName[]> = {
  air: ['planks', 'thatch', 'shingles', 'paving', 'rock', 'cliff', 'bark', 'sailcloth', 'rope'],
  sea: ['planks', 'rock', 'cliff', 'bark', 'coral', 'paving', 'rope', 'sailcloth'],
  deep: ['planks', 'thatch', 'shingles', 'paving', 'rock', 'cliff', 'bark', 'sailcloth', 'rope', 'deepstone', 'mushcap'],
};
/** The kit's look (the room: kit/bakeLook.ts). */
const KIT = { floor: .42, cool: [.86, .9, 1], edge: .26, add: .015 } as const;
const [LX, LZ] = on('lighthouse', -125, -142), LIGHTHOUSE = { x: LX, z: LZ };

/** The Trench's chain of crowns and kings: the light of each lies on the stone round it, and wakes as a diver comes near (the room: deep/descent.ts
 *  `shaftGlow`). Each row: colour, height, and one over how far up and down it reaches. */
const LAMPS = [...CROWNS.map(([y, c]) => [...lin(c), y + 1, 1 / 26]), ...KINGS.map(([, y, , c]) => [...lin(c), y + 9.5, 1 / 62])];
const CHAIN = /* wgsl */ `
const @lamps = array<f32, ${LAMPS.length * 5}>(${LAMPS.flat().map(n).join(', ')});
fn @chain(col: vec3f, nn: vec3f, p: PixelIn) -> vec3f {
  let to = vec2f(${n(SHAFT.x)}, ${n(SHAFT.z)}) - p.pos.xz;
  if (p.pos.y > -50.0 || dot(to, to) > 1024.0) { return vec3f(0.0); }
  var light = vec3f(0.0);
  for (var i = 0u; i < ${LAMPS.length * 5}u; i += 5u) {
    let d = p.pos.y - @lamps[i + 3u];
    light += vec3f(@lamps[i], @lamps[i + 1u], @lamps[i + 2u]) * exp(-d * d * @lamps[i + 4u]);
  }
  let f = dot(nn, normalize(vec3f(to.x, 1.5, to.y)));
  let over = -p.view.y * p.dist;
  let near = .35 + .65 * smoothstep(-44.0, -20.0, over) * (1.0 - smoothstep(22.0, 40.0, over));
  return min(col, vec3f(1.0)) * light * near * (.1 + .26 * smoothstep(.1, .2, f) + .2 * smoothstep(.72, .78, f));
}`;

/** Whether the net of light falls on what is built in the Deep, as in the room: there it lies on stone, not on boards, roofs, caps, bark, cloth or rope. */
const NET_ON_BUILT = false;
const NETTED = WORN.deep.flatMap((t, i) => (['paving', 'rock', 'cliff', 'deepstone'].includes(t) ? [`t == ${i + 1}u`] : [])).join(' || ');
const netted = (place: Place): boolean => NET_ON_BUILT && place === 'deep';

/** Extra numbers: the tile and one (128 more when its rows run along z), how far over a stair's tread, and whether the kit's atlas shades it. */
const built = (place: Place) => shader({
  name: `built_${place}`, place, uses: ['hash', 'noise', 'tile', 'glow', 'heart', ...(netted(place) ? ['net' as const] : [])], extra: ['aTile', 'aNose', 'aHas'], textures: [...WORN[place], 'kit', 'noise'],
  code: tiles(WORN[place]) + (place === 'sea' ? CHAIN : '') + (netted(place) ? SPOTS : '') + /* wgsl */ `
fn surface_built_${place}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm * select(-1.0, 1.0, p.front));
  var c = p.col.rgb;
  if (p.extra.z > .5) {
    let kb = ws_tex(m, $kit, p.uv, p.ddx_uv, p.ddy_uv).rgb;
    let ao = kb.r * (.72 + .28 * kb.b);
    let e = smoothstep(.15, .85, 1.0 - kb.g);
    c = c * ((${n(KIT.floor)} + ${n(1 - KIT.floor)} * ao) * (1.0 - (1.0 - ao) * (1.0 - ${v3(KIT.cool)})) * (1.0 + e * ${n(KIT.edge)})) + e * ${n(KIT.add)};
  }
  let hot = max(c.r, max(c.g, c.b)) > 1.0;
  if (p.extra.x > .5 && !hot) {
    let turned = p.extra.x > 127.5;
    let t = u32(p.extra.x - select(0.0, 128.0, turned) - .5);
    let s = @span(t);
    let paint = @tile(m, p, nn, @slot(t), s.x, t == 0u, turned);
    c *= max(mix(vec3f(1.0), paint, s.y * select(1.0, .35, p.extra.y > .001) * (1.0 - smoothstep(220.0, 340.0, p.dist))), vec3f(0.0));
    let step_ = clamp((p.extra.y - .251) / .749, 0.0, 1.0);
    c *= 1.0 + select(0.0, .2 * smoothstep(.66, .74, step_) - .16 * (1.0 - smoothstep(.04, .3, step_)), p.extra.y > .001);
  }${place === 'air' ? /* wgsl */ `
  // Lighthouse Rock's shaft wears broad bands, three to a turn
  let l = p.pos.xz - vec2f(${n(LIGHTHOUSE.x)}, ${n(LIGHTHOUSE.z)});
  let r = dot(l, l);
  if (p.extra.x < .5 && r < 20.25 && r > 6.25 && p.pos.y > 32.75 && p.pos.y < 53.55 && c.r > .7 && !hot) {
    let b = abs(fract(atan2(l.y, l.x) * .47746 + (p.pos.y - 32.75) / 4.6) - .5);
    let a = clamp(length(abs(p.ddx_pos) + abs(p.ddy_pos)) * .26, .002, .2);
    c = mix(vec3f(.932, .875, .772), vec3f(.807, .065, .042), smoothstep(.25 - a, .25 + a, b));
  }` : ''}${place !== 'deep' ? /* wgsl */ `
  // the Crown Stones: growth climbs each from the splash line, thinning upward
  if (abs(length(p.pos.xz) - 50.0) < 5.0 && abs(p.nrm.y) < .9 && !hot) {
    let h = p.pos.y - ${n(SEA)};
    let g = @N(m, p, .034, vec2f(p.pos.y * .012, p.pos.y * .019));
    c = mix(c, vec3f(.11, .27, .08) * (.8 + .6 * g.r), .85 * smoothstep(.5, .6, g.b + .3 * (1.0 - h / 8.0)) * (1.0 - smoothstep(5.0, 11.0, h)) * smoothstep(-.9, -.5, h));
  }` : /* wgsl */ `
  // Lanternroot's square is laid in sixteen wedges inside a rim
  let l = p.pos.xz - vec2f(-80.0, 95.0);
  let r = length(l);
  if (r < 9.75 && nn.y > .7 && u32(p.extra.x - .5) == ${WORN.deep.indexOf('deepstone')}u) {
    let w = atan2(l.y, l.x) * 1.27324;
    let rim = step(7.57, r);
    c = vec3f(.196, .185, .503) * mix(mix(select(.92, 1.07, fract(w) >= .5), .86, rim), 1.1, 1.0 - step(1.32, r));
  }`}
  var o = @cel(min(c, vec3f(1.0)), nn, p, m, .03, 0.0, .45);${netted(place) ? /* wgsl */ `
  let t = u32(p.extra.x + .5) % 128u;
  if (!hot && (t == 0u || ${NETTED})) { o += @spots(m, p, c, nn); }` : ''}
  let h = @heart(m, c, nn, p);
  return @end(@veil(o * (1.0 - h.a), mix(@glow(c, p)${place === 'sea' ? ' + @chain(c, nn, p)' : ''}, h.rgb, h.a), p, z), 1.0, nn);
}`,
});
export const BUILT: Record<Place, ReturnType<typeof built>> = { air: built('air'), sea: built('sea'), deep: built('deep') };

/** How the room moves its plants: a push that grows with height, or with height squared for the drawn ones. */
const WIND = (name: string, more = ''): string => /* wgsl */ `
fn @wind(v: VertexIn, h: f32, wind: f32, sway: f32) -> vec3f {
  let ip = v.origin;
  let ph = ip.x * .13 + ip.z * .17;
  let gust = sin(v.time * 1.3 + ph) * .6 + sin(v.time * 2.9 + ph * 1.7) * .4;
  let flutter = sin(v.time * 7.0 + v.pos.x * 2.1 + v.pos.z * 1.7) * .12;
  let a = wind * h * h;
  let b = sway * h;
  let q = ip.x * .31 + ip.z * .27;
  return vec3f((gust + flutter) * a * .8 + (sin(v.time * 1.6 + q) * .6 + sin(v.time * 2.7 + q * 1.7 + v.pos.x) * .4) * b, 0.0, (gust * .6 + flutter) * a * -.5 + cos(v.time * 1.3 + q * .7) * b * .6);
}${more}`;
/** A lantern jelly beats, and drifts in a small round. (In the room its round is up to 5.5 m wide; a shader may move a point by 2 m.) */
const BEATS = /* wgsl */ `
  if ($beat > 0.0) {
    let ph = v.seed * 6.283;
    let a = v.time * (.2 + .4 * fract(v.seed * 7.3)) + ph;
    let beat = sin(v.time * 1.6 + ph * 3.0);
    let to = vec3f(cos(a), 0.0, sin(a)) * 1.1 + vec3f(0.0, sin(v.time * .35 + ph) * .9 + max(beat, 0.0) * .25, 0.0) + (v.pos - v.origin) * vec3f(.1, -.14, .1) * beat;
    return to * min(1.0, 1.88 / max(length(to), .001));
  }`;
/** A copy's opacity carries how its height compares with its breadth, for tall kelp. In the sea the lantern jellies wear it, too (`beat`): one shader less. */
const plant = (place: Place) => shader({
  name: `plant_${place}`, place, uses: ['noise', 'glow', 'heart'], textures: ['noise'], maxOffset: place === 'sea' ? 1.9 : 1.5, params: { wind: 0, sway: 0, wrap: .03, dab: 0, rim: .3, ...(place === 'sea' ? { beat: 0 } : {}) },
  code: WIND('plant') + /* wgsl */ `
fn move_plant_${place}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {${place === 'sea' ? BEATS : ''}
  return clamp(@wind(v, max(v.pos.y - v.origin.y, 0.0), $wind, $sway * v.col.a), vec3f(-.85), vec3f(.85));
}
fn surface_plant_${place}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // a drawn plant's normals are chosen, and hold on both sides of a leaf
  let nn = normalize(p.nrm * select(-1.0, 1.0, p.front || $dab > 0.0));
  let c = p.col.rgb;
  let dab = $dab * (ws_tex(m, $noise, p.pos.xz * .37 + p.pos.y * vec2f(.29, .33), p.ddx_pos.xz * .37, p.ddy_pos.xz * .37).r - .5);
  let h = @heart(m, c, nn, p);
  return @end(@veil(@cel(min(c, vec3f(1.0)), nn, p, m, $wrap, dab, $rim) * (1.0 - h.a), mix(@glow(c, p), h.rgb, h.a), p, z), 1.0, nn);
}`,
});
export const PLANT: Record<Place, ReturnType<typeof plant>> = { air: plant('air'), sea: plant('sea'), deep: plant('deep') };

/**
 * Trees and bushes: dark cores and trunks, and over them cards that each hold a drawn spray of leaves. In the room a card's four
 * corners share one place and open out toward the lens. Such a card has no area for the cook to keep, so here a card lies flat on its
 * crown and is turned toward the eye near by. Its reach is in the points, and the copy's opacity is the copy's size.
 */
const leaf = (place: Place) => shader({
  name: `leaf_${place}`, place, uses: ['noise', 'tile'], extra: ['aReach', 'aTile'], textures: ['leaf', 'bark', 'noise'], maxOffset: 2, params: { wind: .01 },
  code: WIND('leaf') + /* wgsl */ `
fn move_leaf_${place}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let push = @wind(v, max(v.pos.y - v.origin.y, 0.0), $wind, 0.0);
  let r = v.extra.xy * v.col.a;
  if (dot(r, r) < 1e-6) { return push; }
  let nn = normalize(v.nrm);
  let side = normalize(vec3f(nn.z, 0.0, -nn.x) + vec3f(1e-4, 0.0, 0.0));
  let flat_ = side * r.x + cross(nn, side) * r.y;
  let mid = v.pos - flat_;
  let to = normalize(v.eye - mid);
  let right = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-4, 0.0, 0.0));
  let rock = .09 * sin(v.time * 1.9 + mid.x * 5.0 + mid.z * 3.7 + mid.y * 2.9);
  let o = (r + vec2f(-r.y, r.x) * rock) * smoothstep(-.62, -.2, dot(nn, to)) * smoothstep(1.0, 2.6, distance(v.eye, mid));
  return right * o.x + cross(to, right) * o.y - flat_ + push;
}
fn surface_leaf_${place}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm);
  var c = p.col.rgb;
  var a = 1.0;
  if (p.uv.x >= 0.0) {
    let l = ws_tex(m, $leaf, p.uv, p.ddx_uv, p.ddy_uv);
    c *= l.r * 1.25;
    a = l.a;
  } else if (p.extra.z > .5) { c *= mix(vec3f(1.0), @tile(m, p, nn, $bark, .625, false, false), .8 * (1.0 - smoothstep(220.0, 340.0, p.dist))); }
  let dab = .9 * (ws_tex(m, $noise, p.pos.xz * .37 + p.pos.y * vec2f(.29, .33), p.ddx_pos.xz * .37, p.ddy_pos.xz * .37).r - .5);
  return @end(@veil(@cel(min(c, vec3f(1.0)), nn, p, m, -.25, dab, .3), vec3f(0.0), p, z), a, nn);
}`,
});
export const LEAF: Record<'air' | 'deep', ReturnType<typeof leaf>> = { air: leaf('air'), deep: leaf('deep') };

/** Footprints and damp rings in the sand: they darken what lies under them. */
export const print = raw({
  name: 'print', code: /* wgsl */ `
fn surface_print(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface(vec3f(0.0), (1.0 - dot(p.col.rgb, vec3f(.3333))) * (1.0 - smoothstep(60.0, 110.0, p.dist)), vec3f(0.0, 1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
