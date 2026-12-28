// What lies and grows on the forest floor, from the room's src/world/scatter.ts: ferns, grass, scanned rocks and dead wood, and granite cliffs.
import type { Texture } from 'three';
import { high, surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { BREEZE, BUMP } from './tree.ts';
import { LEAF_LIGHT, SKYLIGHT } from './light.ts';

/** Small plants nod, the more the taller. A field's copies carry their scale, so this works in metres where the room used the plant's own size. */
const nod = (name: string): string => /* wgsl */ `${BREEZE(name)}
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let phase = v.origin.x * 0.7 + v.origin.z * 0.9; let up = max(v.pos.y - v.origin.y, 0.0);
  let gust = ${name}_breeze(v.origin, v.time) + 0.19 * sin(v.time * 3.6 + phase * 2.2);
  return vec3f(gust * up * up * 0.1085, 0.0, 0.0);
}`;

const fern: Shader = wgsl({
  name: 'pine_fern', textures: ['map'], maxOffset: 0.3,
  code: /* wgsl */ `${nod('pine_fern')}
fn surface_pine_fern(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv); var col = t.rgb * p.col.rgb * vec3f(0.56, 0.62, 0.42);
  col = mix(vec3f(dot(col, vec3f(0.3, 0.59, 0.11))) * vec3f(0.98, 1.0, 0.8), col, 0.62);
  // Lit as the ground under it is, or the underside of a frond would be black, but each leaflet a little its own way. The normal leans towards the eye, or plants
  // at eye level, seen edge-on, would shine cream in the sun; so does the grass's.
  let leaf = select(-p.nrm, p.nrm, p.front);
  var s: Surface;
  s.color = col; s.nrm = normalize(vec3f(0.0, 1.0, 0.0) + leaf * 0.62 + p.view * 0.5); s.alpha = t.a; s.rough = 0.7; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${LEAF_LIGHT}
  return s;
}`,
});
export const fernMaterial = (map: Texture): SurfaceMaterial => surface(fern, { map }, { name: 'fern', alpha: 'mask', cutoff: 0.4, side: 'double' });

const grass: Shader = wgsl({
  name: 'pine_grass', textures: ['map'], maxOffset: 0.3,
  code: /* wgsl */ `${nod('pine_grass')}
fn surface_pine_grass(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // Which of the picture's four tufts it is, and how golden, goes by where it grows: gold comes in patches.
  let o = p.origin.xz; let at = fract(p.uv + 0.5 * step(vec2f(0.5), fract(o * 2.23))); let t = ws_tex(m, $map, at, p.ddx_uv, p.ddy_uv); let up = fract(at.y * 2.0);
  let gold = ${high('clamp(0.34 + 0.63 * sin(o.x * 0.94 + sin(o.y * 1.4)) * sin(o.y * 0.61) + 0.44 * fract(dot(o, vec2f(11.31, 24.15))), 0.0, 1.0)', '0.34 + 0.44 * fract(dot(o, vec2f(11.31, 24.15)))')};
  // Dark where the blades crowd at the root, pale at the tips.
  var col = t.rgb * p.col.rgb * vec3f(0.42, 0.455, 0.31) * mix(vec3f(0.61, 0.65, 0.51), mix(vec3f(1.04, 1.14, 0.88), vec3f(1.86, 1.29, 0.72), gold * gold), smoothstep(0.04, 0.8, up));
  col = mix(vec3f(dot(col, vec3f(0.3, 0.59, 0.11))) * vec3f(0.98, 1.0, 0.8), col, 0.6) * 0.96;
  var s: Surface;
  s.color = col; s.nrm = normalize(vec3f(0.0, 1.0, 0.0) + p.view * 0.5); s.alpha = t.a; s.rough = 0.8; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${LEAF_LIGHT}
  return s;
}`,
});
export const grassMaterial = (map: Texture): SurfaceMaterial => surface(grass, { map }, { name: 'grass tuft', alpha: 'mask', cutoff: 0.35, side: 'double' });

/** A scanned thing: its colour, and one picture with its bumps in red and green and its roughness in blue. */
const scan: Shader = wgsl({
  name: 'pine_scan', textures: ['map', 'bumps'],
  code: /* wgsl */ `${BUMP('pine_scan')}
fn surface_pine_scan(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let k = ws_tex(m, $bumps, p.uv, p.ddx_uv, p.ddy_uv);
  var s: Surface;
  // glTF's green points against v.
  s.color = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb; s.nrm = pine_scan_bump(p, (k.xy * 2.0 - 1.0) * vec2f(1.0, -1.0));
  s.alpha = 1.0; s.rough = k.b; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
export const scanMaterial = (name: string, map: Texture, bumps: Texture): SurfaceMaterial => surface(scan, { map, bumps }, { name, side: 'double' });

/** Granite laid on from three sides in zone metres, with moss where it faces up: cliffs and crags. */
const rock: Shader = wgsl({
  name: 'pine_rock', params: { moss: 1, scale: 0.15 }, textures: ['rockA', 'rockN', 'mossA'],
  code: /* wgsl */ `
fn surface_pine_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // a side is read only where it has a fiftieth of the look, and moss only where it grows
  let gn = p.nrm; var b = pow(abs(gn), vec3f(4.0)); b *= step(vec3f(0.02 * (b.x + b.y + b.z)), b); b /= b.x + b.y + b.z;
  let w = p.pos * $scale; let dx = p.ddx_pos * $scale; let dy = p.ddy_pos * $scale;
  var a = vec3f(0.0); var kx = vec4f(0.0); var ky = vec4f(0.0); var kz = vec4f(0.0);
  if (b.x > 0.0) { a += ws_tex(m, $rockA, w.zy, dx.zy, dy.zy).rgb * b.x; kx = ws_tex(m, $rockN, w.zy, dx.zy, dy.zy); }
  if (b.y > 0.0) { a += ws_tex(m, $rockA, w.xz, dx.xz, dy.xz).rgb * b.y; ky = ws_tex(m, $rockN, w.xz, dx.xz, dy.xz); }
  if (b.z > 0.0) { a += ws_tex(m, $rockA, w.xy, dx.xy, dy.xy).rgb * b.z; kz = ws_tex(m, $rockN, w.xy, dx.xy, dy.xy); }
  let tx = kx.xy * 2.0 - 1.0; let ty = ky.xy * 2.0 - 1.0; let tz = kz.xy * 2.0 - 1.0; let k = kx * b.x + ky * b.y + kz * b.z;
  let n = normalize(vec3f(0.0, tx.y, tx.x) * b.x * 1.5 + vec3f(ty.x, 0.0, ty.y) * b.y * 1.5 + vec3f(tz.x, tz.y, 0.0) * b.z * 1.5 + gn);
  let moss = smoothstep(0.55, 0.85, n.y + (a.g - 0.35) * 0.5) * $moss;
  var green = vec3f(0.0); if (moss > 0.0) { green = ws_tex(m, $mossA, p.pos.xz * 0.3, p.ddx_pos.xz * 0.3, p.ddy_pos.xz * 0.3).rgb * vec3f(0.7, 0.9, 0.55); }
  var s: Surface;
  s.color = mix(a * p.col.rgb, green, moss) * mix(1.0, k.a, 0.5); s.nrm = n; s.rough = mix(k.b, 0.95, moss); s.alpha = 1.0; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}
// What the pictures do to the colour and the lie of a cliff far away. The numbers are the pictures' means.
fn far_pine_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let gn = p.nrm; var b = pow(abs(gn), vec3f(4.0)); b *= step(vec3f(0.02 * (b.x + b.y + b.z)), b); b /= b.x + b.y + b.z;
  let w = p.pos * $scale; let dx = p.ddx_pos * $scale; let dy = p.ddy_pos * $scale;
  var a = vec3f(0.0); var hollow = 0.0; var bend = vec3f(0.0);
  if (b.x > 0.0) { a += ws_tex(m, $rockA, w.zy, dx.zy, dy.zy).rgb * b.x; let k = ws_tex(m, $rockN, w.zy, dx.zy, dy.zy); hollow += k.a * b.x; bend += vec3f(0.0, k.y, k.x) * b.x; }
  if (b.y > 0.0) { a += ws_tex(m, $rockA, w.xz, dx.xz, dy.xz).rgb * b.y; let k = ws_tex(m, $rockN, w.xz, dx.xz, dy.xz); hollow += k.a * b.y; bend += vec3f(k.x, 0.0, k.y) * b.y; }
  if (b.z > 0.0) { a += ws_tex(m, $rockA, w.xy, dx.xy, dy.xy).rgb * b.z; let k = ws_tex(m, $rockN, w.xy, dx.xy, dy.xy); hollow += k.a * b.z; bend += vec3f(k.x, k.y, 0.0) * b.z; }
  bend = (bend - 0.522 * (vec3f(1.0) - b)) * -3.0;
  let moss = smoothstep(0.55, 0.85, normalize(gn - bend).y + (a.g - 0.35) * 0.5) * $moss;
  return Far(bend, mix(a / vec3f(0.1643, 0.1577, 0.1031), vec3f(1.0), moss) * mix(1.0, hollow, 0.5) / 0.9255, 0.5);
}`,
});
export const rockMaterial = (rockA: Texture, rockN: Texture, mossA: Texture, moss = 1, scale = 0.15, side: 'front' | 'double' = 'front'): SurfaceMaterial => surface(rock, { rockA, rockN, mossA, moss, scale }, { name: `granite ${moss}${side === 'double' ? ' both sides' : ''}`, side, ...(side === 'front' ? { far: { look: 'granite', turns: { rockA: scale, rockN: scale } } } : {}) });
