// The village's own shaders: WGSL for the engine, and a twin in JS for each so the SDK's preview picture looks alike.
import { Color, type Texture } from 'three';
import { clouds, surface, wgsl, type SurfaceMaterial, type Vec3 } from '@engine2/sdk';
import { CHANNEL } from '../parts/shade.ts';
import { ACROSS } from './sun.ts';
import { FIELDS } from '../trailer/ground.js';

/** From the air you look down on lit tips, not in among shaded stems. How much brighter that is, measured against the film's own frames, and between which distances it comes in. */
export const AIR = { grass: [1.7, 1.55, 0.9], corn: [1.8, 1.88, 1.6], from: 60, to: 190 } as const;
/** Under grass: `under` is how dark it is between blades close to, `tone` what blades look like that close over it, both times the ground's own colour, and `from` and `to` where the one turns into the other.
 * Measured in the preview against the blades themselves, so that nothing changes colour where they end.*/
/** Metres of grass at which the mask's red is full. */
export const TALLEST = 0.26;
/** The earth that a thin lawn leaves open, and the metres over which it closes. */
export const THIN = { from: 14, to: 45, earth: [0.1625, 0.1085, 0.0635] } as const;
/** Metres from the eye over which the dark between the blades goes. */
const DEEP_TO = [8, 34] as const;
export const LAWN = { under: [0.54, 0.6, 0.3], tone: [1.48, 1.14, 0.36], from: 9, to: 32, soil: [0.1175, 0.0725, 0.044], gravel: [0.2675, 0.195, 0.1175] } as const;
export const TALL = { under: [0.78, 0.75, 0.42], tone: [1.25, 1.15, 0.6], from: 14, to: 45 } as const;
const AIR_CODE = `smoothstep(${AIR.from.toFixed(1)}, ${AIR.to.toFixed(1)}, p.dist)`, vec = (c: readonly number[]): string => `vec3f(${c.join(', ')})`;

/** What a field's colour is multiplied by from 40 to 80 m on, measured against the trailer's own pictures in the light of the scene: `level` along the land, `down` from
 * above, where the trailer's blades show their dark feet. `stored` is for the picture that the cook takes from 400 m away. On Low that one is seen near by too, so it holds no haze and gets no darker. */
const GRASS = { level: [0.95, 0.91, 1.2], down: [0.7, 0.715, 1.2], stored: [1.02, 1.05, 1.5] }, CORN = { level: [1, 1, 1], down: [0.76, 0.76, 0.78], stored: [0.86, 0.88, 1.15] };
const FROM_ABOVE = 'smoothstep(0.08, 0.2, p.view.y)', by_view = (c: { level: readonly number[]; down: readonly number[]; stored: readonly number[] }): string => `mix(mix(${vec(c.level)}, ${vec(c.down)}, ${FROM_ABOVE}), ${vec(c.stored)}, step(300.0, p.dist))`;
const afar = (c: typeof GRASS): string => `mix(vec3f(1.0), ${by_view(c)}, smoothstep(40.0, 80.0, p.dist))`;

/** Where the vegetables and the corn have faded out, the land takes their colours: green rows with brown soil between them, as `gardens` in trailer/props.js plants them, and ears in the corn. What a pixel can't show goes over into its mean, and the cook paints the coarse land with that. Measured against the film's own pictures from 45 and 85 m up. */
const BEDS = (FIELDS as unknown as { kind: string; at: number[]; half: number[]; c: number; s: number }[]).filter((f) => f.kind === 'veg' || f.kind === 'green'), n1 = (v: number): string => v.toFixed(4);
const FLAX = (FIELDS as unknown as { kind: string; at: number[]; half: number[]; c: number; s: number }[]).filter((f) => f.kind === 'flax');
/** A field of flax from afar. The trailer thins its petals out to a seventh there, so it is hardly bluer than the meadow. */
const FLAX_AFAR = { level: [0.165, 0.195, 0.16], down: [0.11, 0.15, 0.08], stored: [0.15, 0.21, 0.15] };
const FIELDS_FROM_AFAR = `  if (k.a > 0.25 && p.dist > 30.0) {
    let corn = smoothstep(0.6, 0.9, k.a); let bed = smoothstep(0.3, 0.45, k.a) * (1.0 - corn) * (1.0 - smoothstep(0.2, 0.6, grown)) * smoothstep(95.0, 150.0, p.dist);
    let pixel = max(length(p.ddx_pos), length(p.ddy_pos));
    if (corn > 0.0) {
      let ears = mix(0.3, 1.99 * village_ground_ears(p.pos.xz, p.ddy_pos.xz, pixel) - 0.094, 1.0 - smoothstep(0.09, 0.25, pixel)); let tufts = mix(0.5, ws_noise2(p.pos.xz * vec2f(1.9, 1.5) + 7.0), 1.0 - smoothstep(0.3, 0.9, pixel));
      let tone = mix(vec3f(1.05, 1.11, 1.28), vec3f(0.84, 0.84, 0.98), smoothstep(110.0, 260.0, p.dist));
      col *= mix(vec3f(1.0), tone * (0.61 + 0.8 * ears + 0.3 * tufts), corn * smoothstep(30.0, 80.0, p.dist));
    }
    if (bed > 0.0) {
      let beds = array<vec4f, ${BEDS.length}>(${BEDS.map((f) => `vec4f(${[f.at[0], f.at[1], f.c, f.s].map(n1).join(', ')})`).join(', ')}); let halves = array<vec3f, ${BEDS.length}>(${BEDS.map((f) => `vec3f(${[f.half[0], f.half[1], f.kind === 'veg' ? 0.95 : 0.8].map(n1).join(', ')})`).join(', ')});
      for (var i = 0; i < ${BEDS.length}; i++) {
        let d = p.pos.xz - beds[i].xy; let u = dot(d, beds[i].zw); let v = dot(d, vec2f(-beds[i].w, beds[i].z)); let h = halves[i]; if (abs(u) > h.x + 1.0 || abs(v) > h.y + 1.0) { continue; }
        let at = (v + h.y - 0.8) / h.z + 0.5; let ragged = 0.3 * (ws_noise2(p.pos.xz * 2.3) - 0.5);
        let leaf = mix(0.58, 1.0 - smoothstep(0.42, 0.72, abs(fract(at) - 0.5) * 2.0 + ragged), 1.0 - smoothstep(0.35, 0.8, pixel / h.z));
        col *= mix(vec3f(1.0), mix(vec3f(0.89, 1.01, 1.58), vec3f(0.89, 2.78, 1.75), leaf), bed); break;
      }
    }
  }
  // The blue fields: their flowers go one by one from 21 m on, the land takes their colour over.
  if (p.dist > 25.0) {
    let flaxes = array<vec4f, ${FLAX.length}>(${FLAX.map((f) => `vec4f(${[f.at[0], f.at[1], f.c, f.s].map(n1).join(', ')})`).join(', ')}); let wide = array<vec2f, ${FLAX.length}>(${FLAX.map((f) => `vec2f(${f.half.map(n1).join(', ')})`).join(', ')});
    for (var i = 0; i < ${FLAX.length}; i++) {
      let d = p.pos.xz - flaxes[i].xy; let q = wide[i] - abs(vec2f(dot(d, flaxes[i].zw), dot(d, vec2f(-flaxes[i].w, flaxes[i].z)))); let into = min(q.x, q.y); if (into < 0.0) { continue; }
      let pixel = max(length(p.ddx_pos), length(p.ddy_pos)); let heads = mix(0.5, ws_noise2(p.pos.xz * 1.7), 1.0 - smoothstep(0.3, 0.6, pixel * 1.7));
      col = mix(col, ${by_view(FLAX_AFAR)} * (0.6 + 0.8 * heads), smoothstep(0.0, 1.5, into) * smoothstep(25.0, 70.0, p.dist) * 0.85); break;
    }
  }
  // From the air a path is less yellow than at your feet.
  col *= mix(vec3f(1.0), vec3f(1.03, 1.06, 1.35), k.b * smoothstep(90.0, 220.0, p.dist));
`;

