export const cloudHash = /* glsl */ `float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`;

export const bankShader = /* glsl */ `// Overlapping billows share a level base. Periodic cells keep the skyline continuous across north.
vec3 cloudBank(vec3 behind, vec3 d, float count, float base, float seed, float lowBank, float blur, out float opacity) {
  opacity = 0.0;
  float angle = atan(d.z, d.x) / 6.2831853 + 0.5;
  float u = angle * count + uTime * 0.0009;
  float height = (d.y - base) * count / 6.2831853;
  if (height < -0.15 || height > 1.4) return behind;
  // Break the level base and soften individual lobes into one irregular bank.
  vec2 uv = d.xz * count / 6.2831853;
  vec2 grain = texture2D(uNoiseTex, uv * 0.44 + vec2(d.y * 0.8, seed)).rg - 0.5;
  height += grain.x * 0.10;
  float field = -2.0, top = 0.0;
  for (int i = -1; i <= 1; i++) {
    float cell = floor(u) + float(i);
    vec3 key = vec3(mod(cell, count), seed, 0.27);
    float size = hash13(key), offset = hash13(key + 3.4);
    float radius = 0.13 + 0.39 * size;
    float drift = lowBank * (hash13(key + 12.7) - 0.5);
    float level = height - 0.13*sin(mod(cell,count) * 1.7 + seed) - drift * 0.19;
    // Let the wind carry the bright tops beyond a narrower shaded base.
    float x = u - cell - 0.22 - 0.54 * offset - level * (0.26+0.42*offset);
    float bulb = radius - length(vec2(x * (0.79+0.18*offset), level - radius * 0.43));
    float shoulder = radius * 0.66 - length(vec2((x + radius * 0.83) * 0.77, level - radius * 0.23));
    float cap = radius * 0.48 - length(vec2((x - radius * 0.14), level - radius * (0.83 + 0.24 * offset)));
    float tail = radius * 0.50 - length(vec2((x - radius * 1.03) * 0.61, level - radius * 0.16));
    float coverage = smoothstep(0.16, 0.66, uCover + size * 0.67);
    // Mountain cloud fields have open air between groups, a fraying
    // underside and small rising heads where the moisture meets a ridge.
    coverage *= mix(1.0, smoothstep(0.02, 0.40, hash13(key + 6.1)), lowBank);
    float updraft = radius * 0.30 - length(vec2((x + radius * 0.31) * 0.86, level - radius * (1.08 + 0.36 * offset)));
    cap = max(cap, updraft - (1.0 - lowBank));
    float shape = max(max(bulb, shoulder), max(cap, tail)) - (1.0 - coverage) * 0.43;
    float margin = height * 1.4 + radius * 0.17;
    margin += lowBank * (grain.y * 0.22 + 0.10 * sin(x * 15.0 + seed) - drift * 0.34);
    field = max(field, min(shape, margin));
    top = max(top, smoothstep(radius * 0.30, radius * 1.45, level + x * dot(uTrueSun.xz, vec2(-d.z, d.x)) * 0.5) * smoothstep(-0.05, 0.06, shape));
  }
  float outline = texture2D(uNoiseTex, uv * 0.93 + vec2(d.y * 2.3, seed)).b - 0.5;
  float edge = smoothstep(-0.007-blur, 0.012+blur, field + outline * 0.096);
  float billow = top + grain.y*0.47 + outline*0.11;
  vec3 penumbra = mix(uCloudShade * vec3(0.83,0.90,1.10),uCloudLit,0.37);
  vec3 luminous = mix(uCloudShade,penumbra,smoothstep(0.12-blur,0.26+blur,billow));
  luminous = mix(luminous,uCloudLit,smoothstep(0.42-blur,0.53+blur,billow));
  opacity = edge * (1.0 - 0.40 * uVeil);
  return mix(behind, luminous, opacity);
}
vec3 upperCloudBanks(vec3 behind, vec3 direction, float blur, out float coverage) {
  float lower, upper;
  vec3 color = cloudBank(behind, direction, 33.0, 0.151, 5.8, 0.0, blur, lower);
  color = cloudBank(color, direction, 29.0, 0.264, 18.4, 0.0, blur, upper);
  coverage = lower + upper * (1.0-lower);
  return color;
}
`;
