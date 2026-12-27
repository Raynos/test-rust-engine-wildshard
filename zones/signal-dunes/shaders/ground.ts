// The sand: the room's ground shader (src/world/terrainMesh.ts). Dunes with combed ripples, ash, the salt flats, trodden town earth, stony ground and the old roads.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { POOL, TOWN } from '../src/room/world/zone.ts';
import { AMBS, SKYH, SKYZ, SUNC, WIND, f, hex, v3 } from './common.ts';

/** `fires`: the feet of the camp fires. The sand round each is black with soot, ending softly between 0.35 and 1.22 m, in and out with the grit. The ring's stones stay clean, as in the room. */
export const ground = (fires: readonly (readonly [number, number, number])[]): Shader => wgsl({
  name: 'dunes_ground', textures: ['shape', 'kinds', 'stones', 'noise', 'comb', 'minerals', 'halite'],
  code: /* wgsl */ `
fn dunes_ground_n(p: PixelIn, m: MaterialRow, uv: vec2f, s: f32) -> vec4f { return ws_tex(m, $noise, uv, p.ddx_pos.xz * s, p.ddy_pos.xz * s); }
const dunes_ground_FIRES = array<vec3f, ${fires.length}>(${fires.map(v3).join(', ')});
fn surface_dunes_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos; let at = wp.xz; let SUNC = ${SUNC}; let L = z.sun_dir.xyz; let V = p.view; let dist = p.dist;
  let uvZ = at / 500.0 + 0.5; let zx = p.ddx_pos.xz / 500.0; let zy = p.ddy_pos.xz / 500.0;
  let nt = ws_tex(m, $shape, uvZ, zx, zy); var N = vec3f(nt.r * 2.0 - 1.0, 0.0, nt.g * 2.0 - 1.0); N.y = sqrt(max(1.0 - dot(N.xz, N.xz), 0.0)); N = normalize(N);
  let crest = nt.b * 2.0 - 1.0; let ao = nt.a; let sA = ws_tex(m, $kinds, uvZ, zx, zy); let sB = ws_tex(m, $stones, uvZ, zx, zy);
  let ash = sA.r; let salt = sA.g; let red = sA.b; let soil = sA.a; let rock = sB.g; let scree = sB.b; let roadD = (1.0 - sB.r) * 10.0;
  const w = vec2f(${f(WIND.x)}, ${f(WIND.z)}); let across = vec2f(-w.y, w.x); let wq = vec2f(dot(at, w), dot(at, across)); let wdx = vec2f(dot(p.ddx_pos.xz, w), dot(p.ddx_pos.xz, across)); let wdy = vec2f(dot(p.ddy_pos.xz, w), dot(p.ddy_pos.xz, across));
  let slope = 1.0 - N.y; let lee = smoothstep(0.1, 0.155, slope) * smoothstep(0.1, 0.7, dot(normalize(N.xz + 1e-5), w));
  let n1 = dunes_ground_n(p, m, at * 0.011, 0.011); let n2 = dunes_ground_n(p, m, at * 0.053 + 0.31, 0.053); let n3 = dunes_ground_n(p, m, at * 0.37 + 0.67, 0.37);
  let waterline = (n1.r - 0.5) * 3.8 + (n2.g - 0.5) * 1.46 + (n3.b - 0.5) * 0.37;
  let roadEdge = 3.2 + (n2.r - 0.5) * 2.2 + (n3.g - 0.5) * 0.8; let road = 1.0 - smoothstep(roadEdge - 0.7, roadEdge + 0.5, roadD);
  let sandy = (1.0 - salt) * (1.0 - rock) * (1.0 - road * 0.85) * (1.0 - soil * 0.55);

  // Broad and fine windrows, and the loose grit that gathers between them.
  let wrap = wq + (n1.rg - 0.5) * 6.4 + (n2.gr - 0.5) * 0.93; let cs = 1.0 / vec2f(10.8, 14.7); let bs = vec2f(0.026, -0.021);
  // (every picture is read only where it shows: a look costs more than all the sums around it)
  let ripple = (1.0 - 0.87 * lee) * (1.0 - salt) * (1.0 - rock) * (1.0 - soil * 0.88) * (1.0 - road * 0.91) * (1.0 - scree * 0.71) * (0.3 + 0.7 * smoothstep(0.32, 0.74, n1.b + n2.r * 0.23));
  var comb = vec4f(0.5); var broad = vec4f(0.5);
  if (ripple > 0.0) { comb = ws_tex(m, $comb, wrap * cs, wdx * cs, wdy * cs); broad = ws_tex(m, $comb, wrap * bs + 0.127, wdx * bs, wdy * bs); }
  let bed = ((comb.rg - 0.5) * vec2f(3.53, 2.35) * mix(0.51, 1.24, smoothstep(0.23, 0.73, n2.a)) + (broad.rg - 0.5) * vec2f(1.65, -1.24)) * ripple;
  let sandSlope = w * bed.x + across * bed.y; let scuff = smoothstep(0.39, 0.76, n1.g * 0.44 + n2.b * 0.49 + n3.r * 0.24);
  let town = soil * (1.0 - smoothstep(32.0, 49.0, length(at - vec2f(${f(TOWN.x)}, ${f(TOWN.z)})))); let poolR = length(at - vec2f(${f(POOL.x)}, ${f(POOL.z)}));
  let tide = wp.y - (${f(POOL.waterY)}) + 0.31 * (n2.a - 0.53) + 0.119 * (n3.r - 0.46); let apron = 1.0 - smoothstep(10.7, 13.9, poolR); let damp = apron * (1.0 - smoothstep(0.048, 0.36, tide));
  var lag = clamp((scuff * scuff * 0.43 + scree * 0.84 + soil * 0.75 + rock * 0.84 + red * 0.42) + 0.57 * smoothstep(1.82, 2.68, roadD) * (1.0 - smoothstep(3.25, 4.1, roadD)) - 0.22 * crest - 0.23 * lee, 0.0, 1.0);
  lag *= 1.0 - town * (0.73 - 0.46 * smoothstep(0.56, 0.8, n2.a * 0.61 + n3.g * 0.58));
  let turn = mat2x2f(0.93, -0.37, 0.37, 0.93);
  var gravel = vec4f(0.5, 0.5, 1.0, 0.51);
  if (lag > 0.0 || soil > 0.01 || road > 0.01) { gravel = ws_tex(m, $minerals, at * 0.085 + (n2.bg - 0.5) * 0.19, p.ddx_pos.xz * 0.085, p.ddy_pos.xz * 0.085); }
  let grains = ws_tex(m, $minerals, at.yx * 0.391 + (n3.gr - 0.5) * 0.059, p.ddx_pos.zx * 0.391, p.ddy_pos.zx * 0.391);
  // (from 23 m on quartz is an even tone without a flake, which only salt still shows)
  var quartz = vec4f(0.5, 0.5, 1.0, 0.49); if (dist < 30.0 || salt > 0.01) { quartz = ws_tex(m, $minerals, turn * at * 1.41, turn * p.ddx_pos.xz * 1.41, turn * p.ddy_pos.xz * 1.41); }
  let near = 1.0 - smoothstep(4.0, 23.0, dist); let dry = 1.0 - salt * 0.72;
  let rough = ((gravel.rg - 0.5) * lag * 1.78 + (grains.gr - 0.5) * (0.54 + lag * 1.29) + (quartz.rg - 0.5) * near * 0.91) * dry * (1.0 - lee * 0.48) * (1.0 - town * 0.21);
  var Nd = normalize(N - vec3f(sandSlope.x + rough.x, 0.0, sandSlope.y + rough.y)); let sunward = clamp(dot(N, L) * 2.5, 0.0, 1.0);
  var cavity = ((1.0 - comb.b) * ripple * 1.67 + (1.0 - broad.b) * ripple * 0.81 + (1.0 - gravel.b) * lag * 1.46 + (1.0 - grains.b) * (0.53 + 0.75 * lag)) * (1.0 - 0.36 * town);
  var grain = ((gravel.a - 0.51) * lag + (grains.a - 0.51) * (0.73 + lag * 0.37) + (quartz.a - 0.51) * near * 0.73) * (1.0 - 0.39 * town);

  // ---- colour ----
  let ROCKC = ${hex(0xa86a4c)}; let ROADC = ${hex(0xc9a47a)}; let tone = n1.r * 0.6 + n2.b * 0.4;
  var sand = mix(${hex(0xc69a6a)}, ${hex(0xdcb888)}, clamp(tone * 0.9 + crest * 1.6 + 0.1, 0.0, 1.0)); let tg = vec2f(0.035, 0.62);
  if (lee > 0.0) { sand = mix(sand, sand * (0.93 + ws_tex(m, $noise, wq * tg, wdx * tg, wdy * tg).g * 0.2), lee); }
  var c = mix(sand, ${hex(0x574a4c)} * (0.82 + tone * 0.4), ash);
  c = mix(c, mix(${hex(0xbb7a52)}, ROCKC, smoothstep(0.35, 0.75, n2.r + slope * 1.5)) * (0.85 + tone * 0.3), red);
  c = mix(c, ${hex(0x8f7a66)} * (0.7 + n3.a * 0.5 + n2.g * 0.2), scree * (0.75 + 0.25 * n3.r));
  if (soil > 0.01) {
    let n4 = dunes_ground_n(p, m, at * 0.53, 0.53); let crack = (1.0 - smoothstep(0.002, 0.041, abs(n4.g - 0.5 + 0.09 * (gravel.g - 0.5)))) * smoothstep(0.22, 0.62, n2.g); let pebble = smoothstep(0.6, 0.68, n4.b * n3.r * 2.0);
    var earth = ${hex(0x7a5a3a)} * (0.9 + tone * 0.4); earth = mix(earth, earth * 0.5, crack * 0.75); earth = mix(earth, earth * 1.4 + 0.02, pebble);
    let drift = smoothstep(0.48, 0.7, n1.g + n2.r * 0.3); c = mix(c, earth, soil * (0.9 - 0.55 * drift));
    var mud = mix(vec3f(0.341, 0.176, 0.078), vec3f(0.547, 0.357, 0.189), smoothstep(0.28, 0.76, 0.63 * n2.g + 0.26 * n1.r + 0.21 * n3.a)) * (0.68 + 0.53 * n4.g + 0.37 * (n3.b - 0.44) - 0.45 * crack);
    mud += vec3f(0.18, 0.123, 0.075) * smoothstep(0.62, 0.77, n4.b * 0.55 + n3.r * 0.51) * pebble; mud *= mix(vec3f(1.0), vec3f(0.34, 0.395, 0.406), damp); mud = mix(mud, mud * vec3f(0.63, 0.98, 0.54), smoothstep(0.34, 0.7, n3.g) * damp);
    let mineral = smoothstep(0.41, 0.66, n4.b * 0.32 + gravel.a * 0.39 + n2.b * 0.46); let seam = 1.0 - smoothstep(0.012, 0.134, abs(fract((tide + n3.g * 0.062) * 8.0) - 0.5));
    mud *= 1.0 - apron * mineral * (0.13 + 0.36 * seam) * (1.0 - smoothstep(0.06, 0.69, abs(tide - 0.3))); mud += vec3f(0.125, 0.104, 0.071) * (1.0 - smoothstep(0.012, 0.061, abs(0.22 - tide))) * apron * (0.19 + n4.a) * mineral;
    c = mix(c, mud, town * (0.92 - 0.35 * drift));
  }
  if (rock > 0.01) {
    let rc = mix(ROCKC * 0.72, ROCKC * 1.15, sin(wp.y * 1.9 + n2.r * 4.0) * 0.5 + 0.5) * (0.8 + n3.g * 0.4);
    c = mix(c, mix(rc, sand, smoothstep(0.5, 0.8, N.y + (n3.b - 0.5) * 0.3) * 0.75), rock);
  }
  // Raised salt plates; a film of water still lies in the low ones, and the sky lies down on it.
  var gloss = 0.0;
  if (salt > 0.01) {
    let uv = at / 9.71 + (n1.rg - 0.5) * 0.25 + (n2.gr - 0.5) * 0.051 + (n3.bg - 0.5) * 0.006; let dx = p.ddx_pos.xz / 9.71; let dy = p.ddy_pos.xz / 9.71; let recut = mat2x2f(2.43, -2.86, 2.86, 2.43);
    let hal = ws_tex(m, $halite, uv, dx, dy); let chips = ws_tex(m, $halite, recut * uv + 0.419, recut * dx, recut * dy);
    let cover = smoothstep(0.24, 0.61, 0.51 * n1.g + 0.35 * n2.r + 0.42 * (n3.g - 0.44) + 0.25 * (grains.a - 0.46)); let raw = mix(0.15, 1.0, smoothstep(0.41, 0.72, n2.b + n3.r * 0.23));
    let seam = (1.0 - smoothstep(0.017, 0.29, hal.a)) * mix(1.0, 0.16, cover); let flake = (1.0 - smoothstep(0.02, 0.21, chips.a)) * smoothstep(0.41, 0.74, n2.g + n3.b * 0.27); let precip = smoothstep(0.47, 0.84, hal.a) * (0.98 - 0.66 * cover) + 0.44 * smoothstep(0.52, 0.84, chips.a);
    let panY = wp.y + 15.0 + waterline * 0.58 + (n1.g - 0.5) * 2.35; let mirror = 1.0 - smoothstep(11.0, 24.0, length((at - vec2f(150.0, 132.0)) * vec2f(0.92, 1.17)) + 4.8 * waterline);
    let fill = (1.0 - smoothstep(0.44, 0.79, hal.a + (chips.a - 0.5) * 0.29)) * max(0.55 * smoothstep(0.48, 0.74, n1.g - 0.21 * panY), mirror);
    let brine = smoothstep(0.79, 1.16, smoothstep(0.34, 1.42, panY) + 0.28 * smoothstep(-0.65, 0.2, panY) + 0.43 * n2.g); let rim = 1.0 - smoothstep(0.12, 0.86, abs(panY - 0.76));
    var sc = ${hex(0xece6da)} * (0.78 + 0.16 * tone + 0.17 * (hal.a - 0.41) + 0.12 * (chips.a - 0.43) + 0.23 * (grains.a - 0.52) + 0.19 * (n2.r - 0.53));
    sc *= mix(vec3f(1.0), vec3f(0.61, 0.74, 0.8), fill) * mix(vec3f(1.0), vec3f(0.58, 0.46, 0.39), brine * 0.75 + rim * 0.26); sc += precip * vec3f(0.27, 0.265, 0.24) + 0.036 * rim; sc *= mix(vec3f(1.0), vec3f(0.44, 0.33, 0.25), raw * seam);
    sc *= mix(0.55 + 0.32 * cover, 1.0, hal.b) * mix(0.78, 1.0, chips.b) * (1.0 - 0.26 * flake); sc *= mix(vec3f(1.0), vec3f(0.89, 0.79, 0.67), cover * 0.66 * (1.0 - fill)); c = mix(c, sc, salt);
    let ss = (hal.rg - 0.5) * (3.65 - 2.42 * cover) + (chips.rg - 0.5) * mat2x2f(0.65, -0.76, 0.76, 0.65) * (1.09 + 0.61 * raw) + (quartz.rg - 0.5) * 0.91 + (grains.rg - 0.5) * 0.66;
    Nd = normalize(mix(Nd, normalize(N - vec3f(ss.x, 0.0, ss.y) * (1.0 - 0.87 * fill)), salt)); gloss = salt * (0.16 + 0.78 * fill) * (1.0 - seam * 0.91);
  }
  // Warm grit in the red canyon.
  let na = smoothstep(vec3f(17.0, 7.0, -2.82), vec3f(38.0, 16.0, 1.1), vec3f(abs(wp.x - 190.0), abs(wp.z + 2.0), wp.y)); let narrows = (1.0 - na.x) * (1.0 - na.y) * (1.0 - na.z);
  cavity *= 1.0 - narrows * 0.49; grain *= 1.0 - narrows * 0.29; c = mix(c, vec3f(0.39, 0.191, 0.103) * (0.68 + 0.61 * n2.b), narrows * 0.74);
  // The road: packed bed, half-buried flagstones, wheel ruts.
  if (road > 0.01) {
    let rp = at * 2.1 + (n3.rg - 0.5) * 0.5; let ip = floor(rp); let fp = rp - ip; var f1 = 8.0; var f2 = 8.0; var id = 0.0;
    for (var i = 0; i < 9; i++) {
      let o = vec2f(f32(i % 3) - 1.0, f32(i / 3) - 1.0); let h = vec2f(ws_hash2(ip + o), ws_hash2(ip + o + 57.0)); let dd = length(o + h * 0.8 - fp);
      if (dd < f1) { f2 = f1; f1 = dd; id = h.x; } else { f2 = min(f2, dd); }
    }
    let gap = smoothstep(0.0, 0.1, f2 - f1); let stoneK = step(0.45, id) * smoothstep(0.5, 0.66, n2.a + (1.0 - roadD / 3.4) * 0.2) * (1.0 - smoothstep(30.0, 90.0, dist) * 0.6);
    let stone = mix(sand, ROADC, 0.55) * (0.8 + id * 0.3) * (0.82 + 0.18 * gap); let packed = mix(sand * 0.84, ROADC * 0.8, 0.3) * (1.0 - (1.0 - smoothstep(0.1, 0.42, abs(roadD - 1.15))) * 0.16);
    let shoulder = smoothstep(0.91, 2.72, roadD + (n2.g - 0.5) * 0.6 + (gravel.a - 0.5) * 0.46); let rut = abs(roadD - 1.12 + (n2.r - 0.5) * 0.26 + (grains.a - 0.5) * 0.071);
    let ochre = mix(vec3f(0.615, 0.341, 0.168), vec3f(0.38, 0.167, 0.076), shoulder) * (0.86 + 0.25 * n2.a + 0.19 * (n3.b - 0.5) - 0.22 * (1.0 - smoothstep(0.02, 0.155, rut)));
    c = mix(c, mix(mix(packed, stone, stoneK * gap), ochre * (0.86 + 0.14 * gap) * mix(1.0, 0.58 + 0.69 * id, stoneK), narrows), road); Nd = normalize(mix(Nd, N, road * 0.6));
  }
  // Sand skimming over the ground in the wind.
  let s1 = vec2f(0.011, 0.09); let s2 = vec2f(0.029, 0.31); let s3 = vec2f(0.08, 1.1); let gust = ${f(WIND.gust)};
  // (the finer strands add 0.32 and 0.18 at most: where that can't reach 0.5, they aren't read)
  var wisp = 0.0; let skims = (0.35 + gust) * (1.0 - lee * 0.6) * (sandy * (1.0 - scree) + salt * 0.5 + road * 0.5);
  if (skims > 0.0) {
    var gusts = ws_tex(m, $noise, wq * s1 - vec2f(p.time * 0.085, 0.0), wdx * s1, wdy * s1).r * 0.5 + crest * 0.5 + gust * 0.16 - 0.08;
    if (gusts > 0.0) { gusts += ws_tex(m, $noise, wq * s2 - vec2f(p.time * 0.19, 0.0) + 0.3, wdx * s2, wdy * s2).g * 0.32; }
    if (gusts > 0.32) { gusts += ws_tex(m, $noise, wq * s3 - vec2f(p.time * 0.46, 0.0) + 0.6, wdx * s3, wdy * s3).b * 0.18; }
    wisp = smoothstep(0.5, 0.82, gusts) * skims; c = mix(c, c * 1.16 + vec3f(0.05, 0.04, 0.03), wisp * 0.55);
  }

  c *= clamp(0.956 + (comb.a - 0.36) * ripple * 0.33 + grain * dry + ((n1.b - 0.5) * 0.32 + (n2.g - 0.5) * 0.38 + (n3.g - 0.5) * 0.15) * mix(0.72, 1.0, sandy), 0.35, 1.7) * mix(0.88, 1.0, ao);
  c *= mix(vec3f(1.0), vec3f(0.81, 0.74, 0.72), sandy * lag) * mix(vec3f(1.0), vec3f(0.55, 0.48, 0.49), clamp(cavity, 0.0, 0.89)) * mix(vec3f(1.0), vec3f(1.02, 0.897, 0.846), sandy);

  // ---- light: the engine's sun and air, and what the room adds to them ----
  let sh = p.sun; let shade = 1.0 - sh * sunward; let ndv = max(dot(Nd, V), 0.0); let fres = pow(1.0 - ndv, 4.0); let ndh = max(dot(Nd, normalize(L + V)), 0.0); let back = max(dot(-V, L), 0.0);
  // The room's light from around is a little weaker than ours, and bluer in the shade of sand. So the colour is that much darker, and the sun gets its share back.
  let ns = normalize(Nd * vec3f(1.0, 0.88, 1.0)); let around = min((0.60 + 0.43 * ao) * mix(vec3f(1.0), vec3f(0.88, 0.86, 1.036), sandy * shade), vec3f(1.0));
  var g = c * SUNC * max(dot(ns, L), 0.0) * sh * (1.0 - around);
  g += c * SUNC * (${hex(0xc69a6a)} * 0.05 * (1.0 - sh) * max(dot(Nd, -L * vec3f(1.0, 0.0, 1.0)) * 0.5 + 0.5, 0.0) + (vec3f(0.108, 0.044, 0.019) * narrows + vec3f(0.093, 0.047, 0.026) * town) * shade * (0.4 + 0.6 * ao));
  let flakes = smoothstep(0.79, 0.93, quartz.a) * 0.77 + smoothstep(0.845, 0.93, grains.a) * 0.54;
  g += SUNC * (pow(ndh, 18.0) * 0.019 + pow(ndh, 84.0) * (0.016 + 0.081 * fres) + flakes * pow(ndh, 10.0) * (0.45 + 0.55 * near)) * sh * (sandy * (1.0 - ash * 0.4) + salt) + damp * (SUNC * sh * (0.012 + 0.25 * pow(ndh, 51.0)) + ${AMBS} * (0.018 + 0.091 * fres));
  g += c * SUNC * fres * (0.034 + 0.17 * back * back) * (0.2 + 0.8 * sh) * sandy + c * ${AMBS} * fres * 0.16 + SUNC * ripple * max(0.0, comb.a - 0.6) * (0.04 + 0.22 * fres) * sh;
  if (gloss > 0.01) {
    let R = reflect(-V, normalize(mix(Nd, vec3f(0.0, 1.0, 0.0), 0.85))); let sd = max(dot(R, L), 0.0); let k = (0.04 + 0.96 * pow(1.0 - ndv, 5.0)) * gloss * 0.85;
    g = g * (1.0 - k) + (mix(${SKYH}, ${SKYZ}, pow(max(R.y, 0.0), 0.5)) + SUNC * (pow(sd, 90.0) * 1.5 + pow(sd, 900.0) * 9.0) * sh) * k; c *= 1.0 - k;
  }
  // Soot in the bed of a camp fire and close round it, on all light: the sun's, the sky's and the fire's own.
  var pit = 1.0;
  if (dist < 90.0) { for (var i = 0; i < ${fires.length}; i++) { pit *= mix(0.076, 1.0, smoothstep(0.35, 1.22, distance(wp, dunes_ground_FIRES[i]) + (n3.b - 0.5) * 0.5)); } }
  var s: Surface; s.color = c * around * pit; s.alpha = 1.0; s.nrm = ns; s.rough = 1.0; s.glow = g * pit; s.metal = 0.0; s.lit = 0.0; return s;
}`,
});
export const groundMaterial = (maps: Record<'shape' | 'kinds' | 'stones' | 'noise' | 'comb' | 'minerals' | 'halite', Texture>, fires: Parameters<typeof ground>[0]): SurfaceMaterial => surface(ground(fires), maps, { name: 'sand' });