/** The trailer's air is thicker than the zone's fog, which all neighbours share. This is the rest of it, for the Village alone, in the colour of the trailer's horizon. */
const HAZE = `  if (p.dist > 30.0 && p.dist < 300.0) { s.glow += vec3f(0.5, 0.7, 0.95) * (1.0 - exp(-0.00027 * (p.dist - 30.0))); }
`;
/** Nothing in the trailer mirrors the sun: its three.js sets the strength of a highlight only where the scene has a light of its own, and the trailer's sun is not one. So every shader here is `matt`.
 * But the share that would be mirrored is missing from the matt light there, little from above and more at a flat angle, and the engine doesn't know that. This takes it out. */
const MATT = `  let to_sun = dot(s.nrm, z.sun_dir.xyz); s.rough = 1.0;
  if (to_sun > 0.0) {
    let mirrored = 0.04 + 0.96 * pow(1.0 - max(dot(p.view, normalize(z.sun_dir.xyz + p.view)), 0.0), 5.0);
    s.glow -= z.sun_col.rgb * p.sun * (to_sun * mirrored * 0.3183) * s.color;
  }
${HAZE}`;
/** What the paint lacks against `by_view` near by. The cook paints the land once, as `stored`, for every direction and for Low. */
const lacks = (c: typeof GRASS): string => { const part = (now: readonly number[]): string => vec(now.map((v, i) => +(v / c.stored[i]!).toFixed(4))); return `mix(${part(c.level)}, ${part(c.down)}, ${FROM_ABOVE})`; };
const ground = wgsl({
  name: 'village_ground', matt: true, textures: ['colour', 'mask', 'grain'],
  code: /* wgsl */ `
// Past the end of all shaders, 110 to 240 m off by the screen, the land wears the cook's paint. This gives it what the shader has up to there: the dark feet of the
// blades seen from above, and the trailer's thicker air, HAZE. Without it the meadows turned lighter and yellower at that distance. Low graphics leave it out.
fn far_village_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let k = ws_tex(m, $mask, p.pos.xz / 500.0 + 0.5, p.ddx_pos.xz / 500.0, p.ddy_pos.xz / 500.0);
  var tone = mix(vec3f(1.0), ${lacks(GRASS)}, smoothstep(0.02, 0.11, k.r * ${n1(TALLEST)})) * mix(vec3f(1.0), ${lacks(CORN)}, smoothstep(0.6, 0.9, k.a));
  // The haze is light of its own and a tone only multiplies, so it is told as a part of the light that comes from here. Next door's air has none of it.
  let light = (mix(z.amb_down.rgb, z.amb_up.rgb, p.nrm.y * 0.5 + 0.5) * p.sky + z.sun_col.rgb * p.sun * max(dot(p.nrm, z.sun_dir.xyz), 0.0)) * 0.3183;
  let hazy = vec3f(0.5, 0.7, 0.95) * (1.0 - exp(-0.00027 * max(min(p.dist, p.air + 60.0) - 30.0, 0.0)));
  // How much light that is depends on the paint, which p.col is only while the finer page isn't there; else it's white, and a fifth of the haze came. So the paint is
  // worked out from the land's own picture, as the cook sees it from 400 m: grass, corn, vegetables.
  let corn = smoothstep(0.6, 0.9, k.a); let grown = smoothstep(0.02, 0.11, k.r * ${n1(TALLEST)}); let bed = smoothstep(0.3, 0.45, k.a) * (1.0 - corn) * (1.0 - smoothstep(0.2, 0.6, grown));
  let paint = ws_tex(m, $colour, p.pos.xz / 500.0 + 0.5, p.ddx_pos.xz / 500.0, p.ddy_pos.xz / 500.0).rgb
    * mix(vec3f(1.0), ${vec(AIR.grass.map((v, i) => +(v * GRASS.stored[i]!).toFixed(3)))}, grown) * mix(vec3f(1.0), vec3f(1.3, 1.39, 1.8), corn) * mix(vec3f(1.0), vec3f(0.89, 2.04, 1.68), bed);
  tone += min(hazy / max(paint * light, vec3f(0.015)), vec3f(3.0));
  return Far(vec3f(0.0), tone, 0.0);
}
// Ears of corn seen from the air: one in each cell of 36 cm. They stand, so each is long in the direction that runs up the screen.
fn village_ground_ears(at: vec2f, up: vec2f, pixel: f32) -> f32 {
  let d = up / max(length(up), 1e-6); let first = floor(at / 0.36 - 0.5); let soft = min(pixel * 5.5, 0.9); var most = 0.0;
  for (var i = 0; i < 4; i++) {
    let cell = first + vec2f(f32(i & 1), f32(i >> 1u)); let h = ws_pcg(bitcast<u32>(i32(cell.x)) + ws_pcg(bitcast<u32>(i32(cell.y))));
    let dice = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    let o = at - (cell + 0.5 + 0.7 * (dice.xy - 0.5)) * 0.36;
    let r = length(vec2f(dot(o, d) / 0.2, (o.x * d.y - o.y * d.x) / 0.045) / (0.8 + 0.35 * dice.z));
    most = max(most, (1.0 - smoothstep(1.0 - soft, 1.0 + soft, r)) * (0.6 + 0.6 * dice.z));
  }
  return most;
}
fn surface_village_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let seen = ws_tex(m, $colour, p.uv, p.ddx_uv, p.ddy_uv); var col = seen.rgb;
  let k = ws_tex(m, $mask, p.uv, p.ddx_uv, p.ddy_uv);
  let near = 1.0 - smoothstep(20.0, 90.0, p.dist);
  let high = k.r * ${n1(TALLEST)};     // metres of grass, less where a way, a bed, corn or rock begins
  var cover = smoothstep(0.02, 0.11, high); var short = cover * (1.0 - smoothstep(0.16, ${n1(TALLEST)}, high)); let grown = cover;
  if (near > 0.0) {
    let g = ws_tex(m, $grain, p.pos.xz * 0.2, p.ddx_pos.xz * 0.2, p.ddy_pos.xz * 0.2);
    // The trailer's rule for a thin lawn: earth and green in spots a hand wide, more green the higher it grows. The picture has a point every half metre
    // and shows both as one olive. Farther off our blades are too few to close over so much earth, and the picture's own colour stays.
    let thin = grown * (1.0 - smoothstep(${THIN.from.toFixed(1)}, ${THIN.to.toFixed(1)}, p.dist));
    if (thin > 0.0 && high < 0.28) {
      // Spots that get smaller than two pixels would shimmer as you walk: each size goes over into its mean before that.
      let pixel = max(length(p.ddx_pos), length(p.ddy_pos)); let small = (1.0 - smoothstep(0.25, 0.6, pixel * 7.3)) * 0.1; let large = (1.0 - smoothstep(0.25, 0.6, pixel * 1.9)) * 0.05;
      var spots = 0.0; if (small > 0.0) { spots = (ws_noise2(p.pos.xz * 7.3) - 0.5) * small; } if (large > 0.0) { spots += (ws_noise2(p.pos.xz * 1.9) - 0.5) * large; }
      let green = smoothstep(0.03, 0.2, high + spots);
      let open = max(1.0 - green / max(grown, 0.05), 0.0) * smoothstep(0.0, 0.2, thin);
      col = mix(col, ${vec(THIN.earth)}, open); cover *= 1.0 - open; short *= 1.0 - open;
    }
    col *= mix(1.0, 0.5 + g.r, near);
    // Where the way ends lies dark soil. Over 70 cm of the trailer's own measure the gravel thins out into it, grain by grain.
    let way = k.b + (g.r - 0.5) * 0.5;
    let on = smoothstep(0.05, 0.95, k.b + (g.r - 0.5) * 0.9);
    col = mix(col, ${vec(LAWN.soil)} * (0.5 + g.r), smoothstep(0.08, 0.3, way) * (1.0 - on) * near * 0.85);
    // The picture has a point every half metre, too few for grains, so they are drawn here.
    col = mix(col, ${vec(LAWN.gravel)} * (0.5 + g.r), on * (1.0 - smoothstep(0.7, 1.0, k.b)) * near * 0.9);
    col = mix(col, vec3f(0.36, 0.32, 0.265) * (0.6 + 0.7 * g.b), g.g * k.b * near * 0.85);
  }
  let air = ${AIR_CODE};     // under the grass it is dark; farther off you see its blades, and from the air its tips
  let lawn = mix(${vec(LAWN.under)}, ${vec(LAWN.tone)}, smoothstep(${LAWN.from.toFixed(1)}, ${LAWN.to.toFixed(1)}, p.dist));
  let tall = mix(${vec(TALL.under)}, ${vec(TALL.tone)}, smoothstep(${TALL.from.toFixed(1)}, ${TALL.to.toFixed(1)}, p.dist));
  col *= mix(vec3f(1.0), mix(mix(tall, lawn, short / max(cover, 0.001)), ${vec(AIR.grass)}, air), cover) * mix(vec3f(1.0), ${vec(AIR.corn)}, air * k.a);
  col *= mix(vec3f(1.0), ${afar(GRASS)}, cover) * mix(vec3f(1.0), ${afar(CORN)}, smoothstep(0.6, 0.9, k.a));
${FIELDS_FROM_AFAR}  // A cloud's shade takes some of the sun and leaves the sky: parts/shade.ts.
  let left = clamp(0.5 + 0.5 * (seen.a * 255.0 - ${CHANNEL.half.toFixed(1)}) / ${(CHANNEL.all - CHANNEL.half).toFixed(1)}, 0.5, 1.0);
  let sky = mix(z.amb_down.rgb, z.amb_up.rgb, p.nrm.y * 0.5 + 0.5) * p.sky; let sun = z.sun_col.rgb * p.sun * max(dot(p.nrm, z.sun_dir.xyz), 0.0);
  col *= (sky + sun * left) / max(sky + sun, vec3f(1e-4));
  var s: Surface;
  s.color = col; s.alpha = 1.0; s.nrm = p.nrm; s.metal = 0.0; s.lit = 0.0;
  s.glow = vec3f(0.0);
  // Small numbers here are the picture's own compression, where a way's edge changes the others: they gave each way a pale blue rim.
  if (k.g > 0.05) { s.glow = vec3f(0.75, 1.75, 1.6) * (k.g - 0.05) * 1.05 * (0.35 + 0.65 * ws_noise2(p.pos.xz * 0.22)); }
${MATT}  return s;
}`,
});
export const groundMaterial = (colour: Texture, mask: Texture, grain: Texture): SurfaceMaterial => surface(ground, { colour, mask, grain }, { far: { look: 'land', turns: { colour: 1 / 500, mask: 1 / 500 } } });

