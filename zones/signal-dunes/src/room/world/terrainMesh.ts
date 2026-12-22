// Terrain rendering: a geometry clipmap centred on the camera that displaces itself from the
// baked height texture, plus the sand shader (the look of the whole game lives here).

import * as THREE from 'three';
import { sandCombs, sandMinerals } from '../render/sandBed.ts';
import { saltPlates } from '../render/halite.ts';
import { skipCut, tilesFor, VisibleTiles } from '../render/visibility.ts';
import { ReliefBounds } from '../render/reliefBounds.ts';
import { RED_ROAD, TRESTLE_BED } from '../render/redRoad.ts';
import { U, ATMO_PARS } from '../render/atmosphere.ts';
import { GRID_N, rawHeight } from './height.ts';
import type { TerrainData } from './height.ts';
import { SINK_MOUTH } from './sinkMouth.ts';
import { POOL, TOWN, ZONE_HALF } from './zone.ts';

const FAR_N = 384;
const FAR_HALF = 1536; // far height texture covers +-1536 m at 8 m per texel

// ---------------------------------------------------------------------------------------------
// Data textures
// ---------------------------------------------------------------------------------------------

export interface TerrainTextures {
  height: THREE.DataTexture;
  far: THREE.DataTexture;
  normal: THREE.DataTexture;
  splatA: THREE.DataTexture;
  splatB: THREE.DataTexture;
}

export function buildTerrainTextures(t: TerrainData): TerrainTextures {
  const N = GRID_N;
  const height = new THREE.DataTexture(t.heights, N, N, THREE.RedFormat, THREE.FloatType);
  height.minFilter = height.magFilter = THREE.NearestFilter;
  height.needsUpdate = true;

  // Far field (beyond the zone) for the horizon.
  const farData = new Float32Array(FAR_N * FAR_N);
  const cell = (FAR_HALF * 2) / (FAR_N - 1);
  for (let iz = 0; iz < FAR_N; iz++) {
    const z = -FAR_HALF + iz * cell;
    for (let ix = 0; ix < FAR_N; ix++) {
      const x = -FAR_HALF + ix * cell;
      farData[iz * FAR_N + ix] = rawHeight(x, z);
    }
  }
  const far = new THREE.DataTexture(farData, FAR_N, FAR_N, THREE.RedFormat, THREE.FloatType);
  far.minFilter = far.magFilter = THREE.NearestFilter;
  far.needsUpdate = true;

  // Normal (RG), convexity/crest (B), broad ambient occlusion (A).
  const nd = new Uint8Array(N * N * 4);
  const h = t.heights;
  const at = (ix: number, iz: number) => {
    ix = ix < 0 ? 0 : ix > N - 1 ? N - 1 : ix;
    iz = iz < 0 ? 0 : iz > N - 1 ? N - 1 : iz;
    return h[iz * N + ix];
  };
  const cellM = (ZONE_HALF * 2) / (N - 1);
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const dx = (at(ix + 1, iz) - at(ix - 1, iz)) / (2 * cellM);
      const dz = (at(ix, iz + 1) - at(ix, iz - 1)) / (2 * cellM);
      const l = 1 / Math.hypot(dx, 1, dz);
      const c = at(ix, iz);
      // Convexity at ~3 m: positive on crests.
      const r1 = 6;
      const lap1 = c - (at(ix + r1, iz) + at(ix - r1, iz) + at(ix, iz + r1) + at(ix, iz - r1)) / 4;
      // Occlusion at ~14 m: how sunk below the surroundings.
      const r2 = 28;
      const lap2 = (at(ix + r2, iz) + at(ix - r2, iz) + at(ix, iz + r2) + at(ix, iz - r2)
        + at(ix + 20, iz + 20) + at(ix - 20, iz + 20) + at(ix + 20, iz - 20) + at(ix - 20, iz - 20)) / 8 - c;
      const i = (iz * N + ix) * 4;
      nd[i] = Math.max(0, Math.min(255, (-dx * l * 0.5 + 0.5) * 255));
      nd[i + 1] = Math.max(0, Math.min(255, (-dz * l * 0.5 + 0.5) * 255));
      nd[i + 2] = Math.max(0, Math.min(255, (lap1 * 0.9 + 0.5) * 255));
      nd[i + 3] = Math.max(0, Math.min(255, (1 - Math.max(0, lap2) * 0.11) * 255));
    }
  }
  const mk = (data: Uint8Array) => {
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return { height, far, normal: mk(nd), splatA: mk(t.splatA), splatB: mk(t.splatB) };
}

// ---------------------------------------------------------------------------------------------
// GPU bake of the large-scale terrain shadow ("shadow clearance") map.
// For each texel, march toward the sun and record how high above the ground the shadow volume
// reaches (negative = lit with that much margin) and the distance to the occluder.
// ---------------------------------------------------------------------------------------------

