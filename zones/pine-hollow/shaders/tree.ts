// Trees: bark and boughs, from the room's src/world/forest.ts, and the wind both share.
import type { Texture } from 'three';
import { high, surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { DIM, LEAF_AIR, SKYLIGHT } from './light.ts';

/** One front of wind after another crosses the whole wood at 3 m/s, from the room's src/world/breeze.ts: how strong it is at a place. */
export const BREEZE = (name: string): string => /* wgsl */ `
fn ${name}_breeze(p: vec3f, time: f32) -> f32 {
  let s = time * 0.87 - p.x * 0.29; return 0.36 + 0.54 * sin(s + 0.43 * sin(p.z * 0.28)) + 0.24 * sin(s * 1.85 + p.z * 0.24);
}`;
/** Two numbers of its own for each tree, from where it stands. */
const HABIT = (name: string): string => /* wgsl */ `
fn ${name}_habit(o: vec3f) -> vec2f { return fract(o.xz * vec2f(0.18273, 0.16153) + (o.x * 0.13 + o.z * 0.17) * 2.1); }`;
/** The whole tree leans with the wind, the more the higher; twigs flutter on top. `extra.x` says how loose a point is. */
const sway = (name: string, leaf: boolean): string => /* wgsl */ `${BREEZE(name)}${HABIT(name)}
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let phase = v.origin.x * 0.13 + v.origin.z * 0.17; let up = v.pos.y - v.origin.y;
  let gust = ${name}_breeze(v.origin, v.time);
  let high = clamp(up / $tall, 0.0, 1.0); var lean = high * high * gust * 0.35 * $tall * 0.012 + gust * v.extra.x * ${leaf ? '0.042' : '0.035'};
  var lift = 0.0;
  ${leaf ? `let flutter = sin(v.time * 2.6 + up * 0.8 + v.pos.x * 1.1 + phase * 3.0) + 0.5 * sin(v.time * 4.3 + v.pos.z * 1.7 + phase);
  lift = flutter * v.extra.x * 0.0245; lean += flutter * v.extra.x * 0.0175;` : ''}
  ${leaf ? `// The renderer fades the whole move over the live-to-baked blend.
  let q = v.pos - v.origin;
  let open = q * v.extra.yzy + vec3f(-q.z, 0.0, q.x) * v.extra.w;
  return open + vec3f(lean, lift, 0.0);` : 'return vec3f(lean, lift, 0.0);'}
}`;

/** What a light from `l` leaves as gloss, by three.js's own formula. And the room's soft second light, from above and behind the sun: its even part is in the zone's ambient, this is its cool sheen on what it grazes. */
export const SHEEN = (name: string): string => /* wgsl */ `
fn ${name}_gloss(p: PixelIn, n: vec3f, rough: f32, l: vec3f) -> f32 {
  let h = normalize(l + p.view + vec3f(1e-5));
  let nl = clamp(dot(n, l), 0.0, 1.0); let nv = clamp(dot(n, p.view), 0.0, 1.0); let nh = clamp(dot(n, h), 0.0, 1.0); let vh = clamp(dot(p.view, h), 0.0, 1.0);
  let a2 = pow(rough, 4.0); let k = nh * nh * (a2 - 1.0) + 1.0;
  let v = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-4);
  let f = 0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh);
  return nl * f * v * a2 / (3.14159 * k * k);
}
fn ${name}_sheen(p: PixelIn, n: vec3f, rough: f32, z: ZoneRow) -> vec3f {
  return vec3f(0.62, 0.7, 0.84) * 0.975 * ${name}_gloss(p, n, rough, normalize(vec3f(-0.6 * z.sun_dir.x, 1.0, -0.6 * z.sun_dir.z)));
}`;

/** Both glosses of a needle on phones: their mean over all ways to look at it, as if it were matt. They are up to half of its light, so they can't just go. */
const GLOSS = ' + vec3f(0.0076, 0.0085, 0.0102) * n.y + sunny * (0.0115 * max(dot(n, sun), 0.0))';
const bough: Shader = wgsl({
  name: 'pine_bough', params: { tall: 30, size: 2048, through: 0.6, shown: 0, plain: 0, casts: 0 }, textures: ['map'], extra: ['aWind'], maxOffset: 2,
  code: /* wgsl */ `${sway('pine_bough', true)}${high(SHEEN('pine_bough'))}
fn surface_pine_bough(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // The distant forest (src/middle.ts) has no picture: its needles' mean colour is in its points.
  let t = mix(ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv), vec4f(1.0), $plain);
  // A thin spray is lit by the sky through it, and glows yellow-green when the sun stands behind it.
  var n = normalize(p.nrm + vec3f(0.0, max(0.5 - p.nrm.y, 0.0), 0.0)); let sun = z.sun_dir.xyz; let d = dot(n, sun);
  var col = t.rgb * p.col.rgb * min(0.62 + 11.0 * dot(t.rgb, vec3f(0.3, 0.59, 0.11)), 1.5);
  if (d < 0.0) { n = normalize(n - 2.0 * d * sun); col *= vec3f(0.78, 0.749, 0.328); }
  // Smaller copies of the picture blur needles into gaps: give the cover back, or far crowns go bald.
  let step = max(dot(p.ddx_uv, p.ddx_uv), dot(p.ddy_uv, p.ddy_uv)) * $size * $size;
  var s: Surface;
  // It lights itself: light coming through has no gloss, and on needles, dark as they are, the sun's gloss is half
  // of what one sees. It makes them pale olive in the sun, and with all of the sun they turn beige. The room keeps most boughs in each other's shade; the bake gives nearly all of them full sun.
  // Past 110 m the room casts no crown shadows, so its far crowns stay bright: here more light comes through them.
  let direct = p.sun * 0.45; let through = smoothstep(70.0, 170.0, p.dist) * $through;
  let sunny = z.sun_col.rgb * (direct + (1.0 - direct) * through);
  let light = mix(z.amb_down.rgb, z.amb_up.rgb, n.y * 0.5 + 0.5) * mix(1.0, p.sky, ${DIM}) + sunny * max(dot(n, sun), 0.0);
  s.color = vec3f(0.0); s.alpha = t.a * (1.0 + 0.16 * clamp(0.5 * log2(max(step, 1.0)), 0.0, 6.0)); s.nrm = n; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0;
  // New growth at the sunny ends, older inside; and no two trees are the same green.
  col *= mix(vec3f(0.9, 0.96, 1.05), vec3f(1.19, 1.08, 0.88), pine_bough_habit(p.origin).x) * mix(vec3f(0.85, 0.92, 0.88), vec3f(1.1, 1.07, 1.0), clamp((p.pos.y - p.origin.y) * 0.028, 0.0, 1.0));
  s.glow = col * light * 0.3183${high(' + pine_bough_sheen(p, n, 0.82, z) + sunny * pine_bough_gloss(p, n, 0.82, sun) * mix(0.12, 1.0, smoothstep(-0.9, 0.2, dot(p.view, sun)))', GLOSS)};   // who looks towards the sun sees a crown's shaded side
  ${LEAF_AIR}
  // A bough right before the eye thins out and is gone at an arm's length and a half, as in the room.
  if (p.dist < 3.0 && fract(52.9829189 * fract(dot(p.px, vec2f(0.06711056, 0.00583715)))) > smoothstep(1.35, 3.0, p.dist)) { s.alpha = 0.0; }
  // A middle crown stands inside the full one, unseen until that starts to leave (src/forest.ts).
  // One that throws the shadow mustn't be hidden here, or the sun's picture would lose it too: the renderer leaves it out for the eye alone, by the mark that the cook's 'shown' writes.
  if ($casts == 0.0 && p.dist < $shown * (1.0 + 0.1 * p.seed)) { s.alpha = 0.0; }
  return s;
}`,
});
export const boughMaterial = (map: Texture, tall: number, shown = 0, plain = 0, casts = 0): SurfaceMaterial => surface(bough, { map, tall, through: tall > 100 ? 1 : 0.35, size: (map.image as { width: number }).width, shown, plain, casts }, { name: `bough ${tall}${shown ? ` from ${shown} m` : ''}${casts ? ' with its shadow' : ''}`, alpha: 'mask', cutoff: 0.42, side: 'double' });

/** Tilts a normal by a picture's red and green, in the directions the picture lies on the surface. */
export const BUMP = (name: string): string => /* wgsl */ `
fn ${name}_bump(p: PixelIn, xy: vec2f) -> vec3f {
  let a = cross(p.ddy_pos, p.nrm); let b = cross(p.nrm, p.ddx_pos);
  let t = -(a * p.ddx_uv.x + b * p.ddy_uv.x); let u = -(a * p.ddx_uv.y + b * p.ddy_uv.y); let big = max(dot(t, t), dot(u, u));
  if (big < 1e-20) { return p.nrm; }
  return normalize((t * xy.x + u * xy.y) / sqrt(big) + p.nrm * sqrt(clamp(1.0 - dot(xy, xy), 0.05, 1.0)));
}`;

const bark: Shader = wgsl({
  name: 'pine_bark', params: { tall: 30, bump: 1.8 }, textures: ['map', 'nra', 'moss'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_bark', false)}${BUMP('pine_bark')}
fn surface_pine_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv);
  var s: Surface; let habit = pine_bark_habit(p.origin); let up = p.pos.y - p.origin.y; let cave = smoothstep(0.66, 0.93, k.a);
  // In shade bark is lit evenly, so its cracks have to be in its colour.
  var c = a * mix(0.49, 1.23, cave) * (0.78 + 2.2 * min(dot(a, vec3f(0.3, 0.59, 0.11)), 0.25)) * mix(vec3f(0.78, 0.9, 0.96), vec3f(1.16, 1.06, 0.92), habit.y);
  // Damp to an uneven height over its foot, and moss there, laid on from two sides so that it wraps the bole.
  let belt = 1.0 - smoothstep(1.7, 6.5, up); let shade = ws_noise2(p.pos.xz * 2.8 + p.pos.y * 0.41); let wet = belt * 0.3025; var rough = k.b * (1.0 - 0.34 * wet); c *= 1.0 - 0.3 * wet;
  if (up < 6.5) {
    let turn = smoothstep(-0.42, 0.42, abs(p.nrm.x) - abs(p.nrm.z)); var velvet = vec3f(0.0);
    if (turn < 1.0) { velvet += (1.0 - turn) * ws_tex(m, $moss, p.pos.xy * 0.61, p.ddx_pos.xy * 0.61, p.ddy_pos.xy * 0.61).rgb; }
    if (turn > 0.0) { velvet += turn * ws_tex(m, $moss, p.pos.zy * 0.61, p.ddx_pos.zy * 0.61, p.ddy_pos.zy * 0.61).rgb; }
    let moss = smoothstep(0.37, 0.63, 0.63 * shade + 0.34 * velvet.g + 0.18 * cave + 0.19 * habit.x - max(0.0, up - 0.28) * 0.36); let bloom = smoothstep(0.82, 1.08, velvet.g * 1.3 + shade * 0.53 + 0.28 * cave);
    c = mix(c, velvet * vec3f(0.31, 0.43, 0.21) * (0.32 + 0.53 * cave), 0.89 * moss) + vec3f(0.13, 0.15, 0.096) * bloom * belt * (1.0 - moss) * cave; rough = mix(rough, 0.85, moss);
  }
  s.color = c * mix(1.0, k.a, 0.5); s.nrm = pine_bark_bump(p, (k.xy * 2.0 - 1.0) * $bump); s.alpha = 1.0; s.rough = rough; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}
// A giant's furrows from far away, where a point has no place in the picture any more: laid on from two sides in zone
// metres, as big as they are on its trunk. The numbers are the pictures' means.
fn far_pine_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let on = vec2f(0.207, 0.192); let turn = smoothstep(-0.3, 0.3, abs(p.nrm.x) - abs(p.nrm.z)); var tone = vec3f(0.0); var bend = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let w = select(turn, 1.0 - turn, i == 0); if (w <= 0.0) { continue; }
    let q = select(p.pos.zy, p.pos.xy, i == 0) * on; let dx = select(p.ddx_pos.zy, p.ddx_pos.xy, i == 0) * on; let dy = select(p.ddy_pos.zy, p.ddy_pos.xy, i == 0) * on;
    let a = ws_tex(m, $map, q, dx, dy).rgb; let k = ws_tex(m, $nra, q, dx, dy); let xy = k.xy - vec2f(0.486, 0.49);
    tone += w * a * mix(0.49, 1.23, smoothstep(0.66, 0.93, k.a)) * (0.78 + 2.2 * min(dot(a, vec3f(0.3, 0.59, 0.11)), 0.25)) * mix(1.0, k.a, 0.5) / vec3f(0.1567, 0.1391, 0.0862);
    bend -= w * 2.0 * $bump * select(vec3f(0.0, xy.y, xy.x), vec3f(xy, 0.0), i == 0);
  }
  return Far(bend, tone, 0.5);
}`,
});
export const barkMaterial = (name: string, map: Texture, nra: Texture, moss: Texture, tall: number): SurfaceMaterial => surface(bark, { map, nra, moss, tall }, { name, ...(tall > 100 ? { far: { look: 'bark', turns: { map: 0.192, nra: 0.192 } } } : {}) });

const birch: Shader = wgsl({
  name: 'pine_birch', params: { tall: 15 }, textures: ['map'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_birch', false)}
fn surface_pine_birch(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface;
  s.color = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 0.75; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
export const birchMaterial = (map: Texture): SurfaceMaterial => surface(birch, { map }, { name: 'bark birch' });

/** The giant tree's bark: a big unwrap for the furrows, the same picture six times finer for the grain, moss at its foot, and amber light breathing in the deepest furrows. */
const heartBark: Shader = wgsl({
  name: 'pine_heartbark', params: { bump: 1.3 }, textures: ['map', 'nra'],
  code: /* wgsl */ `${BUMP('pine_heartbark')}
