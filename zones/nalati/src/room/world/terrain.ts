// Terrain: the 2 m height grid as one mesh, three baked biome masks, and a
// ring of far country (snow range, foothills) so the valley sits in a world.

import * as THREE from 'three';
import { G, GLSL_COMMON, GLSL_GROUND, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { HAND, handGrass } from '../gfx/hand.ts';
import { HAND_TERRAIN_VERT, groundMaps, handTerrainFrag, makeRoadTexture, makeSoilTexture } from './ground-paint.ts';
import { farCrag, rangesFrag } from './ranges.ts';
import { smoothstep } from '../core/math.ts';
import { CELL, GRID_MIN, GRID_N, baseHeight, farForest, farGully, newSurface } from './layout.ts';
import type { Zone } from './layout.ts';

export const MASK_N = 416;
/** Raw mask bytes, kept so vegetation can stamp its shade into them. */
export const maskData: { d2: Uint8Array | null } = { d2: null };

export interface TerrainBuild {
  mesh: THREE.Mesh;
  backdrop: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

/** Bake the height texture and biome masks. Yields so a loading bar can move. */
export function* bakeMaps(zone: Zone): Generator<number> {
  const n = GRID_N;
  const hTex = new THREE.DataTexture(zone.heights, n, n, THREE.RedFormat, THREE.FloatType);
  hTex.magFilter = hTex.minFilter = THREE.NearestFilter;
  hTex.needsUpdate = true;
  G.uHeightTex.value = hTex;
  G.uWorld.value.set(GRID_MIN, 1 / ((n - 1) * CELL), n, CELL);

  const m = MASK_N;
  const d1 = new Uint8Array(m * m * 4);
  const d2 = new Uint8Array(m * m * 4);
  const d3 = new Uint8Array(m * m * 4);
  const s = newSurface();
  const ext = (n - 1) * CELL;
  for (let j = 0; j < m; j++) {
    const z = GRID_MIN + ((j + 0.5) / m) * ext;
    for (let i = 0; i < m; i++) {
      const x = GRID_MIN + ((i + 0.5) / m) * ext;
      zone.surfaceAt(x, z, s);
      const o = (j * m + i) * 4;
      const water = zone.waterDepthAt(x, z) > 0.05 ? 1 : 0;
      d1[o] = Math.max(s.road, s.pad) * 255;
      d1[o + 1] = s.gravel * 255;
      d1[o + 2] = s.rock * 255;
      d1[o + 3] = s.snow * 255;
      d2[o] = s.tall * 255;
      d2[o + 1] = s.flower * 255;
      d2[o + 2] = s.forest * 0.45 * 255;
      d2[o + 3] = s.wet * 255;
      const cover = (1 - Math.max(s.road, s.pad * 0.9)) * (1 - s.gravel) * (1 - s.rock) * (1 - s.snow) * (1 - water) * (1 - s.forest * 0.55);
      d3[o] = s.alpine * 255;
      d3[o + 1] = s.hue * 255;
      d3[o + 2] = s.mound * 255;
      d3[o + 3] = Math.max(0, Math.min(1, cover)) * 255;
    }
    if ((j & 31) === 31) yield j / m;
  }
  const mk = (d: Uint8Array): THREE.DataTexture => {
    const t = new THREE.DataTexture(d, m, m, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  G.uMask1.value = mk(d1);
  G.uMask2.value = mk(d2);
  maskData.d2 = d2;
  G.uMask3.value = mk(d3);
  // the ground pass's maps: the earth's painted detail and the roads' lines (src/world/ground-paint.ts)
  groundMaps.soil = makeSoilTexture(256);
  yield 1;
  const roads = makeRoadTexture(
    (x, z) => zone.roadDistAt(x, z),
    (x, z) => zone.waterDepthAt(x, z),
  );
  for (let r = roads.next(); ; r = roads.next()) {
    if (r.done) {
      groundMaps.road = r.value;
      break;
    }
    yield 1;
  }
}

const TERRAIN_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vWorld = position;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const TERRAIN_FRAG = /* glsl */ `
${GLSL_COMMON}
${GLSL_SHADOW}
${GLSL_LIGHT}
${GLSL_GROUND}
varying vec3 vWorld;
varying vec3 vNormal;
uniform float uGrassRange;
uniform vec4 uHoleA; // xz centre, half extents: cut-outs for the barrow doors
uniform vec4 uHoleB;

void main() {
  vec2 xz = vWorld.xz;
  if (abs(xz.x - uHoleA.x) < uHoleA.z && abs(xz.y - uHoleA.y) < uHoleA.w) discard;
  if (length(xz - uHoleB.xy) < uHoleB.z) discard;
  vec2 uv = worldUv(xz);
  vec4 m1 = texture2D(uMask1, uv);
  vec4 m2 = texture2D(uMask2, uv);
  vec4 m3 = texture2D(uMask3, uv);
  vec3 N = normalize(vNormal);
  float dist = length(vWorld - uCamPos);

  float nBlotch = texture2D(uNoiseTex, xz * 0.013).r;
  float nMid = texture2D(uNoiseTex, xz * 0.06).g;
  float nFine = texture2D(uNoiseTex, xz * 0.33).g;
  float nStreak = texture2D(uNoiseTex, vec2(xz.x * 0.05 + xz.y * 0.021, xz.y * 0.05 - xz.x * 0.021)).b;
  float nn = nBlotch * 0.55 + nMid * 0.45;

  // living ground
  vec3 grass = grassColor(xz, m2, m3, nn);
  float far = smoothstep(uGrassRange * 0.45, uGrassRange * 0.95, dist);
  // near: the soil under the blades, darker; far: the lit canopy itself
  vec3 col = grass * mix(0.84, 1.0, far);
  // far-field wildflower drifts: specks of colour melting into the hills
  float fl = m2.g * smoothstep(0.45, 0.8, nFine + m2.g * 0.35);
  vec3 flCol = mix(hex(250., 208., 62.), hex(168., 104., 214.), smoothstep(0.42, 0.58, m3.g));
  flCol = mix(flCol, hex(244., 242., 236.), smoothstep(0.62, 0.74, m3.g));
  col = mix(col, flCol, fl * 0.5 * far);
  // gust sheen rolling over the far canopy
  float gust = windGust(xz);
  col *= 1.0 + gust * 0.32 * far * m3.a;

  // trodden earth
  float dirtW = smoothstep(0.32, 0.62, m1.r + (nMid - 0.5) * 0.45);
  // a trodden track: pale dust where hooves fall, darker damp earth at the edges
  float worn = smoothstep(0.55, 0.95, m1.r);
  vec3 dirt = mix(hex(120., 92., 66.), hex(186., 156., 116.), nMid * 0.5 + nBlotch * 0.2 + worn * 0.3);
  dirt = mix(dirt, hex(206., 182., 144.), worn * smoothstep(0.4, 0.7, nFine) * 0.5);
  col = mix(col, dirt, dirtW);
  // river stones
  float gravW = smoothstep(0.3, 0.6, m1.g + (nMid - 0.5) * 0.35);
  // pale river stones: an even field of small pebbles, a few darker wet ones
  float peb = texture2D(uNoiseTex, xz * 0.83).g;
  float peb2 = texture2D(uNoiseTex, xz * 2.1 + 0.37).a;
  vec3 grav = mix(hex(176., 172., 166.), hex(214., 208., 196.), peb * 0.6 + nMid * 0.4);
  grav = mix(grav, hex(128., 126., 132.), smoothstep(0.62, 0.74, peb) * 0.55);
  grav *= 0.93 + peb2 * 0.14;
  col = mix(col, grav, gravW);
  // rock: steep ground, violet-grey with warm strata
  float slopeRock = smoothstep(0.6, 0.44, N.y + (nMid - 0.5) * 0.14);
  float rockW = max(smoothstep(0.35, 0.65, m1.b + (nMid - 0.5) * 0.4), slopeRock);
  float strata = texture2D(uNoiseTex, vec2(dot(xz, vec2(0.021, 0.017)), vWorld.y * 0.05)).r;
  vec3 rock = mix(hex(92., 92., 112.), hex(152., 148., 148.), strata * 0.45 + nMid * 0.3 + nBlotch * 0.25);
  rock = mix(rock, hex(120., 132., 96.), smoothstep(0.6, 0.85, nMid) * 0.35 * (1.0 - m1.a)); // lichen
  // cliff faces: the paint goes on across the face, in ledges and blocks (looked up on the face itself: the
  // ground's own noise is smeared down anything this steep, and the wall under Eagle's Tooth ran with drips)
  float steep = smoothstep(0.74, 0.46, N.y);
  vec3 aw = pow(abs(N), vec3(4.0));
  aw /= aw.x + aw.y + aw.z;
  float face = texture2D(uNoiseTex, vWorld.zy * vec2(0.045, 0.1)).g * aw.x + texture2D(uNoiseTex, vWorld.xy * vec2(0.045, 0.1)).g * aw.z + nMid * aw.y;
  float ledge = texture2D(uNoiseTex, vec2(dot(xz, vec2(0.013, 0.011)), vWorld.y * 0.19)).r;
  float block = smoothstep(0.43, 0.57, face * 0.55 + ledge * 0.45);
  rock = mix(rock, mix(hex(78., 76., 104.), hex(170., 160., 154.), block), steep * 0.8);
  rock *= 1.0 - steep * 0.22 * smoothstep(0.55, 0.45, abs(fract(vWorld.y * 0.19 + face * 0.6) - 0.5) * 2.0 + 0.4);
  col = mix(col, rock, rockW);
  // snow
  float snowW = smoothstep(0.35, 0.6, m1.a + (nMid - 0.5) * 0.3) * smoothstep(0.42, 0.62, N.y + (nFine - 0.5) * 0.2);
  col = mix(col, hex(244., 247., 255.), snowW);

  // close-up grain: grit and pebbles that fade out with distance
  float nearK = 1.0 - smoothstep(6.0, 40.0, dist);
  float grit = texture2D(uNoiseTex, xz * 1.7).a * 0.5 + texture2D(uNoiseTex, xz * 0.9).g * 0.5;
  float bareK = max(dirtW, max(gravW, rockW));
  col *= 1.0 + (grit - 0.5) * 0.5 * nearK * bareK;
  float stones = smoothstep(0.72, 0.8, texture2D(uNoiseTex, xz * 0.47 + 0.3).g) * dirtW * (1.0 - gravW);
  col = mix(col, dirt * 1.35, stones * 0.5 * nearK);
  // a rock face stood beside is beds and blocks of stone, not a wash: bedding a pace thick running across the
  // face, each bed its own tone, a dark joint under it and a lit lip over it, broken by upright cracks
  float nearR = (1.0 - smoothstep(14.0, 70.0, dist)) * rockW * (1.0 - snowW);
  float bedN = texture2D(uNoiseTex, vWorld.zy * vec2(0.035, 0.11)).r * aw.x + texture2D(uNoiseTex, vWorld.xy * vec2(0.035, 0.11)).r * aw.z + nMid * aw.y;
  float fineN = texture2D(uNoiseTex, vWorld.zy * vec2(0.9, 1.7) + 0.31).g * aw.x + texture2D(uNoiseTex, vWorld.xy * vec2(0.9, 1.7) + 0.31).g * aw.z + grit * aw.y;
  // (on a slope a rider can walk the beds would be contour lines round every hummock: there the rock is plain)
  float bedK = smoothstep(0.86, 0.6, N.y);
  float bedC = vWorld.y * 0.8 + bedN * 2.6;
  float bedI = floor(bedC);
  float bedF = bedC - bedI;
  float bedTone = fract(sin(bedI * 12.9898) * 43758.5453);
  float joint = smoothstep(0.14, 0.0, bedF) + smoothstep(0.86, 1.0, bedF) * 0.5;
  float lip = smoothstep(0.3, 0.12, bedF) * smoothstep(0.02, 0.12, bedF);
  float upC = dot(vWorld.xz, vec2(0.37, 0.29)) + bedTone * 7.0 + fineN * 0.5;
  float crack = smoothstep(0.045, 0.0, abs(fract(upC) - 0.5)) * step(0.35, bedTone + fineN * 0.4);
  vec3 rockNear = col * (0.8 + mix(0.5, bedTone, bedK) * 0.42) * (1.0 + (fineN - 0.5) * 0.34);
  rockNear = mix(rockNear, rockNear * vec3(1.12, 1.06, 0.96), lip * 0.7 * bedK);
  rockNear *= 1.0 - max(joint * 0.42, crack * 0.36) * bedK;
  col = mix(col, rockNear, nearR * 0.85);

  // rain darkens and glosses bare ground
  float bare = max(dirtW, max(gravW, rockW)) * (1.0 - snowW);
  col *= 1.0 - uWeather.x * 0.3 * bare;

  // detail normal so rock and earth catch light like thick paint
  vec3 Nd = N;
  float e = 0.35;
  float hx = texture2D(uNoiseTex, (xz + vec2(e, 0.0)) * 0.11).g - texture2D(uNoiseTex, (xz - vec2(e, 0.0)) * 0.11).g;
  float hz = texture2D(uNoiseTex, (xz + vec2(0.0, e)) * 0.11).g - texture2D(uNoiseTex, (xz - vec2(0.0, e)) * 0.11).g;
  Nd = normalize(N + vec3(-hx, 0.0, -hz) * (0.5 + rockW * 2.2 * (1.0 - steep * 0.85) + gravW * 1.2) * (1.0 - snowW * 0.7));

  Paint s;
  s.albedo = col;
  s.N = Nd;
  float ndl = dot(N, uSunDir);
  s.shadow = sunShadow(vWorld, ndl) * cloudShadow(vWorld);
  s.ao = 1.0 - m2.b * 0.45;
  s.wrap = mix(0.55, 0.12, max(rockW, max(dirtW * 0.7, gravW * 0.6)));
  s.wrap = mix(s.wrap, 0.35, snowW);
  s.sheen = 0.0;
  s.gloss = uWeather.x * 0.5 * bare + snowW * 0.12;
  vec3 lit = paintLight(s, vWorld);
  gl_FragColor = vec4(applyHaze(lit, vWorld), 1.0);
}`;

const BACK_VERT = /* glsl */ `
attribute float aForest;
attribute float aGully;
attribute float aSky;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vForest;
varying float vGully;
varying float vSky;
void main() {
  vWorld = position;
  vNormal = normal;
  vForest = aForest;
  vGully = aGully;
  vSky = aSky;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

export function buildTerrain(zone: Zone, grassRange: number): TerrainBuild {
  const n = GRID_N;
  const pos = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  const h = zone.heights;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const o = k * 3;
      pos[o] = GRID_MIN + i * CELL;
      pos[o + 1] = h[k];
      pos[o + 2] = GRID_MIN + j * CELL;
      const hl = h[j * n + Math.max(0, i - 1)];
      const hr = h[j * n + Math.min(n - 1, i + 1)];
      const hu = h[Math.max(0, j - 1) * n + i];
      const hd = h[Math.min(n - 1, j + 1) * n + i];
      const nx = hl - hr;
      const nz = hu - hd;
      const ny = 2 * CELL;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nor[o] = nx * inv;
      nor[o + 1] = ny * inv;
      nor[o + 2] = nz * inv;
    }
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      // alternate the diagonal so ridgelines do not show a grain
      if ((i + j) & 1) {
        idx[q++] = a; idx[q++] = c; idx[q++] = b;
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      } else {
        idx[q++] = a; idx[q++] = c; idx[q++] = d;
        idx[q++] = a; idx[q++] = d; idx[q++] = b;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...globalUniforms(),
      // under a hand the ground counts as under blades only as far as that hand's blades go (src/gfx/hand.ts)
      uGrassRange: { value: handGrass()?.range ?? grassRange },
      uHoleA: { value: new THREE.Vector4(9999, 9999, 0, 0) },
      uHoleB: { value: new THREE.Vector4(9999, 9999, 0, 0) },
      uSoilTex: { value: groundMaps.soil },
      uRoadTex: { value: groundMaps.road },
    },
    vertexShader: HAND ? HAND_TERRAIN_VERT : TERRAIN_VERT,
    fragmentShader: HAND ? handTerrainFrag(GLSL_COMMON, GLSL_SHADOW, GLSL_LIGHT, GLSL_GROUND) : TERRAIN_FRAG,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;

  // ---- far country: square rings growing outward
  const per = 144; // points per side
  const rings: number[] = [];
  let sHalf = -GRID_MIN - 3;
  while (sHalf < 9000) {
    rings.push(sHalf);
    // (close out to 3.6 km: the side ranges stand between 2 and 3.5 km, and a summit needs its faces)
    sHalf *= sHalf < 700 ? 1.05 : sHalf < 3600 ? 1.036 : 1.13;
  }
  const loop = per * 4;
  const bp = new Float32Array(rings.length * loop * 3);
  const bf = new Float32Array(rings.length * loop);
  const bgl = new Float32Array(rings.length * loop);
  for (let r = 0; r < rings.length; r++) {
    const sz = rings[r];
    for (let k = 0; k < loop; k++) {
      const side = Math.floor(k / per);
      const t = ((k % per) / per) * 2 - 1;
      let x = 0;
      let z = 0;
      if (side === 0) { x = t * sz; z = -sz; }
      else if (side === 1) { x = sz; z = t * sz; }
      else if (side === 2) { x = -t * sz; z = sz; }
      else { x = -sz; z = -t * sz; }
      const o = (r * loop + k) * 3;
      bp[o] = x;
      // first ring tucks under the zone mesh edge; out on the ranges the crests take crags (ranges.ts)
      const yb = r === 0 ? zone.heightAt(x, z) : baseHeight(x, z);
      const y = r < 3 ? yb : yb + farCrag(x, z, yb) * smoothstep(3, 6, r);
      bp[o + 1] = y - (r === 0 ? 0.8 : r === 1 ? 0.3 : 0);
      bf[r * loop + k] = farForest(x, z, y);
      bgl[r * loop + k] = farGully(x, z);
      bp[o + 2] = z;
    }
  }
  const bi = new Uint32Array((rings.length - 1) * loop * 6);
  q = 0;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < loop; k++) {
      const a = r * loop + k;
      const b = r * loop + ((k + 1) % loop);
      const cc = a + loop;
      const d = b + loop;
      bi[q++] = a; bi[q++] = b; bi[q++] = cc;
      bi[q++] = b; bi[q++] = d; bi[q++] = cc;
    }
  }
  // how open each place is to the sky: over the mean of its four neighbours it is a crest, under it a hollow (the
  // bible 5.1: 0.8 + rise x 0.045 a metre at 26 m, here scaled to the neighbours' own distance)
  const bs = new Float32Array(rings.length * loop);
  for (let r = 0; r < rings.length; r++) {
    for (let k = 0; k < loop; k++) {
      const i = r * loop + k;
      const nb = [r * loop + ((k + 1) % loop), r * loop + ((k + loop - 1) % loop), Math.max(0, r - 1) * loop + k, Math.min(rings.length - 1, r + 1) * loop + k];
      let mean = 0;
      let dist = 0;
      for (const j of nb) {
        mean += bp[j * 3 + 1] / 4;
        dist += Math.hypot(bp[j * 3] - bp[i * 3], bp[j * 3 + 2] - bp[i * 3 + 2]) / 4;
      }
      bs[i] = Math.min(1.12, Math.max(0.5, 0.8 + (bp[i * 3 + 1] - mean) * 0.045 * (26 / Math.max(dist, 1))));
    }
  }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  bgeo.setAttribute('aSky', new THREE.BufferAttribute(bs, 1));
  bgeo.setAttribute('aForest', new THREE.BufferAttribute(bf, 1));
  bgeo.setAttribute('aGully', new THREE.BufferAttribute(bgl, 1));
  bgeo.setIndex(new THREE.BufferAttribute(bi, 1));
  bgeo.computeVertexNormals();
  const bmat = new THREE.ShaderMaterial({ uniforms: globalUniforms(), vertexShader: BACK_VERT, fragmentShader: rangesFrag(GLSL_COMMON, GLSL_LIGHT) });
  const backdrop = new THREE.Mesh(bgeo, bmat);
  backdrop.frustumCulled = false;
  backdrop.matrixAutoUpdate = false;
  backdrop.renderOrder = -10;

  return { mesh, backdrop, material };
}
