// The whole module the engine makes for a group. It must stay the same as `group` in
// crates/gpu/src/wgsl.rs; a marker that is left unfilled is an error, so a change there is noticed.
import type { Compiled, ShaderModule } from '../compile.ts';
import { ShaderError } from '../ir.ts';
import { engineText, HELPERS_WGSL } from '../prelude.ts';

const usesScreen = (list: readonly ShaderModule[]): boolean => list.some((s) => s.wgsl.includes('ws_screen'));
const reads = (list: readonly ShaderModule[], name: 'whole' | 'once' | 'own_look'): string => (list.some((s) => s.wgsl.includes(`ws_${name}`)) ? engineText(name) : '');
/** What a mirror shows where it has no picture. The engine uses the zone's sky shader if there is one. */
const FAR_SKY = 'fn ws_far_sky(d: vec3f, z: ZoneRow) -> vec3f {\n  return ws_space_sky(d, z);\n}\n';
function join(list: readonly ShaderModule[], entry: string): string {
  const all = [engineText('world'), engineText('points'), HELPERS_WGSL, engineText('shade'), reads(list, 'whole'), reads(list, 'once'), reads(list, 'own_look'), usesScreen(list) ? `${engineText('screen')}\n${FAR_SKY}` : '', ...list.map((s) => `${s.wgsl}\n`), entry].join('');
  const left = /\/\/@\w+/.exec(all); if (left) throw new ShaderError(`the engine's code has a new marker, ${left[0]}: bring src/check/engine.ts up to date with crates/gpu/src/wgsl.rs`);
  return all;
}
/** What a shader that keeps its picture far away wears as it goes: `wear` in `assemble`, wgsl.rs. The module of its far look, `far` there, isn't made here. */
function wears(list: readonly ShaderModule[]): string {
  const cases = list.map((s, i) => (list.some((t) => t.wgsl.includes(`fn far_${s.name}(`)) ? `      case ${i}u: { ws_wear(far_${s.name}(p, ws_materials[v.ids.y], z), 1.0, p, z); }\n` : '')).join('');
  return cases && `    if ((v.ids.z & 0xc0u) != 0u) { switch (v.ids.z & 7u) {\n${cases}      default: {}\n    } }\n`;
}
export function groupWgsl(shaders: readonly Compiled[], alpha = shaders[0]?.info.state.alpha ?? 'opaque'): string {
  const list = shaders.map((s) => s.module);
  const cases = list.map((s, i) => `      case ${i}u: { s = surface_${s.name}(p, m, z); }\n`).join('');
  const moves = list.map((s, i) => (s.maxOffset > 0 ? `      case ${i}u: { offset = move_${s.name}(v, m, z); }\n` : '')).join('');
  const surfaces = `  if (keep < 1.0) {\n${alpha === 'opaque' ? wears(list) : ''}    let baked = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p);\n    light = ws_shade(baked, p, z);\n    alpha = baked.alpha;\n  }\n  if (keep > 0.0) {\n    let m = ws_materials[v.ids.y];\n    var s: Surface;\n    switch (v.ids.z & 7u) {\n${cases}      default: { s = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p); }\n    }\n    light = mix(light, ws_shade(s, p, z), keep);\n    alpha = mix(alpha, s.alpha, keep);\n  }\n`;
  const cut = alpha === 'opaque' || alpha === 'mask' ? '' : alpha === 'add' ? '  ws_adds = true;\n' : '';
  const look = alpha === 'opaque' || alpha === 'mask' ? '  alpha = ws_look_here(v.clip.xy, z);\n' : '';
  const mist = alpha === 'opaque' || alpha === 'mask' ? '      let sky = ws_sky_behind(v.clip.xy);\n      light = mix(sky.rgb, mix(ws_fog_color(p.view, z) * z.sun_col.w, light, clear), clear);\n      if (ws_grain(v.clip.xy) >= clear) { alpha = sky.a; }\n' : '      alpha *= clear;\n';
  // What leaves cut out ends before colour and light, and in the shadow picture in the same module too: `hole` in wgsl.rs.
  const baked = 'ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p).alpha', holes = list.map((s, i) => `      case ${i}u: { there = surface_${s.name}(p, m, z).alpha; }\n`).join('');
  const there = list.length ? `  {\n    let m = ws_materials[v.ids.y];\n    switch (v.ids.z & 7u) {\n${holes}      default: { there = ${baked}; }\n    }\n  }\n` : `  there = ${baked};\n`;
  const hole = `  var there = 1.0;\n${there}  if (there < f32((v.ids.z >> 16u) & 255u) / 255.0) { discard; return vec4f(0.0); }\n`;
  const entry = engineText('entry').replace('//@SCREEN\n', () => (usesScreen(list) ? '  ws_space = v.ids.x;\n  ws_mirrors = (v.ids.z & 0x8000u) != 0u;\n' : '')).replace('//@MOVES\n', () => moves).replace('//@HOLE\n', () => (alpha === 'mask' ? hole : '')).replace('//@KEPT\n', '').replace('//@FAR\n', '').replace('//@SURFACES\n', () => surfaces).replace('//@ALPHA\n', () => cut).replace('//@LOOK\n', () => look).replace('//@MIST\n', () => mist);
  return join(list, alpha === 'mask' ? entry + engineText('sun_holes').replace('//@HOLE\n', () => hole.replace('return vec4f(0.0);', 'return;')) : entry);
}
/** What the engine adds around a group's own functions, in bytes. */
export const engineBytes = (): number => groupWgsl([], 'opaque').length;
