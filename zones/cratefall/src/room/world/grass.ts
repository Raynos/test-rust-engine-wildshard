import { PaintLoader } from '../gfx/paint-stream.ts';
import * as THREE from 'three';
import { Rng } from '../core/util.ts';
import { LAMP_MAX } from '../gfx/lighting.ts';
import { GU } from '../gfx/material.ts';
import { HALF } from './layout.ts';
import type { Terrain } from './terrain.ts';
import { TCELL, TN, TERRAIN_HEIGHT_SHADER, cellHeights } from './terrain.ts';

const MAXPUSH = 8;
/**
 * From the eyes (grassU.uEyeK): blades stand `low` of their height within `near` metres of the lens, full at `far`;
 * tramplers reach `push` metres further and lay the blades `flat` (0.72 from behind the shoulder). A robot's parting
 * also runs toward the lens for `lane` of the distance to it (at most `laneMax` metres): the blades that hide a
 * small robot from a standing eye are the ones between the two, not the ones round its feet.
 */
const EYE = { low: 0.3, near: 4, far: 13, push: 1.4, flat: 0.92, lane: 0.5, laneMax: 6 };
export const grassU = {
  uCam: { value: new THREE.Vector3() },
  uPush: { value: [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector4()) }, // xyz pos, w radius
  /** how many of uPush are live this frame */
  uPushN: { value: 1 },
  uTrackBend: { value: null as THREE.DataTexture | null },
  // World origin, reciprocal extent and whether any tracks are still fresh.
  uTrackWindow: { value: new THREE.Vector4() },
  /**
   * 0..1 while the picture is taken from the hero's own eyes (systems/view.ts sets it). The eyes are a man's
   * height over the field and look along it, so tall grass between them and a small robot hid the robot whole:
   * from the eyes the grass stands lower near the hero and rises to its full height over EYE_FAR metres, and what
   * tramples it (the robots near the hero) tramples a wider ring.
   */
  uEyeK: { value: 0 },
};

const CELLS = 4; // columns, with two plant profiles per column
let tuftTex: THREE.Texture | null = null;
function tuftAtlas(): THREE.Texture {
  if (!tuftTex) {
    tuftTex = new PaintLoader().load('tex/meadow-stems.webp');
    tuftTex.colorSpace = THREE.SRGBColorSpace;
    tuftTex.anisotropy = 4;
  }
  return tuftTex;
}

/** In the near field every third plant has a flexible middle joint. */
function tileGeometry(m: number, cell: number, seed: number, near: boolean): THREE.InstancedBufferGeometry {
  const blades = m*m, vertices = blades*4 + (near ? Math.ceil(blades/3)*2 : 0);
  const pos = new Float32Array(vertices*3), off = new Float32Array(vertices*2), rnd = new Float32Array(vertices*4);
  let v0 = 0;
  const idx: number[] = [];
  const rng = new Rng(seed);
  // stratified so density is even
  for (let b = 0; b < blades; b++) {
    const ox = ((b % m) + rng.next()) * cell, oz = (Math.floor(b / m) + rng.next()) * cell;
    const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
    const vpb = near && b % 3 === 0 ? 6 : 4;
    for (let v = 0; v < vpb; v++) {
      const i = v0 + v;
      pos[i * 3] = v % 2 ? 0.5 : -0.5; pos[i * 3 + 1] = Math.floor(v / 2) / (vpb / 2 - 1);
      off[i * 2] = ox; off[i * 2 + 1] = oz;
      rnd[i * 4] = r0; rnd[i * 4 + 1] = r1; rnd[i * 4 + 2] = r2; rnd[i * 4 + 3] = r3;
    }
    for (let k=v0; k<v0+vpb-2; k+=2) idx.push(k,k+1,k+3, k,k+3,k+2);
    v0 += vpb;
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 2));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  g.setIndex(idx);
  return g;
}

function hash32(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h;
}
function next32(h: number): number { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return h; }

const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _box = new THREE.Box3();

