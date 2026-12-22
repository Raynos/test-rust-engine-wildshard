// Water: the braided glacial river, the stream down Snow Lotus Valley with its
// waterfall, the cirque lake and the plateau tarn. One shader; depth comes from
// the terrain height texture so shallows, foam lines and gravel bars are free.
//
// The zone remaster's water pass (docs/REMASTER-ZONE.md, 9), against real photos of Tian Shan water (the Kunes
// at Gongnaisi, the Chilik, Kolsai, Big Almaty) and a painterly-shaded game's shores: the river is the Kunes'
// grey jade, milky enough to hide its bed in half a metre; the cirque lake is dark and clear and a mirror of its
// slopes; the tarn is glacial turquoise. The bed shows through the shallows. The surface mirrors the sky and,
// marched over the height map, the land (the phone sees the sky alone). Where the bed rises under running water
// it breaks white.

import * as THREE from 'three';
import { GLSL_COMMON, GLSL_GROUND, GLSL_HEIGHT, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { LAKE, LAKE_Y, STREAM, TARN, WATER_Y } from './layout.ts';
import type { Zone } from './layout.ts';

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec2 vFlow;
varying float vAlong;
varying float vAcross;
attribute vec3 aFlow; // xz flow direction, y distance along (the fall: x across -1..1, y metres fallen, z 0 at the lip to 1 at the foot)
attribute float aAcross; // the stream ribbon only: metres across it from its middle (the hand's strokes are laid by it)
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vFlow = aFlow.xz;
  vAlong = aFlow.y;
  vAcross = aAcross;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FRAG = /* glsl */ `
${GLSL_COMMON}
${GLSL_HEIGHT}
${GLSL_GROUND}
${GLSL_SHADOW}
${GLSL_LIGHT}
varying vec3 vWorld;
varying vec2 vFlow;
varying float vAlong;
varying float vAcross;
uniform float uMode;   // 0 still/level plane (depth from terrain), 1 ribbon (stream), 2 waterfall sheet
uniform vec3 uShallow; // the water's own colour where it is shallow (the light it scatters back)
uniform vec3 uDeep;    // and where it is deep
uniform float uClear;  // how fast it hides the bed: 1/m (a milky glacial river is high, a clear lake low)
uniform float uSpeed;
uniform vec3 uBasin;   // still water only: centre x, z and radius of the basin it lies in (radius 0: unbounded)
uniform vec2 uTier;    // x: steps the reflection is marched over the land (0: the sky alone), y: the fine ripples (0 or 1)

// three octaves of ripple riding the flow, as a slope (rise over run in the flow's frame): the noise's soft blotches
// (its r: four to thirty-two waves a tile), the long swell metres across, the shorter ones fading with distance as
// they would shimmer
float rip(vec2 uv) { return texture2D(uNoiseTex, uv).r; }
vec2 octave(vec2 uv, vec2 k) {
  float e = 2.0 / 256.0, h = rip(uv);
  return vec2(rip(uv + vec2(e, 0.0)) - h, rip(uv + vec2(0.0, e)) - h) / e * k;
}
vec2 ripple(vec2 fc, float t, float dist, float fine) {
  vec2 g = octave(fc * vec2(0.03, 0.05) - vec2(t * 0.1, 0.0), vec2(0.03, 0.05));
  g += octave(fc * vec2(0.09, 0.13) - vec2(t * 0.24, t * 0.02) + 0.41, vec2(0.09, 0.13)) * 0.5 * (1.0 - smoothstep(25.0, 90.0, dist));
  if (fine > 0.0) g += octave(fc * vec2(0.27, 0.33) - vec2(t * 0.5, -t * 0.04) + 0.17, vec2(0.27, 0.33)) * 0.22 * (1.0 - smoothstep(8.0, 30.0, dist));
  return g;
}

// what the water mirrors: the sky's dome (the haze at the horizon, the sky's blue above, the sun's glare), and the
// land where the mirrored ray meets it first (the far bank, the hill over the lake), dark and hazed as it stands
vec3 mirror(vec3 P, vec3 R) {
  vec3 sky = mix(uFogColor * 0.9, uAmbSky * 1.15, saturate(R.y * 1.6));
  // the clouds overhead, where the mirrored ray meets their deck
  vec2 deck = P.xz + R.xz * ((420.0 - P.y) / max(R.y, 0.06));
  vec3 cloud = vec3(0.92) * (uSunColor * 0.55 + uAmbSky * 0.7);
  sky = mix(sky, cloud, cloudField(deck) * 0.85 * saturate(R.y * 6.0));
  sky = mix(sky, uFogSun, pow(saturate(dot(R, uSunDir)), 8.0) * 0.55);
  int steps = int(uTier.x);
  if (steps == 0 || R.y <= 0.0) return sky;
  float s = 1.5;
  for (int i = 0; i < 10; i++) {
    if (i >= steps) break;
    vec3 q = P + R * s;
    vec2 uv = worldUv(q.xz);
    vec4 m2 = texture2D(uMask2, uv);
    float g = terrainHeight(q.xz);
    // (the wood stands on its floor: a spruce's height over the forest floor's mask)
    float wood = smoothstep(0.3, 0.7, m2.b);
    if (g + wood * 14.0 > q.y) {
      // the bank: its grass, or the spruce, in their own shade and the sky's light, a little sun on its top
      vec3 albedo = mix(grassColor(q.xz, m2, texture2D(uMask3, uv), 0.4) * 0.8, hex(26., 46., 34.), wood);
      // (seen from the water the bank's face is mostly its side, turned from the sky: lit as a slope, a wood as a mass)
      Surface b = surface(albedo, normalize(vec3(-R.x, 1.2, -R.z)));
      b.wrap = wood * 0.5;
      b.ao = mix(1.0, 0.6, wood);
      b.shadow = cloudShadow(q);
      return applyHaze(lightSurface(b, q), q);
    }
    s *= 1.75;
  }
  return sky;
}

void main() {
  vec2 xz = vWorld.xz;
  float depth = 1.0;
  if (uMode < 0.5) {
    depth = vWorld.y - terrainHeight(xz);
    if (depth < 0.0) discard;
    // past the lip of its bowl the hill falls away under the plane: no water hangs in the air there
    if (uBasin.z > 0.0 && distance(xz, uBasin.xy) > uBasin.z) discard;
  }
  vec2 flow = normalize(vFlow + 1e-4);
  vec2 perp = vec2(-flow.y, flow.x);
  // coordinates that travel downstream
  vec2 fc = vec2(dot(xz, flow), dot(xz, perp));
  float t = uTime * uSpeed;
  vec3 V = normalize(uCamPos - vWorld);
  float dist = length(uCamPos - vWorld);

  if (uMode > 1.5) {
    // falling water: a veil of white strands over its own grey-green shadow, each layer dropping at its own pace,
    // thin and frayed at its edges, torn open where the rock shows through, boiling white where it strikes
    float u = vFlow.x;
    float down = vFlow.y;
    float v = vAlong;
    float a = texture2D(uNoiseTex, vec2(u * 0.9 + 0.13, (v - uTime * 7.0) * 0.013)).b;
    float b = texture2D(uNoiseTex, vec2(u * 2.1 + 0.37, (v - uTime * 10.5) * 0.021)).g;
    float c = texture2D(uNoiseTex, vec2(u * 0.33 + 0.6, (v - uTime * 4.5) * 0.008)).r;
    float w = a * 0.45 + b * 0.35 + c * 0.3;
    float strike = smoothstep(0.78, 1.0, down);
    float body = smoothstep(0.36, 0.6, w + strike * 0.3);
    vec3 col = mix(hex(92., 122., 124.), hex(236., 240., 238.), body);
    // a veil of drops is lit as a soft mass the sun shines through
    Surface veil = surface(col, normalize(V * 0.7 + vec3(0.0, 0.3, 0.0)));
    veil.wrap = 0.6;
    veil.thin = 0.5;
    veil.rough = 0.6;
    veil.shadow = cloudShadow(vWorld) * sunShadow(vWorld, 0.5);
    col = lightSurface(veil, vWorld);
    float fray = 1.0 - smoothstep(0.5, 1.0, abs(u) + (b - 0.5) * 0.5 + (c - 0.5) * 0.3);
    float alpha = fray * smoothstep(0.3, 0.52, w + 0.14 + strike * 0.3 + (1.0 - smoothstep(0.0, 0.12, down)) * 0.3);
    alpha *= smoothstep(0.0, 0.03, down) * (1.0 - smoothstep(0.96, 1.0, down));
    gl_FragColor = vec4(applyHaze(col, vWorld), alpha * 0.96);
    return;
  }
  // the stream's ribbon lies half a metre over its bed: its depth is read from the bed too, and where a bank rises
  // through its edge it is not there
  if (uMode > 0.5) depth = vWorld.y - terrainHeight(xz) - 0.05;
  if (uMode > 0.5 && depth < -0.15) discard;
  float rawDepth = depth;
  depth = max(depth, 0.0);

  // ---- where the water breaks: the bed rising under it downstream (the head of a bar, the ford's riffle), the
  // shallow edge of a running channel, a stream's drops; all of it white, in lace that rides the flow
  float hHere = terrainHeight(xz);
  float rise = (terrainHeight(xz + flow * 2.2) - hHere) / 2.2;
  float running = saturate(uSpeed - 0.35);
  // (and any shallow run: a braid over its gravel is broken water from bank to bank)
  // (Gate 4, B8: the stream by the camp road was a flat white sheet. Its bed is read 2 m apart from a height map
  // whose grain alone is a rise of 0.09, and it is half a metre deep from bank to bank, so by the river's measures
  // the whole of it broke white. A stream breaks only where its bed truly steps, and thinly in its shallows)
  float brook = step(0.5, uMode);
  float riffle = max(smoothstep(mix(0.012, 0.07, brook), mix(0.09, 0.3, brook), rise) * (1.0 - smoothstep(0.3, 0.9, depth)), (1.0 - smoothstep(0.1, 0.6, depth)) * mix(0.6, 0.22, brook)) * running;
  float drop = uMode > 0.5 ? smoothstep(0.13, 0.3, (terrainHeight(xz - flow * 1.6) - terrainHeight(xz + flow * 1.6)) / 3.2) : 0.0;
  float apron = uMode > 0.5 ? smoothstep(0.14, 0.34, (terrainHeight(xz - flow * 3.2) - hHere) / 3.2) * (1.0 - drop) : 0.0;

  // ---- the surface: ripples by the water's pace, chopped up where it breaks, near flat on a still lake
  vec2 g = ripple(fc, t, dist, uTier.y);
  float chop = (0.03 + 0.2 * saturate(uSpeed * 0.7)) * (1.0 + riffle * 3.0 + apron * 2.5) * mix(0.4, 1.0, 1.0 - smoothstep(40.0, 200.0, dist));
  vec3 N = normalize(vec3(-(g.x * flow.x + g.y * perp.x) * chop, 1.0, -(g.x * flow.y + g.y * perp.y) * chop));

  // ---- the body: the bed seen through it, hidden by depth as fast as the water is milky, and the water's own
  // colour scattered back (lighter where it is shallow, darker where it is deep)
  // (lit by the one light as a matte surface: what the water scatters back from under its skin; the mirror and the
  // glint on the skin are its own, below)
  // (the trees' and the banks' cast shadow on it: the desktop's; the phone keeps the clouds' alone)
  float sh = cloudShadow(vWorld) * (uDetail > 0.5 ? sunShadow(vWorld, uSunDir.y) : 1.0);
  Surface w = surface(mix(uShallow, uDeep, 1.0 - exp(-depth * 0.55)), N);
  w.rough = 1.0;
  w.shadow = sh;
  float hide = 1.0 - exp(-depth * uClear);
  vec3 body = lightSurface(w, vWorld);

  // ---- the mirror: Schlick's Fresnel of water, the sky and the land in it
  float NV = saturate(dot(N, V));
  // (held under a mirror's whole: a broken surface at a low angle shows its own colour through the sky in it)
  float F = min(0.02 + 0.98 * pow(1.0 - NV, 5.0), mix(0.62, 0.4, running));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = mirror(vWorld + vec3(0.0, 0.05, 0.0), R);
  // running water carries its lines: long streaks down the flow where the surface is smoother or rougher, the
  // sky in it brighter or duller, and the water's colour taken into what it mirrors
  float streak = texture2D(uNoiseTex, fc * vec2(0.018, 0.22) - vec2(t * 0.35, 0.0)).b;
  refl *= mix(1.0, 0.75 + streak * 0.5, running) * mix(vec3(1.0), uShallow * 1.6, 0.25);

  // ---- the sun on it: a sharp glint, and a broad sheen round it (the bloom takes the glint's top)
  vec3 H = normalize(V + uSunDir);
  float NH = saturate(dot(N, H));
  vec3 spec = uSunColor * (pow(NH, 600.0) * 18.0 + pow(NH, 70.0) * 0.35) * lightKey(w);

  // ---- foam: lace on the riffles and the running edges, ropes and drops on a stream, a faint line on a lake
  float lace = texture2D(uNoiseTex, fc * vec2(0.28, 0.5) - vec2(t * 0.55, 0.0)).g * 0.6 + texture2D(uNoiseTex, fc * vec2(0.9, 1.3) - vec2(t * 0.9, 0.0) + 0.23).b * 0.4;
  float edge = 1.0 - smoothstep(0.0, mix(0.05, 0.16, running), depth);
  float ropes = uMode > 0.5 ? smoothstep(0.6, 0.85, texture2D(uNoiseTex, fc * vec2(0.05, 0.42) - vec2(t * 0.5, 0.0)).b * 0.75 + lace * 0.3) * running : 0.0;
  // (a stream: a drop is white only where the water itself comes down with its bed, thin over it; where the bed
  // falls away under a level surface, as below the road's causeway, it is a pool. Its edge has flecks, not a white
  // kerb, and short of a true drop it is never more than lace)
  float fallK = 1.0 - brook * smoothstep(0.3, 0.55, depth);
  drop *= fallK;
  apron *= fallK;
  // (Gate 4, B8 pass 2: where the road's causeway steps a stream's bed, the drop was one white slab with ruled edges
  // across the ribbon, read as a course aid. Water going over a lip is white in ropes down the flow with the dark of
  // the water between them, ragged along the lip, and its apron at the foot is broken patches, not a sheet)
  float ropeN = texture2D(uNoiseTex, vec2(vAcross * 2.6, vAlong * 0.35 - uTime * 1.6)).g;
  float lipN = texture2D(uNoiseTex, vec2(vAcross * 0.7, vAlong * 0.5) + 0.37).b;
  drop *= mix(1.0, smoothstep(0.3, 0.75, ropeN * 0.75 + lipN * 0.45), brook);
  apron *= mix(1.0, 0.35 + 0.65 * smoothstep(0.35, 0.7, lipN), brook);
  float want = max(max(riffle * 0.95, edge * mix(0.35, 0.8, running) * mix(1.0, 0.4, brook)), max(ropes * 0.7, max(drop, apron * 0.85)));
  want = mix(want, min(want, max(0.42, max(drop, apron * 0.85))), brook);
  float foam = smoothstep(1.0 - want, 1.0 - want + 0.18, lace + want * 0.25) * step(0.01, want);
  foam = max(foam, drop * smoothstep(0.35, 0.6, texture2D(uNoiseTex, vec2(vAcross * 0.9, vAlong * 0.08 - uTime * 0.9)).g));
  // (the foam over a stream's drop is lit as water broken over its face: greyed where it is thin over the dark)
  foam *= mix(1.0, 0.55 + 0.45 * smoothstep(0.2, 0.8, ropeN), brook * step(0.05, drop + apron));
  Surface fo = surface(vec3(0.82, 0.86, 0.85), N);
  fo.wrap = 0.3;
  fo.rough = 0.9;
  fo.shadow = sh;
  vec3 white = lightSurface(fo, vWorld);

  // the blend: what is drawn over the bed, and how much of the bed is hidden by it
  float a = 1.0 - (1.0 - hide) * (1.0 - F);
  vec3 col = (body * hide * (1.0 - F) + refl * F) / max(a, 1e-3) + spec / max(a, 0.2);
  col = mix(col, white, foam);
  a = max(a, foam);
  // (a still edge meets the bank softly; a running one has its white)
  // (and a stream thins out onto its own bank at its waterline: its ribbon ended in the air beside the bank as a
  // straight cut edge. Down a drop it keeps the old allowance, the height map being too coarse to trust there)
  a *= uMode > 0.5 ? smoothstep(-0.07, 0.05, rawDepth + max(drop, apron) * 0.25) : smoothstep(0.0, 0.03, depth + foam * 0.03);
  gl_FragColor = vec4(applyHaze(col, vWorld), saturate(a + luma(spec) * 0.5));
}`;

/** The water's look on this tier: the reflection's march over the land (none on the phone), and the fine ripples. */
export interface WaterTier {
  reflect: number;
  fine: number;
}
const TIERS: Record<string, WaterTier> = {
  phone: { reflect: 0, fine: 0 },
  low: { reflect: 4, fine: 0 },
  medium: { reflect: 7, fine: 1 },
  high: { reflect: 9, fine: 1 },
  ultra: { reflect: 10, fine: 1 },
};

function waterMaterial(mode: number, speed: number, shallow: number, deep: number, clear: number, tier: WaterTier, basin: { x: number; z: number; r: number } | null = null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...globalUniforms(),
      uMode: { value: mode },
      uSpeed: { value: speed },
      uShallow: { value: new THREE.Color(shallow) },
      uDeep: { value: new THREE.Color(deep) },
      uClear: { value: clear },
      uTier: { value: new THREE.Vector2(tier.reflect, tier.fine) },
      uBasin: { value: basin ? new THREE.Vector3(basin.x, basin.z, basin.r) : new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function plane(x0: number, x1: number, z0: number, z1: number, y: number, flowX: number, flowZ: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1]), 3));
  g.setAttribute('aFlow', new THREE.BufferAttribute(new Float32Array([flowX, 0, flowZ, flowX, 0, flowZ, flowX, 0, flowZ, flowX, 0, flowZ]), 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}

/** How fast the fall's arc drops: metres down per metre out, squared (0.3 carries it 9 m out over a 24 m drop). */
const FALL_ARC = 0.3;

export interface WaterBuild {
  group: THREE.Group;
  /** World position of the foot of the waterfall (for mist and sound). */
  fallFoot: THREE.Vector3;
  fallTop: THREE.Vector3;
}

export function buildWater(zone: Zone, quality = 'high'): WaterBuild {
  const group = new THREE.Group();
  const tier = TIERS[quality] ?? TIERS.high;

  // river: one level sheet, the terrain carves the braids out of it
  const river = new THREE.Mesh(plane(-1500, 1500, 96, 262, WATER_Y, 1, 0.08), waterMaterial(0, 1.0, 0x5c8478, 0x26504c, 2.8, tier));
  river.renderOrder = 5;
  group.add(river);

  const lake = new THREE.Mesh(plane(LAKE.x - 48, LAKE.x + 48, LAKE.z - 48, LAKE.z + 48, LAKE_Y, 0.4, 0.3), waterMaterial(0, 0.18, 0x5e9488, 0x0f3038, 0.9, tier, { x: LAKE.x, z: LAKE.z, r: LAKE.r + 9 }));
  lake.renderOrder = 5;
  group.add(lake);
  const tarn = new THREE.Mesh(plane(TARN.x - 20, TARN.x + 20, TARN.z - 20, TARN.z + 20, TARN.y, 0.3, 0.4), waterMaterial(0, 0.12, 0x7ec4ba, 0x1d6670, 1.5, tier, { x: TARN.x, z: TARN.z, r: TARN.r - 0.5 }));
  tarn.renderOrder = 5;
  group.add(tarn);

  // stream ribbon
  const pts = STREAM;
  const n = pts.length;
  const pos: number[] = [];
  const flow: number[] = [];
  const across: number[] = [];
  const idx: number[] = [];
  let along = 0;
  let count = 0;
  const ys: number[] = [];
  for (let i = 0; i < n; i++) ys.push(zone.heightAt(pts[i].x, pts[i].z) + 0.5);
  // water never runs uphill
  for (let i = 1; i < n; i++) ys[i] = Math.min(ys[i], ys[i - 1] - 0.002);
  // the fall: the steepest step of the bed and every point of the same plunge either side of it
  let steep = 1;
  for (let i = 2; i < n && pts[i].z < 150; i++) if (ys[i - 1] - ys[i] > ys[steep - 1] - ys[steep]) steep = i;
  let lip = steep - 1;
  let foot = steep;
  while (lip > 0 && ys[lip - 1] - ys[lip] > 1) lip--;
  while (foot < n - 1 && ys[foot] - ys[foot + 1] > 1) foot++;
  const fallTop = new THREE.Vector3(pts[lip].x, ys[lip], pts[lip].z);
  // the water leaves the lip along the line of the bed below the plunge and comes down where its arc meets the
  // ground: the ribbon picks it up again at the first point past that
  const far = pts[Math.min(n - 1, foot + 3)];
  const fl = Math.hypot(far.x - fallTop.x, far.z - fallTop.z) || 1;
  const fdx = (far.x - fallTop.x) / fl;
  const fdz = (far.z - fallTop.z) / fl;
  let land = 2;
  while (land < 30 && fallTop.y - FALL_ARC * land * land > zone.heightAt(fallTop.x + fdx * land, fallTop.z + fdz * land) + 0.45) land += 0.25;
  while (foot < n - 1 && (pts[foot].x - fallTop.x) * fdx + (pts[foot].z - fallTop.z) * fdz < land) foot++;
  const fallFoot = new THREE.Vector3(fallTop.x + fdx * land, 0, fallTop.z + fdz * land);
  fallFoot.y = zone.heightAt(fallFoot.x, fallFoot.z) + 0.5;
  // what is drawn: the ribbon rolls over a lip (its heights eased either side of a drop) and fans out at the foot
  // of one, so a drop in the bed is a fall with an apron, not a hinge with a tab. The Veil's own plunge keeps its
  // points: the sheet below hangs from them
  const yd = ys.slice();
  const wide = ys.map(() => 1);
  // (eased upward only: the hollow at a drop's foot is filled, and a lip keeps its height, or the bank beside it
  // stands through the water)
  for (let i = foot + 3; i < n - 1; i++) yd[i] = Math.max(ys[i], ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25);
  for (let i = foot + 3; i < n; i++) {
    const before = Math.max(ys[i - 2] - ys[i - 1], ys[i - 3] - ys[i - 2]);
    const here = i < n - 1 ? ys[i] - ys[i + 1] : 0;
    const k = Math.min(1, Math.max(0, (before - 0.5) / 0.9)) * (1 - Math.min(1, Math.max(0, (here - 0.25) / 0.6)));
    wide[i] = Math.max(wide[i], 1 + 0.85 * k);
    if (i + 1 < n) wide[i + 1] = Math.max(wide[i + 1], 1 + 0.5 * k);
  }
  // the ribbon's rows: one a point of the stream, and three more between two points where the bed drops (below
  // the Veil), so a cascade is a curve and not a hinge
  interface Row { x: number; z: number; y: number; dx: number; dz: number; w: number; along: number; join: boolean; fall: boolean }
  const rows: Row[] = [];
  const drops = (i: number): boolean => i > foot + 1 && i >= 0 && i + 1 < n && pts[i + 1].z <= 150 && ys[i] - ys[i + 1] > 0.5;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (p.z > 150) break; // meets the river
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    if (i > 0) along += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    // over the rock step the water leaves the bed: the fall sheet below carries it, not the ribbon
    // (on a level reach the ribbon is wide enough to run in under both banks, 2 m from its middle at its own
    // height, so its edge is the waterline and not the ribbon's own; down a drop it keeps its 1.5 m)
    const reach = drops(i) || drops(i - 1) || drops(i + 1) ? 1.5 : 2.4;
    rows.push({ x: p.x, z: p.z, y: yd[i], dx, dz, w: reach * wide[i], along, join: i > 0 && (i <= lip || i > foot), fall: drops(i) || drops(i - 1) });
    if (drops(i) || drops(i - 1) || drops(i + 1)) {
      const q = pts[i + 1];
      if (i + 1 >= n || q.z > 150) continue;
      const sl = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      for (let j = 1; j < 4; j++) {
        const u = j / 4;
        rows.push({ x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, y: yd[i] + (yd[i + 1] - yd[i]) * u, dx: (q.x - p.x) / sl, dz: (q.z - p.z) / sl, w: 1.5 * (wide[i] + (wide[i + 1] - wide[i]) * u), along: along + sl * u, join: true, fall: true });
      }
    }
  }
  // down a cascade the sheet lies over the highest ground under it, never under a shoulder of the bank beside the
  // bed, so it is one sheet from the brow to the foot; and it rounds the brow (water never runs uphill)
  for (const r of rows) {
    if (!r.fall) continue;
    let g = -1e9;
    for (const u of [-0.85, -0.42, 0, 0.42, 0.85]) g = Math.max(g, zone.heightAt(r.x - r.dz * r.w * u, r.z + r.dx * r.w * u));
    r.y = Math.min(Math.max(r.y, g + 0.2), r.y + 0.9);
  }
  for (let k = rows.length - 2; k > 0; k--) if (rows[k].fall && rows[k].join && rows[k + 1].join) rows[k].y = Math.max(rows[k].y, rows[k + 1].y + 0.002);
  for (const r of rows) {
    pos.push(r.x - r.dz * r.w, r.y, r.z + r.dx * r.w, r.x + r.dz * r.w, r.y, r.z - r.dx * r.w);
    flow.push(r.dx, r.along, r.dz, r.dx, r.along, r.dz);
    across.push(-r.w, r.w);
    if (r.join) {
      const k = (count - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    count++;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3));
  sg.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  sg.setIndex(idx);
  const stream = new THREE.Mesh(sg, waterMaterial(1, 1.5, 0x8aa89c, 0x40706a, 3.0, tier));
  stream.renderOrder = 5;
  group.add(stream);

  // ---- the Veil of the Snow Maiden: the stream leaps from the lip and falls clear of the rock to the pool,
  // arcing over the alcove cut into the foot of the cliff (the secret behind the veil)
  {
    const run = land;
    const dx = fdx;
    const dz = fdz;
    const ROWS = 44;
    const COLS = 9;
    const fp: number[] = [];
    const ff: number[] = [];
    const fi: number[] = [];
    let fallen = 0;
    let py = 0;
    let ps = 0;
    for (let r = 0; r < ROWS; r++) {
      const s0 = -0.8 + (r / (ROWS - 1)) * (run + 2);
      const cx = fallTop.x + dx * s0;
      const cz = fallTop.z + dz * s0;
      const arc = fallTop.y - FALL_ARC * Math.max(0, s0) * Math.max(0, s0);
      const half = 1.4 + 2.3 * Math.min(1, Math.max(0, s0 / run)) ** 1.5;
      const cy = Math.max(arc, zone.heightAt(cx, cz) + 0.45);
      if (r > 0) fallen += Math.hypot(s0 - ps, cy - py);
      py = cy;
      ps = s0;
      for (let c = 0; c < COLS; c++) {
        const u = (c / (COLS - 1)) * 2 - 1;
        const x = cx - dz * u * half;
        const z = cz + dx * u * half;
        fp.push(x, Math.max(arc - 0.2 * u * u, zone.heightAt(x, z) + 0.45), z);
        ff.push(u, fallen, r / (ROWS - 1));
        if (r > 0 && c > 0) {
          const k = r * COLS + c;
          fi.push(k - COLS - 1, k - COLS, k - 1, k - COLS, k, k - 1);
        }
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fg.setAttribute('aFlow', new THREE.Float32BufferAttribute(ff, 3));
    fg.setIndex(fi);
    const fall = new THREE.Mesh(fg, waterMaterial(2, 1, 0xa4c4b6, 0x4a7f7a, 3.0, tier));
    fall.renderOrder = 6;
    group.add(fall);
  }

  return { group, fallFoot, fallTop };
}
