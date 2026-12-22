// Ports a material changed through onBeforeCompile: the patch runs on a small stand-in for three's own
// shader, and what it leaves is ported. The engine does the lighting, so the patch keeps its say over the
// colour, roughness, metalness, normal, glow, opacity and movement, and nothing past them.
import { fromGlsl, type GlslOptions, type Ported } from './glsl.ts';

const lines = (s: string) => s.trim().split(/\s+/).map((c) => `#include <${c}>`).join('\n');
const VERTEX = `varying vec3 vViewPosition;
varying vec3 vNormal;
varying vec4 vColor;
varying vec2 vUv;
varying vec2 vMapUv;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec4 color;
attribute mat4 instanceMatrix;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
${lines('common batching_pars_vertex uv_pars_vertex displacementmap_pars_vertex color_pars_vertex fog_pars_vertex normal_pars_vertex morphtarget_pars_vertex skinning_pars_vertex shadowmap_pars_vertex logdepthbuf_pars_vertex clipping_planes_pars_vertex')}
void main() {
${lines(`uv_vertex color_vertex morphinstance_vertex morphcolor_vertex batching_vertex beginnormal_vertex morphnormal_vertex skinbase_vertex skinnormal_vertex defaultnormal_vertex normal_vertex begin_vertex morphtarget_vertex skinning_vertex
 displacementmap_vertex project_vertex logdepthbuf_vertex clipping_planes_vertex`)}
vViewPosition = - mvPosition.xyz;
${lines('worldpos_vertex shadowmap_vertex fog_vertex')}
}`;
const FRAGMENT = `uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform sampler2D map;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying vec4 vColor;
varying vec2 vUv;
varying vec2 vMapUv;
vec3 ws_glow; vec3 ws_nrm; float ws_rough; float ws_metal;
struct ReflectedLight { vec3 directDiffuse; vec3 directSpecular; vec3 indirectDiffuse; vec3 indirectSpecular; };
${lines(`common packing dithering_pars_fragment color_pars_fragment uv_pars_fragment map_pars_fragment alphamap_pars_fragment alphatest_pars_fragment alphahash_pars_fragment aomap_pars_fragment lightmap_pars_fragment emissivemap_pars_fragment
 iridescence_pars_fragment cube_uv_reflection_fragment envmap_common_pars_fragment envmap_physical_pars_fragment fog_pars_fragment lights_pars_begin normal_pars_fragment lights_physical_pars_fragment transmission_pars_fragment
 shadowmap_pars_fragment bumpmap_pars_fragment normalmap_pars_fragment clearcoat_pars_fragment iridescence_pars_fragment roughnessmap_pars_fragment metalnessmap_pars_fragment logdepthbuf_pars_fragment clipping_planes_pars_fragment`)}
void main() {
vec4 diffuseColor = vec4( diffuse, opacity );
${lines('clipping_planes_fragment')}
ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
vec3 totalEmissiveRadiance = emissive;
${lines(`logdepthbuf_fragment map_fragment color_fragment alphamap_fragment alphatest_fragment alphahash_fragment roughnessmap_fragment metalnessmap_fragment normal_fragment_begin normal_fragment_maps clearcoat_normal_fragment_begin
 clearcoat_normal_fragment_maps emissivemap_fragment lights_physical_fragment lights_fragment_begin lights_fragment_maps lights_fragment_end aomap_fragment`)}
vec3 totalDiffuse = diffuseColor.rgb;
vec3 totalSpecular = vec3( 0.0 );
${lines('transmission_fragment')}
vec3 outgoingLight = totalDiffuse + totalSpecular;
${lines('opaque_fragment tonemapping_fragment colorspace_fragment fog_fragment premultiplied_alpha_fragment dithering_fragment')}
ws_glow = totalEmissiveRadiance; ws_nrm = normal; ws_rough = roughnessFactor; ws_metal = metalnessFactor;
}`;

export interface PatchOptions extends GlslOptions {
  /** The material's own settings, as numbers. */
  material?: { color?: readonly [number, number, number]; emissive?: readonly [number, number, number]; roughness?: number; metalness?: number; opacity?: number; alphaTest?: number; map?: boolean; vertexColors?: boolean };
}
/** Hand it the material's own onBeforeCompile function. */
export function fromPatch(name: string, patch: (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) => void, o: PatchOptions = {}): Ported {
  const m = o.material ?? {}, s = { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {} as Record<string, { value: unknown }> };
  patch(s);
  const lost = [...new Set([...FRAGMENT.matchAll(/#include <(lights_\w+|aomap_fragment|fog_fragment|tonemapping_fragment|envmap_fragment)>/g)].map((q) => q[1]))].filter((c) => !s.fragmentShader.includes(`#include <${c}>`));
  const out = fromGlsl(name, s.vertexShader, s.fragmentShader, {
    result: 'base', ...o, alpha: o.alpha ?? (m.alphaTest ? 'mask' : undefined), cutoff: o.cutoff ?? m.alphaTest,
    defines: { STANDARD: true, WS_CUT: (m.alphaTest ?? 0).toFixed(6), WS_MAP: m.map ? 'texture2D(map, vMapUv)' : 'vec4(1.0)', ...(m.map ? { USE_MAP: true } : {}), ...(m.vertexColors ? { USE_COLOR: true } : {}), ...o.defines },
    uniforms: { diffuse: m.color ?? [1, 1, 1], emissive: m.emissive ?? [0, 0, 0], roughness: m.roughness ?? 1, metalness: m.metalness ?? 0, opacity: m.opacity ?? 1, ...o.uniforms },
  });
  if (lost.length) out.changes.push(`It replaced three's ${lost.join(', ')}: check that part by eye, because the engine's own light follows it.`);
  return out;
}
