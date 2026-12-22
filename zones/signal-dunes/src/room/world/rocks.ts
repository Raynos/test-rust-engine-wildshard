// Procedural rock: the stratified-stone material, and generators for mesa cliffs, arches,
// boulders and big blocky chunks (also used to build the Sleeper).

import * as THREE from 'three';
import { lowerWatchRim } from './watchRun.ts';
import { CLIMBS, climbFoot } from './climbs.ts';
import { bakeLedgeLight } from '../render/ledge.ts';
import { LEDGES, sandstone } from '../render/sandstone.ts';
import { TOLL_PAINT } from './toll.ts';
import { RED_ROAD } from '../render/redRoad.ts';
import { U, ATMO_PARS } from '../render/atmosphere.ts';
import { mulberry32, noise2, fbm2, ridged2, smoothstep, clamp01, lerp } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import { massifD, massifTopY } from './height.ts';
import type { TerrainData } from './height.ts';
import type { MassifDef, ArchDef } from './zone.ts';

// ---------------------------------------------------------------------------------------------
// Material
// ---------------------------------------------------------------------------------------------

export interface RockPalette {
  dark: number;
  light: number;
  /** Colour of sand that settles on ledges. */
  dust: number;
  /** Strata thickness scale (1 = default) and tilt. */
  strata?: number;
  /** 0..1 how much dust gathers on flat tops. */
  dustAmount?: number;
  /** Emissive veins (the Sleeper's signal scars). */
  vein?: number;
}

export const ROCK_PALETTES = {
  red: { dark: 0x70503f, light: 0xbe906b, dust: 0xd19e70, strata: 1, dustAmount: 0.8 },
  tan: { dark: 0x8d7458, light: 0xcfb28c, dust: 0xc69a6a, strata: 1.2, dustAmount: 0.9 },
  bone: { dark: 0x9a927e, light: 0xe2dccb, dust: 0x6a5c5c, strata: 0.5, dustAmount: 0.5 },
  ash: { dark: 0x62565a, light: 0x9c8e90, dust: 0x8a7a78, strata: 0.8, dustAmount: 0.7 },
  sleeper: { dark: 0x55473d, light: 0xae8f71, dust: 0xc59663, strata: .78, dustAmount: 0.75 },
  vault: { dark: 0x3d3a44, light: 0x77727f, dust: 0x8a7a66, strata: 0.6, dustAmount: 0.3 },
} satisfies Record<string, RockPalette>;

const ROCK_VERT = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
attribute float aDust;
attribute vec2 aHollow;
varying vec2 vHollow;
attribute vec3 aTexOff;
uniform float uLocalTex;
varying vec3 vWorld;
varying vec3 vTex;
varying vec3 vNTex;
varying vec3 vN;
varying float vDust;
varying vec3 vEast;
varying vec3 vUp;
void main() {
  vec4 wp = vec4(position, 1.0);
  mat3 rest = mat3(modelMatrix);
  vec3 n = normal;
  vDust = aDust;
  vHollow = aHollow;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    n = mat3(instanceMatrix) * n;
  #endif
  wp = modelMatrix * wp;
  n = normalize(mat3(modelMatrix) * n);
  vWorld = wp.xyz;
  vN = n;
  // Moving things (the Sleeper) texture in their own space so the stone does not swim.
  vTex = uLocalTex > 0.5 ? position + aTexOff : wp.xyz;
  vNTex = uLocalTex > 0.5 ? normal : n;
  vEast = uLocalTex > 0.5 ? normalize(rest[0]) : vec3(1.,0.,0.);
  vUp = uLocalTex > 0.5 ? normalize(rest[1]) : vec3(0.,1.,0.);
  #ifdef RELEASED_BED
    // Chest space +Z faces upwards when the body kneels. Preserve a
    // right-handed basis so the eroded strata bend along the broken edge.
    vTex = vec3(vTex.x, vTex.z, -vTex.y);
    vNTex = vec3(normal.x, normal.z, -normal.y);
    vUp = normalize(rest[2]);
  #endif
  vec4 worldPosition = wp;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = normalize(mat3(viewMatrix) * n);
  #include <shadowmap_vertex>
}`;

const ROCK_FRAG = /* glsl */ `
precision highp float;
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${ATMO_PARS}
${RED_ROAD}
#ifdef PASS_WALL
  uniform sampler2D uToll;
#endif
${LEDGES}
uniform sampler2D uNoiseTex;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uDust;
uniform float uStrata;
uniform float uDustAmount;
uniform vec3 uVein;
uniform float uVeinGlow;
#ifdef RELEASED_BED
uniform vec4 uRefuge;
uniform vec4 uGrip;
#endif
varying vec2 vHollow;
uniform float uGroundShadow;
uniform float uFacet;
varying vec3 vWorld;
varying vec3 vTex;
varying vec3 vNTex;
varying vec3 vN;
varying float vDust;

vec4 tri(vec3 p, vec3 bw, float s) {
  return texture2D(uNoiseTex, p.zy * s) * bw.x + texture2D(uNoiseTex, p.xz * s) * bw.y + texture2D(uNoiseTex, p.xy * s) * bw.z;
}

