/**
 * Shared look: the palette of the eternal golden hour, the uniforms every
 * world material reads, and the GLSL chunks (noise, light, shadow, fog)
 * that keep everything in one painting.
 */
import { Matrix4, Vector2, Vector3, Vector4 } from 'three';
import type { IUniform, Texture } from 'three';

/** Direction *to* the sun: low in the east, a little north. Never moves. */
export const SUN_DIR = new Vector3(1, 0.25, -0.185).normalize();

export const PLUM = {
  sun: new Vector3(3.23, 2.04, .99),
  ambSky: new Vector3(.244, .263, .456),
  ambGround: new Vector3(.296, .161, .239),
  ambSide: new Vector3(.091, .052, .095),
  fogSun: new Vector3(1.05, .51, .275),
  fogAway: new Vector3(.382, .302, .57),
  fogLow: new Vector3(.93, .406, .418),
  fogParams: new Vector4(.0045, .0095, 12, .00086),
};

export interface SharedUniforms {
  [k: string]: IUniform;
  uTime: IUniform<number>;
  uSunDir: IUniform<Vector3>;
  uSunColor: IUniform<Vector3>;
  uAmbSky: IUniform<Vector3>;
  uAmbGround: IUniform<Vector3>;
  uAmbSide: IUniform<Vector3>;
  uFogSun: IUniform<Vector3>;
  uFogAway: IUniform<Vector3>;
  uFogLow: IUniform<Vector3>;
  uFogParams: IUniform<Vector4>;
  uShadowMap: IUniform<Texture | null>;
  uShadowMatrix: IUniform<Matrix4>;
  uShadowParams: IUniform<Vector4>;
  uWind: IUniform<Vector4>;
  uPlayerPos: IUniform<Vector3>;
  uCloudY: IUniform<number>;
  uResolution: IUniform<Vector2>;
  uPaint: IUniform<number>;
  /** x is the amount of shade, y the moon's angular offset along its path. */
  uTide: IUniform<Vector2>;
  uTownLocal: IUniform<Matrix4>;
  uTownSun: IUniform<Vector4>;
  uTownDye: IUniform<Vector4>;
  uLampPos: IUniform<Vector4[]>;
  uLampColor: IUniform<Vector3[]>;
  uLampCount: IUniform<number>;
}

/** One instance, referenced (not cloned) by every material so a single write updates the world. */
export const shared: SharedUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR.clone() },
  uSunColor: { value: PLUM.sun.clone() },
  uAmbSky: { value: PLUM.ambSky.clone() },
  uAmbGround: { value: PLUM.ambGround.clone() },
  uAmbSide: { value: PLUM.ambSide.clone() },
  uFogSun: { value: PLUM.fogSun.clone() },
  uFogAway: { value: PLUM.fogAway.clone() },
  uFogLow: { value: PLUM.fogLow.clone() },
  // x: height-fog density, y: height falloff, z: base height (cloud top), w: uniform haze density
  uFogParams: { value: PLUM.fogParams.clone() },
  uShadowMap: { value: null },
  uShadowMatrix: { value: new Matrix4() },
  // x: texel size, y: normal bias (m), z: half extent (m), w: strength
  uShadowParams: { value: new Vector4(1 / 2048, 0.12, 80, 1) },
  // xy: wind direction on xz, z: strength, w: gust speed
  uWind: { value: new Vector4(0.86, 0.5, 1, 1) },
  uPlayerPos: { value: new Vector3() },
  uCloudY: { value: 12 },
  uResolution: { value: new Vector2(1, 1) },
  // 1 = paper, 2 = plum (also the base for Lantern Tide).
  uPaint: { value: 2 },
  uTide: { value: new Vector2(0, -.18) },
  // The wharf and its shadow continue outside the local shadow map.
  uTownLocal: { value: new Matrix4() },
  uTownSun: { value: new Vector4(0, 0, 0, 0) },
  uTownDye: { value: new Vector4(0, 0, 0, 0) },
  uLampPos: { value: Array.from({length:4},()=>new Vector4(0,0,0,0)) },
  uLampColor: { value: Array.from({length:4},()=>new Vector3()) },
  uLampCount: { value: 0 },
};

/** Merge the shared uniforms (by reference) with material-local ones. */
export function withShared<T extends Record<string, IUniform>>(local: T): T & SharedUniforms {
  return Object.assign({}, shared, local) as T & SharedUniforms;
}