/** Takes from the sun all but `left`, and nothing from the sky. */
const SHADED = `  if (left < 1.0) {
    let sky = mix(z.amb_down.rgb, z.amb_up.rgb, p.nrm.y * 0.5 + 0.5) * p.sky; let sun = z.sun_col.rgb * p.sun * max(dot(p.nrm, z.sun_dir.xyz), 0.0);
    col *= (sky + sun * left) / max(sky + sun, vec3f(1e-4));
  }
`;

/** What a thing is made of: 0 plaster, 1 stone, 2 wood, 3 straw, 4 anything even. */
const matterCode = (name: string, last = ''): string => `
fn ${name}_fbm(q0: vec3f) -> f32 {
  var q = q0; var s = 0.0; var a = 0.5;
  for (var i = 0; i < 4; i++) { s += a * ws_noise3(q); q = q.yzx * 2.03 + vec3f(3.1, 7.7, 1.3); a *= 0.5; }
  return s;
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos; let kind = i32($kind);
  var col = p.col.rgb; var tone = 1.0;
  let fine = 1.0 - smoothstep(30.0, 90.0, p.dist);     // the smallest grain fades to its mean
  if (kind == 0) {
    let a = ${name}_fbm(q * 0.9);
    tone = 0.8 + 0.24 * a + 0.12 * ${name}_fbm(q * 5.0) + 0.05 * mix(0.5, ws_noise3(q * 41.0), fine);
  } else if (kind == 1) {
    let crack = smoothstep(0.06, 0.0, abs(ws_noise3(q * 1.7 + 9.0) - 0.5));
    tone = (0.62 + 0.5 * ${name}_fbm(q * 2.3) + 0.22 * ws_noise3(q * 11.0) + 0.16 * mix(0.5, ws_noise3(q * 37.0), fine)) * (1.0 - 0.35 * crack * fine);
  } else if (kind == 2) {
    tone = 0.62 + 0.3 * ws_noise3(q * 5.0) + 0.34 * mix(0.5, ws_noise3(q * vec3f(31.0, 7.0, 31.0)), fine) + 0.22 * mix(0.5, ws_noise3(q * vec3f(83.0, 9.0, 83.0)), fine);
  } else if (kind == 3) {
    tone = 0.68 + 0.4 * ${name}_fbm(q * 0.8) + 0.22 * mix(0.5, ws_noise3(q * vec3f(23.0, 3.0, 23.0)), fine);
  } else { tone = 0.86 + 0.28 * ${name}_fbm(q * 3.0); }
  col *= tone;
  if ($moss > 0.0) {
    let grown = smoothstep(0.35, 0.75, p.nrm.y * 0.75 + ${name}_fbm(q * 2.1) * 0.7 - 0.62 + $moss);
    col = mix(col, vec3f(0.085, 0.12, 0.03) * (0.6 + 0.9 * ws_noise3(q * 17.0)), grown * 0.85);
  }
  var left = p.col.a;     // of the sun: a cloud's shade, underClouds in parts/shade.ts
${last}${SHADED}  var s: Surface;
  s.color = col; s.alpha = 1.0; s.nrm = p.nrm; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
${MATT}  return s;
}`;
const matterParams = { kind: 0, moss: 0 };
const matter = wgsl({ name: 'village_matter', matt: true, params: matterParams, code: matterCode('village_matter') });
/** The same under an eave. The straws that hang from it are thinner than a pixel of the shadow picture, so their shade is drawn here: thin stripes from where the
 * shade of the solid straw ends, `eave` in parts/eaves.ts. Counted across the sun's rays, so that they go on over a shutter and a door as real ones do. Before a
 * stripe is less than two pixels wide it has gone over into the mean of all. */
