// The sand: the room's ground shader (src/world/terrainMesh.ts). Dunes with combed ripples, ash, the salt flats, trodden town earth, stony ground and the old roads.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { GATES, SHADES, postSpacing, shadeEdge } from '../src/room/world/trestles.ts';
import { POOL, TOWN } from '../src/room/world/zone.ts';
import { AMBS, SKYH, SKYZ, SUNC, WIND, f, hex, v3 } from './common.ts';

/** Where the ground is in the frame of a trestle, one of two by a line in x: `local` in the room's redRoad.ts. */
const seat = (two: readonly { x: number; z: number; yaw: number }[], line: number): string => {
  const [a, b] = two.map((t) => `vec4f(${f(t.x)}, ${f(t.z)}, ${f(Math.cos(t.yaw))}, ${f(Math.sin(t.yaw))})`);
  return `let g = select(${b}, ${a}, at.x < ${f(line)}); let q = mat2x2f(g.z, g.w, -g.w, g.z) * (at - g.xy);`;
};

/** `fires`: the feet of the camp fires. The sand round each is black with soot, ending softly between 0.35 and 1.22 m, in and out with the grit. The ring's stones stay clean, as in the room. */
/**
 * `pan` is the same sand on the salt flats, under a name of its own: so Low can give both the pattern that they have from close by (`zone.underfoot`), and
 * salt gets its plates while sand gets its ripples. No town, road, pool or gate lies on the salt, so all of that is left out there; the rest is the same text.
 */