export const GLSL_UNIFORMS = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uAmbSide;
uniform vec3 uFogSun;
uniform vec3 uFogAway;
uniform vec3 uFogLow;
uniform vec4 uFogParams;
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform vec4 uShadowParams;
uniform vec4 uWind;
uniform vec3 uPlayerPos;
uniform float uCloudY;
uniform vec2 uResolution;
uniform float uPaint;
uniform vec2 uTide;
`;

export const GLSL_NOISE = /* glsl */ `
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  float a = hash21(i), b = hash21(i+vec2(1,0)), c = hash21(i+vec2(0,1)), d = hash21(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
  float n000 = hash31(i), n100 = hash31(i+vec3(1,0,0)), n010 = hash31(i+vec3(0,1,0)), n110 = hash31(i+vec3(1,1,0));
  float n001 = hash31(i+vec3(0,0,1)), n101 = hash31(i+vec3(1,0,1)), n011 = hash31(i+vec3(0,1,1)), n111 = hash31(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y), mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
float fbm3(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<3;i++){ s += a*vnoise3(p); p = p*2.03 + 11.7; a *= 0.5; } return s; }
`;

export const GLSL_FOG = /* glsl */ `
vec3 skyHaze(vec3 dir){
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  float s = sunAmt*sunAmt; s = s*s*0.65 + s*0.35;
  return mix(uFogAway, uFogSun, s);
}
vec3 applyFog(vec3 col, vec3 wpos){
  vec3 v = wpos - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1e-4);
  float k = uFogParams.y;
  float h0 = cameraPosition.y - uFogParams.z;
  float h1 = wpos.y - uFogParams.z;
  float dh = h1 - h0;
  float e0 = exp(-k * max(h0, -40.0));
  float e1 = exp(-k * max(h1, -40.0));
  float od = uFogParams.x * d * (abs(dh) > 0.05 ? (e0 - e1) / (k * dh) : e0);
  od += uFogParams.w * d;
  od *= smoothstep(0.0, 26.0, d) * (1.0 - smoothstep(320.0, 520.0, wpos.y) * 0.25);
  float f = min(0.86, 1.0 - exp(-od));
  vec3 fc = skyHaze(dir);
  // the lower the fragment, the more it takes the cloud sea's own glow
  fc = mix(fc, uFogLow, (1.0 - smoothstep(0.0, 140.0, h1)) * 0.55);
  // sun glare inside the haze
  float glare = pow(max(dot(dir, uSunDir), 0.0), 24.0);
  fc += uSunColor * glare * 0.12 * f;
  // Hold a cool band just behind the player. Silhouettes read against
  // the next island before the distant ridges disappear into the gold.
  float coolBand = smoothstep(14.0, 95.0, d) * (1.0 - smoothstep(120.0, 290.0, d));
  fc = mix(fc, mix(vec3(0.44,0.37,0.59),vec3(.147,.126,.305),uTide.x), coolBand * mix(0.32, 0.72, uPaint-1.0));
  return mix(col, fc, f);
}
`;

export const GLSL_SHADOW = /* glsl */ `
// one tap = hardware 2x2 comparison filtering
float shadowBilinear(vec2 uv, float z){
  return texture(uShadowMap, vec3(uv, z));
}
float getShadow(vec3 wpos, vec3 N){
  float ndl = dot(N, uSunDir);
  vec3 p = wpos + N * uShadowParams.y * (1.6 - clamp(ndl, 0.0, 1.0));
  vec4 sc = uShadowMatrix * vec4(p, 1.0);
  vec3 s = sc.xyz;
  vec2 e = abs(s.xy - 0.5) * 2.0;
  float edge = max(e.x, e.y);
  if (edge >= 1.0 || s.z >= 1.0 || s.z <= 0.0) return 1.0;
  float z = s.z - 0.0007;
  // rotate the kernel per pixel so the low sun's stretched texels melt into a soft edge
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float ca = cos(a), sa = sin(a);
  mat2 R = mat2(ca, -sa, sa, ca);
  float ts = uShadowParams.x * 2.1;
  float sh = shadowBilinear(s.xy, z) * 2.0;
  sh += shadowBilinear(s.xy + R * vec2( 0.94,  0.34) * ts, z);
  sh += shadowBilinear(s.xy + R * vec2(-0.34,  0.94) * ts, z);
  sh += shadowBilinear(s.xy + R * vec2(-0.94, -0.34) * ts, z);
  sh += shadowBilinear(s.xy + R * vec2( 0.34, -0.94) * ts, z);
  sh += shadowBilinear(s.xy + R * vec2( 0.45, -0.38) * ts, z);
  sh += shadowBilinear(s.xy + R * vec2(-0.42,  0.4) * ts, z);
  sh *= 0.125;
  float fade = smoothstep(0.82, 1.0, edge);
  return mix(mix(1.0, sh, uShadowParams.w), 1.0, fade);
}
`;

/**
 * The storybook light: a soft two-step ramp from the low sun, a three-colour
 * ambient (lavender sky above, peach cloud-glow below, rose from the sides) so
 * no shadow ever goes black, back-light glow for thin things and a gold rim.
 */
export const GLSL_LIGHT = /* glsl */ `
uniform vec4 uLampPos[4];
uniform vec3 uLampColor[4];
uniform int uLampCount;
vec3 localLight(vec3 N,vec3 p,vec3 v,float wrap,float shine) {
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){
    if(i>=uLampCount)break;
    vec3 ray=uLampPos[i].xyz-p;
    float m2=dot(ray,ray);
    float edge=1.-m2*uLampPos[i].w;
    if(edge>0.){
      vec3 l=ray*inversesqrt(m2+.002);
      float falloff=edge*edge/(.94+1.16*m2);
      float nl=max(0.,dot(l,N));
      float sh=shine*pow(max(dot(normalize(l+v),N),0.),27.)*nl;
      c+=uLampColor[i]*falloff*(nl+wrap*.35+sh);
    }
  }
  return c;
}
vec3 ambientLight(vec3 N){
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(uAmbGround, uAmbSky, smoothstep(0.1, 0.95, up));
  amb += uAmbSide * (1.0 - abs(N.y));
  // bounce of the low sun off everything: warm fill on sun-facing sides even in shade
  amb += uSunColor * 0.045 * max(dot(N, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  return amb;
}
vec3 shadeToon(vec3 albedo, vec3 N, vec3 wpos, float ao, float sss, float emissive, float shadow){
  vec3 V = normalize(cameraPosition - wpos);
  float ndl = dot(N, uSunDir);
  float soft = smoothstep(-0.22, 0.6, ndl);
  float band = smoothstep(0.02, 0.14, ndl) * 0.55 + smoothstep(0.42, 0.6, ndl) * 0.45;
  // Keep a painterly terminator while preserving the slope of the surface.
  float lambert = max(ndl,0.);
  float lit = mix(lambert, .12*soft+.76*band, .32)*shadow;
  vec3 col = albedo * (ambientLight(N) * ao + uSunColor * lit);
  float toSun = max(dot(-V, uSunDir), 0.0);
  // light coming through leaves, grass, cloth
  float wrap = 0.38;
  float roundLight = clamp((ndl+wrap)/(1.0+wrap),0.0,1.0)-max(ndl,0.0);
  vec3 fill = uAmbSky*0.55 + uAmbGround*0.6;
  fill = mix(fill,vec3(dot(fill,vec3(0.2126,0.7152,0.0722))),0.70);
  vec3 lift = mix(albedo,sqrt(max(albedo,0.0)),0.22);
  col += (albedo*uSunColor*roundLight*0.35 + lift*fill*0.75) * sss * ao;
  col += sss * albedo * uSunColor * (0.09 + 0.79 * toSun*toSun) * (0.32+0.68*shadow);
  float fr = 1.0 - max(dot(N, V), 0.0);
  fr = fr * fr * fr * fr;
  if(uPaint > 1.5) col += fr * vec3(0.25,0.134,0.052) * shadow * smoothstep(-0.14,0.54,ndl) * (0.46+toSun);
  col += uSunColor * (albedo * 0.6 + 0.1) * fr * (0.2 + 0.8 * toSun) * (0.3 + 0.7 * shadow) * smoothstep(-0.5, 0.2, N.y) * 0.3;
  if(uLampCount>0) {
    col+=albedo*ao*localLight(N,wpos,V,sss+.16,.19);
  }
  col += albedo * emissive;
  if(uTide.x>.001){
    // A cool edge separates the rider from plum shadow under the islands.
    col += uTide.x*(vec3(.081,.155,.307)*fr*(.68+.32*N.y) +
      vec3(.14,.046,.031)*max(0.,ndl)*fr*shadow);
  }
  return col;
}
`;

export const GLSL_COMMON = GLSL_UNIFORMS + GLSL_NOISE + GLSL_FOG + GLSL_SHADOW + GLSL_LIGHT;

/** For vertex shaders: uniforms, noise and a single shadow tap (no gl_FragCoord). */
export const GLSL_VCOMMON =
  GLSL_UNIFORMS +
  GLSL_NOISE +
  /* glsl */ `
float shadowBilinear(vec2 uv, float z){
  return texture(uShadowMap, vec3(uv, z));
}
`;
