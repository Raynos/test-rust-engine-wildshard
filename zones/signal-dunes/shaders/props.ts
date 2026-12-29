// What the room's builders make: one short shader for each stuff, where the room had one long one that asked every pixel what it was
// (src/world/dressing/kit.ts and the *Surface.ts beside it).
import type { Color, Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { FENN_STALL } from '../src/room/world/townTrades.ts';
import { AMBS, SKYH, SKYZ, SUNC, TRI, WIND, f } from './common.ts';

interface Stuff { /** Its height, for `@worn`. `@` is the shader's name. */ relief?: string; /** On Fenn's stall it has the market's shade: a board gets warm light and spilt water too, all else only the dark round its foot. */ stall?: 'board' | 'foot' | 'pot'; /** No sand settles on it. */ bare?: true; /** Changes `c` (its colour), `g` (glow), `n` and `dustK` (how much sand it holds). */ code: string; textures?: string[]; sway?: boolean; double?: boolean; /** The stuffs that share this code: `$kin` is the place in the list. */ kin?: string[] }
const N = (name: string) => (uv: string, k: string): string => `ws_tex(m, $noise, ${uv}, p.ddx_uv * ${k}, p.ddy_uv * ${k})`;
/** The room's place on the stuff: codes added to it by the room are already taken off. */
const stuffs: Record<string, Stuff> = {
  plaster: { stall: 'board', code: /* wgsl */ `
  c *= (0.8 + 0.36 * nA.r) * (0.9 + 0.2 * nB.g); let sk = vec2f(0.37, 0.035);
  let streak = ws_tex(m, $noise, vec2f(wp.x + wp.z, wp.y) * sk, vec2f(p.ddx_pos.x + p.ddx_pos.z, p.ddx_pos.y) * sk, vec2f(p.ddy_pos.x + p.ddy_pos.z, p.ddy_pos.y) * sk).b; c *= 1.0 - 0.22 * smoothstep(0.52, 0.8, streak) * (1.0 - wN.y);
  c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.014, abs(nA.g - 0.5))) * smoothstep(0.5, 0.62, nA.b);
  let bare = smoothstep(0.66, 0.72, nA.a) * (1.0 - abs(wN.y)); let course = smoothstep(0.42, 0.5, abs(fract(wp.y * 3.2) - 0.5)); c = mix(c, c * vec3f(0.78, 0.66, 0.56) * (1.0 - 0.35 * course), bare * 0.7);` },
  wood: { stall: 'board', code: /* wgsl */ `
  let fibre = ${N('')('uv * vec2f(1.9, 0.09)', 'vec2f(1.9, 0.09)')}; let grain = ${N('')('uv * vec2f(7.0, 0.3) + 0.084 * fibre.gb', 'vec2f(7.0, 0.3)')};
  c *= 0.45 + 0.59 * fibre.r + 0.43 * grain.g - 0.135 * (1.0 - smoothstep(0.012, 0.041, abs(grain.g + 0.24 * fibre.r - 0.63))) + 0.19 * nA.b;
  c = mix(c, vec3f(dot(c, vec3f(0.4))), 0.19 * max(wN.y, 0.0)); dustK = 0.4;` },
  // A chest of slats with a road mark on it. uv.x runs 0 to 1 on its sides and 2 to 3 on its lid.
  chest: { code: /* wgsl */ `
  let lid = step(1.0, uv.x); let board = vec2f(uv.y, uv.x - 2.0 * lid); let row = board.y * (5.28 - lid * 0.14) + 0.5 * lid; let slat = floor(row);
  let bs = vec2f(1.02, 9.14); let grain = ws_tex(m, $noise, vec2f(board.x + 0.41 * slat, board.y) * bs, p.ddx_uv.yx * bs, p.ddy_uv.yx * bs); let bt = vec2f(2.07, 27.3); let sweep = ws_tex(m, $noise, vec2f(board.x + 0.41 * slat, board.y) * bt, p.ddx_uv.yx * bt, p.ddy_uv.yx * bt);
  let knot = length(vec2f(board.x - 0.197 * sin(4.3 * slat + lid), (0.5 - fract(row)) * 0.291)); c *= 0.54 + 0.61 * grain.r + 0.53 * sweep.g + 0.094 * sin(16.0 * slat) - 0.6 * (1.0 - smoothstep(0.006, 0.023, knot)); c += vec3f(0.14, 0.088, 0.05) * smoothstep(0.48, 0.77, sweep.g * 0.51 + grain.a * 0.58) * 0.57;
  let q = abs(board * vec2f(1.0, 1.05)); let tips = max(abs(max(q.x, q.y) - 0.218) - 0.04, min(q.x, q.y) - 0.009); let r = length(q); let ink = (1.0 - smoothstep(0.009, 0.023, min(min(abs(r - 0.16), abs(r - 0.193)), tips))) * smoothstep(0.31, 0.62, grain.a * 0.54 + sweep.g * 0.6);
  c = mix(c, mix(vec3f(0.033, 0.13, 0.145), vec3f(0.78, 0.531, 0.234), step(0.175, r)), ink * 0.91); c *= 1.0 - 0.79 * smoothstep(0.432, 0.498, abs(fract(row) - 0.5) + 0.028 * (grain.b - 0.5)); dustK = 0.08;` },
  stone: { stall: 'foot', code: /* wgsl */ `
  c *= (0.72 + 0.5 * nA.r) * (0.88 + 0.24 * nB.b) * (1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.02, abs(nA.g - 0.5))) * smoothstep(0.45, 0.6, nA.b));` },
  // Paving. $mark: 0 steps by the water, 1 plain bricks, 2 bricks with an indigo stamp, 3 and 4 the plaza's coloured courses. uv is the place on one block, -0.5 to 0.5.
  paving: { bare: true, textures: ['market'], relief: /* wgsl */ `
// How high the stone stands, in metres: read here, one pixel on and one pixel down, that is its slope.
fn @high(m: MaterialRow, slab: vec2f, uv: vec2f, nB: vec4f, close: f32, ax: vec2f, ay: vec2f) -> f32 {
  let cs = vec2f(2.72, 6.38); let lime = ws_tex(m, $noise, slab * 0.48 + nB.bg * 0.13, ax * 0.48, ay * 0.48); let chisel = ws_tex(m, $noise, slab * cs + lime.gr * 0.57, ax * cs, ay * cs); let pits = ws_tex(m, $noise, slab * 18.2 + chisel.rb * 0.073, ax * 18.2, ay * 18.2);
  return 0.021 * lime.g + 0.008 * chisel.b + 0.005 * close * pits.a - 0.004 * smoothstep(0.58, 0.78, chisel.b * 0.48 + pits.b * 0.59) * close - 0.015 * smoothstep(0.31, 0.51, max(abs(uv.x), abs(uv.y)) + (chisel.g - 0.5) * 0.081)
    - 0.013 * (1.0 - smoothstep(0.006, 0.037, abs(lime.r - 0.58 + (chisel.r - 0.54) * 0.26))) * smoothstep(0.4, 0.69, nB.b) + step(0.5, $mark) * 0.009 * smoothstep(0.612, 0.79, 0.4 * pits.b + 0.29 * chisel.g + 0.42 * lime.a) * close;
}`, code: /* wgsl */ `
  let P = mat3x2f(vec2f(0.81, -0.43), vec2f(0.0, 1.21), vec2f(0.61, 0.93)); let slab = P * wp; let ax = P * p.ddx_pos; let ay = P * p.ddy_pos; let cs = vec2f(2.72, 6.38);
  let lime = ws_tex(m, $noise, slab * 0.48 + nB.bg * 0.13, ax * 0.48, ay * 0.48); let chisel = ws_tex(m, $noise, slab * cs + lime.gr * 0.57, ax * cs, ay * cs); let pits = ws_tex(m, $noise, slab * 18.2 + chisel.rb * 0.073, ax * 18.2, ay * 18.2);
  let rim0 = smoothstep(0.31, 0.51, max(abs(uv.x), abs(uv.y)) + (chisel.g - 0.5) * 0.081); let close = 1.0 - smoothstep(0.047, 0.29, max(length(p.ddx_uv), length(p.ddy_uv)));
  let grit = smoothstep(0.58, 0.78, chisel.b * 0.48 + pits.b * 0.59) * close; let crack = (1.0 - smoothstep(0.006, 0.037, abs(lime.r - 0.58 + (chisel.r - 0.54) * 0.26))) * smoothstep(0.4, 0.69, nB.b);
  let high = wp.y + 14.1 + (nB.r - 0.57) * 0.21 + (chisel.a - 0.5) * 0.078; var wet = 1.0 - smoothstep(0.04, 0.21, high); let algae = (1.0 - smoothstep(0.08, 0.42, high)) * smoothstep(0.38, 0.71, nA.g * 0.39 + lime.g * 0.61);
  c *= (0.73 + 0.53 * lime.g + 0.71 * (chisel.r - 0.51) + 0.66 * (pits.r - 0.5) * close) * (1.0 - 0.38 * crack - 0.25 * grit) * mix(vec3f(1.0), vec3f(0.42, 0.56, 0.67), wet); c = mix(c, c * vec3f(0.24, 0.69, 0.39), algae);
  c += vec3f(0.13, 0.101, 0.072) * (1.0 - smoothstep(0.019, 0.09, abs(high - 0.19))) * smoothstep(0.32, 0.76, lime.b * 0.66 + chisel.g * 0.34) + vec3f(0.069, 0.047, 0.028) * rim0 * close * chisel.g;
  var polish = clamp(0.55 - rim0 + 0.9 * (lime.r - 0.56), 0.0, 1.0);
  if ($mark > 0.5) {
    let dust = smoothstep(0.49, 0.75, lime.r * 0.29 + nA.b * 0.36 + nB.b * 0.21 + chisel.g * 0.25 + 0.14 * rim0); var glaze = 0.0;
    if ($mark > 2.5) { glaze = (1.0 - dust) * smoothstep(0.32, 0.64, lime.b) * step(3.5, $mark) * 0.76; c *= 0.86 + 0.34 * chisel.g; c = mix(c, c * vec3f(0.72, 1.05, 1.13), 0.31 * glaze); }
    else if ($mark > 1.5) {
      let q = abs(uv + 0.044 * (lime.gr - 0.5) + 0.013 * (pits.rb - 0.5)); let petal = length(q - 0.166); let border = 1.0 - smoothstep(0.003, 0.026, min(min(abs(petal - 0.141), abs(length(q) - 0.327)), abs(max(q.x, q.y) - 0.393))); let rosette = 1.0 - smoothstep(0.104, 0.15, petal);
      let whole = close * smoothstep(0.43, 0.71, 0.39 * lime.b + 0.28 * chisel.b + 0.45 * pits.r) * (1.0 - 0.6 * dust); c = mix(c, vec3f(0.041, 0.088, 0.117) * (0.51 + lime.g), whole * (0.81 * rosette + 0.36 * border)); c = mix(c, vec3f(0.48, 0.308, 0.166), border * whole * 0.79); glaze = whole * (border + 0.52 * rosette);
    }
    c *= 0.69 + 0.28 * lime.r + 0.48 * chisel.g + 0.33 * (nA.b - 0.5); c = mix(c, vec3f(0.448, 0.268, 0.143) * (0.4 + 0.97 * chisel.a), 0.63 * dust * select(1.0, 0.71, $mark > 2.5));
    c += smoothstep(0.612, 0.79, 0.4 * pits.b + 0.29 * chisel.g + 0.42 * lime.a) * close * vec3f(0.22, 0.163, 0.113); c *= 1.0 - 0.29 * rim0; polish = clamp(0.49 + 0.85 * glaze - 0.52 * rim0 + 0.65 * (lime.r - 0.47), 0.0, 1.0); wet = 0.32 * polish;
  }
  let h0 = @high(m, slab, uv, nB, close, ax, ay); n = @worn(n, p, vec2f(@high(m, slab + ax, uv + p.ddx_uv, nB, close, ax, ay), @high(m, slab + ay, uv + p.ddy_uv, nB, close, ax, ay)) - h0, 0.62, 0.73); let gloss = pow(max(dot(n, normalize(V + L)), 0.0), mix(19.0, 58.0, wet)); var rim = pow(1.0 - abs(dot(n, V)), 3.0); if ($mark > 2.5) { rim *= 0.33; wet *= select(0.23, 0.71, $mark > 3.5); }
  g += SUNC * (0.05 + 0.21 * wet + 0.061 * polish) * gloss * p.sun + ${AMBS} * (0.078 + 0.28 * wet) * rim; dustK = 0.0;
  // The market's floor: a warm bounce where the sun doesn't reach, spilt water, and the dark under jars and posts from the room's own small map.
  if ($market_on > 0.5) {
    let at = (wp.xz - vec2f(-17.0, 26.0)) / 14.0; let trace = ws_tex(m, $market, at, p.ddx_pos.xz / 14.0, p.ddy_pos.xz / 14.0).rg * step(max(abs(at.x - 0.5), abs(at.y - 0.5)), 0.498); let shine = max(0.0, dot(wN, normalize(V + L)));
    let spilt = smoothstep(0.14, 0.62, trace.y + 0.17 * (nB.b - 0.48) + 0.17 * (nA.g - 0.53)) * (0.42 + 0.52 * nB.r); c *= mix(vec3f(1.0), vec3f(0.44, 0.53, 0.57), spilt);
    g += SUNC * (((0.035 + 0.16 * spilt) * pow(shine, 32.0) + 0.46 * spilt * pow(shine, 92.0)) * p.sun + c * vec3f(0.106, 0.0525, 0.0197) * (1.0 - p.sun * max(0.0, dot(wN, L)))); c *= vec3f(1.115, 1.0, 0.92);
    let cover = 1.0 - 0.934 * trace.x; c *= vec3f(cover, cover * (1.0 - trace.x * 0.14), cover * (1.0 - trace.x * 0.21)); g *= cover;
  }` },
  // $kin: 0 weathered bone, 1 stone-old bone.
  bone: { kin: ['bone', 'fossil'], code: /* wgsl */ `
  var wear = 1.0; if ($kin < 0.5) { wear = 0.9 + 0.2 * ${N('')('uv * vec2f(2.3, 0.05)', 'vec2f(2.3, 0.05)')}.b; }
  c *= (0.84 + 0.22 * nA.g) * (1.0 - 0.3 * smoothstep(0.62, 0.78, nB.r)) * wear; c = mix(c, c * vec3f(0.72, 0.62, 0.5), smoothstep(0.55, 0.75, nA.a) * 0.5); dustK = 0.8;
  if ($kin > 0.5) {
    let field = ${N('')('uv * vec2f(1.0, 0.38) + 0.16 * nA.gb + 0.035 * nB.gb', 'vec2f(1.0, 0.38)')}; let cortex = ${N('')('uv * vec2f(4.0, 1.25) + 0.075 * field.ga', 'vec2f(4.0, 1.25)')};
    let fissure = (1.0 - smoothstep(0.005, 0.03, abs(field.r + 0.23 * nB.a + 0.05 * cortex.g - 0.61))) * smoothstep(0.32, 0.54, field.a); let grit = smoothstep(0.56, 0.71, cortex.b) * smoothstep(0.35, 0.62, field.b);
    c *= mix(vec3f(1.04, 1.04, 1.09), mix(vec3f(0.38, 0.196, 0.096), vec3f(0.86, 0.69, 0.5), field.g), smoothstep(0.41, 0.73, nA.g + 0.3 * (nB.a - 0.5)) * 0.8); c = mix(c, c * vec3f(1.04, 1.14, 1.31), smoothstep(0.41, 0.66, nB.b + 0.31 * (field.g - 0.5)));
    c *= 0.97 + 0.47 * (cortex.r - 0.5) + 0.53 * (field.g - 0.5) - 0.45 * grit; c = mix(c, vec3f(0.052, 0.025, 0.018), fissure * 0.61 * smoothstep(0.29, 0.57, nA.a));
  }` },
  // $kin: 0 cloth, 1 cloth by the yard: a dyed stripe, a seam at every length and its stitches, 2 a leaf.
  cloth: { sway: true, kin: ['cloth', 'yardage', 'leaf'], code: /* wgsl */ `
  if ($kin > 1.5) { c *= 0.72 + 0.5 * nB.g; g += c * SUNC * max(dot(-wN, L), 0.0) * 0.4 * vec3f(1.0, 1.05, 0.6); dustK = 0.0; } else {
    let weave = ${N('')('uv * 5.5', '5.5')}.r * 0.6 + ${N('')('uv * vec2f(23.0, 2.0)', 'vec2f(23.0, 2.0)')}.g * 0.4; c *= (0.8 + 0.34 * weave) * (0.9 + 0.16 * nA.b); g += c * SUNC * max(dot(-wN, L), 0.0) * p.col.a * 0.34; dustK = 0.25;
    if ($kin > 0.5) {
      dustK = 0.1; let yard = vec2f(uv.x * 4.0, uv.y); let ys = vec2f(8.4, 9.7); let thread = ${N('')('uv * ys', 'ys')}; let rate = 1.0 - smoothstep(0.008, 0.047, max(abs(p.ddx_uv.y), abs(p.ddy_uv.y))); let stripe = abs(yard.y - 0.385 + 0.015 * (thread.a - 0.5)); let seam = abs(fract(yard.x + 0.5) - 0.5);
      c = mix(c, c * vec3f(0.12, 0.27, 0.43), 0.81 * (1.0 - smoothstep(0.009, 0.023, min(stripe, abs(stripe - 0.047))))); c *= (0.79 + 0.33 * thread.r + 0.38 * (thread.b - 0.52) * rate) * (0.76 + 0.24 * smoothstep(0.012, 0.055, seam)); c += vec3f(0.19, 0.123, 0.056) * smoothstep(0.41, 0.7, sin(yard.y * 198.0)) * (1.0 - smoothstep(0.016, 0.039, seam)) * rate;
    }
  }` },
  metal: { code: /* wgsl */ `
  c *= 0.7 + 0.4 * nB.r; g += (0.4 + c * 2.0) * SUNC * pow(max(dot(reflect(-V, wN), L), 0.0), 22.0) * 0.45; dustK = 0.5;` },
  copper: { code: /* wgsl */ `
  let cu = (wp.xz + wp.y * vec2f(0.38, 0.17)) * 6.7; let pit = ws_tex(m, $noise, cu + nB.rb * 0.143, p.ddx_pos.xz * 6.7, p.ddy_pos.xz * 6.7); c = mix(c, vec3f(0.018, 0.081, 0.069), smoothstep(0.53, 0.68, pit.r * 0.41 + nA.r * 0.28 + 0.31 * nB.g) * 0.94);
  c *= 0.37 + 0.58 * smoothstep(0.23, 0.73, 0.63 * pit.g + 0.37 * nB.b); c += smoothstep(0.67, 0.79, pit.b * 0.59 + nB.r * 0.41) * vec3f(0.072, 0.04, 0.023) * uv.y; c *= 0.7 + 0.4 * nB.r; g += (0.4 + c * 2.0) * SUNC * pow(max(dot(reflect(-V, wN), L), 0.0), 22.0) * 0.45; dustK = 0.5;` },
  // Water in a bowl: uv is the place on it, -1 to 1.
  bowl: { bare: true, stall: 'foot', code: /* wgsl */ `
  let r = length(uv); let wall = smoothstep(0.79, 1.0, r); let wave = 0.16 * sin(17.0 * wp.z + 36.0 * wp.x - 0.79 * p.time) * (1.0 - wall); let sl = normalize(uv + vec2f(0.0001, 0.0)) * (0.28 * wave - 0.37 * wall); let rd = reflect(-V, normalize(vec3f(sl.x, 1.0, sl.y)));
  let skyK = smoothstep(0.12, 0.61, rd.y + 0.113 * (nB.r - 0.56)); let fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0); let ring = 1.0 - smoothstep(0.013, 0.065, abs(r - 0.924)); c = mix(c * vec3f(0.76, 0.83, 0.74), vec3f(0.198, 0.074, 0.036), 1.0 - skyK) * (0.71 + 0.32 * wave - 0.51 * wall);
  g += mix(${SKYH}, ${SKYZ}, clamp(rd.y, 0.0, 1.0)) * (0.082 + 0.23 * fr + 0.19 * skyK + 0.113 * wave + 0.103 * ring) + SUNC * (pow(max(0.0, dot(rd, L)), 86.0) * p.sun * 0.71 + 0.033 * ring); dustK = 0.0;` },
  glass: { code: /* wgsl */ `
  let fr = pow(1.0 - abs(dot(wN, V)), 2.5); let rd = reflect(-V, wN); let sky = mix(${SKYH}, ${SKYZ}, clamp(rd.y * 1.3, 0.0, 1.0)); let base = c;
  g += sky * fr * 0.55 + SUNC * pow(max(dot(rd, L), 0.0), 48.0) * 1.4 + base * SUNC * pow(max(dot(-V, L), 0.0), 3.0) * 0.55; c = mix(base * (0.55 + 0.9 * nA.r * nB.g), sky * 0.6, fr * 0.5); dustK = 0.3;` },
  dark: { bare: true, code: 'c = vec3f(0.012, 0.01, 0.009); dustK = 0.0;' },
  // Glass trees that lightning drew in the salt.
  fulgurite: { code: /* wgsl */ `
  let facing = clamp(dot(wN, V), 0.0, 1.0); let edge = abs(uv.x * 2.0 - 1.0); let rim = smoothstep(0.81, 0.99, edge); let split = (1.0 - smoothstep(0.009, 0.041, abs(fract(wp.y * 0.76 + nB.b * 0.42 + nA.r * 0.62 + wp.z * 0.072 - wp.x * 0.18) - 0.5))) * smoothstep(0.38, 0.66, nB.g); let bubble = smoothstep(0.68, 0.775, nB.r * nA.g + 0.32 * nB.b);
  let rd = reflect(-V, wN); let env = mix($dust * (${AMBS} + 0.21 * SUNC), mix(${SKYH}, ${SKYZ}, smoothstep(0.06, 0.95, rd.y)), smoothstep(-0.16, 0.12, rd.y)); let path = mix(0.38, 1.0, smoothstep(0.22, 0.84, nA.b * 0.39 + nB.g * 0.61)); let clear = smoothstep(0.035, 0.32, c.g);
  let day = clamp(SUNC.g * 0.37 + 0.12, 0.0, 1.0); c *= 0.18 + path * (0.28 + 0.42 * edge); c = mix(c, vec3f(0.75, 0.91, 0.83), clamp(clear * (0.31 * split + 0.73 * bubble + 0.73 * rim), 0.0, 0.84));
  g += env * (0.035 + 0.81 * pow(1.0 - facing, 4.0) + clear * 0.06) + SUNC * pow(max(0.0, dot(rd, L)), 157.0) * 0.85 + vec3f(0.16, 0.8, 0.76) * clear * day * (0.04 + 0.13 * path + 0.36 * pow(max(0.0, dot(-V, L)), 4.0)) + vec3f(0.6, 0.95, 1.0) * clear * rim * (0.06 + 0.17 * day); dustK = 0.36;` },
  // Woven stuff from the room's atlas: red is the dyed yarn, green the pale, blue the dark, alpha the lie of the threads. The second dye rides in the extra numbers.
  yarn: { bare: true, stall: 'board', textures: ['weaving'], sway: true, code: /* wgsl */ `
  let half0 = vec2f(0.5, 1.0); let loom = ws_tex(m, $weaving, vec2f((clamp(uv.x, 0.002, 0.998) + $thin) * 0.5, uv.y), p.ddx_uv * half0, p.ddy_uv * half0); let dye = p.extra.xyz;
  c = c * max(0.0, 1.0 - dot(loom.rgb, vec3f(1.0))) + loom.r * dye + loom.g * vec3f(0.82, 0.622, 0.339) + loom.b * vec3f(0.03, 0.017, 0.027); c *= (0.34 + loom.a * 0.81) * (0.8 + 0.42 * nB.g); c = mix(c, vec3f(0.48, 0.344, 0.198), 0.102 * smoothstep(0.38, 0.78, nB.b * 0.61 + nA.g * 0.39));
  c += pow(1.0 - max(0.0, dot(wN, V)), 3.0) * vec3f(0.027, 0.021, 0.017); g += c * SUNC * max(dot(-wN, L), 0.0) * p.col.a * 0.22 * $thin; dustK = 0.0;` },
  flint: { code: /* wgsl */ `
  let F = mat3x2f(vec2f(1.0, 0.0), vec2f(0.0, 2.7), vec2f(1.0, 0.0)) * 2.65; let Q = mat3x2f(vec2f(1.0, 0.0), vec2f(0.0, 1.54), vec2f(0.63, -0.7)) * 17.0; let fl = ws_tex(m, $noise, F * wp + nB.rb * 0.21, F * p.ddx_pos, F * p.ddy_pos); let q = ws_tex(m, $noise, Q * wp, Q * p.ddx_pos, Q * p.ddy_pos).rgb;
  c *= (0.19 + 0.6 * q.b + 0.49 * nB.r + 0.59 * fl.g) * (1.0 - 0.37 * (1.0 - smoothstep(0.007, 0.062, abs(0.58 * fl.b + 0.42 * nB.r - 0.39)))) * (0.73 + smoothstep(0.56, 0.77, q.r) * 0.39); c += 0.116 * smoothstep(0.61, 0.75, fl.g * 0.65 + 0.35 * nB.b) * vec3f(0.81, 0.68, 0.52); c *= 1.0 - 0.48 * smoothstep(0.53, 0.75, nA.b); dustK = 0.08;` },
  ember: { bare: true, code: /* wgsl */ `
  let cell = ws_tex(m, $noise, uv * vec2f(0.67, 0.43) + wp.xz * 0.014, p.ddx_uv * 0.5, p.ddy_uv * 0.5); let bark = ws_tex(m, $noise, uv * vec2f(3.73, 1.53) + wp.xz * 0.27, p.ddx_uv * vec2f(3.73, 1.53), p.ddy_uv * vec2f(3.73, 1.53)); let split = abs(fract(14.0 * uv.x + cell.b * 2.4 + bark.r * 0.81) - 0.5);
  let burnt = 1.0 - smoothstep(0.23, 0.54, abs(uv.y - 0.5) + (cell.g - 0.5) * 0.48); let coals = smoothstep(0.56, 0.73, 0.62 * bark.r + 0.48 * cell.b) * 0.42 + 1.36 * (1.0 - smoothstep(0.028, 0.165, split)) * smoothstep(0.46, 0.71, bark.g);
  c *= (0.21 + 0.41 * cell.b + 0.96 * bark.g) * (1.0 - burnt * 0.81); c += vec3f(0.18, 0.168, 0.14) * smoothstep(0.53, 0.79, bark.a) * burnt; g += vec3f(2.72, 0.24, 0.013) * coals * burnt * (0.87 + 0.12 * sin(wp.z * 13.0 + p.time * 5.4 + 4.0 * cell.b)); dustK = 0.0;` },
  // Pots. $glaze: 0 plain, 1 painted diamonds, 2 dipped. uv.x goes round, uv.y up the outside to 1 and down the inside.
  pottery: { stall: 'pot', relief: /* wgsl */ `
fn @high(p: PixelIn, m: MaterialRow, uv: vec2f, slip: vec2f) -> f32 {
  let fire = ${N('')('uv * vec2f(5.0, 2.25) + 0.23 * slip', 'vec2f(5.0, 2.25)')}; let grit = ${N('')('uv * vec2f(29.0, 13.2) + 0.29 * fire.ba', 'vec2f(29.0, 13.2)')}; let grog = ${N('')('uv * vec2f(71.0, 39.8) + 0.27 * grit.gb', 'vec2f(71.0, 39.8)')};
  return 0.0015 * fire.r + 0.0024 * grit.g + 0.0014 * grog.b - 0.0016 * smoothstep(0.631, 0.809, grit.g * 0.53 + grog.b * 0.62);
}`, code: /* wgsl */ `
  let h = 1.0 - abs(1.0 - uv.y); let deep = max(0.0, uv.y - 1.0); let outside = 1.0 - smoothstep(1.0, 1.021, uv.y); let slip = ${N('')('uv * vec2f(2.0, 0.76) + vec2f(0.027, 0.382) * $glaze', 'vec2f(2.0, 0.76)')}; let fire = ${N('')('uv * vec2f(5.0, 2.25) + 0.23 * slip.rb', 'vec2f(5.0, 2.25)')};
  let grit = ${N('')('uv * vec2f(29.0, 13.2) + 0.29 * fire.ba', 'vec2f(29.0, 13.2)')}; let grog = ${N('')('uv * vec2f(71.0, 39.8) + 0.27 * grit.gb', 'vec2f(71.0, 39.8)')}; let fw = max(length(vec2f(p.ddx_uv.x, p.ddy_uv.x)), 0.51 * length(vec2f(p.ddx_uv.y, p.ddy_uv.y))); let close = 1.0 - smoothstep(0.012, 0.041, fw);
  let oxide = 0.57 * slip.r + 0.26 * fire.g + 0.17 * grit.a; c *= 0.713 + 0.69 * oxide + 0.51 * (grit.r - 0.51) + 0.49 * (grog.a - 0.52); c = mix(c, c * vec3f(0.69, 0.5, 0.48), 0.84 * smoothstep(0.44, 0.77, slip.b * 0.51 + fire.r * 0.54));
  c *= 1.0 + cos(6.2831853 * (h * 26.0 + (slip.r - 0.5) * 0.45 + 0.18 * (fire.b - 0.5))) * clamp(1.0 - 80.0 * fw, 0.0, 1.0) * (0.044 + 0.09 * (slip.a - 0.53)); let salt = smoothstep(0.631, 0.792, 0.48 * grit.b + 0.21 * fire.a + 0.38 * grog.r) * close; let rim = smoothstep(0.921, 0.976, h + 0.034 * (grit.g - 0.5));
  var wet = 0.08 + 0.21 * smoothstep(0.42, 0.69, slip.a);
  if ($glaze > 1.5) {
    let drip = pow(0.5 + 0.5 * cos(6.2831853 * (11.0 * uv.x + 0.39 * fire.a)), 2.2); let edge = 0.83 + 0.13 * (slip.g - 0.5) - drip * (0.028 + 0.16 * fire.g) + 0.036 * (grit.r - 0.5); let glazed = smoothstep(edge - 0.014, edge + 0.009, h) * (1.0 - 0.51 * salt);
    c = mix(c, mix(vec3f(0.014, 0.046, 0.047), vec3f(0.081, 0.244, 0.203), oxide * fire.g * 1.85), glazed * 0.91); c += rim * 0.037 * vec3f(0.97, 0.77, 0.54); wet += glazed * 0.59;
  } else if ($glaze > 0.5) {
    let band = abs(h + (slip.g - 0.5) * 0.016 - 0.722); let line = 1.0 - smoothstep(0.046, 0.125, abs(abs(fract(17.0 * uv.x + 0.5) - 0.5) * 1.69 + band * 10.4 - 0.68)); let rails = 1.0 - smoothstep(0.006, 0.018, abs(band - 0.068)); let pale = 1.0 - smoothstep(0.042, 0.079, band);
    let brush = outside * (1.0 - 0.67 * salt) * smoothstep(0.22, 0.51, 0.41 * fire.a + 0.72 * grit.r); c = mix(c, vec3f(0.485, 0.319, 0.169), pale * (0.53 + 0.31 * oxide) * brush); c = mix(c, vec3f(0.027, 0.062, 0.073), max(line, rails) * brush * 0.91); wet += (line * 0.17 + rails * 0.28 + pale * 0.08) * brush;
  }
  c *= 1.0 - 0.4 * smoothstep(0.631, 0.809, grit.g * 0.53 + grog.b * 0.62) * close - 0.14 * rim; c = mix(c, vec3f(0.569, 0.358, 0.19) * (0.65 + grit.r), min(0.76, smoothstep(0.515, 0.74, 0.73 * grog.g + 0.37 * fire.b) * rim * close * 0.77 + salt * 0.49));
  let h0 = @high(p, m, uv, slip.rb); n = @worn(n, p, (vec2f(@high(p, m, uv + p.ddx_uv, slip.rb), @high(p, m, uv + p.ddy_uv, slip.rb)) - h0) * close * (1.0 - 0.63 * wet), 0.32, 0.193);
  let hole = 0.317 + 0.683 * (1.0 - smoothstep(0.025, 0.446, deep)); c *= hole; g += ${AMBS} * vec3f(0.126, 0.049, 0.024) * smoothstep(0.017, 0.29, deep) + hole * (SUNC * pow(max(0.0, dot(n, normalize(V + L))), mix(19.0, 111.0, wet)) * (0.063 + 0.33 * wet) * (1.0 - 0.73 * salt) * p.sun + ${SKYH} * (0.024 + 0.082 * wet) * pow(1.0 - abs(dot(n, V)), 3.0)); dustK = 0.114 * outside;` },
  earth: { code: /* wgsl */ `
  let R = mat3x2f(vec2f(0.43, -0.19), vec2f(0.17, 1.29), vec2f(0.67, 0.31)) * 3.27; let grit = ws_tex(m, $noise, R * wp + nB.ba * 0.19, R * p.ddx_pos, R * p.ddy_pos).rgb;
  c *= 0.875 + 0.147 * smoothstep(0.36, 0.69, 0.68 * nA.r + 0.32 * nB.b) + 0.080 * (grit.r - 0.5) - 0.121 * smoothstep(0.72, 0.89, grit.g) * smoothstep(0.40, 0.65, nB.r); c = mix(c, c * vec3f(1.04, 1.025, 0.984) + vec3f(0.022, 0.014, 0.008), 0.37 * smoothstep(0.46, 0.78, 0.66 * nA.a + 0.34 * nB.g)); dustK = 0.87;` },
};

/** Small stuffs that need the same of a shader, in one: each pixel runs its own part alone. Apart, each would bring its own copy of what `build` puts round them,
 * and with the roads' three shaders the zone would need nine groups where eight are allowed. */
const together = (name: string, ...kin: string[]): void => {
  stuffs[name] = { kin, code: kin.map((k, i) => `${i ? ' else ' : '  '}${i < kin.length - 1 ? `if ($kin < ${f(i + 0.5)}) ` : ''}{${stuffs[k].code}\n  }`).join('') };
  for (const k of kin) if (k !== name) delete stuffs[k];
};
together('glass', 'glass', 'metal', 'fulgurite'); together('earth', 'earth', 'flint', 'chest');

const wind = `vec2f(${f(WIND.x)}, ${f(WIND.z)})`, amp = f(0.25 + WIND.gust * 0.9);
/** The room's world/dressing/marketShade.ts for what stands on the market's floor: under the boards of Fenn's counter it is dark round the foot, on them it is warm and wet. $bench is the floor's height. */
const STALL = (kind: 'board' | 'foot' | 'pot', wood: boolean): string => /* wgsl */ `
  if ($market_on > 0.5) {
    let bench = wp.y - $bench; let lift = p.ddx_pos.z; let drop = p.ddy_pos.z;${wood ? /* wgsl */ `
    if (bench > 0.846 && bench < 0.92 && wN.y > 0.65) {
      let plank = vec2f(wp.x - ${f(FENN_STALL.x)}, ${f(FENN_STALL.z)} - wp.z); let gx = vec2f(p.ddx_pos.x, -lift); let gy = vec2f(p.ddy_pos.x, -drop); let q = vec2f(plank.x, plank.y - 0.432); let board = floor(q.y / 0.208 + 0.5); let across = q.y - board * 0.208;
      let edge = select(smoothstep(0.068, 0.097, abs(across)), smoothstep(0.141, 0.166, abs(plank.y - 0.222)), plank.y < 0.342); let v = vec2f((q.x - 1.096 * sin(7.2 * board + 0.48)) * 0.41, across - 0.022 * sin(9.0 * board)); let radius = length(v);
      let k0 = vec2f(0.24, 2.1); let curl = ws_tex(m, $noise, plank * k0, gx * k0, gy * k0); let grain = q.y + 0.028 * curl.b + exp(-radius * 15.0) * v.y * 0.83 + 0.007 * sin(5.4 * q.x + 7.4 * board);
      let k1 = vec2f(0.53, 9.75); let fibre = ws_tex(m, $noise, vec2f(q.x, grain) * k1, gx * k1, gy * k1); let k2 = vec2f(1.63, 33.0); let cut = ws_tex(m, $noise, vec2f(q.x, grain) * k2 + 0.22 * fibre.gb, gx * k2, gy * k2);
      let knot = 1.0 - smoothstep(0.008, 0.059, radius + (cut.g - 0.44) * 0.019); let rate = 1.0 - smoothstep(0.004, 0.018, abs(lift) + abs(drop)); c *= vec3f(0.966, 0.686, 0.56) * (0.78 + 0.42 * curl.g);
      c *= 0.82 + rate * (0.42 * (fibre.r - 0.47) + 0.34 * (cut.b - 0.56) + 0.048 * sin(grain * 541.0 + fibre.a * 2.8) - 0.34 * smoothstep(0.53, 0.76, 0.6 * fibre.b + 0.43 * cut.b)); c *= 1.0 - 0.54 * knot - 0.31 * edge; c = mix(c, vec3f(0.51, 0.31, 0.152), 0.31 * smoothstep(0.5, 0.71, curl.r + 0.33 * (cut.g - 0.55)));
    }` : ''}
    if (bench < 1.32) {
      let table = ${kind === 'board' ? 'bench > 0.835' : kind === 'pot' ? 'p.extra.z > 3.97' : 'false'}; let k = select(${f(1 / 14)}, ${f(1 / 3.4)}, table); let at = (wp.xz - select(vec2f(-17.0, 26.0), vec2f(${f(FENN_STALL.x - 1.7)}, ${f(FENN_STALL.z - 1.9)}), table)) * k;
      let map = ws_tex(m, $market, at, p.ddx_pos.xz * k, p.ddy_pos.xz * k) * step(max(abs(at.x - 0.5), abs(at.y - 0.5)), 0.498); var contact = select(map.r, map.b, table);
      ${kind === 'board' ? /* wgsl */ `if (table) {
        let wet = smoothstep(0.14, 0.62, map.a + 0.17 * (nB.b - 0.48) + 0.17 * (nA.g - 0.53)) * (0.42 + 0.52 * nB.r); let shine = max(0.0, dot(n, normalize(V + L))); c *= mix(vec3f(1.0), vec3f(0.44, 0.53, 0.57), wet);
        g += SUNC * (((0.035 + 0.16 * wet) * pow(shine, 32.0) + 0.46 * wet * pow(shine, 92.0)) * p.sun + c * vec3f(0.106, 0.059, 0.027) * (1.0 - p.sun * max(0.0, dot(n, L))));
      } else { contact *= 1.0 - smoothstep(0.015, 0.36, bench); }` : kind === 'pot' ? 'contact *= 0.84 - 0.84 * smoothstep(0.015, 0.21, bench - select(0.0, 0.914, table));' : 'contact *= 1.0 - smoothstep(0.015, 0.36, bench);'}
      let cover = 1.0 - 0.934 * contact; c *= vec3f(cover, cover * (1.0 - contact * 0.14), cover * (1.0 - contact * 0.21)); g *= cover;
    }
  }`;
const WORN = /* wgsl */ `
// The room's wornNormal: \`step\` is how much higher the next pixel lies, to the side and down.
fn @worn(n: vec3f, p: PixelIn, step: vec2f, scale: f32, most: f32) -> vec3f {
  let s = cross(p.ddy_pos, n); let t = cross(n, p.ddx_pos); let j = dot(p.ddx_pos, s); let change = sign(j) * (step.x * s + step.y * t) / max(abs(j), 1e-9); return normalize(n - change * min(scale, most / max(0.0001, length(change))));
}`;
/** `aThing` is [glow, sway, height over the ground]; woven stuff has [its second dye, sway] instead. */
const build = (id: string, s: Stuff): Shader => {
  const name = `dunes_${id}`, yarn = id === 'yarn', loose = `v.extra.${yarn ? 'w' : 'y'}`;
  return wgsl({
    name, matt: true, params: { dust: '#cfa06a', mark: 0, glaze: 0, thin: 0, market_on: 0, bench: 0, ...(s.kin ? { kin: 0 } : {}) }, textures: ['noise', ...(s.textures ?? []), ...(s.stall ? ['market'] : [])], extra: [yarn ? 'aDye' : 'aThing'], ...(s.sway ? { maxOffset: 0.8 } : {}),
    code: /* wgsl */ `${id === 'dark' ? '' : TRI(name)}${s.relief ? (WORN + s.relief).replaceAll('@', `${name}_`) : ''}${s.sway ? `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let ph = v.time * 2.1 + v.pos.x * 0.83 + v.pos.z * 0.71 + v.pos.y * 0.9; let gs = sin(ph) * 0.6 + sin(ph * 2.7 + 1.3) * 0.4; let k = ${amp} * ${loose}; let w = ${wind} * (gs * 0.22 + 0.3) * k;
  return vec3f(w.x, sin(ph * 1.6 + 0.7) * 0.07 * k, w.y);
}` : ''}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wN = p.nrm; let wp = p.pos; let uv = p.uv; let V = p.view; let L = z.sun_dir.xyz; let SUNC = ${SUNC};${id === 'dark' ? '' : ` let t = ${name}_two(wN, 4.0);
  let nA = ${name}_tri(p, m, t, wp, 0.11); let nB = ${name}_tri(p, m, t, wp, 0.71);`} var c = p.col.rgb; var g = vec3f(0.0); var n = wN; var dustK = 1.0;
  ${s.code.replaceAll('@', `${name}_`)}
  ${s.bare ? '' : `// Sand gathers at the foot of everything and settles on ledges.
  let foot = (1.0 - smoothstep(0.0, 0.75, p.extra.z + (nA.b - 0.5) * 0.5)) * step(p.extra.z, 3.97); let ledge = smoothstep(0.75, 0.97, wN.y) * smoothstep(0.35, 0.7, nA.g + nB.r * 0.3) * 0.55; c = mix(c, $dust * (0.82 + 0.3 * nB.g), clamp(max(foot * 0.9, ledge) * dustK, 0.0, 0.92));`}${s.stall ? STALL(s.stall, id === 'wood') : ''}
  ${yarn || id === 'dark' ? '' : `let gl = p.extra.x; if (gl > 0.0) { g += p.col.rgb * gl * (0.86 + 0.14 * sin(p.time * 9.0 + wp.x * 3.1 + wp.z * 4.7) * sin(p.time * 5.3 + wp.y * 2.0)); c *= max(0.0, 1.0 - gl * 0.4); }`}
  let fres = pow(1.0 - max(dot(n, V), 0.0), 4.0); g += SUNC * mix(vec3f(0.35), c * 2.2, 0.75) * fres * max(dot(-V, L) * 0.5 + 0.5, 0.0) * 0.12 * (0.13 + 0.87 * p.sun);
  var s: Surface; s.color = c; s.alpha = 1.0; s.nrm = n; s.rough = 1.0; s.glow = g; s.metal = 0.0; s.lit = 0.0; return s;
}` });
};
/** Stuffs that the sun shines through: the alpha of their colour says how much of it the land lets by. */
export const through: ReadonlySet<string> = new Set(['cloth', 'yardage', 'yarn']);
/** Which shader draws a stuff, and as which of its kin. */
const drawn = (stuff: string): [string, number] => { for (const [id, s] of Object.entries(stuffs)) { const k = s.kin?.indexOf(stuff) ?? -1; if (k >= 0) return [id, k]; } return [stuff, 0]; };
export const onStall: ReadonlySet<string> = new Set(Object.keys(stuffs).filter((k) => stuffs[k].stall));
export const shaders: Record<string, Shader> = Object.fromEntries(Object.entries(stuffs).map(([id, s]) => [id, build(id, s)]));
export const propMaterial = (stuff: string, dust: Color, maps: { noise: Texture; weaving: Texture }, o: { mark?: number; glaze?: number; thin?: number; market?: Texture; bench?: number } = {}): SurfaceMaterial => {
  const [id, kin] = drawn(stuff), s = stuffs[id];
  return surface(shaders[id], { dust, mark: o.mark ?? 0, glaze: o.glaze ?? 0, thin: o.thin ?? 0, market_on: o.market ? 1 : 0, bench: o.bench ?? 0, ...(s.kin ? { kin } : {}), noise: maps.noise, ...(stuff === 'paving' || s.stall ? { market: o.market ?? maps.noise } : {}), ...(stuff === 'yarn' ? { weaving: maps.weaving } : {}) } as any, { name: `${stuff}${o.mark ?? ''}${o.glaze ?? ''}${o.thin ? ' thin' : ''}${o.market ? ' market' : ''} ${dust.getHexString()}`, ...(stuff === 'yarn' ? { painted: false } : {}) }); // (a rug has four corners: low graphics painted it as one smear)
};