const eaves = wgsl({
  name: 'village_eaves', matt: true, params: matterParams, extra: ['eave'],
  code: `// How much light the straws of one layer leave at r, v metres below the edge: each its own width, blur (1.5 to 3.5 cm), length and strength; a third fade out before their end, a quarter are broken in the middle.
fn village_eaves_straws(r: f32, v: f32, gap: f32, wide: f32, short: f32, long: f32, soft: f32, own: f32) -> f32 {
  let first = floor(r / gap - 0.5); var light = 1.0;
  for (var k = 0; k < 2; k++) {
    let cell = first + f32(k); let a = ws_hash2(vec2f(cell, own)); let b = ws_hash2(vec2f(cell, own + 1.0)); let c = ws_hash2(vec2f(cell, own + 2.0)); let e = fract(b * 17.0);
    let t = v / mix(short, long, b); let half = wide * (0.6 + 0.8 * c) * (1.0 - 0.4 * t); let blur = soft + 0.007 + 0.011 * fract(c * 13.0);
    let off = abs(r - (cell + 0.5 + 0.5 * (a - 0.5)) * gap - v * 1.8 * gap * (fract(c * 7.0) - 0.5));
    let end = select(1.0 - smoothstep(0.8, 1.0, t), 1.0 - smoothstep(0.2, 0.75, t), e < 0.34); let whole = select(1.0, 0.25 + 0.75 * smoothstep(0.0, 0.22, abs(t - 0.5)), e > 0.75);
    light *= 1.0 - (1.0 - smoothstep(half - blur, half + blur, off)) * end * whole * (0.62 + 0.38 * fract(c * 29.0));
  }
  return light;
}
${matterCode('village_eaves', `  let below = p.extra.x;
  if (below < 0.42 && p.sun > 0.0 && p.dist < 55.0) {
    let pixel = max(length(p.ddx_pos), length(p.ddy_pos)); let soft = 0.5 * pixel;
    let across = ${vec([ACROSS[0], ACROSS[1], ACROSS[2]])}; let r = dot(p.pos, across) - below * 0.8 * dot(p.nrm, across);
    let seen = 1.0 - smoothstep(0.008, 0.014, pixel); let v = max(below, 0.0);
    var shade = 0.7 * exp(-8.0 * v) * (1.0 - smoothstep(0.25, 0.4, v)); var edge = below;
    if (seen > 0.0) {
      let torn = ws_noise2(vec2f(r * 24.0, below * 9.0)); edge -= 0.045 * torn * seen;
      let light = village_eaves_straws(r, v, 0.05, 0.013, 0.06, 0.32, soft, 3.0) * village_eaves_straws(r, v, 0.085, 0.019, 0.1, 0.4, soft, 11.0);
      shade = mix(shade, (1.0 - light) * mix(0.55, 1.0, smoothstep(0.2, 0.6, torn)), seen);
    }
    shade = mix(shade, 1.0, 1.0 - smoothstep(-0.012, 0.02 + soft, edge)) * (1.0 - smoothstep(35.0, 55.0, p.dist));
    left *= 1.0 - shade;
  }
`)}`,
});
/** A roof's straw. The picture says how each straw differs from the roof's own colour, up to `STRAW_MOST` times as bright. */
export const STRAW_MOST = 4;
const thatch = wgsl({
  name: 'village_thatch', matt: true, textures: ['straw'],
  code: /* wgsl */ `
fn surface_village_thatch(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var col = p.col.rgb * ws_tex(m, $straw, p.uv, p.ddx_uv, p.ddy_uv).rgb * ${STRAW_MOST.toFixed(1)}; let left = p.col.a;
${SHADED}  var s: Surface;
  s.color = col;
  s.alpha = 1.0; s.nrm = p.nrm; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
${MATT}  return s;
}`,
});
export const thatchMaterial = (straw: Texture, name = 'thatch'): SurfaceMaterial => surface(thatch, { straw }, { name });
const KIND = { plaster: [0, 0], stone: [1, 0.22], wood: [2, 0], bark: [2, 0.3], straw: [3, 0], plain: [4, 0], glass: [4, 0] } as const;
export const matterMaterial = (is: keyof typeof KIND): SurfaceMaterial => surface(matter, { kind: KIND[is][0], moss: KIND[is][1] }, { name: is });
/** The same on a mesh that carries `eave`. */
export const eavesMaterial = (is: 'plaster' | 'wood' | 'glass'): SurfaceMaterial => surface(eaves, { kind: KIND[is][0], moss: KIND[is][1] }, { name: `${is} under eaves` });