/**
 * A field of grass tufts laid out as world-anchored square tiles. One tile of tufts is built once
 * and drawn instanced, one instance per tile that is alive, within reach of the camera and
 * inside the view frustum: a single draw call whose vertex count follows what can be seen.
 * A per-tile hash shifts the pattern and re-rolls the tuft randoms so no two tiles match.
 * Near plants keep their bearings as the player orbits. Distant plants face the lens.
 */
class Layer {
  mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private aTile: THREE.InstancedBufferAttribute;
  private aTileRnd: THREE.InstancedBufferAttribute;
  private T: number; private NT: number; private reach: number; private bladeMax: number;
  private inner: number; private halfWidth: number;
  private hmin: Float32Array; private hmax: Float32Array; private live: Uint8Array;
  private cap: number;

  private seed: number;
  constructor(terrain: Terrain, count: number, size: number, bladeW: number, bladeH: number, seed: number, fadeIn: number, flowers = 1) { this.seed = seed;
    // same blade spacing as a stratified size×size field of `count` blades
    const n = Math.ceil(Math.sqrt(count)), cell = size / n;
    // Smaller tiles pay for fewer off-screen plants along the sides of a portrait frame.
    const m = Math.max(4, Math.round(n / 22));
    const T = this.T = m * cell, NT = this.NT = Math.ceil((HALF * 2) / T);
    this.reach = size * 0.49;
    this.inner = fadeIn * 0.6;
    this.halfWidth = bladeW * 0.5 * 1.25 * 1.15;
    this.bladeMax = bladeH * (0.5 + 0.7 + 0.6) * 1.2 * 1.09 * 1.12 * .93;

    // per-tile ground range and whether any blade can grow there
    this.hmin = new Float32Array(NT * NT); this.hmax = new Float32Array(NT * NT); this.live = new Uint8Array(NT * NT);
    const TV = TN + 1, H = terrain.heights, texel = (HALF * 2) / 1024;
    for (let tz = 0; tz < NT; tz++) for (let tx = 0; tx < NT; tx++) {
      const x0 = -HALF + tx * T, z0 = -HALF + tz * T, x1 = x0 + T, z1 = z0 + T;
      const ia = Math.max(0, Math.floor((x0 + HALF) / TCELL)), ib = Math.min(TN, Math.ceil((x1 + HALF) / TCELL));
      const ja = Math.max(0, Math.floor((z0 + HALF) / TCELL)), jb = Math.min(TN, Math.ceil((z1 + HALF) / TCELL));
      let lo = Infinity, hi = -Infinity;
      for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) { const h = H[j * TV + i]; if (h < lo) lo = h; if (h > hi) hi = h; }
      // density is read bilinearly in the shader, so look one texel past the tile edge
      let any = 0;
      for (let z = z0 - texel * 1.5; z <= z1 + texel * 1.5 && !any; z += texel) for (let x = x0 - texel * 1.5; x <= x1 + texel * 1.5; x += texel) {
        if (terrain.grassAt(x, z) > 0) { any = 1; break; }
      }
      const k = tz * NT + tx;
      this.hmin[k] = lo; this.hmax[k] = hi; this.live[k] = any;
    }

