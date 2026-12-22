// Sky dome: gradient, sun, haze, wind-combed cirrus, two moons, stars. Drawn last among opaques, at infinity.

import * as THREE from 'three';
import { oldLight } from './air.ts';
import { G } from '../core/g.ts';
import { SLEEPER } from '../world/zone.ts';
import { VAULT, BANKS } from './clouds.ts';
import { lunarRelief } from './lunar.ts';
import { makeNoiseTexture } from './textures.ts';
import { U, ATMO_PARS, mood } from './atmosphere.ts';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const V1 = /* glsl */ `
precision highp float;
varying vec3 vDir;
${ATMO_PARS}
uniform sampler2D uNoiseTex;
uniform float uStars;
uniform vec3 uMoonDir;
uniform vec3 uMoon2Dir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float clouds(vec2 uv) {
  // High cirrus: combed along the wind, but curled and gathered into fields so no streak runs straight.
  vec2 w = normalize(uWind.xz);
  vec2 p = vec2(dot(uv, w), dot(uv, vec2(-w.y, w.x)));
  p.x -= uTime * 0.004;
  float field = texture2D(uNoiseTex, p * 0.045 + 0.13).r * 0.65 + texture2D(uNoiseTex, p * 0.11 + 0.7).g * 0.35;
  vec2 warp = texture2D(uNoiseTex, p * 0.055 + 0.41).gb - 0.5;
  vec2 q = p + warp * vec2(2.6, 1.1);
  float streak = texture2D(uNoiseTex, q * vec2(0.09, 0.62)).r * 0.55;
  streak += texture2D(uNoiseTex, q * vec2(0.21, 1.7) + 0.37).g * 0.3;
  streak += texture2D(uNoiseTex, q * vec2(0.6, 4.3) + 0.11).b * 0.15;
  return streak * (0.35 + 0.65 * smoothstep(0.38, 0.66, field));
}

vec3 moon(vec3 dir, vec3 md, float size, vec3 tint, float phase) {
  float d = dot(dir, md);
  float disc = smoothstep(cos(size), cos(size * 0.94), d);
  if (disc <= 0.0) return vec3(0.0);
  // Fake sphere shading for a crescent lit from the sun's side.
  vec3 right = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, md);
  vec2 q = vec2(dot(dir, right), dot(dir, up)) / sin(size);
  float z = sqrt(max(1.0 - dot(q, q), 0.0));
  vec3 n = normalize(right * q.x + up * q.y - md * z);
  float lit = smoothstep(-0.05, 0.25, dot(n, uSunDir) + phase);
  float mare = texture2D(uNoiseTex, q * 0.35 + 0.2).r;
  return tint * disc * (0.08 + lit * (0.75 + 0.35 * mare));
}

void main() {
  vec3 dir = normalize(vDir);
  float h = max(dir.y, 0.0);
  float sunD = max(dot(dir, uSunDir), 0.0);

  // Gradient: zenith -> horizon haze band
  // Three stops so blue and warm never mix into mud: zenith -> pale mid -> warm horizon.
  vec3 mid = mix(uSkyZenith, vec3(dot(uSkyHorizon, vec3(0.333))), 0.45) * 1.08 + uSkyHorizon * 0.1;
  vec3 col = mix(uSkyZenith, mid, pow(1.0 - h, 2.2));
  col = mix(col, uSkyHorizon, pow(1.0 - h, 7.0));
  // Dust band hugging the horizon picks up the fog colour so terrain melts into sky.
  float band = pow(1.0 - h, 14.0);
  vec3 fogc = mix(uFogColor, uFogSunColor, pow(sunD, 5.0) * 0.85 + pow(sunD, 48.0) * 0.5);
  col = mix(col, fogc, clamp(band * 1.25 + uWind.w * 0.9, 0.0, 1.0));
  // Below the horizon: just fog.
  col = mix(col, fogc, (1.0 - smoothstep(-0.06, 0.0, dir.y)));

  // Sun: wide Mie glow, tight corona, disc
  vec3 sunC = uSunColor;
  float glow = pow(sunD, 7.0) * 0.16 + pow(sunD, 60.0) * 0.5 + pow(sunD, 500.0) * 1.6;
  float disc = smoothstep(0.99962, 0.99982, sunD);
  float stormDim = 1.0 - uWind.w * 0.8;
  col += sunC * glow * 0.42 * stormDim;
  col += sunC * disc * 12.0 * stormDim;

  // Cirrus
  if (dir.y > 0.02) {
    vec2 uv = dir.xz / (dir.y + 0.18);
    float c = clouds(uv);
    float cov = smoothstep(0.3, 0.6, c) * smoothstep(0.02, 0.22, dir.y) * (1.0 - uWind.w);
    cov *= cov;
    vec3 cc = mix(uSkyHorizon * 1.05, uSunColor * 0.5 + uSkyHorizon * 0.5, pow(sunD, 3.0));
    cc += uSunColor * pow(sunD, 24.0) * 0.5;
    col = mix(col, cc, cov * 0.5);
  }

  // Moons (faint by day, bright by night)
  float moonVis = 0.3 + 0.7 * uStars;
  col += moon(dir, uMoonDir, 0.052, vec3(0.95, 0.9, 0.82), 0.1) * moonVis * (1.0 - band);
  col += moon(dir, uMoon2Dir, 0.021, vec3(0.8, 0.86, 1.0), 0.3) * moonVis * (1.0 - band);

  // Stars
  if (uStars > 0.01 && dir.y > 0.0) {
    vec3 a = abs(dir);
    vec2 suv = a.y > a.x && a.y > a.z ? dir.xz / a.y : (a.x > a.z ? dir.zy / a.x : dir.xy / a.z);
    vec2 g = floor(suv * 220.0);
    float r = hash(g);
    vec2 f = fract(suv * 220.0) - 0.5;
    float star = step(0.985, r) * (1.0 - smoothstep(0.0, 0.35, length(f + (vec2(hash(g + 3.0), hash(g + 7.0)) - 0.5) * 0.5)));
    float tw = 0.7 + 0.3 * sin(uTime * (2.0 + r * 6.0) + r * 60.0);
    col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * (1.0 - band) * 1.6;
  }

  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private rupture=-Infinity;

  constructor() {
    const geo = new THREE.IcosahedronGeometry(1, 4);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: oldLight ? V1 : ['precision highp float;',ATMO_PARS,VAULT,BANKS].join('\n'),
      uniforms: {
        ...U,
        uStars: { value: 0 },
        uRupture: { value: new THREE.Vector4(SLEEPER.x,SLEEPER.peakY+74,SLEEPER.z,-1) },
        uCloud: { value: oldLight ? null : makeNoiseTexture(512,true) },
        uCrater: { value: oldLight ? null : lunarRelief() },
        uMoonDir: { value: new THREE.Vector3(0.52, 0.5, -0.69).normalize() },
        uMoon2Dir: { value: new THREE.Vector3(0.2, 0.74, -0.64).normalize() },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Sky';
    this.mesh.renderOrder = oldLight ? -1000 : 1000;
    this.mesh.matrixAutoUpdate = false;
  }

  update() {
    this.mat.uniforms.uStars.value = mood.stars;
    const age=G.uzur?.state==='waking' ? G.uzur.stateT : -1;
    const clock=G.time.now;
    if(age>=0)this.rupture=clock-age;
    else if(!G.uzur || G.uzur.state==='dormant' || clock<this.rupture)this.rupture=-Infinity;
    const seconds=clock-this.rupture;
    this.mat.uniforms.uRupture.value.w=seconds<18 ? seconds : -1;
  }
}