/** A hen looks about and pecks, each in its own time, as the trailer turns its hens: the whole body tips forward over its feet. */
const hen = wgsl({
  name: 'village_hen', matt: true, params: matterParams, extra: ['body'], maxOffset: 0.6,
  code: `fn move_village_hen(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  // A point's place in the body and in the zone say together which way the hen looks and how large it is.
  let own = v.extra.xy; let to = v.pos - v.origin; let n = dot(own, own); if (n < 1e-6) { return vec3f(0.0); }
  let ahead = vec2f(dot(own, to.xz), own.y * to.x - own.x * to.z) / n; let size = max(length(ahead), 0.1); let up = to.y / size;
  let t = v.time + v.seed * 100.0; let turn = sin(t * 0.31) * 0.7; let tip = pow(max(sin(t * 1.1), 0.0), 8.0) * 0.75 * abs(sin(t * 7.0));
  let x = own.x * cos(tip) + up * sin(tip); let y = up * cos(tip) - own.x * sin(tip);
  let p = vec2f(x * cos(turn) + own.y * sin(turn), own.y * cos(turn) - x * sin(turn));
  return vec3f(p.x * ahead.x + p.y * ahead.y - to.x, y * size - to.y, p.y * ahead.x - p.x * ahead.y - to.z);
}
${matterCode('village_hen')}`,
});
export const henMaterial = (): SurfaceMaterial => surface(hen, { kind: KIND.plain[0], moss: KIND.plain[1] }, { name: 'hen' });

/** How the wind crosses the land, the same for all that bends. A shader's helpers must carry its own name. */
const gust = (name: string): string => `
fn ${name}_gust(xz: vec2f, t: f32) -> f32 {
  let w = vec2f(0.9, -0.42); let a = xz - w * t * 7.0;
  let q = vec2f(dot(a, w) * 0.055, dot(a, vec2f(0.42, 0.9)) * 0.021);
  let g = ws_noise2(q); return g * g * 1.3 + ws_noise2(q * vec2f(3.1, 4.7) + 9.0) * 0.35;
}`;
/** What grows near one spot belongs together, as in the trailer: it has one height, and falls outward from its middle. x, y: which way it falls. z: how tall it is. */
const tufts = (name: string): string => `
fn ${name}_tuft(xz: vec2f) -> vec3f {
  let q = xz * 1.55; let a = ws_noise2(q);
  return vec3f((a - ws_noise2(q + vec2f(0.35, 0.0))) * 2.6, (a - ws_noise2(q + vec2f(0.0, 0.35))) * 2.6, 0.72 + 0.56 * smoothstep(0.2, 0.8, a));
}`;
/** Nothing lies flatter than this, in its own heights. */
const FLAT = `let far_over = length(bend); bend *= min(1.0, 1.05 / max(far_over, 1e-3));`;
/** Deep between the blades at your feet it is darker than the blades' own colours say, as in the trailer: down there each stands in the others' shade. Further off the mean colour is right as it is. */
const deep = (tip: string): string => `  if (${tip} > 0.0) { col *= mix(mix(0.5, ${tip}, sqrt(clamp(p.extra.x, 0.0, 1.0))), 1.0, smoothstep(${DEEP_TO[0].toFixed(1)}, ${DEEP_TO[1].toFixed(1)}, p.dist)); }
`;
/** The trailer's wind is seen as long light and dark waves across the meadow: where it presses, a blade turns its side, and its tip is paler. */
const COMBED = `  let gust = village_blade_gust(p.pos.xz, p.time); let high = sqrt(clamp(p.extra.x, 0.0, 1.0));
  s.nrm = normalize(s.nrm + vec3f(0.9, 0.0, -0.42) * ((0.12 + gust) * high * 0.25));
`;
/** How little of the sky a blade's foot sees, deep in the others: the trailer's own numbers, a fifth at the ground and all of it from three quarters of the height on. The sun is not dimmed by it. `extra.x` is the height along the blade, squared. */
const FOOT_DARK = `  let open = 0.2 + 0.8 * smoothstep(0.0, 0.75, sqrt(clamp(p.extra.x, 0.0, 1.0)));
`;
/** The sky's light and the ground's as `ws_sky_light` in the engine's shade.wgsl gives it to this zone, with `open` of it left. */
const FOOT_LIGHT = `  { let up = s.nrm.y * 0.5 + 0.5; let seen = min(p.sky / max(up, 0.05), 1.0); let ground = z.amb_down.rgb * (0.55 - 0.45 * s.nrm.y); let sun = z.sun_col.rgb * p.sun * max(dot(s.nrm, z.sun_dir.xyz), 0.0);
    col *= (z.amb_up.rgb * up * seen * open + ground * (0.25 + 0.75 * seen * open) + sun) / max(z.amb_up.rgb * up * seen + ground * (0.25 + 0.75 * seen) + sun, vec3f(1e-4)); }
`;
/** The sun and the sky on a leaf and through it. */
const leafy = (name: string, turned = false, near = '', combed = '', foot = turned ? FOOT_DARK : ''): string => `
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  ${turned ? 'let own = p.nrm * select(-1.0, 1.0, dot(p.nrm, p.view) >= 0.0);     // a blade turns its flat side to the eye, as in the trailer: against the sun it shines through and has no white gloss'
    : 'let own = p.nrm * select(-1.0, 1.0, p.front);     // a leaf keeps its own normal, seen from either side'}
  var s: Surface;
  s.nrm = normalize(mix(own, vec3f(0.0, 1.0, 0.0), $lift));
${combed}  // The sun and the sky through a leaf: greener and warmer than off it.
  let through = 0.35 + 0.65 * pow(clamp(dot(-p.view, z.sun_dir.xyz) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  ${turned ? '' : 'let left = p.col.a; '}var col = p.col.rgb * mix(vec3f(1.0), $air, ${AIR_CODE});
${near}${combed ? '  col = mix(col, col * vec3f(1.35, 1.25, 1.05) + vec3f(0.012), smoothstep(0.45, 1.2, gust) * high * 0.7);\n' : ''}  let leaf = pow(max(col, vec3f(0.0)), vec3f(0.8)) * vec3f(1.3, 1.1, 0.5);
${foot}  s.glow = leaf * (z.sun_col.rgb * p.sun * ${turned ? '' : 'left * '}through + z.amb_up.rgb * p.sky * ${foot ? 'open * ' : ''}0.25) * $through * 0.3183${foot ? ' * open' : ''};
${turned ? '' : SHADED.replaceAll('p.nrm', 's.nrm')}${foot ? FOOT_LIGHT : ''}  s.color = col; s.alpha = 1.0; s.metal = 0.0; s.lit = 0.0;
${MATT}  return s;
}`;
/** The seeds on a stalk from afar: metres that they grow thicker, between which distances, and how much paler they are then. The trailer has one or two long heads there
 *  with a radius of 7 to 14 mm. Ours of 3 mm were less than a pixel from 10 m on, and its pale ears were missing in the whole meadow. */