    const g = this.geo = tileGeometry(m, cell, seed, fadeIn === 0);
    const side = Math.ceil((this.reach * 2) / T) + 2;
    this.cap = side * side;
    this.aTile = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
    this.aTileRnd = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
    this.aTile.setUsage(THREE.DynamicDrawUsage); this.aTileRnd.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aTile', this.aTile); g.setAttribute('aTileRnd', this.aTileRnd);
    g.instanceCount = 0;

    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.36, alphaToCoverage: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uCam = grassU.uCam; sh.uniforms.uPush = grassU.uPush; sh.uniforms.uPushN = grassU.uPushN; sh.uniforms.uEyeK = grassU.uEyeK;
      sh.uniforms.uTrackBend = grassU.uTrackBend; sh.uniforms.uTrackWindow = grassU.uTrackWindow;
      sh.uniforms.uTime = GU.uTime; sh.uniforms.uWind = GU.uWind; sh.uniforms.uNoise = GU.uNoise;
      sh.uniforms.uColorMap = { value: terrain.colorMap }; sh.uniforms.uCellH = { value: cellHeights(terrain) };
      sh.uniforms.uTuft = { value: tuftAtlas() };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
attribute vec2 aOff; attribute vec4 aRnd;
attribute vec4 aTile; attribute vec4 aTileRnd; // origin.xz, pattern shift.xz | random re-roll (sign of x: trampled)
uniform vec3 uCam; uniform vec4 uPush[${MAXPUSH}]; uniform int uPushN; uniform float uTime; uniform vec4 uWind; uniform float uEyeK;
uniform sampler2D uTrackBend; uniform vec4 uTrackWindow;
uniform sampler2D uColorMap; uniform sampler2D uCellH; uniform sampler2D uNoise;
uniform highp sampler2DArray uYardLamp[1]; uniform vec4 uYard[6]; varying vec3 vLamp;
varying vec3 vGCol; varying float vTip; varying float vRipe; varying vec2 vTuft; varying float vFar; varying float vSweep;
${TERRAIN_HEIGHT_SHADER}`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
vec4 rnd = fract(aRnd + abs(aTileRnd));
vec2 wxz = aTile.xy + mod(aOff + aTile.zw, ${T.toFixed(5)});
// Advect one pressure field through both LODs. Stretch eddies across the
// wind so the fronts travel across a whole bank of seed heads together.
vec2 wdir = uWind.xy, crosswind = vec2(-wdir.y,wdir.x);
float travel = dot(wxz,wdir) - 3.65*uTime;
float lateral = dot(wxz,crosswind);
vec2 air = texture2D(uNoise,vec2(travel*.027,lateral*.011)).rg;
float crest = smoothstep(.41,.63,air.x*.68+air.y*.32);
float ripple = sin(1.81*travel + 4.8*air.y + .29*lateral);
float flutter = sin(uTime*(4.2+rnd.w*1.6)+rnd.x*40.0);
float pressure = .025 + .63*crest + .09*ripple + .035*flutter + .27*uWind.w;
float lean = clamp(pressure*uWind.z + (rnd.y-.5)*.24, -.32, .83);
float twist = clamp((air.y-.5)*.40*uWind.z, -.17,.17);
vec2 sweep = wdir*lean + crosswind*twist;
vSweep = lean*position.y;
// A fixed bearing in the near meadow keeps stems rooted when the lens orbits.
vec2 toCam = normalize(uCam.xz - wxz + 1e-4);
float yaw = (rnd.z - 0.5) * 1.9;
vec2 fwd = ${fadeIn === 0 ? 'vec2(cos(rnd.z*6.28318), sin(rnd.z*6.28318))' :
  'vec2(toCam.x*cos(yaw)-toCam.y*sin(yaw), toCam.x*sin(yaw)+toCam.y*cos(yaw))'};
// The two halves of a folded blade catch the key at slightly different angles.
// Keep the bearing in world space even on the distant, camera-facing cards.
float bladeAngle = rnd.z * 6.28318 + position.x * .82 + position.y * (rnd.y - .5);
vec2 bladeNormal = vec2(cos(bladeAngle), sin(bladeAngle));
// As the blade bends, more of its face catches the sky at the crest.
bladeNormal -= sweep * position.y * .62;
vec3 objectNormal = normalize(vec3(bladeNormal.x, .64 + .48 * position.y + .65*vSweep, bladeNormal.y));`)
        .replace('#include <begin_vertex>', /* glsl */ `
const float S = ${size.toFixed(1)};
vec2 muv = (wxz + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)};
vec4 cm = texture2D(uColorMap, muv);
float dist = length(wxz - uCam.xz);
float fade = (1.0 - smoothstep(S * 0.36, S * 0.49, dist)) * smoothstep(${(fadeIn * 0.6).toFixed(1)}, ${Math.max(fadeIn, 0.01).toFixed(2)}, dist + ${fadeIn > 0 ? '0.0' : '1.0'});
// Stagger the handoff by plant so there is no circular dip in the canopy.
float handoff = .54 * fract(3.21*rnd.z + 2.57*rnd.w);
fade = smoothstep(handoff, .46+handoff, fade);
float alive = smoothstep(rnd.x * 0.92, rnd.x * 0.92 + 0.08, cm.a) * fade * step(abs(wxz.x), ${(HALF - 1).toFixed(1)}) * step(abs(wxz.y), ${(HALF - 1).toFixed(1)});
vec4 field = texture2D(uNoise, wxz * .045);
float clump = field.g;
// Dry stands ripen together. Separate the taller awns from cropped, greener
// hollows over several metres, with individual blades between the two.
float strawBed = smoothstep(-.085,.055,cm.r-cm.g);
float ripe = smoothstep(.43,.68, .48*field.r + .17*clump + .35*strawBed + .10*(rnd.w-.5));
float bh = ${bladeH.toFixed(3)} * (0.5 + 0.7 * rnd.y + 0.6 * clump) * alive * (0.7 + 0.5 * cm.a);
// Keep grass under the third-person camera full height until it actually reaches the lens.
bh *= mix(smoothstep(.20,.92,dist),smoothstep(.45,2.2,dist),uEyeK);
// from the eyes: lower round the hero, so what stands in the grass a few strides off can be seen over it
bh *= mix(1.0, ${EYE.low.toFixed(2)} + ${(1 - EYE.low).toFixed(2)} * smoothstep(${EYE.near.toFixed(1)}, ${EYE.far.toFixed(1)}, dist), uEyeK);
// thin cover is separate narrow tufts on bare ground, not a mown lawn with holes in it
float bw = ${bladeW.toFixed(3)} * (0.75 + 0.5 * rnd.w) * step(1e-4, bh) * mix(0.42, 1.0, smoothstep(0.3, 0.85, cm.a));
// which painted tuft: mostly plain and short, seed heads in drifts, flowers now and then
float pick = fract(rnd.w * 7.31 + rnd.x * 3.7);
float seedy = smoothstep(0.42, 0.62, clump);
float cellI = pick < ${(0.036 * flowers).toFixed(4)} * (1.0 + 2.0 * seedy) ? 3.0 : pick < 0.045 + 0.22 * seedy + .15*ripe ? 1.0 : pick < 0.20 + 0.22 * seedy + .15*ripe ? 2.0 : 0.0;
float profile = step(.50,fract(rnd.z*5.13+rnd.x*2.77));
// In thin cover a low rosette grows out from a single crown. Tall awns and
// flowers rise above it in the thicker meadow. A worn edge grades down to soil.
float verge = smoothstep(.19,.75,cm.a);
if (cellI == 0.0 || cellI == 2.0) {
  bh *= mix(.39,.85,verge) * (cellI == 2.0 ? .81 : 1.0);
  bw *= mix(.73,1.15,verge) * sqrt(alive);
} else {
  bh *= mix(.44,.93,verge);
}
bh *= mix(.82,1.09,clump) * (cellI == 1.0 ? 1.12 : 1.0);
float flip = rnd.x > 0.5 ? 1.0 : -1.0;
vTuft = vec2((cellI + 0.5 + position.x * flip * 0.96) / ${CELLS}.0, (profile + .003 + .994*position.y)*.5);
float y = position.y;
vec3 p = vec3(-fwd.y * position.x * bw, y * bh, fwd.x * position.x * bw);
// Keep the root fixed. The projection shortens as a stem tips over, and
// even the strongest storm cannot turn it inside out.
float bend = y * y;
p.xz += (sweep - fwd*(.09+.13*rnd.y)) * bend * bh;
p.y -= (1. - sqrt(1. - dot(sweep,sweep))) * bend * bh;
// After a crawler has passed, keep the culms lying in the direction its shoes rolled.
vec2 wakeUV = (wxz - uTrackWindow.xy) * uTrackWindow.z;
if (uTrackWindow.w > .5 && all(greaterThan(wakeUV,vec2(0.))) && all(lessThan(wakeUV,vec2(1.)))) {
  vec2 lay = (texture2D(uTrackBend,wakeUV).rg * 255. - 128.) / 127.;
  float pressed = min(1.,length(lay));
  p.xz += lay * y * bh * .84;
  p.y *= 1. - .95 * pressed;
}
// trample: only tiles a pusher overlaps pay for the loop
if (aTileRnd.x < 0.0) {
  for (int i = 0; i < ${MAXPUSH}; i++) {
    if (i >= uPushN) break;
    vec2 dp = wxz - uPush[i].xz;
    // from the eyes a robot's parting is a lane toward the lens (EYE.lane); the hero's own (0) stays a disc
    vec2 tc = uCam.xz - uPush[i].xz; float dc = max(length(tc), 1e-3);
    float lane = i > 0 ? uEyeK * min(dc * ${EYE.lane.toFixed(2)}, ${EYE.laneMax.toFixed(1)}) : 0.0;
    dp -= tc / dc * clamp(dot(dp, tc) / dc, 0.0, lane);
    float pd = length(dp);
    float k = 1.0 - smoothstep(uPush[i].w * 0.35, uPush[i].w, pd);
    p.xz += normalize(dp + 1e-4) * k * y * bh * (i == 0 ? 0.54 : 0.85);
    p.y *= 1.0 - k * mix(0.72, ${EYE.flat.toFixed(2)}, uEyeK);
  }
}
vec3 transformed = vec3(wxz.x, terrH(wxz) - 0.03, wxz.y) + p;
vGCol = cm.rgb; vTip = y; vRipe = ripe; vFar = dist;
{ vec4 lc = textureLod(uYardLamp[0], vec3(wxz * ${(1 / 500).toFixed(6)} + 0.5, 0.0), 0.0); vLamp = lc.rgb * lc.rgb * (${LAMP_MAX.toFixed(1)} * 0.3 * uYard[2].x); }`);
      // lighting: the ground contact map darkens grass against walls; lamps come per vertex, not per fragment
      sh.fragmentShader = '#define YARD_GAO\n#define YARD_NO_LAMP\n' + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vGCol; varying float vTip; varying float vRipe; varying vec2 vTuft; varying float vFar; varying vec3 vLamp; varying float vSweep;