export const ground = (fires: readonly (readonly [number, number, number])[], pan = false): Shader => {
  const off = (text: string, there = ''): string => (pan ? there : text), own = ground_(fires, off);
  return wgsl(pan ? { ...own, name: 'dunes_salt', code: own.code.replaceAll('dunes_ground', 'dunes_salt') } : { ...own, params: { blown: 0 } });
};
const ground_ = (fires: readonly (readonly [number, number, number])[], off: (text: string, there?: string) => string) => ({
  // The shine is the room's own, in `glow`. Far away 1.19 is nearest to it from the eyes on the roads.
  name: 'dunes_ground', matt: { far: 1.1875 }, textures: ['shape', 'kinds', 'stones', 'noise', 'comb', 'minerals', 'halite'],
  code: /* wgsl */ `
fn dunes_ground_n(ax: vec2f, ay: vec2f, m: MaterialRow, uv: vec2f, s: f32) -> vec4f { return ws_tex(m, $noise, uv, ax * s, ay * s); }
const dunes_ground_FIRES = array<vec3f, ${fires.length}>(${fires.map(v3).join(', ')});
fn dunes_ground_t(m: MaterialRow, t: u32, uv: vec2f, dx: vec2f, dy: vec2f, s: vec2f, o: vec2f) -> vec4f { return ws_tex(m, t, uv * s + o, dx * s, dy * s); }
fn dunes_ground_off(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn surface_dunes_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos; var at = wp.xz; var ax = p.ddx_pos.xz; var ay = p.ddy_pos.xz; let SUNC = ${SUNC}; let L = z.sun_dir.xyz; let V = p.view; let dist = p.dist;
  let uvZ = at / 500.0 + 0.5; let zx = ax / 500.0; let zy = ay / 500.0;
  let nt = ws_tex(m, $shape, uvZ, zx, zy); var N = vec3f(nt.r * 2.0 - 1.0, 0.0, nt.g * 2.0 - 1.0); N.y = sqrt(max(1.0 - dot(N.xz, N.xz), 0.0)); N = normalize(N);
${off(/* wgsl */ `  // The verge of the road round the zone wears the sand as well (its name in groundMaterial says so), and so does the upright foot under it: loose sand on their own slope,
  // whatever the survey says of the ground under them. So does the drift before that foot (src/drift.ts), and it says so itself. The others are told by their place, beyond the land's edge or upright just inside it. Asking for the points' colour instead
  // would give all the zone's sand close-up pages of its own.
  let rim = max(abs(wp.x), abs(wp.z)); let bank = $blown > 0.5 || rim > 249.97 || (rim > 248.5 && dot(p.nrm, N) < 0.8);
  // On an upright face the pictures run up along it.
  var foot = 0.0; if (bank) { N = p.nrm; let up = smoothstep(0.5, 0.9, 1.0 - N.y) * normalize(N.xz + 1e-5); at += up * wp.y; ax += up * p.ddx_pos.y; ay += up * p.ddy_pos.y;
    // The upright foot takes the light of the slope above it, or it stands there like a beam of wood.
    foot = smoothstep(0.5, 0.9, 1.0 - N.y); N = normalize(mix(N, vec3f(N.x * 0.4, 0.92, N.z * 0.4), foot)); }`, `  let bank = false;`)}
  let crest = select(nt.b * 2.0 - 1.0, 0.0, bank); let ao = select(nt.a, 0.9, bank); let sA = select(ws_tex(m, $kinds, uvZ, zx, zy), vec4f(0.0), bank); let sB = select(ws_tex(m, $stones, uvZ, zx, zy), vec4f(0.0), bank);
  let ash = sA.r; let salt = sA.g; let red = sA.b; let soil = sA.a; let rock = sB.g; let scree = sB.b; let roadD = (1.0 - sB.r) * 10.0;
  const w = vec2f(${f(WIND.x)}, ${f(WIND.z)}); let winds = mat2x2f(w.x, -w.y, w.y, w.x); let wq = winds * at; let wdx = winds * ax; let wdy = winds * ay;
  let slope = 1.0 - N.y; let lee = smoothstep(0.1, 0.155, slope) * smoothstep(0.1, 0.7, dot(normalize(N.xz + 1e-5), w));
  let n1 = dunes_ground_n(ax, ay, m, at * 0.011, 0.011); let n2 = dunes_ground_n(ax, ay, m, at * 0.053 + 0.31, 0.053); let n3 = dunes_ground_n(ax, ay, m, at * 0.37 + 0.67, 0.37); let d1 = n1 - 0.5; let d2 = n2 - 0.5; let d3 = n3 - 0.5; let ONE = vec3f(1.0);
  let waterline = d1.r * 3.8 + d2.g * 1.46 + d3.b * 0.37;
${off(/* wgsl */ `  let roadEdge = 3.2 + d2.r * 2.2 + d3.g * 0.8; let road = dunes_ground_off(roadEdge - 0.7, roadEdge + 0.5, roadD);`, `  let road = 0.0;`)}
  let loose = (1.0 - salt) * (1.0 - rock); let sandy = loose * (1.0 - road * 0.85) * (1.0 - soil * 0.55);

  // Broad and fine windrows, and the loose grit that gathers between them.
  let wrap = wq + d1.rg * 6.4 + d2.gr * 0.93; let cs = 1.0 / vec2f(10.8, 14.7); let bs = vec2f(0.026, -0.021);
  // (every picture is read only where it shows: a look costs more than all the sums around it)
  let ripple = (1.0 - 0.87 * lee) * loose * (1.0 - soil * 0.88) * (1.0 - road * 0.91) * (1.0 - scree * 0.71) * (0.3 + 0.7 * smoothstep(0.32, 0.74, n1.b + n2.r * 0.23));
  var comb = vec4f(0.5); var broad = vec4f(0.5);
  if (ripple > 0.0) { comb = dunes_ground_t(m, $comb, wrap, wdx, wdy, cs, vec2f(0.0)); broad = dunes_ground_t(m, $comb, wrap, wdx, wdy, bs, vec2f(0.127)); }
  let bed = ((comb.rg - 0.5) * vec2f(3.53, 2.35) * mix(0.51, 1.24, smoothstep(0.23, 0.73, n2.a)) + (broad.rg - 0.5) * vec2f(1.65, -1.24)) * ripple;
  let sandSlope = bed * winds; let scuff = smoothstep(0.39, 0.76, n1.g * 0.44 + n2.b * 0.49 + n3.r * 0.24);
${off(/* wgsl */ `  let town = soil * (dunes_ground_off(32.0, 49.0, length(at - vec2f(${f(TOWN.x)}, ${f(TOWN.z)})))); let poolR = length(at - vec2f(${f(POOL.x)}, ${f(POOL.z)}));
  let tide = wp.y - (${f(POOL.waterY)}) + 0.31 * n2.a + 0.119 * n3.r - 0.21904; let apron = dunes_ground_off(10.7, 13.9, poolR); let damp = apron * (dunes_ground_off(0.048, 0.36, tide));`, `  let town = 0.0; let damp = 0.0;`)}
  var lag = clamp((scuff * scuff * 0.43 + scree * 0.84 + soil * 0.75 + rock * 0.84 + red * 0.42) + 0.57 * smoothstep(1.82, 2.68, roadD) * (dunes_ground_off(3.25, 4.1, roadD)) - 0.22 * crest - 0.23 * lee, 0.0, 1.0);
${off(/* wgsl */ `  lag *= 1.0 - town * (0.73 - 0.46 * smoothstep(0.56, 0.8, n2.a * 0.61 + n3.g * 0.58));`)}
  let turn = mat2x2f(0.93, -0.37, 0.37, 0.93);
  var gravel = vec4f(0.5, 0.5, 1.0, 0.51);
  // Where the room paints the ground under the four trestles: src/render/redRoad.ts.
  let gates = all(abs(at - vec2f(190.5, -2.0)) < vec2f(13.5, 8.5)); let rugs = all(abs(at - vec2f(215.0, 66.5)) < vec2f(11.0, 5.5));
  if (lag > 0.0 || soil > 0.01 || road > 0.01 || gates || rugs) { gravel = dunes_ground_t(m, $minerals, at, ax, ay, vec2f(0.085), d2.bg * 0.19); }
  let grains = dunes_ground_t(m, $minerals, at.yx, ax.yx, ay.yx, vec2f(0.391), d3.gr * 0.059); let dg = grains - 0.5; let dv = gravel - 0.5;
  // (from 23 m on quartz is an even tone without a flake, which only salt still shows)
  var quartz = vec4f(0.5, 0.5, 1.0, 0.49); if (dist < 30.0 || salt > 0.01) { quartz = ws_tex(m, $minerals, turn * at * 1.41, turn * ax * 1.41, turn * ay * 1.41); }
  let near = dunes_ground_off(4.0, 23.0, dist); let dry = 1.0 - salt * 0.72;
  let rough = (dv.rg * lag * 1.78 + dg.gr * (0.54 + lag * 1.29) + (quartz.rg - 0.5) * near * 0.91) * dry * (1.0 - lee * 0.48) * (1.0 - town * 0.21);
  var Nd = normalize(N - vec3f(sandSlope.x + rough.x, 0.0, sandSlope.y + rough.y)); let sunward = clamp(dot(N, L) * 2.5, 0.0, 1.0);
  var cavity = ((1.0 - comb.b) * ripple * 1.67 + (1.0 - broad.b) * ripple * 0.81 + (1.0 - gravel.b) * lag * 1.46 + (1.0 - grains.b) * (0.53 + 0.75 * lag)) * (1.0 - 0.36 * town);
  var grain = ((gravel.a - 0.51) * lag + (grains.a - 0.51) * (0.73 + lag * 0.37) + (quartz.a - 0.51) * near * 0.73) * (1.0 - 0.39 * town);

  // ---- colour ----
  let ROCKC = ${hex(0xa86a4c)}; let ROADC = ${hex(0xc9a47a)}; let tone = n1.r * 0.6 + n2.b * 0.4;
  var sand = mix(${hex(0xc69a6a)}, ${hex(0xdcb888)}, clamp(tone * 0.9 + crest * 1.6 + 0.1, 0.0, 1.0)); let tg = vec2f(0.035, 0.62);
  if (lee > 0.0) { sand = mix(sand, sand * (0.93 + dunes_ground_t(m, $noise, wq, wdx, wdy, tg, vec2f(0.0)).g * 0.2), lee); }
  var c = mix(sand, ${hex(0x574a4c)} * (0.82 + tone * 0.4), ash);
  c = mix(c, mix(${hex(0xbb7a52)}, ROCKC, smoothstep(0.35, 0.75, n2.r + slope * 1.5)) * (0.85 + tone * 0.3), red);
  c = mix(c, ${hex(0x8f7a66)} * (0.7 + n3.a * 0.5 + n2.g * 0.2), scree * (0.75 + 0.25 * n3.r));
${off(/* wgsl */ `  if (soil > 0.01) {
    let n4 = dunes_ground_n(ax, ay, m, at * 0.53, 0.53); let crack = (dunes_ground_off(0.002, 0.041, abs(n4.g - 0.5 + 0.09 * dv.g))) * smoothstep(0.22, 0.62, n2.g); let pebble = smoothstep(0.6, 0.68, n4.b * n3.r * 2.0);
    var earth = ${hex(0x7a5a3a)} * (0.9 + tone * 0.4); earth = mix(earth, earth * 0.5, crack * 0.75); earth = mix(earth, earth * 1.4 + 0.02, pebble);
    let drift = smoothstep(0.48, 0.7, n1.g + n2.r * 0.3); c = mix(c, earth, soil * (0.9 - 0.55 * drift));
    var mud = mix(vec3f(0.341, 0.176, 0.078), vec3f(0.547, 0.357, 0.189), smoothstep(0.28, 0.76, 0.63 * n2.g + 0.26 * n1.r + 0.21 * n3.a)) * (0.5172 + 0.53 * n4.g + 0.37 * n3.b - 0.45 * crack);
    mud += vec3f(0.18, 0.123, 0.075) * smoothstep(0.62, 0.77, n4.b * 0.55 + n3.r * 0.51) * pebble; mud *= mix(ONE, vec3f(0.34, 0.395, 0.406), damp); mud = mix(mud, mud * vec3f(0.63, 0.98, 0.54), smoothstep(0.34, 0.7, n3.g) * damp);
    let mineral = smoothstep(0.41, 0.66, n4.b * 0.32 + gravel.a * 0.39 + n2.b * 0.46); let seam = dunes_ground_off(0.012, 0.134, abs(fract((tide + n3.g * 0.062) * 8.0) - 0.5));
    mud *= 1.0 - apron * mineral * (0.13 + 0.36 * seam) * (dunes_ground_off(0.06, 0.69, abs(tide - 0.3))); mud += vec3f(0.125, 0.104, 0.071) * (dunes_ground_off(0.012, 0.061, abs(0.22 - tide))) * apron * (0.19 + n4.a) * mineral;
    c = mix(c, mud, town * (0.92 - 0.35 * drift));
  }
`)}  if (rock > 0.01) {
    let rc = mix(ROCKC * 0.72, ROCKC * 1.15, sin(wp.y * 1.9 + n2.r * 4.0) * 0.5 + 0.5) * (0.8 + n3.g * 0.4);
    c = mix(c, mix(rc, sand, smoothstep(0.5, 0.8, N.y + d3.b * 0.3) * 0.75), rock);
  }
  // Raised salt plates; a film of water still lies in the low ones, and the sky lies down on it.
  var gloss = 0.0;
  if (salt > 0.01) {
    let uv = at / 9.71 + d1.rg * 0.25 + d2.gr * 0.051 + d3.bg * 0.006; let dx = ax / 9.71; let dy = ay / 9.71; let recut = mat2x2f(2.43, -2.86, 2.86, 2.43);
    let hal = ws_tex(m, $halite, uv, dx, dy); let chips = ws_tex(m, $halite, recut * uv + 0.419, recut * dx, recut * dy);
    let cover = smoothstep(0.24, 0.61, 0.51 * n1.g + 0.35 * n2.r + 0.42 * n3.g + 0.25 * grains.a - 0.2998); let raw = mix(0.15, 1.0, smoothstep(0.41, 0.72, n2.b + n3.r * 0.23));
    let seam = (dunes_ground_off(0.017, 0.29, hal.a)) * mix(1.0, 0.16, cover); let flake = (dunes_ground_off(0.02, 0.21, chips.a)) * smoothstep(0.41, 0.74, n2.g + n3.b * 0.27); let precip = smoothstep(0.47, 0.84, hal.a) * (0.98 - 0.66 * cover) + 0.44 * smoothstep(0.52, 0.84, chips.a);
    let panY = wp.y + 15.0 + waterline * 0.58 + d1.g * 2.35; let mirror = dunes_ground_off(11.0, 24.0, length((at - vec2f(150.0, 132.0)) * vec2f(0.92, 1.17)) + 4.8 * waterline);
    let fill = (dunes_ground_off(0.44, 0.79, hal.a + (chips.a - 0.5) * 0.29)) * max(0.55 * smoothstep(0.48, 0.74, n1.g - 0.21 * panY), mirror);
    let brine = smoothstep(0.79, 1.16, smoothstep(0.34, 1.42, panY) + 0.28 * smoothstep(-0.65, 0.2, panY) + 0.43 * n2.g); let rim = dunes_ground_off(0.12, 0.86, abs(panY - 0.76));
    var sc = ${hex(0xece6da)} * (0.4384 + 0.16 * tone + 0.17 * hal.a + 0.12 * chips.a + 0.23 * grains.a + 0.19 * n2.r);
    sc *= mix(ONE, vec3f(0.61, 0.74, 0.8), fill) * mix(ONE, vec3f(0.58, 0.46, 0.39), brine * 0.75 + rim * 0.26); sc += precip * vec3f(0.27, 0.265, 0.24) + 0.036 * rim; sc *= mix(ONE, vec3f(0.44, 0.33, 0.25), raw * seam);
    sc *= mix(0.55 + 0.32 * cover, 1.0, hal.b) * mix(0.78, 1.0, chips.b) * (1.0 - 0.26 * flake); sc *= mix(ONE, vec3f(0.89, 0.79, 0.67), cover * 0.66 * (1.0 - fill)); c = mix(c, sc, salt);
    let ss = (hal.rg - 0.5) * (3.65 - 2.42 * cover) + (chips.rg - 0.5) * mat2x2f(0.65, -0.76, 0.76, 0.65) * (1.09 + 0.61 * raw) + (quartz.rg - 0.5) * 0.91 + dg.rg * 0.66;
    Nd = normalize(mix(Nd, normalize(N - vec3f(ss.x, 0.0, ss.y) * (1.0 - 0.87 * fill)), salt)); gloss = salt * (0.16 + 0.78 * fill) * (1.0 - seam * 0.91);
  }
  // Warm grit in the red canyon.
${off(/* wgsl */ `  let na = smoothstep(vec3f(17.0, 7.0, -2.82), vec3f(38.0, 16.0, 1.1), vec3f(abs(wp.x - 190.0), abs(wp.z + 2.0), wp.y)); let narrows = (1.0 - na.x) * (1.0 - na.y) * (1.0 - na.z);`, `  let narrows = 0.0;`)}
${off(/* wgsl */ `  cavity *= 1.0 - narrows * 0.49; grain *= 1.0 - narrows * 0.29; c = mix(c, vec3f(0.39, 0.191, 0.103) * (0.68 + 0.61 * n2.b), narrows * 0.74);`)}
${off(/* wgsl */ `  // The road: packed bed, half-buried flagstones, wheel ruts.
  if (road > 0.01) {
    let rp = at * 2.1 + d3.rg * 0.5; let ip = floor(rp); let fp = rp - ip; var f1 = 8.0; var f2 = 8.0; var id = 0.0;
    for (var i = 0; i < 9; i++) {
      let o = vec2f(f32(i % 3), f32(i / 3)) - 1.0; let h = vec2f(ws_hash2(ip + o), ws_hash2(ip + o + 57.0)); let dd = length(o + h * 0.8 - fp);
      if (dd < f1) { f2 = f1; f1 = dd; id = h.x; } else { f2 = min(f2, dd); }
    }
    let gap = smoothstep(0.0, 0.1, f2 - f1); let stoneK = step(0.45, id) * smoothstep(0.5, 0.66, n2.a + (1.0 - roadD / 3.4) * 0.2) * (1.0 - smoothstep(30.0, 90.0, dist) * 0.6);
    let stone = mix(sand, ROADC, 0.55) * (0.8 + id * 0.3) * (0.82 + 0.18 * gap); let packed = mix(sand * 0.84, ROADC * 0.8, 0.3) * (1.0 - (dunes_ground_off(0.1, 0.42, abs(roadD - 1.15))) * 0.16);
    let shoulder = smoothstep(0.91, 2.72, roadD + d2.g * 0.6 + dv.a * 0.46); let rut = abs(roadD - 1.12 + d2.r * 0.26 + dg.a * 0.071);
    let ochre = mix(vec3f(0.615, 0.341, 0.168), vec3f(0.38, 0.167, 0.076), shoulder) * (0.86 + 0.25 * n2.a + 0.19 * d3.b - 0.22 * (dunes_ground_off(0.02, 0.155, rut))) * (1.0 + 0.11 * smoothstep(0.56, 0.72, n2.b) * (dunes_ground_off(0.02, 0.101, abs(rut - 0.204))));
    c = mix(c, mix(mix(packed, stone, stoneK * gap), ochre * (0.86 + 0.14 * gap) * mix(1.0, 0.58 + 0.69 * id, stoneK), narrows), road); Nd = normalize(mix(Nd, N, road * 0.6));
  }
  // Powder and scour round the posts of the two gates on the Red Road.
  if (gates && narrows > 0.01) {
    ${seat(GATES, 190.5)}
    let end = abs(q) - vec2f(${f(postSpacing.halfWidth)}, ${f(postSpacing.halfDepth)}); let grit = dg.a * 0.17 + dv.b * 0.16; let socket = length(end) + grit * 0.28;
    c = mix(c, vec3f(0.119, 0.047, 0.028) * (0.57 + 0.74 * n3.g), (dunes_ground_off(0.27, 1.06, socket)) * (0.32 + 0.43 * smoothstep(0.23, 0.65, gravel.a + 0.21 * n3.g)));
    c *= (1.0 - 0.22 * (dunes_ground_off(0.08, 1.78, length(max(end, vec2f(0.0))) + grit)) - 0.11 * (dunes_ground_off(0.27, 0.77, abs(q.y + 1.38) + grit)) * (dunes_ground_off(0.6, 1.77, abs(q.x)))) * (0.21 + 0.79 * smoothstep(0.24, 0.51, socket));
  }
`)}  // An old indigo runner pegged under each shade, with salt and pebbles breaking through.
  if (rugs) {
    ${seat(SHADES, 215)}
    let hem = vec2f(${f(shadeEdge.halfWidth)}, ${f(shadeEdge.halfDepth)}) - abs(q); let edge = min(hem.x, hem.y);
    if (edge > -0.36) {
      let lip = edge + dg.a * 0.091 + dv.b * 0.047; let wear = smoothstep(0.24, 0.57, n3.b * 0.49 + grains.g * 0.61 + gravel.b * 0.28);
      let stitch = abs(fract(1.76 * q) - 0.5); let motif = dunes_ground_off(0.025, 0.113, abs(stitch.x + stitch.y - 0.34));
      let pale = dunes_ground_off(0.018, 0.043, abs(abs(lip - 0.173) - 0.105)); let fringe = smoothstep(0.26, 0.68, gravel.a) * smoothstep(-0.09, 0.074, lip);
      let indigo = mix(vec3f(0.024, 0.082, 0.125), vec3f(0.025, 0.23, 0.256), 0.67 * motif + 0.29 * gravel.a);
      let woven = mix(indigo, vec3f(0.72, 0.49, 0.23), max(pale, motif * (dunes_ground_off(0.192, 0.3, edge))));
      c *= 1.0 - 0.21 * smoothstep(-0.36, 0.012, lip); c = mix(c, woven * (0.79 + 0.4 * n3.g), (0.73 + 0.25 * wear) * max(fringe, smoothstep(-0.02, 0.018, lip)));
    }
  }
  // Sand skimming over the ground in the wind.
  let s1 = vec2f(0.011, 0.09); let s2 = vec2f(0.029, 0.31); let s3 = vec2f(0.08, 1.1); let gust = ${f(WIND.gust)};
  // (the finer strands add 0.32 and 0.18 at most: where that can't reach 0.5, they aren't read)
  var wisp = 0.0; let skims = (0.35 + gust) * (1.0 - lee * 0.6) * (sandy * (1.0 - scree) + salt * 0.5 + road * 0.5);
  if (skims > 0.0) {
    var gusts = dunes_ground_t(m, $noise, wq, wdx, wdy, s1, vec2f(-p.time * 0.085, 0.0)).r * 0.5 + crest * 0.5 + gust * 0.16 - 0.08;
    if (gusts > 0.0) { gusts += dunes_ground_t(m, $noise, wq, wdx, wdy, s2, vec2f(0.3 - p.time * 0.19, 0.3)).g * 0.32; }
    if (gusts > 0.32) { gusts += dunes_ground_t(m, $noise, wq, wdx, wdy, s3, vec2f(0.6 - p.time * 0.46, 0.6)).b * 0.18; }
    wisp = smoothstep(0.5, 0.82, gusts) * skims; c = mix(c, c * 1.16 + vec3f(0.05, 0.04, 0.03), wisp * 0.55);
  }

  c *= clamp(0.956 + (comb.a - 0.36) * ripple * 0.33 + grain * dry + (d1.b * 0.32 + d2.g * 0.38 + d3.g * 0.15) * mix(0.72, 1.0, sandy), 0.35, 1.7) * mix(0.88, 1.0, ao);
  c *= mix(ONE, vec3f(0.81, 0.74, 0.72), sandy * lag) * mix(ONE, vec3f(0.55, 0.48, 0.49), clamp(cavity, 0.0, 0.89)) * mix(ONE, vec3f(1.02, 0.897, 0.846), sandy);

  // ---- light: the engine's sun and air, and what the room adds to them ----
  let sh = p.sun; let shade = 1.0 - sh * sunward; let ndv = max(dot(Nd, V), 0.0); let fres = pow(1.0 - ndv, 4.0); let ndh = max(dot(Nd, normalize(L + V)), 0.0); let back = max(dot(-V, L), 0.0);
  // The room's light from around is a little weaker than ours, and bluer in the shade of sand. So the colour is that much darker, and the sun gets its share back.
  let ns = normalize(Nd * vec3f(1.0, 0.88, 1.0)); let around = min((0.60 + 0.43 * ao) * mix(ONE, vec3f(0.88, 0.86, 1.036), sandy * shade), vec3f(1.0));
${off(/* wgsl */ `  // The room has a low hill of sand where the road's bank stands, and morning lies on it. The bank is steep and turns its back on the sun, so in its shade
  // its colour is lifted to what that hill shows from close by and from across the salt.
  if (bank) { c *= mix(ONE, vec3f(1.5, 1.72, 1.6), shade) * (1.0 + 0.8 * foot); }`)}
  let lit = SUNC * sh; let warm = c * SUNC; var g = warm * sh * max(dot(ns, L), 0.0) * (1.0 - around);
  g += warm * (${hex(0xc69a6a)} * 0.05 * (1.0 - sh) * max(0.5 - dot(Nd.xz, L.xz) * 0.5, 0.0) + (vec3f(0.108, 0.044, 0.019) * narrows * (0.36 + 0.64 * ao) + vec3f(0.093, 0.047, 0.026) * town * (0.44 + 0.56 * ao)) * shade);
  let flakes = smoothstep(0.79, 0.93, quartz.a) * 0.77 + smoothstep(0.845, 0.93, grains.a) * 0.54;
  g += lit * (pow(ndh, 18.0) * 0.019 + pow(ndh, 84.0) * (0.016 + 0.081 * fres) + flakes * pow(ndh, 10.0) * (0.45 + 0.55 * near)) * (sandy * (1.0 - ash * 0.4) + salt) + damp * (lit * (0.012 + 0.25 * pow(ndh, 51.0)) + ${AMBS} * (0.018 + 0.091 * fres));
  g += warm * fres * (0.034 + 0.17 * back * back) * (0.2 + 0.8 * sh) * sandy + c * ${AMBS} * fres * 0.16 + lit * ripple * max(0.0, comb.a - 0.6) * (0.04 + 0.22 * fres);
  if (gloss > 0.01) {
    let R = reflect(-V, normalize(mix(Nd, vec3f(0.0, 1.0, 0.0), 0.85))); let sd = max(dot(R, L), 0.0); let k = (0.04 + 0.96 * pow(1.0 - ndv, 5.0)) * gloss * 0.85;
    let keep = 1.0 - k; g = g * keep + (mix(${SKYH}, ${SKYZ}, pow(max(R.y, 0.0), 0.5)) + lit * (pow(sd, 90.0) * 1.5 + pow(sd, 900.0) * 9.0)) * k; c *= keep;
  }
  // Soot in the bed of a camp fire and close round it, on all light: the sun's, the sky's and the fire's own.
  var pit = 1.0;
  if (dist < 90.0) { for (var i = 0; i < ${fires.length}; i++) { pit *= mix(0.076, 1.0, smoothstep(0.35, 1.22, distance(wp, dunes_ground_FIRES[i]) + d3.b * 0.5)); } }
  var paint = c * around;
${off(/* wgsl */ `  // A painted point holds no colour over 1, and it takes the light of the way it really looks. So most of what the foot gets from the sky is worked out here and glows:
  // as bright as before from close by, and the same from afar. As plain colour its red was cut off there, and the strip was green.
  if (foot > 0.0) { let part = 0.85 * foot * shade; g += paint * part * mix(z.amb_down.rgb, z.amb_up.rgb, ns.y * 0.5 + 0.5) * p.sky / 3.14159; paint *= 1.0 - part; }`)}
  var s: Surface; s.color = paint * pit; s.alpha = 1.0; s.nrm = ns; s.rough = 1.0; s.glow = g * pit; s.metal = 0.0; s.lit = 0.0; return s;
}`,
});
export const groundMaterial = (maps: Record<'shape' | 'kinds' | 'stones' | 'noise' | 'comb' | 'minerals' | 'halite', Texture>, fires: Parameters<typeof ground>[0], pan = false, blown = false): SurfaceMaterial => surface(ground(fires, pan), blown ? { ...maps, blown: 1 } : maps, { name: pan ? 'salt' : blown ? 'blown sand' : 'land-and-banks' });
