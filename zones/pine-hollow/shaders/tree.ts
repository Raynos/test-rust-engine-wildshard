// Trees: bark and boughs, from the room's src/world/forest.ts, and the wind both share.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { DIM, SKYLIGHT } from './light.ts';

/** The whole tree leans with slow gusts, the more the higher; twigs flutter on top. `extra.x` says how loose a point is. */
const sway = (name: string, leaf: boolean): string => /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let phase = v.origin.x * 0.13 + v.origin.z * 0.17; let up = v.pos.y - v.origin.y;
  let gust = sin(v.time * 0.55 + phase) * 0.6 + sin(v.time * 1.3 + phase * 2.3) * 0.3;
  let high = clamp(up / $tall, 0.0, 1.0); var lean = high * high * gust * 0.35 * $tall * 0.012 + gust * v.extra.x * ${leaf ? '0.042' : '0.035'};
  var lift = 0.0;
  ${leaf ? `let flutter = sin(v.time * 2.6 + up * 0.8 + v.pos.x * 1.1 + phase * 3.0) + 0.5 * sin(v.time * 4.3 + v.pos.z * 1.7 + phase);
  lift = flutter * v.extra.x * 0.0245; lean += flutter * v.extra.x * 0.0175;` : ''}
  ${leaf ? `// The renderer fades the whole move over the live-to-baked blend.
  let q = v.pos - v.origin;
  let open = q * v.extra.yzy + vec3f(-q.z, 0.0, q.x) * v.extra.w;
  return open + vec3f(lean, lift, 0.0);` : 'return vec3f(lean, lift, 0.0);'}
}`;

/** The room's soft second light, from above and behind the sun. Its even part is in the zone's ambient; this is its cool sheen on what it grazes, by three.js's own formula. */
export const SHEEN = (name: string): string => /* wgsl */ `
fn ${name}_sheen(p: PixelIn, n: vec3f, rough: f32, z: ZoneRow) -> vec3f {
  let l = normalize(vec3f(-0.6 * z.sun_dir.x, 1.0, -0.6 * z.sun_dir.z)); let h = normalize(l + p.view + vec3f(1e-5));
  let nl = clamp(dot(n, l), 0.0, 1.0); let nv = clamp(dot(n, p.view), 0.0, 1.0); let nh = clamp(dot(n, h), 0.0, 1.0); let vh = clamp(dot(p.view, h), 0.0, 1.0);
  let a2 = pow(rough, 4.0); let k = nh * nh * (a2 - 1.0) + 1.0;
  let v = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-4);
  let f = 0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh);
  return vec3f(0.62, 0.7, 0.84) * 0.975 * nl * f * v * a2 / (3.14159 * k * k);
}`;

const bough: Shader = wgsl({
  name: 'pine_bough', params: { tall: 30, size: 2048, through: 0.6, shown: 0, card: 0 }, textures: ['map'], extra: ['aWind'], maxOffset: 2,
  code: /* wgsl */ `${sway('pine_bough', true)}${SHEEN('pine_bough')}