export const EARS = { by: [0.005, 0.01], from: [6, 14, 40], paler: [1.3, 1.4, 2.1] } as const;
/** Everything thin that the wind bends and the sun shines through. `swing` says how freely a point moves. Over 1 it is a seed's of `EARS`, and 1 more than it moves. */
const plant = wgsl({
  name: 'village_plant', matt: true, params: { through: 0.5, lift: 0, sway: 1, grown: 0, tip: 0, ears: 0, corn: 0, air: '#ffffff' }, extra: ['swing'], maxOffset: 1.3,
  code: /* wgsl */ `${gust('village_plant')}${tufts('village_plant')}
fn move_village_plant(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  // A plant of a field bends by so many of its own heights. Counted in metres, short grass would lie flat.
  let own = $grown > 0.5; let tall = select(1.0, max(v.pos.y - v.origin.y, 0.0), own);
  let seed = $ears > 0.5 && v.extra.x > 1.05; let free = select(v.extra.x, v.extra.x - 1.0, seed); let away = distance(v.eye, v.pos);
  let thick = select(0.0, ${EARS.by[0]} * smoothstep(${EARS.from[0].toFixed(1)}, ${EARS.from[1].toFixed(1)}, away) + ${(EARS.by[1] - EARS.by[0]).toFixed(4)} * smoothstep(${EARS.from[1].toFixed(1)}, ${EARS.from[2].toFixed(1)}, away), seed);
  let much = select(free, sqrt(max(free, 0.0)), own) * $sway; let g = village_plant_gust(v.origin.xz + (v.pos.xz - v.origin.xz) * 0.5, v.time);
  let phase = v.seed * 6.28 + dot(v.pos, vec3f(0.9, 0.7, 1.1));
  let f = sin(v.time * 5.2 + phase) * 0.5 + sin(v.time * 8.7 + phase * 1.93) * 0.3;
  var bend = (vec2f(0.9, -0.42) * (0.12 + g + f * (0.05 + 0.14 * g)) + vec2f(0.42, 0.9) * f * (0.03 + 0.1 * g)) * much; var up = 0.0;
  if (own) { let tuft = village_plant_tuft(v.origin.xz); bend += tuft.xy * 0.3 * much; up = (tuft.z - 1.0) * tall; ${FLAT} }
  return clamp(vec3f(bend.x, -0.35 * dot(bend, bend), bend.y) * tall + vec3f(v.nrm.x * thick, up, v.nrm.z * thick), vec3f(-0.75), vec3f(0.75));
}
${leafy('village_plant', false, `  if ($ears > 0.5 && p.extra.x > 1.05) { col *= mix(vec3f(1.0), ${vec(EARS.paler)}, smoothstep(${EARS.from[0].toFixed(1)}, ${EARS.from[1].toFixed(1)}, p.dist)); }
  if ($corn > 0.5) { col *= ${afar(CORN)}; }
` + deep('$tip'), '', FOOT_DARK.replace('0.2 + 0.8 *', 'select(1.0, 0.2, $grown > 0.5) + select(0.0, 0.8, $grown > 0.5) *'))}`,
});
export const plantMaterial = (name: string, o: { through: number; lift?: number; sway?: number; grown?: boolean; /** How bright its tips are at your feet, where its foot is half as bright. Without it nothing changes there. */ tip?: number; /** It has seeds of `EARS`. */ ears?: boolean; /** It is the corn's. */ corn?: boolean; air?: readonly [number, number, number] }): SurfaceMaterial => surface(plant, { air: new Color(...(o.air ?? [1, 1, 1])), through: o.through, tip: o.tip ?? 0, ears: o.ears ? 1 : 0, corn: o.corn ? 1 : 0, lift: o.lift ?? 0, sway: o.sway ?? 1, grown: o.grown ? 1 : 0 }, { name, side: 'double' });