void main() {
  vec3 wp = vWorld;
  // Blend the smooth normal with the true face normal: reads as fractured, chiselled planes.
  vec3 faceN = normalize(cross(dFdx(wp), dFdy(wp)));
  vec3 Ns0 = normalize(vN);
  #ifdef RELEASED_BED
    if(!gl_FrontFacing) Ns0=-Ns0;
  #endif
  vec3 N = normalize(mix(Ns0, faceN, uFacet * smoothstep(0.25, 0.7, 1.0 - abs(Ns0.y)) * (1.0 - vDust)));
  vec3 V = cameraPosition - wp;
  float dist = length(V);
  V /= dist;
  vec3 tp = vTex;
  vec3 NT = normalize(vNTex);
  vec3 bw = pow(abs(NT), vec3(5.0));
  bw /= (bw.x + bw.y + bw.z);

  vec4 nLo = tri(tp, bw, .017);
  vec4 nMid = tri(tp, bw, .066);
  vec4 nHi = tri(tp, bw, .47);
  vec4 nFine = tri(tp, bw, 2.71);
  float nearK = 1.-smoothstep(24.,118.,dist);
  float steep = 1.-abs(NT.y);
  // Follow the same dipping bed in each projection. Coarse strata should
  // continue around the corner, the small faults should stop and restart.
  float drift = dot(tp.xz, vec2(.034,.019))+(nMid.b-.5)*.71;
  float sy = (tp.y + drift + (texture2D(uNoiseTex,tp.xz*.021).r-.5)*3.6) * uStrata;
  float b1 = texture2D(uNoiseTex,vec2(sy*.018,.31)).r;
  float b2 = texture2D(uNoiseTex,vec2(sy*.074,.57)).g;
  vec3 bed = vec3(tp.x,sy,tp.z);
  vec3 vein = (nLo.rgb-.5) * vec3(6.67,1.84,5.03) + (nMid.brg-.5)*vec3(.91,.25,.75);
  vec3 g0,g1,g2;
  vec2 mainSeam = layerRelief((bed+vein)*vec3(.024,.030,.024),bw,NT,g0);
  vec2 chip = layerRelief((bed+vein*.34)*vec3(.083,.106,.083)+.37,bw,NT,g1);
  vec2 grit = layerRelief((bed+(nMid.gbr-.5)*.24)*vec3(.419,.37,.419)+.74,bw,NT,g2);
  float key = .55*b1 + .45*b2 + .29*(nMid.r-.5) + .19*(nLo.g-.5);
  vec3 alb = mix(uDark,uLight,smoothstep(.245,.754,key));
  // Ledges hold pale grit. Oxide streaks are narrow across the face but
  // broad vertically. A third scale appears at hand distance.
  vec2 mineral = mix(mainSeam,chip,.42);
  float lichen = .97 + (mineral.y-.5)*1.32 + (chip.y-.54)*.51 +
                 (grit.y-.55)*.59*nearK + (nHi.g-.5)*.27;
  float run = mix(texture2D(uNoiseTex,tp.zy*vec2(.17,.011)).a,
                  texture2D(uNoiseTex,tp.xy*vec2(.17,.011)).a,bw.z);
  float streak = smoothstep(.53,.82,run + (nMid.a-.5)*.26)*steep;
  alb = mix(alb,alb*vec3(.4,.47,.6),streak);
  alb *= max(.25,lichen)*(1.+(nFine.b-.5)*.39*nearK);
  float cavity = clamp(mainSeam.x*.78+chip.x*.41+.21*grit.x-.29,.06,1.);
  float raised = clamp(.11+(mainSeam.y+chip.y-1.)*.68,0.,.73);
  vec3 detail = g0*.94 + g1*.64 + g2*(.21+.32*nearK) + (nFine.bgr-.5)*nearK*.32;
  vec3 Nd = normalize(N-orientRelief(detail)*(.48+.42*steep));
  // Keep sand in pockets and at the toe. Do not bury an entire table top.
  float dustK = smoothstep(.64,.97,N.y+(nMid.b-.5)*.39+(nHi.g-.5)*.26 - raised*.22)*uDustAmount;
  dustK = max(dustK,smoothstep(.36,.69,vDust+(nMid.r-.5)*.41+(nHi.b-.5)*.38+(nFine.r-.5)*.14));
  vec3 dustC = uDust*(.71+nHi.r*.34+nFine.g*.19);
  dustC = mix(dustC,uDark*.81,smoothstep(.66,.76,nFine.a)*smoothstep(.45,.6,nHi.a)*.7*nearK);
  float narrows = redRoad(wp);
  // Chips collect below the seams in the inclined skirt. Retain
  // normal variation there even where the slope mask is saturated.
  float gravel = clamp(.70*(grit.y-.5)+.42*(nMid.r-.5)+.36*(nHi.b-.5)+.42*(nFine.g-.5),-.42,.51);
  dustC = mix(dustC,vec3(.254,.114,.061)*(.92+gravel)*(.57+.54*cavity),narrows);
  ${TOLL_PAINT}
  alb = mix(alb,dustC,dustK);
  Nd = normalize(mix(Nd,N,dustK*(.74-.49*narrows)));
  // Open faces pick up cooler sky. Suppress both the ground bounce and
  // the sheen in a joint, retaining a warm grazed leading edge.
  vec3 L = uSunDir;
  float sh = min(getShadowMask(),objectShadow(wp,N));
  float ndl = max(dot(Nd,L),0.) * smoothstep(-.36,.14,dot(N,L));
  float slabShade = 1.-.46*vHollow.x;
  float occ = mix(cavity,.93,dustK) * mix(1.,slabShade,.47);
  alb *= 1.+vHollow.y*.28;
  float occluded = smoothstep(.21,.91,occ);
  vec3 amb = atmoAmbient(Nd) * (occ*.88+.16);
  amb += uSunColor*vec3(.59,.30,.14)*.075*(1.-N.y*.4)*(1.-uUnderground);
  vec3 direct = uSunColor * ndl*sh * (.42+.72*occluded);
  vec3 col = alb*(amb*slabShade+direct)*(.49+.62*occ);
  vec3 Hh = normalize(L+V);
  float fres = pow(1.-clamp(dot(Nd,V),0.,1.),4.);
  float back = max(dot(-V,L),0.);
  col += uSunColor*pow(max(dot(Nd,Hh),0.),32.)*.084*sh*occ*(1.-dustK);
  col += alb*uSunColor*fres*(.044+.37*back*back)*(.13+.87*sh)*occ;
  col += alb*uAmbSky*fres*.19*occ;

  col += firelight(wp,Nd)*alb*occ;
  // ---- signal veins (emissive) ----
  if (uVeinGlow > 0.001) {
    #ifdef RELEASED_BED
      // The high walls and worn tread get their light from the same
      // deep parts of the new fault. Leave the rest of the face dark
      // enough for the grip or the active brace to win at a glance.
      float opening=1.-smoothstep(.37,.67,mainSeam.x);
      float salt=1.-smoothstep(.24,.51,chip.x);
      float bright=smoothstep(.34,.67,nLo.b*.68+nMid.r*.32);
      float current=.59+.24*sin(uTime*1.34+tp.y*.41+nMid.r*3.2);
      float hot=(opening+.37*salt)*(.19+.81*bright)*current*(.36+steep*1.54);
      col*=1.-.41*opening;
      col+=uVein*uVeinGlow*hot*(6.35+4.33*nHi.a);
      // Project the held note onto the fracture below the grip. The
      // stone is visible from a lower ledge even when the cap is not.
      vec3 dp=wp-uGrip.xyz;
      float reach=uGrip.w*(1.-smoothstep(.16,7.4,dot(dp,dp)));
      col+=reach*reach*(vec3(.144,.057,.014)+vec3(1.32,.62,.095)*(opening+.39*salt));
    #elif defined(LIVING_ROCK)
    // A hot channel cut through cooler, blackened clinker. From the
    // ground the separate hot edges merge to the old distant signal.
    vec4 channel=tri(tp,bw,.045);
    float gate=abs(tri(tp,bw,.016).r-.5);
    float path=channel.a-.5;
    float tail=1.-smoothstep(.02,.10,gate);
    float pulse = 0.65 + uStoneFlash * .13 * sin(uTime * 1.3 + tp.y * 0.08);
    float nearSeam=1.-smoothstep(38.,135.,dist);
    float fade=(1.-smoothstep(0.,.022,abs(path)))*tail;
    float cleft=path+.041*(nHi.r-.5)+.017*(nFine.g-.5)+.019*(chip.y-.47);
    float split=abs(cleft+.073*(channel.b-.47)-.018+.008*(nFine.b-.54));
    float ash=smoothstep(.26,.69,nHi.g*.56+grit.y*.44);
    float width=.0027+.0058*ash;
    float band=abs(cleft);
    float filterW=min(.009,.39*fwidth(cleft));
    float inner=1.-smoothstep(.0004,width+filterW,band);
    float branch=(1.-smoothstep(.0001,.0028+filterW,split))*smoothstep(.39,.66,nHi.b);
    float rind=(1.-smoothstep(.002,.019,band))+.38*branch;
    float gleam=max(inner,.63*branch)*(.54+.65*ash);
    float soot=(1.-smoothstep(.012,.038,band))*(.43+.39*nFine.g);
    float bedShade=1.-smoothstep(.0,.06,abs(path));
    col*=1.-uVeinGlow*mix(.15*bedShade,soot*tail,nearSeam);
    vec3 fire=uVein*(rind*.96+gleam*6.78)+vec3(1.2,.72,.19)*inner*inner*ash;
    col+=uVeinGlow*pulse*mix(uVein*fade*6.,fire*tail,nearSeam);
    #else
    float v1 = abs(tri(tp, bw, 0.045).a - 0.5);
    float v2 = abs(tri(tp, bw, 0.016).r - 0.5);
    float vein = (1.0 - smoothstep(0.0, 0.022, v1)) * (1.0 - smoothstep(0.02, 0.1, v2));
    float pulse = 0.65 + 0.35 * sin(uTime * 1.3 + tp.y * 0.08);
    col += uVein * vein * uVeinGlow * pulse * 6.0;
    col = mix(col, col * 0.7, (1.0 - smoothstep(0.0, 0.06, v1)) * uVeinGlow * 0.5);
    #endif
  }

  #ifdef RELEASED_BED
    // The crown's inset metal shares the batch, sky, moving shadow
    // and sand wear. Each face has a single negative finish code.
    if(vDust<-.5){
      vec3 metal=vec3(.413,.172,.055);
      if(vDust<-1.5)metal=vec3(.018,.045,.06);
      if(vDust<-2.5)metal=vec3(.963,.605,.181);
      if(vDust<-3.5)metal=vec3(.009,.006,.006);
      float patina=smoothstep(.49,.7,nFine.a+.46*(nHi.g-.45)+.06*(nFine.r-.5));
      float scratches=clamp((nFine.b-.47)*1.4+(grit.y-.5)*.86,-.44,.39);
      metal=mix(metal,vec3(.043,.099,.087),patina*.73);
      float shine=pow(max(0.,dot(Hh,N)),30.);
      col=metal*(atmoAmbient(N)+.205+direct)*(.62+.42*nFine.g+scratches)
         +(.12+.83*metal)*(.31*fres+shine*1.9*sh*uSunColor);
    }
    // One lit shelter. Its centre comes from the live collision shape,
    // each cut from a position on that plane. Leave the bronze visible
    // under the signal, including on sunlit sand and in deep shade.
    vec3 offset=wp-uRefuge.xyz;
    float r=length(offset);
    if (uRefuge.w>0. && r<3.41 && abs(dot(vUp,offset))<.06) {
      vec2 p=vec2(dot(offset,vEast),dot(offset,cross(vUp,vEast)));
      float phase=atan(p.y,p.x+.0001)*.159154943;
      float chisel=abs(fract(phase*40.+.5)-.5);
      float breakK=abs(fract(phase*8.+.5)-.5);
      float grit=(nHi.a-.5)*.061+(nFine.r-.5)*.028;
      float d=r+grit-2.77;
      float strong=1.-smoothstep(.032,.052,breakK);
      float hollow=1.-smoothstep(.086,.113,abs(d));
      float teeth=1.-smoothstep(.076,.14,chisel);
      float tooth=teeth*(1.-smoothstep(.04,.062,abs(d+.093)));
      float point=1.-smoothstep(.022,.037,abs(breakK*.95+abs(d+.09)*.46-.099));
      float leaf=point*(1.-smoothstep(.183,.24,abs(d+.09)));
      float coin=1.-smoothstep(.011,.032,abs(abs(d)-.094));
      float border=1.-smoothstep(.011,.023,abs(d+.207));
      float work=max(max(coin,tooth),max(leaf,border*.84));
      float weather=clamp(.75+.64*(nHi.g-.5)+.42*(nFine.g-.5),.28,1.);
      vec3 brass=vec3(.64,.31,.067)*(amb+.36+direct)*weather;
      col*=1.-.74*max(hollow,work);
      col+=brass*work;
      float light=(1.-smoothstep(.014,.053,abs(d)))*(1.-.86*strong)*(.83-.34*teeth);
      float lit=max(light,leaf*.56*weather);
      col+=uVein*(.34*lit+1.25*uRefuge.w*lit*weather);
    }
  #endif
  col *= footsteps(wp);
  col = atmoFog(col, wp);
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeRockMaterial(p: RockPalette, opts: { groundShadow?: boolean; side?: THREE.Side; toll?: THREE.Texture } = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: ROCK_VERT,
    fragmentShader: ROCK_FRAG,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...U,
      uBeds: { value: sandstone() },
      uDark: { value: new THREE.Color(p.dark) },
      uLight: { value: new THREE.Color(p.light) },
      uDust: { value: new THREE.Color(p.dust) },
      uStrata: { value: p.strata ?? 1 },
      uDustAmount: { value: p.dustAmount ?? 0.8 },
      uVein: { value: new THREE.Color(p.vein ?? 0xff7a2a) },
      uVeinGlow: { value: 0 },
      uGroundShadow: { value: opts.groundShadow === false ? 0 : 1 },
      uFacet: { value: 0.22 },
      uLocalTex: { value: 0 },
    },
    lights: true,
    fog: false,
    side: opts.side ?? THREE.FrontSide,
  });
  if(opts.toll){
    const paint=opts.toll;
    mat.defines.PASS_WALL=1;
    mat.uniforms.uToll={value:paint};
    mat.addEventListener('dispose',()=>paint.dispose());
  }
  Object.assign(mat.defaultAttributeValues,{aHollow:[0,0],aDust:[0],aTexOff:[0,0,0]});
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Mesa / butte / pinnacle cliffs
// ---------------------------------------------------------------------------------------------