uniform sampler2D uTuft;`)
        .replace('#include <map_fragment>', /* glsl */ `

// far cards keep their body as the cut-out thins in the small mips
vec2 patchUV = vec2(fract(vTuft.x * 4.0), vTuft.y);
float edge = smoothstep(.025,.12,min(patchUV.x,1.0-patchUV.x));
vec4 tuft = texture2D(uTuft,vTuft);
diffuseColor.a = tuft.a * edge * (1.0 + min(vFar * 0.012, 0.32));
float tip = clamp(vTip, 0.0, 1.0);
vec3 base = vGCol;
// Pigment comes from each blade and flower. Ground cover sets the local soil and moisture tint.
vec3 soilTint = clamp(base / max(0.10,dot(base,vec3(0.28,0.54,0.18))),vec3(.76),vec3(1.20));
float dry = vRipe;
// Pale ray petals retain their ivory tips beside the darker green stems.
float flowerTip = step(3.0, floor(vTuft.x*4.0)) * smoothstep(.46,.64,tuft.b);
// Chlorophyll recedes from the upper blade as it ripens. Keep the veins and
// individual seed shapes from the scan while changing the underlying pigment.
float straw = dry * mix(.27, 1., tip) * (1.-flowerTip);
float value = dot(tuft.rgb, vec3(.24,.64,.12));
vec3 strawColor = pow(max(.001,value),.78) * vec3(1.28,.93,.34);
vec3 fresh = mix(tuft.rgb * vec3(.64,1.06,1.12), value*vec3(.48,1.06,.53), .43);
fresh = mix(fresh,tuft.rgb,flowerTip);
vec3 gc = mix(fresh,strawColor,straw) * mix(vec3(1.),soilTint,.27);
float seed = step(1.0,floor(vTuft.x*4.0)) * (1.-step(2.0,floor(vTuft.x*4.0)));
float awn = seed * smoothstep(.50,.85,tip) * dry;
gc *= mix(.54,1.0,pow(tip,.68)) * (1. + .12*awn);
// Fine painted edges become noisy in the distance. Let the local stand
// colour take over as the individual stems become subpixel.
gc = mix(gc,base*(.49+.4*tip),.32*smoothstep(9.,40.,vFar));
diffuseColor.rgb = gc;`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
// The normal represents the whole tuft. A card turning its back to the
// lens still faces the same sky and must receive the same direct light.
normal *= faceDirection;`)
        .replace('#include <lights_lambert_pars_fragment>', /* glsl */ `#include <lights_lambert_pars_fragment>
void meadowDirect(const in IncidentLight light, const in vec3 point, const in vec3 n,
    const in vec3 eye, const in vec3 coatNormal, const in LambertMaterial material,
    inout ReflectedLight total) {
  RE_Direct_Lambert(light,point,n,eye,coatNormal,material,total);
  // Thin laminae also transmit light. Use the actual incident light after
  // clouds, cast shadows and weather have attenuated it.
  float back = saturate(-dot(n,light.direction));
  float forward = pow(saturate(-dot(light.direction,eye)),3.);
  float thickness = mix(.12,.62,vTip) + .53*max(0.,vSweep);
  vec3 transmitted = material.diffuseColor * mix(vec3(.73,1.,.52),vec3(1.,.86,.55),vRipe);
  total.directDiffuse += light.color * transmitted * (RECIPROCAL_PI * thickness * (.29 + .46*back + .62*forward));
}
#undef RE_Direct
#define RE_Direct meadowDirect`)
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vLamp * diffuseColor.rgb;`);
    };
    mat.customProgramCacheKey = () => `grass${size}|${T.toFixed(5)}|${bladeW}|${bladeH}|${fadeIn}|${flowers}`;
    const mesh = this.mesh = new THREE.Mesh(g, mat);
    // tiles are culled here, per frame, against the camera that is about to render
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
  }

  /** Pick the tiles to draw for this camera. */
  cull(frustum: THREE.Frustum) {
    const cam = grassU.uCam.value, T = this.T, NT = this.NT, R = this.reach, R2 = R * R;
    const P = grassU.uPush.value, pn = grassU.uPushN.value, eyeK = grassU.uEyeK.value;
    // Wind is bounded to .85 of the stem, plus its natural lean. No blade
    // dips below the root even under a pusher.
    const mg = this.bladeMax * 1.07 + this.halfWidth, pushMg = this.bladeMax * 0.85 * 1.5;
    const top = this.bladeMax, sag = .03;
    const tx0 = Math.max(0, Math.floor((cam.x - R + HALF) / T)), tx1 = Math.min(NT - 1, Math.floor((cam.x + R + HALF) / T));
    const tz0 = Math.max(0, Math.floor((cam.z - R + HALF) / T)), tz1 = Math.min(NT - 1, Math.floor((cam.z + R + HALF) / T));
    const A = this.aTile.array as Float32Array, B = this.aTileRnd.array as Float32Array;
    let n = 0;
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      const k = tz * NT + tx;
      if (!this.live[k]) continue;
      const x0 = -HALF + tx * T, z0 = -HALF + tz * T, x1 = x0 + T, z1 = z0 + T;
      // beyond the fade-out ring: every blade is zero height
      const dx = cam.x < x0 ? x0 - cam.x : cam.x > x1 ? cam.x - x1 : 0, dz = cam.z < z0 ? z0 - cam.z : cam.z > z1 ? cam.z - z1 : 0;
      if (dx * dx + dz * dz >= R2) continue;
      if (this.inner > 0) {
        const fx = Math.max(cam.x - x0, x1 - cam.x), fz = Math.max(cam.z - z0, z1 - cam.z);
        if (fx * fx + fz * fz <= this.inner * this.inner) continue;
      }
      let pushed = false;
      for (let i = 0; i < pn && !pushed; i++) {
        const p = P[i], px = p.x < x0 ? x0 - p.x : p.x > x1 ? p.x - x1 : 0, pz = p.z < z0 ? z0 - p.z : p.z > z1 ? p.z - z1 : 0;
        if (px * px + pz * pz < p.w * p.w) { pushed = true; break; }
        // the lane toward the lens (EYE.lane), as two more discs along it
        if (i === 0 || eyeK <= 0) continue;
        const cx = cam.x - p.x, cz = cam.z - p.z, dc = Math.hypot(cx, cz) || 1, lane = eyeK * Math.min(dc * EYE.lane, EYE.laneMax), w2 = p.w * p.w * 1.26;
        for (let j = 1; j <= 2; j++) {
          const lx = p.x + (cx / dc) * lane * j * 0.5, lz = p.z + (cz / dc) * lane * j * 0.5;
          const qx = lx < x0 ? x0 - lx : lx > x1 ? lx - x1 : 0, qz = lz < z0 ? z0 - lz : lz > z1 ? lz - z1 : 0;
          if (qx * qx + qz * qz < w2) { pushed = true; break; }
        }
      }
      const wake = grassU.uTrackWindow.value;
      const nearTracks = wake.w > .5 && x1 >= wake.x && z1 >= wake.y &&
        x0 <= wake.x+1/wake.z && z0 <= wake.y+1/wake.z;
      const e = mg + (pushed ? pushMg : 0) + (nearTracks ? .84*this.bladeMax : 0);
      _box.min.set(x0 - e, this.hmin[k] - sag, z0 - e); _box.max.set(x1 + e, this.hmax[k] + top, z1 + e);
      if (!frustum.intersectsBox(_box)) continue;
      if (n >= this.cap) break;
      let h = hash32(tx, tz, this.seed);
      const o = n * 4;
      A[o] = x0; A[o + 1] = z0;
      A[o + 2] = ((h >>> 8) / 16777216) * T; h = next32(h);
      A[o + 3] = ((h >>> 8) / 16777216) * T; h = next32(h);
      // x stays strictly positive so its sign can carry the trample flag
      const r0 = ((h >>> 8) + 1) / 16777218; h = next32(h);
      B[o] = pushed ? -r0 : r0;
      B[o + 1] = (h >>> 8) / 16777216; h = next32(h);
      B[o + 2] = (h >>> 8) / 16777216; h = next32(h);
      B[o + 3] = (h >>> 8) / 16777216;
      n++;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.aTile.clearUpdateRanges(); this.aTile.addUpdateRange(0, n * 4); this.aTile.needsUpdate = true;
      this.aTileRnd.clearUpdateRanges(); this.aTileRnd.addUpdateRange(0, n * 4); this.aTileRnd.needsUpdate = true;
    }
  }
}

export class Grass {
  group = new THREE.Group();
  private layers: Layer[];
  private pushIdx = 1;
  private hooked: THREE.Object3D | null = null;
  constructor(terrain: Terrain, density: number) {
    this.layers = [
      new Layer(terrain, Math.floor(28300 * density), 34, 0.76, 0.68, 7, 0),
      new Layer(terrain, Math.floor(28600 * density), 124, 1.39, 0.76, 9, 13, 0),
    ];
    for (const l of this.layers) this.group.add(l.mesh);
  }
  /** Call once per frame before pushes are added. */
  begin(cam: THREE.Vector3, playerPos: THREE.Vector3) {
    grassU.uCam.value.copy(cam);
    const P = grassU.uPush.value;
    P[0].set(playerPos.x, playerPos.y, playerPos.z, 0.80);
    for (let i = 1; i < MAXPUSH; i++) P[i].w = 0;
    this.pushIdx = 1; grassU.uPushN.value = 1;
    this.hook();
  }
  /** Extra tramplers (mounts, big enemies). */
  push(x: number, z: number, r: number) {
    if (this.pushIdx >= MAXPUSH || !(r > 0)) return;
    grassU.uPush.value[this.pushIdx++].set(x, 0, z, r + EYE.push * grassU.uEyeK.value);
    grassU.uPushN.value = this.pushIdx;
  }
  /**
   * Tile culling has to see the exact camera a render uses, after every push is in and before
   * three uploads attributes for the frame, so it runs from the scene's onBeforeRender.
   */
  private hook() {
    const scene = this.group.parent;
    if (!scene || scene === this.hooked || !(scene as THREE.Scene).isScene) return;
    this.hooked = scene;
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (renderer, sc, camera, geometry, material, group) => {
      prev.call(scene, renderer, sc, camera, geometry, material, group);
      if (!this.group.visible) return;
      _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      for (const l of this.layers) l.cull(_frustum);
    };
  }
}