/** Metres that half a blade gains with distance, and between which distances. Close to you see how thin grass is. Farther off fewer blades stand, and thin ones would be less than a pixel. */
export const WIDEN = { by: 0.0042, from: 4, to: 20 } as const;
/** A blade of grass: `blade` is how freely a point moves, and which side of the blade it is on, times how wide the blade is there. */
const blade = wgsl({
  name: 'village_blade', matt: true, params: { through: 0.8, lift: 0.62, sway: 1, air: '#ffffff' }, extra: ['blade'], maxOffset: 1.3,
  code: /* wgsl */ `${gust('village_blade')}${tufts('village_blade')}
fn move_village_blade(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  // It bends by so many of its own heights. Counted in metres, short grass would lie flat. A steady wind leans all blades one way.
  let tall = max(v.pos.y - v.origin.y, 0.0); let g = village_blade_gust(v.origin.xz + (v.pos.xz - v.origin.xz) * 0.5, v.time);
  let phase = v.seed * 6.28 + dot(v.pos, vec3f(0.9, 0.7, 1.1));
  let f = sin(v.time * 5.2 + phase) * 0.5 + sin(v.time * 8.7 + phase * 1.93) * 0.3;
  let tuft = village_blade_tuft(v.origin.xz);
  var bend = ((vec2f(0.9, -0.42) * (0.12 + g + f * (0.05 + 0.14 * g)) + vec2f(0.42, 0.9) * f * (0.03 + 0.1 * g)) * $sway + tuft.xy * 0.6) * sqrt(max(v.extra.x, 0.0)); ${FLAT}
  // The normals of a blade's two edges are turned 29 degrees from the way it falls, so they tell where its sides are.
  let h = normalize(v.nrm.xz + vec2f(1e-5, 0.0)); let s = sign(v.extra.y);
  let side = h * (s * 0.4856) + vec2f(-h.y, h.x) * 0.8742;
  let wide = side * (v.extra.y * ${WIDEN.by} * smoothstep(${WIDEN.from.toFixed(1)}, ${WIDEN.to.toFixed(1)}, distance(v.eye, v.pos)));
  return clamp(vec3f(bend.x, -0.35 * dot(bend, bend), bend.y) * tall + vec3f(wide.x, (tuft.z - 1.0) * tall, wide.y), vec3f(-0.75), vec3f(0.75));
}${leafy('village_blade', true, `  col *= ${afar(GRASS)};\n` + deep('1.0'), COMBED)}`,
});
export const bladeMaterial = (name: string, air: readonly [number, number, number]): SurfaceMaterial => surface(blade, { air: new Color(...air) }, { name, side: 'double' });

/** The far meadow's blades: how many plants of four on a square metre, how far they go, and half a blade's width in its own heights. `full`: the metres from the eye at which it has that width.
 * Nearer it is narrower by as much as it is nearer, so on the screen it stays as wide. That is the trailer's own rule, `fat` in hub/modules/grass, at two and a half times its least width. */
export const SWELL = { perM2: 8, reach: 400, half: 0.18, full: 140, least: 0.05 } as const;
const swell = wgsl({
  name: 'village_swell', matt: true, params: { through: 0.8, lift: 0.62, sway: 1, corn: 0, air: '#ffffff' }, extra: ['broad'], maxOffset: 1.3,
  code: /* wgsl */ `${gust('village_swell')}${tufts('village_swell')}
fn move_village_swell(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let tall = max(v.pos.y - v.origin.y, 0.0); let g = village_swell_gust(v.origin.xz + (v.pos.xz - v.origin.xz) * 0.5, v.time);
  let tuft = village_swell_tuft(v.origin.xz);
  var bend = (vec2f(0.9, -0.42) * (0.12 + g) * $sway + tuft.xy * 0.6) * sqrt(max(v.extra.x, 0.0)); ${FLAT}
  // How large this plant stands, from a point's place in it. Then the two corners at the root go towards each other.
  let large = distance(v.pos.xz, v.origin.xz) / max(v.extra.z, 0.02);
  let h = normalize(v.nrm.xz + vec2f(1e-5, 0.0)); let side = h * (sign(v.extra.y) * 0.4856) + vec2f(-h.y, h.x) * 0.8742;
  let less = clamp(distance(v.eye, v.pos) / ${SWELL.full.toFixed(1)}, ${SWELL.least}, 1.0) - 1.0; let wide = side * (v.extra.y * large * less);
  return clamp(vec3f(bend.x, -0.35 * dot(bend, bend), bend.y) * tall + vec3f(wide.x, (tuft.z - 1.0) * tall, wide.y), vec3f(-0.75), vec3f(0.75));
}${leafy('village_swell', true, `  if ($corn > 0.5) { col *= ${afar(CORN)}; } else { col *= ${afar(GRASS)}; }\n` + deep('1.0'), COMBED.replaceAll('village_blade', 'village_swell'))}`,
});
export const swellMaterial = (air: readonly [number, number, number], name = 'swell', own: { through?: number; lift?: number; corn?: number } = {}): SurfaceMaterial => surface(swell, { ...own, air: new Color(...air) }, { name, side: 'double' });

/** Smoke: a tube along the way that the film's puffs take, laid flat and turned to face you. Its normal points away from the middle, uv.y is 0 at the mouth to 1 after 13 seconds. `puff`: half the width here in
 * metres, a number of its own, and how thick the tube is at rest. Painted, past the end of all shaders, it stands at rest: parts/smoke.ts. */