/** Radius along a direction from the massif centre at which massifD == 1 (the rim). */
function rimRadius(m: MassifDef, dirX: number, dirZ: number): number {
  let lo = 0;
  let hi = (m.rx + m.rz) * 1.6;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (massifD(m, m.x + dirX * mid, m.z + dirZ * mid) < 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Cliff wall around a massif: follows the rim of the heightfield plateau, steps out in ledges
 * where harder beds protrude, breaks into buttresses and chimneys, and spreads into a talus
 * apron at the foot. Returned geometry is in world space.
 */
export function buildMassifGeometry(m: MassifDef, terrain: TerrainData): THREE.BufferGeometry {
  const perim = Math.PI * (m.rx + m.rz) * 1.1;
  const segs = Math.max(90, Math.min(320, Math.round(perim / 0.85)));
  const seed = Math.abs(Math.round(m.x * 13 + m.z * 7)) + 1;

  // Per-angle rim + base.
  const rim: number[] = [];
  const baseY: number[] = [];
  const topY: number[] = [];
  const dirs: [number, number][] = [];
  let minBase = Infinity;
  let maxTop = -Infinity;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    dirs.push([dx, dz]);
    const r = rimRadius(m, dx, dz);
    rim.push(r);
    const ty = massifTopY(m, m.x + dx * r * 0.96, m.z + dz * r * 0.96);
    topY.push(ty);
    // Ground a little way outside the rim (where the talus lands).
    const gy = terrain.heightAt(m.x + dx * (r + 7), m.z + dz * (r + 7));
    baseY.push(gy);
    minBase = Math.min(minBase, gy);
    maxTop = Math.max(maxTop, ty);
  }

  const height = maxTop - minBase;
  const rows = Math.max(20, Math.min(90, Math.round(height / 0.8)));
  // Bed hardness per height band (shared around the whole massif so ledges run horizontally).
  const bandH = 7.5;
  const hardness = (y: number) => {
    const fb = y / bandH + noise2(y * 0.05, seed * 0.37, 77) * 0.6;
    const b0 = Math.floor(fb);
    const t = fb - b0;
    const h0 = hash1(b0 + seed * 3.1);
    const h1 = hash1(b0 + 1 + seed * 3.1);
    // Hard transitions between beds so ledges read as steps.
    const k = smoothstep(0.86, 0.99, t);
    return lerp(h0, h1, k);
  };

  const climb = CLIMBS.find(c=>c.massif===m.id);
  const pin = climb && climbFoot(climb.id);
  const cols = segs;
  const capRows = 3;
  const vertCount = (rows + 1 + capRows) * cols;
  const pos = new Float32Array(vertCount * 3);
  const dust = new Float32Array(vertCount);
  const taper = m.kind === 'pinnacle' ? 0.3 : m.kind === 'butte' ? 0.07 : 0.02;
  // A short rubble skirt only. The heightfield is the ground everything stands on (enemies, camps,
  // quest sites), so the apron must not bury it: a big talus cone hid whatever was near a cliff.
  const talusFrac = m.kind === 'pinnacle' ? 0.08 : 0.1;
  const talusOut = Math.min(m.kind === 'mesa' ? 5 : 3.5, height * talusFrac * 1.25);

  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 = foot, 1 = rim
    for (let i = 0; i < cols; i++) {
      const [dx, dz] = dirs[i];
      const a = (i / cols) * Math.PI * 2;
      const by = baseY[i] - 2.5;
      const ty = topY[i] + 0.25;
      const y = lerp(by, ty, v);
      const hAbove = y - by;
      // Talus apron: a straight slope of rubble with a slightly concave toe.
      const tk = 1 - smoothstep(0, talusFrac, v);
      let out = talusOut * Math.pow(tk, 1.25);
      // Whole-body taper for buttes and pinnacles (wider low, narrower high), plus a slight batter.
      out += (1 - v) * (taper * rim[i] + 2.2);
      // Benches: only the hardest beds stand proud; the rest of the wall is sheer.
      // Original foot, chimney below each timber stage and walkable rim
      // are shared with the navigation and motor. Weather the wall between.
      const bearing=pin ? Math.hypot(dx-pin.dx,dz-pin.dz)*rim[i] : Infinity;
      const safeBand=m.id==='kite_roost'||m.id==='lastwater_rock'?0:
        smoothstep(6,10,y-baseY[i])*(1-smoothstep(.83,.95,v))*smoothstep(3.4,6.5,bearing);
      const bedY = y+safeBand*(.034*dx*rim[i]+.019*dz*rim[i]+noise2(dx*2.1,dz*2.1,seed+57)*.44);
      const hard = hardness(bedY);
      const cliffK = smoothstep(talusFrac * 0.7, talusFrac * 1.1, v);
      const ledge = (Math.max(0, hard - 0.6) * 4.2 - Math.max(0, 0.3 - hard) * 1.6) * cliffK * (1 - smoothstep(0.9, 1, v));
      out += ledge;
      const fold = bedY/10.6 + noise2(dx*2.3,dz*2.3,seed+4)*.057;
      const floor = Math.floor(fold);
      const vBed = fold-floor;
      const projecting = smoothstep(.10,.22,vBed)*(1-smoothstep(.74,.97,vBed));
      const recess = (1-projecting)*(.35+hash1(floor+seed))*(.24+hard*.87);
      const exposed = safeBand * smoothstep(.1,.27,v)*(1-smoothstep(.82,.987,v));
      out += (.53-recess + (hash1(floor*7.3+seed)-.5)*1.38) * exposed;
      // Caprock: a hard lid that overhangs the wall a little.
      out += smoothstep(0.9, 0.94, v) * 1.5;
      // Buttresses and chimneys: vertical structure that varies slowly with height.
      const ang = a * (m.rx + m.rz) * 0.5; // ~metres along the perimeter
      const but = fbm2(ang * 0.045 + seed, y * 0.008, 2, 41) * 5.0 * smoothstep(0.05, 0.3, v);
      // Columnar jointing: the face breaks into vertical slabs, each set back by its own amount,
      // with dark open joints between them. Joint lines wander a little with height.
      const cw = 4.6;
      const cf = ang / cw + noise2(y * 0.03, seed, 59) * 0.35;
      const ci = Math.floor(cf);
      const ct = cf - ci;
      const colOff = (hash1(ci * 1.37 + seed) - 0.5) * 2.4 + (hash1(ci * 0.71 + Math.floor(y / 9) * 3.3 + seed) - 0.5) * 1.5;
      const joint = -(1 - smoothstep(0.0, 0.11, Math.min(ct, 1 - ct))) * 1.3;
      const colK = cliffK;
      const chim = -smoothstep(0.66, 0.9, ridged2(ang * 0.05 + seed * 0.3, y * 0.004 + 3.3, 2, 43)) * 3.2 * smoothstep(0.12, 0.4, v);
      const rough = noise2(ang * 0.6, y * 0.35, 45) * 0.4 + noise2(ang * 1.9, y * 1.1, 47) * 0.18;
      const cut = (1-smoothstep(.0,.062,Math.abs(Math.sin(ang*.53+y*.018+seed))))*.38;
      const ledgeRough = (1-projecting)*noise2(ang*1.13,bedY*.39,seed+7)*.63;
      const crack = (.6+Math.abs(noise2(ang*.31,bedY*.074,seed+42)))*joint;
      out += but + chim + rough + (colOff + joint)*colK;
      out += exposed*(crack*.45 - cut + .34*colOff + ledgeRough);
      // Pull the very top in to meet the plateau rim.
      out *= 1 - smoothstep(0.9, 1, v) * 0.75;
      // Keep the wall outside the heightfield's own (near-vertical) rise.
      // The wall must stay outside the heightfield's own rise or the terrain pokes through.
      const r = rim[i] * (1.0 + 0.012) + Math.max(out + 1.7 * (1 - smoothstep(0.9, 1, v)), 0.0) + 0.3;
      const k = (j * cols + i) * 3;
      dust[j * cols + i] = Math.min(1, tk * 1.6);
      const px = m.x + dx * r;
      const pz = m.z + dz * r;
      let py = y;
      if (tk > 0) {
        // The apron sits on the real ground: its toe is buried, its head meets the wall.
        const g = terrain.heightAt(px, pz);
        const talusH = Math.max(0, lerp(by, ty, talusFrac) - g);
        const conform = g - 1.6 + (1 - Math.pow(tk, 0.8)) * (talusH + 1.6) + noise2(ang * 0.3, v * 9, 49) * 0.7 * tk;
        py = Math.min(Math.max(py, conform - 4), conform);
        py = lerp(py, conform, smoothstep(0, 0.5, tk));
      }
      pos[k] = px;
      pos[k + 1] = py;
      pos[k + 2] = pz;
      void hAbove;
    }
  }
  // Cap rows: fold over the rim onto the plateau so there is never a gap.
  for (let c = 1; c <= capRows; c++) {
    const j = rows + c;
    const inset = [0.96, 0.84, 0.69][c - 1];
    for (let i = 0; i < cols; i++) {
      const [dx, dz] = dirs[i];
      const r = rim[i] * inset;
      const x = m.x + dx * r;
      const z = m.z + dz * r;
      const k = (j * cols + i) * 3;
      pos[k] = x;
      pos[k + 1] = Math.max(terrain.heightAt(x, z), massifTopY(m, x, z)) + [0.2, 0.14, -0.3][c - 1];
      pos[k + 2] = z;
    }
  }
  if (m.id === 'lastwater_rock') {
    for (let i=0; i<pos.length; i+=3) pos[i+1] = lowerWatchRim(pos[i],pos[i+1],pos[i+2]);
  }
  const idx: number[] = [];
  const totalRows = rows + capRows;
  for (let j = 0; j < totalRows; j++) {
    for (let i = 0; i < cols; i++) {
      const i2 = (i + 1) % cols;
      const a = j * cols + i;
      const b = j * cols + i2;
      const c = (j + 1) * cols + i;
      const d = (j + 1) * cols + i2;
      // Outward-facing (angle increases counter-clockwise seen from +y looking down with z toward viewer).
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDust', new THREE.BufferAttribute(dust, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  bakeLedgeLight(geo,cols,true);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

// ---------------------------------------------------------------------------------------------
// Arches
// ---------------------------------------------------------------------------------------------

/** A natural arch: a noisy tube swept along a flattened parabola from foot A to foot B. */
export function buildArchGeometry(a: ArchDef, terrain: TerrainData): THREE.BufferGeometry {
  const ya = terrain.heightAt(a.ax, a.az) - 3;
  const yb = terrain.heightAt(a.bx, a.bz) - 3;
  const top = Math.max(ya, yb) + 3 + a.rise;
  const eye = a.id === 'threadneedle';
  const along = eye ? 120 : 46;
  const around = 18;
  const pos = new Float32Array((along + 1) * around * 3);
  const dx = a.bx - a.ax;
  const dz = a.bz - a.az;
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const sx = -uz; // sideways
  const sz = ux;
  const seed = Math.abs(a.ax * 3 + a.az);
  const centre = (t: number, out: THREE.Vector3) => {
    // Super-elliptic arch: steep legs, broad flat crown.
    const s = t * 2 - 1;
    const yN = Math.pow(1 - Math.pow(Math.abs(s), 2.6), 1 / 2.2);
    const base = lerp(ya, yb, t);
    const wob = noise2(t * 3.1, seed, 51) * 1.4;
    out.set(a.ax + dx * t + sx * wob, base + (top - base) * yN, a.az + dz * t + sz * wob);
    return out;
  };
  const p = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3(sx, 0, sz);
  const up = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    // The inner face of the two original foot rings is also the
    // recovery path after a missed slide. Keep those triangles exact.
    const near = Math.min(i, along - i);
    const t = !eye ? i / along
      : i < 2 ? i / 46
      : i > along - 2 ? (46 + i - along) / 46
      : (2 + 42 * (i - 2) / (along - 4)) / 46;
    centre(t, p);
    const h = eye && near > 2 ? .002 : .01;
    centre(Math.min(1, t + h), p2);
    tan.copy(p2).sub(centre(Math.max(0, t - h), up)).normalize();
    up.crossVectors(side, tan).normalize();
    // Thicker at the feet, thinner over the crown; deeper than it is wide.
    const s = Math.abs(t * 2 - 1);
    const thick = a.thick * (0.62 + 0.75 * s * s) * (0.85 + 0.3 * noise2(t * 5, seed + 9, 53));
    for (let j = 0; j < around; j++) {
      const ang = (j / around) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const bump = 1 + 0.26 * noise2(t * 9 + ca * 1.7, sa * 1.7 + seed, 55) + 0.1 * noise2(t * 31 + ca * 4, sa * 4, 57);
      // Blocky cross-section (super-ellipse) so it reads as bedded stone, not a pipe.
      const se = Math.pow(Math.pow(Math.abs(ca), 3.2) + Math.pow(Math.abs(sa), 3.2), -1 / 3.2);
      let rw = thick * 0.5 * 1.25 * se * bump;
      let rh = thick * 0.5 * se * bump;
      if (eye) {
        // Wind has worked through a tilted fin. The western shoulder
        // retains the broken cap. Its broad foot and the thinner eastern
        // spur taper into the sand. Preserve the lash point at midspan.
        const y = p.y + up.y * sa * rh;
        const base = lerp(ya, yb, t);
        const above = y - base - 3;
        const u = t + .013 * ca + .013 * noise2(t * 16, ca * 1.8, 92);
        const foot = smoothstep(12, 1.5, above);
        const shoulder = smoothstep(-.1, .13, u) * smoothstep(.36, .20, u);
        const out = smoothstep(-.31, .84, sa);
        const stack = shoulder * (2.61 + 1.56 * smoothstep(.233, .19, u)
          - 1.63 * smoothstep(.028, .004, Math.abs(u - .106)));
        const horn = smoothstep(.64, .77, u) * smoothstep(.86, .787, u);
        const rib = foot * (u < .5 ? 3.11 : 1.75) + stack + 1.32 * horn;
        const course = (y + .037 * p.x + .21 * ca + .13 * noise2(t * 8, sa * 1.8, 119)) * .69;
        const f = course - Math.floor(course);
        const bed = noise2(Math.floor(course), 1.83, 71);
        const edge = (.1 + .32 * Math.max(0, bed)) * smoothstep(.03, .33, f) * smoothstep(.99, .81, f);
        const grain = noise2(t * 28 + ca, sa * 3, 97);
        const cut = .22 * (1 - smoothstep(0, .15, Math.abs(f - .04)));
        const seam = 1 - smoothstep(.012, .075, Math.abs(noise2(t * 9 + ca, sa * 1.21 + .03 * course, 18)));
        const wear = .14 * grain + .095 * noise2(t * 68 + ca * 3, sa * 7, 19) + edge - cut - .2 * seam;
        const taper = smoothstep(.03, .13, Math.abs(t - .5)) * (near <= 2 ? smoothstep(.18, .86, sa) : 1);
        // The rounded throat takes fewer deep cuts than the exposed
        // laminae. Keep the short, concave faces from folding back.
        rw += taper * (rib * (.22 + .47 * out) + wear * (.68 + .75 * out));
        rh += taper * (rib * out + wear * (.33 + .85 * out));
      }
      const k = (i * around + j) * 3;
      pos[k] = p.x + side.x * ca * rw + up.x * sa * rh;
      pos[k + 1] = p.y + side.y * ca * rw + up.y * sa * rh;
      pos[k + 2] = p.z + side.z * ca * rw + up.z * sa * rh;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const j2 = (j + 1) % around;
      const A = i * around + j;
      const B = i * around + j2;
      const C = (i + 1) * around + j;
      const D = (i + 1) * around + j2;
      // The frame is (side, side × tangent). Advance along the span
      // before going around it so the visible face is the outside.
      idx.push(A, C, B, B, C, D);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  bakeLedgeLight(geo, around, true);
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------------------------
// Boulders and chunks
// ---------------------------------------------------------------------------------------------

/**
 * A boulder: a subdivided cube pushed toward a blocky super-ellipsoid, cut by a few random
 * planes (fracture faces), bedded, and roughened. Unit-ish size (radius ~1).
 */
export function buildBoulderGeometry(seed: number, opts: { detail?: number; blocky?: number; flat?: number; strata?: number } = {}): THREE.BufferGeometry {
  const rng = mulberry32(seed * 7919 + 13);
  const detail = opts.detail ?? 10;
  const geo = new THREE.BoxGeometry(2, 2, 2, detail, detail, detail);
  // Weld so the displaced cube has no seams.
  const merged = mergeVerts(geo);
  const pos = merged.getAttribute('position') as THREE.BufferAttribute;
  const blocky = opts.blocky ?? 3.2;
  const flat = opts.flat ?? 1;
  const planes: { n: THREE.Vector3; d: number }[] = [];
  const nPlanes = 3 + Math.floor(rng() * 4);
  for (let i = 0; i < nPlanes; i++) {
    const n = new THREE.Vector3(rng() * 2 - 1, (rng() * 2 - 1) * 0.6, rng() * 2 - 1).normalize();
    planes.push({ n, d: 0.62 + rng() * 0.28 });
  }
  const v = new THREE.Vector3();
  const sx = 0.75 + rng() * 0.6;
  const sy = (0.55 + rng() * 0.5) * flat;
  const sz = 0.75 + rng() * 0.6;
  const strata = opts.strata ?? 0.06;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Cube -> super-ellipsoid
    const l = Math.pow(Math.pow(Math.abs(v.x), blocky) + Math.pow(Math.abs(v.y), blocky) + Math.pow(Math.abs(v.z), blocky), 1 / blocky);
    v.multiplyScalar(1 / Math.max(l, 1e-4));
    // Fracture planes clip it
    for (const p of planes) {
      const dd = v.dot(p.n) - p.d;
      if (dd > 0) v.addScaledVector(p.n, -dd);
    }
    // Lumps
    const n1 = fbm2(v.x * 1.3 + seed, v.y * 1.3 + v.z * 0.9, 3, 61) * 0.2;
    const n2 = noise2(v.x * 4 + v.z * 3.1, v.y * 4 + seed, 63) * 0.05;
    const len = v.length();
    v.multiplyScalar((len + n1 + n2) / Math.max(len, 1e-4));
    // Bedding steps
    const bed = Math.sin(v.y * 9 + seed) * strata;
    v.x *= 1 + bed;
    v.z *= 1 + bed;
    v.set(v.x * sx, v.y * sy, v.z * sz);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** Weld coincident vertices (position only). */
export function mergeVerts(geo: THREE.BufferGeometry, tol = 1e-4): THREE.BufferGeometry {
  const src = geo.getAttribute('position') as THREE.BufferAttribute;
  const index = geo.getIndex();
  const map = new Map<string, number>();
  const outPos: number[] = [];
  const remap = new Uint32Array(src.count);
  const inv = 1 / tol;
  for (let i = 0; i < src.count; i++) {
    const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
    const key = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = outPos.length / 3;
      outPos.push(x, y, z);
      map.set(key, id);
    }
    remap[i] = id;
  }
  const outIdx: number[] = [];
  const n = index ? index.count : src.count;
  for (let i = 0; i < n; i += 3) {
    const a = remap[index ? index.getX(i) : i];
    const b = remap[index ? index.getX(i + 1) : i + 1];
    const c = remap[index ? index.getX(i + 2) : i + 2];
    if (a !== b && b !== c && a !== c) outIdx.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  out.setIndex(outIdx);
  return out;
}

export function rngRock(rng: Rng): number {
  return Math.floor(rng() * 1e6);
}
void clamp01;