const SHADOW_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uHeightTex;
uniform vec3 uSunDir;
float H(vec2 xz) {
  vec2 f = (xz + 250.0) / 500.0 * ${(GRID_N - 1).toFixed(1)};
  f = clamp(f, vec2(0.0), vec2(${(GRID_N - 1.001).toFixed(3)}));
  ivec2 i = ivec2(f);
  vec2 t = f - vec2(i);
  float a = texelFetch(uHeightTex, i, 0).r;
  float b = texelFetch(uHeightTex, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uHeightTex, i + ivec2(0, 1), 0).r;
  float d = texelFetch(uHeightTex, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
void main() {
  vec2 xz = (vUv - 0.5) * 500.0;
  float h0 = H(xz);
  vec2 dir = normalize(uSunDir.xz);
  float tanEl = uSunDir.y / max(length(uSunDir.xz), 1e-3);
  float best = -60.0;
  float bestT = 0.0;
  // Start a little way out and bias down: grazing slopes must not shadow themselves in bands.
  float t = 5.0;
  for (int i = 0; i < 220; i++) {
    vec2 p = xz + dir * t;
    if (abs(p.x) > 250.0 || abs(p.y) > 250.0) break;
    float v = H(p) - t * tanEl - h0 - 0.45;
    if (v > best) { best = v; bestT = t; }
    t += 0.6 + t * 0.013;
  }
  gl_FragColor = vec4(best, bestT, 0.0, 1.0);
}`;

export class TerrainShadowBaker {
  readonly target: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private lastDir = new THREE.Vector3(0, -1, 0);

  constructor(heightTex: THREE.Texture, size = 1024) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: SHADOW_FRAG,
      uniforms: { uHeightTex: { value: heightTex }, uSunDir: { value: new THREE.Vector3() } },
      depthTest: false, depthWrite: false,
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const m = new THREE.Mesh(geo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
    U.uTShadow.value = this.target.texture;
  }

  /** Re-bake if the sun has moved noticeably. Cheap enough to call every frame. */
  update(renderer: THREE.WebGLRenderer, force = false) {
    const sun = U.uSunDir.value;
    if (!force && sun.dot(this.lastDir) > 0.99996) return;
    this.lastDir.copy(sun);
    this.mat.uniforms.uSunDir.value.copy(sun);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(prev);
  }
}

// ---------------------------------------------------------------------------------------------
// Sand shader
// ---------------------------------------------------------------------------------------------

const HEIGHT_FN = /* glsl */ `
uniform sampler2D uHeightTex;
uniform sampler2D uFarTex;
float fetchBilinear(sampler2D tex, vec2 f, float maxI) {
  f = clamp(f, vec2(0.0), vec2(maxI - 0.001));
  ivec2 i = ivec2(f);
  vec2 t = f - vec2(i);
  float a = texelFetch(tex, i, 0).r;
  float b = texelFetch(tex, i + ivec2(1, 0), 0).r;
  float c = texelFetch(tex, i + ivec2(0, 1), 0).r;
  float d = texelFetch(tex, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
float farHeight(vec2 xz) {
  return fetchBilinear(uFarTex, (xz + ${FAR_HALF.toFixed(1)}) / ${(FAR_HALF * 2).toFixed(1)} * ${(FAR_N - 1).toFixed(1)}, ${(FAR_N - 1).toFixed(1)});
}
float zoneHeight(vec2 xz) {
  return fetchBilinear(uHeightTex, (xz + 250.0) / 500.0 * ${(GRID_N - 1).toFixed(1)}, ${(GRID_N - 1).toFixed(1)});
}
// Exact baked heights inside the zone; blends to the coarse far field just outside it.
float terrainHeight(vec2 xz) {
  float o = max(abs(xz.x), abs(xz.y)) - 250.0;
  if (o <= 0.0) return zoneHeight(xz);
  float hz = zoneHeight(clamp(xz, vec2(-250.0), vec2(250.0)));
  return mix(hz, farHeight(xz), smoothstep(0.0, 40.0, o));
}`;

const VERT = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
${HEIGHT_FN}
uniform vec3 uCenter;     // snapped level centre (x, z) + cell size in .y
uniform float uCell;
uniform float uSinkOpen;
uniform sampler2D uTracks;
uniform float uTrackDepth;
uniform vec4 uTrackRect;  // centre x, centre z, size, enabled
varying vec3 vWorld;
varying vec3 vFarN;
varying float vOutside;

void main() {
  vec2 g = position.xz;                 // grid coords in cells, [-64, 64]
  vec2 xz = uCenter.xz + g * uCell;
  // Geomorph the outer band onto the next-coarser grid so levels meet without cracks.
  float d = max(abs(g.x), abs(g.y));
  float k = clamp((d - 50.0) / 9.5, 0.0, 1.0);
  vec2 coarse = floor(xz / (2.0 * uCell) + 0.5) * 2.0 * uCell;
  xz = mix(xz, coarse, k);

  float h = terrainHeight(xz);
  // Keep collision and wind on the original bed. The openwork cover
  // follows that same half-metre survey. Withdraw only the sand below it.
  if(uSinkOpen>0. && uCell<=${SINK_MOUTH.maxCell.toFixed(1)}) {
    vec2 r=xz-vec2(${SINK_MOUTH.x.toFixed(2)},${SINK_MOUTH.z.toFixed(2)});
    float d=dot(r,r);
    const float edgeSq=${SINK_MOUTH.edgeSq.toFixed(2)};
    if(d<edgeSq)h-=${SINK_MOUTH.depth.toFixed(2)}*(1.-smoothstep(4.,edgeSq,d))*smoothstep(.038*d,.674+.038*d,uSinkOpen);
  }
  float o = max(abs(xz.x), abs(xz.y)) - 250.0;
  vOutside = smoothstep(-1.0, 6.0, o);
  vFarN = vec3(0.0, 1.0, 0.0);
  if (o > -8.0) {
    float e = max(uCell * 2.0, 8.0);
    float hx = terrainHeight(xz + vec2(e, 0.0)) - terrainHeight(xz - vec2(e, 0.0));
    float hz = terrainHeight(xz + vec2(0.0, e)) - terrainHeight(xz - vec2(0.0, e));
    vFarN = normalize(vec3(-hx, 2.0 * e, -hz));
  }

  // Footprints / tracks press the sand down near the player.
  if (uTrackRect.w > 0.5) {
    vec2 tuv = (xz - uTrackRect.xy) / uTrackRect.z + 0.5;
    if (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) {
      vec2 ed = min(tuv, 1.0 - tuv);
      float fade = smoothstep(0.0, 0.08, min(ed.x, ed.y));
      h -= texture2D(uTracks, tuv).r * uTrackDepth * fade;
    }
  }

  vec3 wp = vec3(xz.x, h, xz.y);
  vWorld = wp;
  vec4 worldPosition = vec4(wp, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = vec3(0.0, 1.0, 0.0);
  #include <shadowmap_vertex>
}`;

const FRAG = /* glsl */ `
precision highp float;
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${ATMO_PARS}
${RED_ROAD}
uniform sampler2D uNormalTex;
uniform sampler2D uComb;
uniform sampler2D uMinerals;
uniform sampler2D uHalite;
uniform sampler2D uSplatA;
uniform sampler2D uSplatB;
uniform sampler2D uNoiseTex;
uniform sampler2D uTracks;
uniform vec4 uTrackRect;
uniform sampler2D uSleeperScour;
uniform vec4 uSleeperScars[4]; // centre in xz and outward unit vector divided by length
uniform int uSleeperScarCount;
uniform vec3 uColSand;
uniform vec3 uColSandLight;
uniform vec3 uColAsh;
uniform vec3 uColSalt;
uniform vec3 uColRed;
uniform vec3 uColSoil;
uniform vec3 uColScree;
uniform vec3 uColRoad;
uniform vec3 uColRock;
uniform float uSleeperAwake;
varying vec3 vWorld;
varying vec3 vFarN;
varying float vOutside;

void main() {
  vec3 wp = vWorld;
  vec2 uvZ = wp.xz / 500.0 + 0.5;
  float inside = 1.0 - vOutside;
  vec3 V = cameraPosition - wp;
  float dist = length(V);
  V /= dist;

  // ---- macro normal, crest, occlusion, biome weights ----
  vec4 nt = texture2D(uNormalTex, uvZ);
  vec3 N;
  N.xz = nt.rg * 2.0 - 1.0;
  N.y = sqrt(max(1.0 - dot(N.xz, N.xz), 0.0));
  N = normalize(mix(N, vFarN, vOutside));
  float crest = (nt.b * 2.0 - 1.0) * inside;
  float ao = mix(1.0, nt.a, inside);
  vec4 bank = texture2D(uSplatA, uvZ);
  vec4 sA = bank * inside;
  vec4 sB = texture2D(uSplatB, uvZ) * inside;
  float ash = sA.r, salt = sA.g, red = sA.b, soil = sA.a;
  float rock = sB.g, scree = sB.b;
  float roadD = (1.0 - sB.r) * 10.0;

  // ---- wind frame ----
  vec2 w = normalize(uWind.xz);
  vec2 wq = vec2(dot(wp.xz, w), dot(wp.xz, vec2(-w.y, w.x)));
  float slope = 1.0 - N.y;
  float leeFace = smoothstep(0.1, 0.155, slope) * smoothstep(0.1, 0.7, dot(normalize(N.xz + 1e-5), w));

  vec4 n1 = texture2D(uNoiseTex, wp.xz * 0.011);
  vec4 n2 = texture2D(uNoiseTex, wp.xz * 0.053 + 0.31);
  vec4 n3 = texture2D(uNoiseTex, wp.xz * 0.37 + 0.67);

  // The high-res survey ends halfway across this lake. Continue the
  // salt across the join, then wrap it around the actual far contours.
  // The clamped bank excludes low valleys on the other side of the map.
  float waterline = (n1.r-.5)*3.8 + (n2.g-.5)*1.46 + (n3.b-.5)*.37;
  float basin = 1. - smoothstep(-14.34,-9.65,wp.y + waterline);
  float outer = smoothstep(251.,279.,max(wp.x,wp.z));
  salt = mix(bank.g, bank.g*basin, outer);
  salt *= 1.-smoothstep(307.,371.,max(wp.x,wp.z));

  // Settled stone combs and presses the bed. Keep this on world sand at every clipmap level.
  // WakeMesh shares these uniforms and the same fragment shader, even as its surface rises.
  vec3 scar = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uSleeperScarCount) break;
    vec4 mark = uSleeperScars[i];
    vec2 r = wp.xz - mark.xy;
    vec2 uv = vec2(dot(r, vec2(mark.w, -mark.z)) * 1.9 + 0.5, dot(r, mark.zw) + 0.37);
    if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
      scar = max(scar, texture2D(uSleeperScour, uv).rgb);
    }
  }
  scar *= inside * (1.0 - 0.88 * rock) * smoothstep(0.55, 0.88, N.y);

  float roadEdge = 3.2 + (n2.r - 0.5) * 2.2 + (n3.g - 0.5) * 0.8;
  float road = (1.0 - smoothstep(roadEdge - 0.7, roadEdge + 0.5, roadD)) * inside;
  float sandy = (1.0 - salt) * (1.0 - rock) * (1.0 - road * 0.85) * (1.0 - soil * 0.55);

  // Broad and fine windrows. Low gusts can scour around a knot of rock.
  // The wind frame never scrolls so a foot can stay planted on its marks.
  vec2 crossWind = vec2(-w.y,w.x);
  vec2 wrap = wq + (n1.rg-.5)*6.4 + (n2.gr-.5)*.93;
  vec4 comb = texture2D(uComb,wrap/vec2(10.8,14.7));
  vec4 broad = texture2D(uComb,wrap*vec2(.026,-.021)+.127);
  float silky = 1.-.87*leeFace;
  float rippleMask = silky * (1.-salt) * (1.-rock) * (1.-soil*.88)
      * (1.-road*.91) * (1.-scree*.71) * (.3+.7*smoothstep(.32,.74,n1.b+n2.r*.23));
  rippleMask *= 1.0 - scar.r * 0.83;
  float rip = mix(.51,1.24,smoothstep(.23,.73,n2.a));
  vec2 bed = ((comb.rg-.5)*vec2(3.53,2.35)*rip + (broad.rg-.5)*vec2(1.65,-1.24))*rippleMask;
  vec2 sandSlope = w*bed.x + crossWind*bed.y;
  // Light and dark fragments collect in pockets. Fine grain continues across
  // a trodden road, but the larger clasts are pushed to the hard shoulders.
  float scuff = smoothstep(.39,.76,n1.g*.44+n2.b*.49+n3.r*.24);
  // Cart wheels and the sweep of the reed broom push the loose lag
  // away from the market. Shadows here receive light from warm clay.
  float town=soil*(1.-smoothstep(32.,49.,length(wp.xz-vec2(${TOWN.x.toFixed(3)},${TOWN.z.toFixed(3)}))));
  float poolR=length(wp.xz-vec2(${POOL.x.toFixed(3)},${POOL.z.toFixed(3)}));
  float tide=wp.y-(${POOL.waterY})+.31*(n2.a-.53)+.119*(n3.r-.46);
  float apron=1.-smoothstep(10.7,13.9,poolR);
  float damp=apron*(1.-smoothstep(.048,.36,tide));
  float lag = clamp((scuff*scuff*.43 + scree*.84 + soil*.75 + rock*.84 + red*.42)
    + .57*smoothstep(1.82,2.68,roadD)*(1.-smoothstep(3.25,4.1,roadD))-.22*crest-.23*leeFace,0.,1.);
  lag*=1.-town*(.73-.46*smoothstep(.56,.8,n2.a*.61+n3.g*.58));
  vec4 gravel = texture2D(uMinerals,wp.xz*.085+(n2.bg-.5)*.19);
  vec4 grains = texture2D(uMinerals,wp.zx*.391+(n3.gr-.5)*.059);
  vec4 quartz = texture2D(uMinerals,mat2(.93,-.37,.37,.93)*wp.xz*1.41);
  float nearK = 1.-smoothstep(4.,23.,dist);
  float dry = 1.-salt*.72;
  vec2 rough = ((gravel.rg-.5)*lag*1.78+(grains.gr-.5)*(.54+lag*1.29)
    +(quartz.rg-.5)*nearK*.91)*dry*(1.-leeFace*.48);
  rough*=1.-town*.21;
  vec3 Nd = normalize(N - vec3(sandSlope.x+rough.x,0.,sandSlope.y+rough.y));
  float sunward = clamp(dot(N,uSunDir)*2.5,0.,1.);
  float scour = (comb.a-.36)*rippleMask;
  float cavity = (1.-comb.b)*rippleMask*1.67+(1.-broad.b)*rippleMask*.81
     +(1.-gravel.b)*lag*1.46+(1.-grains.b)*(.53+.75*lag);
  float toneGrain = (gravel.a-.51)*lag+(grains.a-.51)*(.73+lag*.37)
     +(quartz.a-.51)*nearK*.73;

  toneGrain*=1.-.39*town;
  cavity*=1.-.36*town;
  // ---- tracks ----
  float track = 0.0;
  if (uTrackRect.w > 0.5) {
    vec2 tuv = (wp.xz - uTrackRect.xy) / uTrackRect.z + 0.5;
    if (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) {
      vec2 ed = min(tuv, 1.0 - tuv);
      float fade = smoothstep(0.0, 0.08, min(ed.x, ed.y));
      float e = 1.0 / float(textureSize(uTracks,0).x);
      float tc = texture2D(uTracks, tuv).r;
      float tx = texture2D(uTracks, tuv + vec2(e, 0.0)).r - texture2D(uTracks, tuv - vec2(e, 0.0)).r;
      float tz = texture2D(uTracks, tuv + vec2(0.0, e)).r - texture2D(uTracks, tuv - vec2(0.0, e)).r;
      track = tc * fade;
      Nd = normalize(mix(Nd,N,track*.76) + vec3(tx, 0.0, tz) * .69 * fade);
    }
  }

  // ---- albedo ----
  float tone = n1.r * 0.6 + n2.b * 0.4;
  vec3 sand = mix(uColSand, uColSandLight, clamp(tone * 0.9 + crest * 1.6 + 0.1, 0.0, 1.0));
  // slip faces: smooth, slightly paler, with faint avalanche tongues running down the face
  float tongues = texture2D(uNoiseTex, vec2(wq.x * 0.035, wq.y * 0.62)).g;
  sand = mix(sand, sand * (0.93 + tongues * 0.2), leeFace);
  vec3 alb = sand;
  vec3 ashC = uColAsh * (0.82 + tone * 0.4);
  alb = mix(alb, ashC, ash);
  vec3 redC = mix(uColRed, uColRock, smoothstep(0.35, 0.75, n2.r + slope * 1.5)) * (0.85 + tone * 0.3);
  alb = mix(alb, redC, red);
  vec3 screeC = uColScree * (0.7 + n3.a * 0.5 + n2.g * 0.2);
  alb = mix(alb, screeC, scree * (0.75 + 0.25 * n3.r));
  // town ground: packed earth, cracked where it dried, pebbled, with sand blown into the low spots
  if (soil > 0.01) {
    vec4 n4 = texture2D(uNoiseTex, wp.xz * 0.53);
    float crack = (1.0 - smoothstep(.002, .041, abs(n4.g-.5+.09*(gravel.g-.5)))) * smoothstep(.22,.62,n2.g);
    float pebble = smoothstep(0.6, 0.68, n4.b * n3.r * 2.0);
    vec3 soilC = uColSoil * (0.9 + tone * 0.4);
    soilC = mix(soilC, soilC * 0.5, crack * 0.75);
    soilC = mix(soilC, soilC * 1.4 + 0.02, pebble);
    float drift = smoothstep(0.48, 0.7, n1.g + n2.r * 0.3);
    alb = mix(alb, soilC, soil * (0.9 - 0.55 * drift));
    // Unfired earth and powder abrade into long thin bands, with a few
    // pale fossil chips still visible in the trodden surface.
    float seep=(1.-smoothstep(.012,.061,abs(.22-tide)))*apron;
    float ochre=smoothstep(.28,.76,.63*n2.g+.26*n1.r+.21*n3.a);
    vec3 clay=mix(vec3(.341,.176,.078),vec3(.547,.357,.189),ochre);
    vec3 mud=clay*(.68+.53*n4.g+.37*(n3.b-.44)-.45*crack);
    mud+=vec3(.18,.123,.075)*smoothstep(.62,.77,n4.b*.55+n3.r*.51)*pebble;
    mud*=mix(vec3(1.),vec3(.34,.395,.406),damp);
    mud=mix(mud,mud*vec3(.63,.98,.54),smoothstep(.34,.7,n3.g)*damp);
    float mineralK=smoothstep(.41,.66,n4.b*.32+gravel.a*.39+n2.b*.46);
    float lay=abs(fract((tide+n3.g*.062)*8.)-.5);
    float seam=1.-smoothstep(.012,.134,lay);
    mud*=1.-apron*mineralK*(.13+.36*seam)*(1.-smoothstep(.06,.69,abs(tide-.3)));
    mud+=vec3(.125,.104,.071)*seep*(.19+n4.a)*mineralK;
    alb=mix(alb,mud,town*(.92-.35*drift));
  }

  // rock massif tops: banded stone with sand collecting on the flats
  if (rock > 0.01) {
    float band = sin(wp.y * 1.9 + n2.r * 4.0) * 0.5 + 0.5;
    vec3 rc = mix(uColRock * 0.72, uColRock * 1.15, band) * (0.8 + n3.g * 0.4);
    float dust = smoothstep(0.5, 0.8, N.y + (n3.b - 0.5) * 0.3) * 0.75;
    rc = mix(rc, sand, dust);
    alb = mix(alb, rc, rock);
  }

  // Dry, raised plates. The Mirror still holds a film over their low
  // centres. At the shore, last season's brine stains lie in long bands.
  float gloss = 0.0;
  vec2 saltUV = wp.xz/9.71 + (n1.rg-.5)*.25 + (n2.gr-.5)*.051 + (n3.bg-.5)*.006;
  vec2 saltDx = dFdx(saltUV), saltDy = dFdy(saltUV);
  if (salt > 0.01) {
    vec4 halite = textureGrad(uHalite,saltUV,saltDx,saltDy);
    // The crust has two ages. After a broad plate cracks it starts to
    // fill with windblown fines. A later, finer set of fractures takes
    // the exposed edges. Only a few reach the dark silt underneath.
    mat2 recut=mat2(2.43,-2.86,2.86,2.43);
    vec4 chips = textureGrad(uHalite,recut*saltUV+.419,recut*saltDx,recut*saltDy);
    float powder = .51*n1.g+.35*n2.r+.42*(n3.g-.44)+.25*(grains.a-.46);
    float cover = smoothstep(.24,.61,powder);
    float raw = mix(.15,1.,smoothstep(.41,.72,n2.b+n3.r*.23));
    float seam = (1.-smoothstep(.017,.29,halite.a))*mix(1.,.16,cover);
    float flake = (1.-smoothstep(.02,.21,chips.a))*smoothstep(.41,.74,n2.g+n3.b*.27);
    float precip = smoothstep(.47,.84,halite.a)*(.98-.66*cover)+.44*smoothstep(.52,.84,chips.a);
    float panY = wp.y + 15. + waterline*.58 + (n1.g-.5)*2.35;
    float bath = length((wp.xz-vec2(150.,132.))*vec2(.92,1.17));
    float mirror = 1.-smoothstep(11.,24.,bath + 4.8*waterline);
    float flood = max(.55*smoothstep(.48,.74,n1.g-.21*panY),mirror);
    float fill = (1.-smoothstep(.44,.79,halite.a+(chips.a-.5)*.29))*flood;
    float ledge = smoothstep(.34,1.42,panY) + .28*smoothstep(-.65,.2,panY);
    float brine = smoothstep(.79,1.16,ledge+.43*n2.g);
    float rim = 1.-smoothstep(.12,.86,abs(panY-.76));
    vec3 sc = uColSalt*(.78+.16*tone+.17*(halite.a-.41)+.12*(chips.a-.43)
         +.23*(grains.a-.52)+.19*(n2.r-.53));
    sc *= mix(vec3(1.),vec3(.61,.74,.80),fill);
    sc *= mix(vec3(1.),vec3(.58,.46,.39),brine*.75+rim*.26);
    sc += precip*vec3(.27,.265,.24) + .036*rim;
    sc *= mix(vec3(1.),vec3(.44,.33,.25),raw*seam);
    sc *= mix(.55+.32*cover,1.,halite.b)*mix(.78,1.,chips.b)*(1.-.26*flake);
    sc *= mix(vec3(1.),vec3(.89,.79,.67),cover*.66*(1.-fill));
    alb = mix(alb, sc, salt);
    vec2 saltSlope = (halite.rg-.5)*(3.65-2.42*cover)
      + (chips.rg-.5)*mat2(.65,-.76,.76,.65)*(1.09+.61*raw)
      + (quartz.rg-.5)*.91 + (grains.rg-.5)*.66;
    vec3 beds = normalize(N - vec3(saltSlope.x,0.,saltSlope.y)*(1.-.87*fill));
    Nd = normalize(mix(Nd,beds,salt));
    gloss = salt * (.16 + .78*fill) * (1.-seam*.91);
  }

  // Warm grit under the gate. Keep the crown hard, with scattered
  // pieces on both shoulders even where the road edge breaks up.
  float narrows = redRoad(wp);
  float shoulder = smoothstep(.91,2.72,roadD + (n2.g-.5)*.6 + (gravel.a-.5)*.46);
  cavity *= 1.-narrows*.49;
  toneGrain *= 1.-narrows*.29;
  alb = mix(alb,vec3(.39,.191,.103)*(.68+.61*n2.b),narrows*.74);

  // road: packed bed, half-buried flagstones, wheel ruts
  if (road > 0.01) {
    vec2 rp = wp.xz * 2.1 + (n3.rg - 0.5) * 0.5;
    vec2 ip = floor(rp);
    vec2 fp = fract(rp);
    float f1 = 8.0, f2 = 8.0; float id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h2 = fract(sin(vec2(dot(ip + o, vec2(127.1, 311.7)), dot(ip + o, vec2(269.5, 183.3)))) * 43758.5453);
      float dd = length(o + h2 * 0.8 - fp);
      if (dd < f1) { f2 = f1; f1 = dd; id = h2.x; } else if (dd < f2) { f2 = dd; }
    }
    float gap = smoothstep(0.0, 0.1, f2 - f1);
    float stoneK = step(0.45, id) * smoothstep(0.5, 0.66, n2.a + (1.0 - roadD / 3.4) * 0.2) * (1.0 - smoothstep(30.0, 90.0, dist) * 0.6);
    vec3 stone = mix(sand, uColRoad, 0.55) * (0.8 + id * 0.3) * (0.82 + 0.18 * gap);
    vec3 bed = mix(sand * 0.84, uColRoad * 0.8, 0.3);
    float ruts = (1.0 - smoothstep(0.1, 0.42, abs(roadD - 1.15))) * 0.16;
    vec3 rc = mix(bed * (1.0 - ruts), stone, stoneK * gap);
    float rut = abs(roadD-1.12+(n2.r-.5)*.26+(grains.a-.5)*.071);
    vec3 ochre = mix(vec3(.615,.341,.168),vec3(.38,.167,.076),shoulder);
    ochre *= .86+.25*n2.a+.19*(n3.b-.5)-.22*(1.-smoothstep(.02,.155,rut));
    ochre *= 1.+.11*smoothstep(.56,.72,n2.b)*(1.-smoothstep(.02,.101,abs(rut-.204)));
    rc = mix(rc,ochre*(.86+.14*gap)*mix(1.,.58+.69*id,stoneK),narrows);
    alb = mix(alb, rc, road);
    Nd = normalize(mix(Nd, normalize(N + vec3(0.0)), road * 0.6));
  }

  ${TRESTLE_BED}

  // wind-driven sand skimming over the surface (never still)
  float f1w = texture2D(uNoiseTex, vec2(wq.x * 0.011 - uTime * 0.085, wq.y * 0.09)).r;
  float f2w = texture2D(uNoiseTex, vec2(wq.x * 0.029 - uTime * 0.19, wq.y * 0.31) + 0.3).g;
  float f3w = texture2D(uNoiseTex, vec2(wq.x * 0.08 - uTime * 0.46, wq.y * 1.1) + 0.6).b;
  float wisp = smoothstep(0.5, 0.82, f1w * 0.5 + f2w * 0.32 + f3w * 0.18 + crest * 0.5 + uWind.y * 0.16 - 0.08);
  wisp *= (0.35 + uWind.y) * (1.0 - leeFace * 0.6) * (sandy * (1.0 - scree) + salt * 0.5 + road * 0.5);
  alb = mix(alb, alb * 1.16 + vec3(0.05, 0.04, 0.03), wisp * 0.55);

  float sediment = mix(.72,1.,sandy);
  float deposit = (n1.b-.5)*.32+(n2.g-.5)*.38+(n3.g-.5)*.15;
  float grainValue = clamp(.956+scour*.33+toneGrain*dry+deposit*sediment,.35,1.7);
  alb *= grainValue * (1.-.22*track) * mix(.88,1.,ao);
  alb *= mix(vec3(1.),vec3(.81,.74,.72),sandy*lag);
  alb *= mix(vec3(1.),vec3(.55,.48,.49),clamp(cavity,0.,.89));
  alb *= mix(vec3(1.),vec3(1.02,.897,.846),sandy);
  alb *= mix(vec3(1.0), vec3(0.66, 0.57, 0.51), scar.r * (0.82 + 0.18 * n3.r));
  alb *= 1.0 + scar.g * (0.26 + 0.29 * n3.g) - scar.b * 0.28;
  Nd = normalize(mix(Nd, N, scar.r * 0.62));


  // ---- lighting ----
  vec3 L = uSunDir;
  // Flattened normal gives the crisp terminator that makes dunes read as dunes.
  vec3 Ns = normalize(Nd * vec3(1.0, 0.88, 1.0));
  float ndl = max(dot(Ns, L), 0.0);
  float shNear = getShadowMask();
  float sh = min(shNear, surfaceShadow(wp,N,wp.y));
  vec3 amb = atmoAmbient(Nd) * (0.60 + 0.43 * ao);
  amb *= mix(vec3(1.),vec3(.88,.86,1.036),sandy*(1.-sunward*sh));
  // bounce: shadowed faces that look toward sunlit sand pick up warm fill
  amb += uSunColor * uColSand * 0.05 * (1.0 - sh) * max(dot(Nd, -L * vec3(1.0, 0.0, 1.0)) * 0.5 + 0.5, 0.0);
  // The warm underlight survives a stall roof, but goes with the day.
  amb+=uSunColor*vec3(.108,.044,.019)*narrows*(1.-sh*sunward)*(.36+.64*ao);
  amb+=uSunColor*vec3(.093,.047,.026)*town*(1.-sh*sunward)*(.44+.56*ao);
  vec3 col = alb * (uSunColor * ndl * sh + amb);

  vec3 Hh = normalize(L + V);
  float ndh = max(dot(Nd, Hh), 0.0);
  float ndv = max(dot(Nd, V), 0.0);
  float fres = pow(1.0 - ndv, 4.0);
  // The dry bed has a dull, broad lobe. Bright mica sits at a fixed point
  // on the surface and glances only when its facet turns toward the eye.
  float spec = pow(ndh,18.)*.019 + pow(ndh,84.)*(.016+.081*fres);
  col+=damp*(uSunColor*sh*(.012+.25*pow(ndh,51.))+uAmbSky*(.018+.091*fres));
  float flake = smoothstep(.79,.93,quartz.a)*.77+smoothstep(.845,.93,grains.a)*.54;
  float glit = flake*pow(ndh,10.)*(.45+.55*nearK);
  col += uSunColor * (spec + glit) * sh * (sandy * (1.0 - ash * 0.4) + salt) * (1.0 - track * 0.7);
  // powdery rim: fine sand forward-scatters at grazing angles
  float back = max(dot(-V, L), 0.0);
  col += alb * uSunColor * fres * (.034 + .17 * back * back) * (0.2 + 0.8 * sh) * sandy;
  col += alb * uAmbSky * fres * .16;
  col += uSunColor * rippleMask * max(0.,comb.a-.6) * (.04+.22*fres) * sh;

  // salt pan mirror: the sky lies down on it
  if (gloss > 0.01) {
    vec3 R = reflect(-V, normalize(mix(Nd, vec3(0.0, 1.0, 0.0), 0.85)));
    float rh = max(R.y, 0.0);
    vec3 skyR = mix(uSkyHorizon, uSkyZenith, pow(rh, 0.5));
    float sd = max(dot(R, L), 0.0);
    skyR += uSunColor * (pow(sd, 90.0) * 1.5 + pow(sd, 900.0) * 9.0) * sh;
    float fr = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    col = mix(col, skyR, fr * gloss * 0.85);
  }

  // Close to the ring, soot follows the salt and quartz relief. The
  // ground and the courier share the same warm light and visibility.
  if(uHearthCount+uOilCount>0) {
    float pit=1.;
    for(int i=0;i<2;i++){
      if(i>=uHearthCount)break;
      vec3 d=wp-uHearth[i].xyz+vec3(0.,.54,0.);
      float soot=smoothstep(.35,1.22,length(d)+(n3.b-.5)*.5);
      pit*=mix(.076,1.,soot);
    }
    col*=pit;
    col+=firelight(wp,Nd)*alb*pit*(.87+.11*ao);
  }
  col *= footsteps(wp);
  col = atmoFog(col, wp);
  gl_FragColor = vec4(col, 1.0);
}`;

const srgb = (hex: number) => new THREE.Color(hex);

export class TerrainMesh {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  readonly textures: TerrainTextures;
  private levels: { mesh: THREE.Mesh; cell: number; center: THREE.Vector3 }[] = [];
  private readonly sleeperScars = Array.from({ length: 4 }, () => new THREE.Vector4());
  readonly trackRect = new THREE.Vector4(0, 0, 64, 0);

  contact(rig: {group: THREE.Group, body: {bones: {footL: THREE.Bone, footR: THREE.Bone}}}) {
    const {uLeftHeel:l,uRightHeel:r,uLeftToe:lt,uRightToe:rt}=U;
    if (!rig.group.visible || skipCut('heel')) {
      l.value.y = r.value.y = lt.value.y = rt.value.y = -999;
      return;
    }
    const b = rig.body.bones;
    l.value.set(0,-.075,.028).applyMatrix4(b.footL.matrixWorld);
    r.value.set(0,-.075,.028).applyMatrix4(b.footR.matrixWorld);
    lt.value.set(0,-.071,-.155).applyMatrix4(b.footL.matrixWorld);
    rt.value.set(0,-.071,-.155).applyMatrix4(b.footR.matrixWorld);
  }

  constructor(t: TerrainData, noiseTex: THREE.Texture) {
    this.textures = buildTerrainTextures(t);
    U.uHeightTex.value = this.textures.height;
    U.uNoiseTex.value = noiseTex;

    const uniforms: Record<string, THREE.IUniform> = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...U,
      uFarTex: { value: this.textures.far },
      uNormalTex: { value: this.textures.normal },
      uSplatA: { value: this.textures.splatA },
      uSplatB: { value: this.textures.splatB },
      // Half-metre clipmap vertices cannot resolve the sole. Keep its broad
      // depression shallow and resolve the actual edge in the shading normal.
      uTrackDepth: { value: .008 },
      uTracks: { value: null },
      uComb: { value: sandCombs() },
      uHalite: { value: saltPlates() },
      uMinerals: { value: sandMinerals() },
      uTrackRect: { value: this.trackRect },
      uSleeperScour: { value: null },
      uSleeperScars: { value: this.sleeperScars },
      uSleeperScarCount: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uCell: { value: 1 },
      uSinkOpen: { value: 0 },
      uColSand: { value: srgb(0xc69a6a) },
      uColSandLight: { value: srgb(0xdcb888) },
      uColAsh: { value: srgb(0x574a4c) },
      uColSalt: { value: srgb(0xece6da) },
      uColRed: { value: srgb(0xbb7a52) },
      uColSoil: { value: srgb(0x7a5a3a) },
      uColScree: { value: srgb(0x8f7a66) },
      uColRoad: { value: srgb(0xc9a47a) },
      uColRock: { value: srgb(0xa86a4c) },
      uSleeperAwake: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      lights: true,
      fog: false,
    });

    const M = 64;
    const full = makeGrid(M, 0);
    const ring = makeGrid(M, 31);
    const tables = skipCut('rings') ? null : [full,ring].map(g => tilesFor(g,10,1.1));
    const relief = tables && !skipCut('relief') && new ReliefBounds(
      t.heights, this.textures.far.image.data!, ZONE_HALF, FAR_HALF, SINK_MOUTH
    );
    const levelCount = 7;
    for (let l = 0; l < levelCount; l++) {
      const cell = 0.5 * Math.pow(2, l);
      const base = l === 0 ? full : ring;
      // Share the index list. Each ring has its own snap and elevation range.
      const table = tables?.[l===0?0:1];
      const tiles = table?.tiles.map(tile => {
        const bounds = tile.bounds.clone();
        bounds.min.y = -128; bounds.max.y = 360;
        return {...tile,bounds};
      });
      const visible = table && tiles && new VisibleTiles({source:table.source,tiles});
      let snappedX = Infinity, snappedZ = Infinity;
      // Allocate the same number of geometry UUIDs for the uncut reference. The review
      // harness seeds Math.random and later actors otherwise start at a different gait.
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', base.attributes.position);
      geometry.setIndex(visible ? visible.attribute : base.index);
      const matrix = new THREE.Matrix4().makeScale(cell,1,cell);
      const mesh = new THREE.Mesh(geometry,this.material);
      mesh.name = 'Sand • ' + cell + ' m';
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      const center = new THREE.Vector3();
      mesh.onBeforeRender = (_r,_s,camera) => {
        if (visible) {
          if (relief && tiles && (center.x!==snappedX || center.z!==snappedZ)) {
            snappedX = center.x; snappedZ = center.z;
            for (const tile of tiles) relief.fit(tile.bounds,snappedX,snappedZ,cell);
          }
          visible.select(camera,matrix.setPosition(center));
          geometry.setDrawRange(0,visible.count);
        }
        this.material.uniforms.uCenter.value.copy(center);
        this.material.uniforms.uCell.value = cell;
        this.material.uniformsNeedUpdate = true;
      };
      mesh.renderOrder = -10 + l;
      this.levels.push({ mesh, cell, center });
      this.group.add(mesh);
    }
  }

  setTracks(tex: THREE.Texture | null) {
    this.material.uniforms.uTracks.value = tex;
    this.trackRect.w = tex ? 1 : 0;
  }

  setSleeperScars(scars: readonly { x: number; z: number; angle: number; rear: boolean }[], map?: THREE.Texture) {
    const count = map ? Math.min(scars.length, this.sleeperScars.length) : 0;
    for (let i = 0; i < count; i++) {
      const { x, z, angle, rear } = scars[i];
      const length = rear ? 17.5 : 14;
      this.sleeperScars[i].set(x, z, Math.sin(angle) / length, Math.cos(angle) / length);
    }
    this.material.uniforms.uSleeperScour.value = map ?? null;
    this.material.uniforms.uSleeperScarCount.value = count;
  }

  /** Re-centre the clipmap rings on the camera. */
  update(camPos: THREE.Vector3, sinkDraw=0) {
    this.material.uniforms.uSinkOpen.value=sinkDraw;
    for (const lv of this.levels) {
      const snap = lv.cell * 2;
      lv.center.set(Math.floor(camPos.x / snap) * snap, 0, Math.floor(camPos.z / snap) * snap);
    }
  }
}

/** Grid of (2M)^2 quads in cell units centred on 0, optionally with a square hole of half-size `hole` (in coarse = 2-cell units). */
function makeGrid(M: number, hole: number): THREE.BufferGeometry {
  const n = M * 2 + 1;
  const pos = new Float32Array(n * n * 3);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = (z * n + x) * 3;
      pos[i] = x - M;
      pos[i + 1] = 0;
      pos[i + 2] = z - M;
    }
  }
  const idx: number[] = [];
  // The hole is expressed in this ring's own cells: the inner level covers +-32 of these cells.
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      if (hole > 0) {
        const cx = x - M;
        const cz = z - M;
        if (cx >= -hole && cx < hole && cz >= -hole && cz < hole) continue;
      }
      const a = z * n + x;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}
