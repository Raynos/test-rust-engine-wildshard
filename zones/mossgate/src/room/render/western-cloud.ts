// The low western bank receives sunlight later than the valley floor. The
// visible sky and its water image share these angular coordinates and radiance.
export const westernCloud = `
// x runs across the bank; y rises above its brightest opening.
vec3 westernCloudUV(vec3 ray, vec3 sun) {
  vec2 west = normalize(sun.xz + vec2(0.00001,0.0));
  vec2 bank = west*0.69 - vec2(-west.y,west.x)*0.724;
  return vec3(dot(normalize(ray.xz+vec2(0.00001,0.0)), vec2(-bank.y,bank.x)),
    ray.y - (0.373+0.67*max(0.0,sun.y)), smoothstep(0.72,0.88,dot(ray.xz,bank)));
}
float westernEvening(vec3 sun) {
  return smoothstep(0.06,0.75,-sun.x) * smoothstep(0.0,0.055,sun.y)
    * (1.0-smoothstep(0.12,0.34,sun.y));
}
vec3 westernRadiance(vec3 sky, vec3 uv, float surface, vec3 sunlight, vec3 horizon) {
  float core = exp(-uv.x*uv.x*1110.0-uv.y*uv.y*2550.0)*uv.z;
  float halo = exp(-uv.x*uv.x*180.0-uv.y*uv.y*500.0)*uv.z;
  vec3 amber = sunlight*vec3(2.95,2.3,0.32)+horizon*vec3(1.2,1.65,.14);
  vec3 radiance = mix(sky, vec3(.76,.23,.16),halo*.71);
  radiance = mix(radiance,amber,core*(.94+.06*surface));
  return radiance + vec3(1.23,1.43,.47)*core*core;
}
`;
