// Stand-ins for the pieces of three's shaders that ported code leans on, in our own words. Only what a
// surface needs is here: light, shadow and fog belong to the engine, so those pieces are empty.
const EMPTY = new Set(`alphahash_fragment alphahash_pars_fragment alphahash_pars_vertex aomap_fragment aomap_pars_fragment batching_pars_vertex batching_vertex bumpmap_pars_fragment clearcoat_normal_fragment_begin clearcoat_normal_fragment_maps
clearcoat_pars_fragment clipping_planes_fragment clipping_planes_pars_fragment clipping_planes_pars_vertex clipping_planes_vertex color_pars_vertex color_pars_fragment colorspace_fragment colorspace_pars_fragment cube_uv_reflection_fragment
displacementmap_pars_vertex displacementmap_vertex dithering_fragment dithering_pars_fragment emissivemap_pars_fragment envmap_common_pars_fragment envmap_fragment envmap_pars_fragment envmap_pars_vertex envmap_physical_pars_fragment
envmap_vertex fog_fragment fog_pars_fragment fog_pars_vertex fog_vertex gradientmap_pars_fragment iridescence_fragment iridescence_pars_fragment lightmap_fragment lightmap_pars_fragment lights_fragment_begin lights_fragment_end
lights_fragment_maps lights_lambert_fragment lights_lambert_pars_fragment lights_pars_begin lights_phong_fragment lights_phong_pars_fragment lights_physical_fragment lights_physical_pars_fragment lights_toon_fragment lights_toon_pars_fragment
logdepthbuf_fragment logdepthbuf_pars_fragment logdepthbuf_pars_vertex logdepthbuf_vertex map_pars_fragment metalnessmap_pars_fragment morphcolor_vertex morphinstance_vertex morphnormal_vertex morphtarget_pars_vertex morphtarget_vertex
normal_pars_fragment normal_pars_vertex normalmap_pars_fragment packing premultiplied_alpha_fragment roughnessmap_pars_fragment shadowmap_pars_fragment shadowmap_pars_vertex shadowmap_vertex shadowmask_pars_fragment skinbase_vertex
skinning_pars_vertex skinning_vertex skinnormal_vertex specularmap_fragment specularmap_pars_fragment tonemapping_fragment tonemapping_pars_fragment transmission_fragment transmission_pars_fragment uv_pars_fragment uv_pars_vertex
alphamap_pars_fragment alphatest_pars_fragment alphamap_fragment normal_fragment_maps emissivemap_fragment`.split(/\s+/));
const TEXT: Record<string, string> = {
  common: `
#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#define saturate(a) clamp(a, 0.0, 1.0)
float pow2(float x) { return x * x; }
float pow3(float x) { return x * x * x; }
float pow4(float x) { return x * x * x * x; }
float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`,
  color_vertex: 'vColor = color;',
  beginnormal_vertex: 'vec3 objectNormal = normal;',
  defaultnormal_vertex: 'vec3 transformedNormal = normalMatrix * objectNormal;',
  normal_vertex: 'vNormal = normalize(transformedNormal);',
  uv_vertex: 'vUv = uv; vMapUv = uv;',
  begin_vertex: 'vec3 transformed = position;',
  project_vertex: 'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;',
  worldpos_vertex: 'vec4 worldPosition = modelMatrix * instanceMatrix * vec4(transformed, 1.0);',
  map_fragment: 'vec4 sampledDiffuseColor = WS_MAP; diffuseColor *= sampledDiffuseColor;',
  color_fragment: 'diffuseColor *= vColor;',
  roughnessmap_fragment: 'float roughnessFactor = roughness;',
  metalnessmap_fragment: 'float metalnessFactor = metalness;',
  normal_fragment_begin: 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
  alphatest_fragment: 'if (diffuseColor.a < WS_CUT) discard;',
  opaque_fragment: 'gl_FragColor = vec4(outgoingLight, diffuseColor.a);',
};
/** The text of a piece, '' if the engine does its work, or nothing if it isn't known. */
export const chunk = (name: string): string | undefined => TEXT[name] ?? (EMPTY.has(name) ? '' : undefined);