fn pine_heartbark_hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn pine_heartbark_noise(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pine_heartbark_hash(i), pine_heartbark_hash(i + vec2f(1.0, 0.0)), f.x), mix(pine_heartbark_hash(i + vec2f(0.0, 1.0)), pine_heartbark_hash(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn surface_pine_heartbark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let big = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb; let fine = ws_tex(m, $map, p.uv * 6.0, p.ddx_uv * 6.0, p.ddy_uv * 6.0).rgb;
  let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv); let up = p.pos.y - p.origin.y;
  // Its own shade: the roots are painted darker, or all of a root would glow.
  let shade = dot(big, vec3f(0.333)) / max(p.col.r, 0.3);
  var col = big * (0.5 + fine * 1.5) * vec3f(0.72, 0.53, 0.41);
  let moss = smoothstep(0.5, 0.85, pine_heartbark_noise(p.uv * vec2f(3.0, 1.2)) * 0.8 + pine_heartbark_noise(p.uv * vec2f(17.0, 6.0)) * 0.25 + (0.16 - shade) + clamp(p.nrm.y, 0.0, 1.0) * 0.45) * (1.0 - smoothstep(1.0, 22.0, up));
  col = mix(col, vec3f(0.12, 0.19, 0.055) * (0.6 + fine.g), moss * 0.7);
  let furrow = (1.0 - smoothstep(0.03, 0.09, shade)) * smoothstep(0.35, 0.7, pine_heartbark_noise(p.uv * vec2f(5.0, 0.9) + vec2f(0.0, -p.time * 0.012)));
  var s: Surface;
  s.color = col * p.col.rgb * mix(1.0, k.a, 0.5); s.nrm = pine_heartbark_bump(p, (k.xy * 2.0 - 1.0) * $bump); s.alpha = 1.0; s.rough = k.b; s.metal = 0.0; s.lit = 0.0;
  s.glow = vec3f(1.0, 0.5, 0.12) * furrow * (0.6 + 0.4 * sin(p.time * 0.5 + p.pos.y * 0.05)) * 1.1;
  ${SKYLIGHT}
  return s;
}`,
});
export const heartBarkMaterial = (map: Texture, nra: Texture): SurfaceMaterial => surface(heartBark, { map, nra }, { name: 'giant tree bark', painted: false });