const smoke = wgsl({
  name: 'village_smoke', params: { thick: 0.85 }, extra: ['puff'], maxOffset: 2,
  code: /* wgsl */ `
// Which way it goes there, and what lies across that for an eye in this direction.
fn village_smoke_side(age: f32, to_eye: vec3f) -> vec3f {
  let q = min(age * 0.1, 1.0); let blown = 0.1 + 0.62 * q * q * (3.0 - 2.0 * q) + 0.372 * q * (1.0 - q) * age * 0.1;
  let side = cross(normalize(vec3f(0.9 * blown, 0.95 - 0.04 * age, -0.42 * blown)), to_eye); return side / max(length(side), 0.01);
}
fn move_village_smoke(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let age = v.uv.y * 13.0; let middle = v.pos - v.nrm * v.extra.z; let side = village_smoke_side(age, v.eye - middle);
  let swing = vec2f(sin(age * 0.55 + v.extra.y * 6.3 + v.time * 0.12), cos(age * 0.45 + v.extra.y * 9.1 + v.time * 0.1)) * 0.25 * smoothstep(0.0, 9.0, age);
  return side * (dot(v.nrm, side) * v.extra.x) - v.nrm * v.extra.z + vec3f(swing.x, 0.0, swing.y);
}
fn surface_village_smoke(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // Lumps as large as the puffs, going up as fast as they do.
  let u = dot(p.nrm, village_smoke_side(p.uv.y * 13.0, p.view)); let q = vec2f(u * p.extra.x * 0.8 + p.extra.y * 37.0, p.uv.y * 9.0 - p.time * 0.4);
  let puff = ws_noise2(q) * 0.6 + ws_noise2(q * 2.3 + 4.0) * 0.4;
  let edge = 1.0 - smoothstep(0.1, 1.0, abs(u) + (puff - 0.5) * 1.1);
  let fade = smoothstep(0.0, 0.04, p.uv.y) * pow(max(1.0 - p.uv.y, 0.0), 1.15);
  var s: Surface;
  s.color = z.sun_col.rgb * 0.16 * (0.75 + 0.5 * puff) + z.amb_up.rgb * 0.3183;
  s.alpha = edge * fade * (0.45 + 0.8 * puff) * $thick * p.col.r; s.nrm = vec3f(0.0, 1.0, 0.0); s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const smokeMaterial = (): SurfaceMaterial => surface(smoke, {}, { name: 'smoke', alpha: 'blend' });

/** Birds beat their wings now and then, each at its own pace, and rise and fall a little. */
const bird = wgsl({
  name: 'village_bird', params: { colour: '#000000' }, maxOffset: 2,
  code: /* wgsl */ `
fn move_village_bird(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let a = v.seed; let b = fract(v.seed * 61.7); let c = fract(v.seed * 317.3); let own = v.pos - v.origin;
  // How far out on a wing a point is: the body is no wider than 4 cm on each side.
  let out = max(length(own.xz) - 0.2, 0.0); let beat = sin(v.time * (13.0 + a * 4.0) + b * 40.0) * smoothstep(-0.4, 0.3, sin(v.time * 0.9 + c * 20.0));
  return vec3f(0.0, out * 1.5 * (beat * 0.75 + 0.37) + sin(v.time * 0.42 + a * 6.0) * 1.2, 0.0);
}
fn surface_village_bird(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface; s.color = $colour; s.alpha = 1.0; s.nrm = vec3f(0.0, 1.0, 0.0); s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0); return s;
}`,
});
export const birdMaterial = (): SurfaceMaterial => surface(bird, { colour: new Color(0.06, 0.055, 0.06) }, { name: 'bird', side: 'double' });
/** Butterflies flutter about one spot each, in the film's three colours. */
const fly = wgsl({
  name: 'village_fly', maxOffset: 2,
  code: /* wgsl */ `
fn move_village_fly(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let t = v.time * 0.5 + v.seed * 50.0; let b = fract(v.seed * 61.7); let own = v.pos - v.origin;
  let way = vec3f(sin(t * 1.3) + 0.5 * sin(t * 3.1), 0.35 * sin(t * 2.7) + 0.12 * sin(t * 9.0), cos(t * 1.1) + 0.5 * cos(t * 2.6)) * 0.8;
  return way + vec3f(0.0, length(own.xz) * sin(v.time * (38.0 + b * 10.0) + v.seed * 9.0) * 1.3, 0.0);
}
fn surface_village_fly(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let kind = fract(p.seed * 61.7); var s: Surface;
  s.color = select(select(vec3f(0.25, 0.4, 0.95), vec3f(0.95, 0.55, 0.1), kind < 0.7), vec3f(0.95, 0.9, 0.8), kind < 0.4) * (z.sun_col.rgb * 0.22 + 0.25);
  s.alpha = 1.0; s.nrm = vec3f(0.0, 1.0, 0.0); s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0); return s;
}`,
});
export const flyMaterial = (): SurfaceMaterial => surface(fly, {}, { name: 'butterfly', side: 'double' });

export const SKY = { zenith: [0.075, 0.205, 0.56], horizon: [0.5, 0.7, 0.95], warm: [1.28, 1.14, 0.9], glow: [1.5, 1.2, 0.76], below: [0.6, 0.72, 0.88] };
const v = (c: readonly number[]): string => `vec3f(${c.map((x) => x.toFixed(4)).join(', ')})`;
/** The film's own sky by day (hub/core/sky.js): its air in a direction, the light on its clouds, and the same heaps at the same moment. They are turned to the right and seen from 400 m further down, which raises them, so that from the footpath the big one stands free between Pine Hollow's trees and Cratefall's butte, and the next one over the islands. */
const FILM = { zenith: [0.075, 0.205, 0.56], horizon: [0.5, 0.7, 0.95], warm: [1.28, 1.14, 0.9], glow: [1.5, 1.2, 0.76] } as const, TO_SUN = [0.5856, 0.6691, 0.4575] as const;
const air = ([x, y, z]: Vec3): Vec3 => {
  y = Math.max(y, 0) * 0.6 + 0.035; const l = Math.hypot(x, y, z), flat = Math.hypot(x, z) * Math.hypot(TO_SUN[0], TO_SUN[2]) + 1e-6, warm = (((x * TO_SUN[0] + z * TO_SUN[2]) / flat) * 0.5 + 0.5) ** 6, up = 1 - (1 - y / l) ** 2.6, near = Math.max(0, (x * TO_SUN[0] + y * TO_SUN[1] + z * TO_SUN[2]) / l), g = near ** 9 * 0.22 + near ** 90 * 0.5 + near ** 1400 * 2.2;
  return [0, 1, 2].map((k) => { const low = FILM.horizon[k]! + (FILM.warm[k]! - FILM.horizon[k]!) * warm; return low + (FILM.zenith[k]! - low) * up + FILM.glow[k]! * g; }) as unknown as Vec3;
};
export const heaped = clouds({ sun: { azimuth: 128, elevation: 42 }, lit: [1.75, 1.62, 1.42], shade: [0.4, 0.5, 0.68], air, eye: [-74, -400, 88], shift: [-277.2, -97], turn: 17 });
/** Pale and warm low towards the sun, deep overhead, with the film's heaped clouds standing over the horizon. */
export const sky = wgsl({
  name: 'village_sky', textures: ['clouds'],
  code: /* wgsl */ `${heaped.code('village_sky')}
fn surface_village_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm); let sun = z.sun_dir.xyz; let sd = max(dot(d, sun), 0.0);
  let az = dot(normalize(d.xz + 1e-5), normalize(sun.xz)) * 0.5 + 0.5;
  var c = mix(mix(${v(SKY.horizon)}, ${v(SKY.warm)}, pow(az, 6.0)), ${v(SKY.zenith)}, 1.0 - pow(1.0 - clamp(d.y, 0.0, 1.0), 2.6));
  c = mix(c, ${v(SKY.below)}, smoothstep(0.0, -0.35, d.y));
  c += ${v(SKY.glow)} * (pow(sd, 9.0) * 0.22 + pow(sd, 90.0) * 0.5 + pow(sd, 1400.0) * 2.2);
  c = village_sky_clouds(p, m, c);
  var s: Surface;
  s.color = c; s.alpha = 1.0; s.nrm = p.nrm; s.rough = 1.0; s.glow = vec3f(0.0); s.metal = 0.0; s.lit = 1.0;
  return s;
}`,
});