fn surface_pine_bough(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv);
  // A thin spray is lit by the sky through it, and glows yellow-green when the sun stands behind it.
  var n = normalize(p.nrm + vec3f(0.0, max(0.5 - p.nrm.y, 0.0), 0.0)); let sun = z.sun_dir.xyz; let d = dot(n, sun);
  var col = t.rgb * p.col.rgb * min(0.62 + 11.0 * dot(t.rgb, vec3f(0.3, 0.59, 0.11)), 1.5);
  if (d < 0.0) { n = normalize(n - 2.0 * d * sun); col *= vec3f(0.78, 0.749, 0.328); }
  // Smaller copies of the picture blur needles into gaps: give the cover back, or far crowns go bald.
  let step = max(dot(p.ddx_uv, p.ddx_uv), dot(p.ddy_uv, p.ddy_uv)) * $size * $size;
  var s: Surface;
  // It lights itself: needles are so dark that the engine's gloss would turn sunlit boughs beige, and light coming
  // through has none. The room keeps most boughs in each other's shade; the bake gives nearly all of them full sun.
  // Past 110 m the room casts no crown shadows, so its far crowns stay bright: here more light comes through them.
  let direct = p.sun * 0.45; let through = smoothstep(70.0, 170.0, p.dist) * $through;
  let lit = mix(z.amb_down.rgb, z.amb_up.rgb, n.y * 0.5 + 0.5) * mix(1.0, p.sky, ${DIM}) + z.sun_col.rgb * max(dot(n, sun), 0.0) * (direct + (1.0 - direct) * through);
  // From 84 m on the room draws its trees as upright pictures: half the light of a surface that looks up, and less of it
  // the lower down, so a far tree is dark at its foot. Its trees are about three quarters as tall as their model.
  let up = clamp((p.pos.y - p.origin.y) / $tall, 0.0, 1.0); let card = 0.5 * (0.42 + 0.58 * smoothstep(0.08, 0.6, up)) * (z.amb_up.rgb + z.sun_col.rgb * sun.y);
  let light = mix(lit, card, $card * smoothstep(70.0, 98.0, p.dist));
  s.color = vec3f(0.0); s.alpha = t.a * (1.0 + 0.16 * clamp(0.5 * log2(max(step, 1.0)), 0.0, 6.0)); s.nrm = n; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0;
  s.glow = col * light * 0.3183 + pine_bough_sheen(p, n, 0.82, z) * (1.0 - $card * smoothstep(70.0, 98.0, p.dist));
  // A plainer crown stands inside the full one, unseen until shortly before that leaves (src/forest.ts). Its needles come out bit by bit.
  if ($shown > 0.0) { s.alpha *= smoothstep(0.0, 1.0, (p.dist / $shown - 1.0) * 4.0); }
  return s;
}`,
});
export const boughMaterial = (map: Texture, tall: number, shown = 0): SurfaceMaterial => surface(bough, { map, tall, through: tall > 100 ? 1 : 0.35, size: (map.image as { width: number }).width, shown, card: tall > 100 ? 0 : 1 }, { name: `bough ${tall}${shown ? ` from ${shown} m` : ''}`, alpha: 'mask', cutoff: 0.42, side: 'double' });

/** Tilts a normal by a picture's red and green, in the directions the picture lies on the surface. */
export const BUMP = (name: string): string => /* wgsl */ `
fn ${name}_bump(p: PixelIn, xy: vec2f) -> vec3f {
  let a = cross(p.ddy_pos, p.nrm); let b = cross(p.nrm, p.ddx_pos);
  let t = -(a * p.ddx_uv.x + b * p.ddy_uv.x); let u = -(a * p.ddx_uv.y + b * p.ddy_uv.y); let big = max(dot(t, t), dot(u, u));
  if (big < 1e-20) { return p.nrm; }
  return normalize((t * xy.x + u * xy.y) / sqrt(big) + p.nrm * sqrt(clamp(1.0 - dot(xy, xy), 0.05, 1.0)));
}`;

const bark: Shader = wgsl({
  name: 'pine_bark', params: { tall: 30, bump: 1.8 }, textures: ['map', 'nra'], extra: ['aWind'], maxOffset: 1.2,
  code: /* wgsl */ `${sway('pine_bark', false)}${BUMP('pine_bark')}
fn surface_pine_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv);
  var s: Surface;
  // In shade bark is lit evenly, so its cracks have to be in its colour.
  s.color = a * mix(0.42, 1.2, smoothstep(0.66, 0.93, k.a)) * (0.7 + 2.2 * min(dot(a, vec3f(0.3, 0.59, 0.11)), 0.25)) * mix(1.0, k.a, 0.5);
  s.nrm = pine_bark_bump(p, (k.xy * 2.0 - 1.0) * $bump); s.alpha = 1.0; s.rough = k.b; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
export const barkMaterial = (name: string, map: Texture, nra: Texture, tall: number): SurfaceMaterial => surface(bark, { map, nra, tall }, { name });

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
export const heartBarkMaterial = (map: Texture, nra: Texture): SurfaceMaterial => surface(heartBark, { map, nra }, { name: 'giant tree bark' });
