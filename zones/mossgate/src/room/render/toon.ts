// The toon material every solid thing in the world uses.
import * as THREE from 'three';
import { G } from './globals.ts';
import { COMMON, FOG, LIGHTING, UNIFORMS, VERT_BODY, VERT_COMMON } from './glsl.ts';
import { LOOK } from './look.ts';

export interface ToonOpts {
  color?: THREE.ColorRepresentation;
  vertexColors?: boolean;
  /** Faceted low-poly shading from screen-space derivatives. */
  flat?: boolean;
  rim?: number;
  emissive?: number;
  /** Sway in the wind. Needs an `aSway` float attribute (0 at the root, 1 at the tips). */
  wind?: number;
  /** Crown centre height and radius of an instanced tree in its local model. */
  treeCrown?: [number, number];
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  /** Skip the shadow lookup (far scenery, tiny props). */
  noShadow?: boolean;
  /** Soft colour variation painted over the surface from the shared noise texture. */
  mottle?: number;
  /** A creature's hide, drawn in its rest pose: 1 fur, 2 stone, 3 dappled skin, 4 an uneven wash only, 5 cloth
   * (the wash and a dragged brush). Ink look only. */
  hide?: 1 | 2 | 3 | 4 | 5;
  /** Wood: boards and grain drawn along each part's long axis. Needs an `aGrain` attribute (art/geo.ts). Ink look only. */
  grain?: boolean;
  /** Leaf, turf and thatch: laid in short dabs of the brush that run down the surface. Ink look only. */
  dabs?: boolean;
  /** Built stone laid in courses. Needs `aGrain`, zero off built work (art/geo.ts build({ course })). Ink look only. */
  course?: boolean;
  /** Stone: a few wandering cracks and a settled, grainy wash. Ink look only. */
  cracks?: boolean;
  /** Moss creeping over upward faces (0..1). */
  moss?: number;
  mossColor?: THREE.ColorRepresentation;
  /** Bands of darker and lighter rock across steep faces (0..1). */
  strata?: number;
  /** Bedrock with mineral seams, or laid flags in excavated rooms. */
  caveShell?: boolean;
  apertureBank?: boolean;
  /** Moving waterwheel timber, with a wetting line at world elevation. */
  wheelWaterLevel?: number;
}

const vert = /* glsl */ `
#ifdef CAVE_SHELL
attribute float aPaving;
#endif
${VERT_COMMON}
varying vec3 vWp;
#ifdef MILL_WHEEL
varying vec3 vWheel;
uniform float uWheelWater;
#endif
varying vec3 vN;
varying vec3 vCol;
#ifdef OAK_FOLIAGE
varying vec2 vOakUV;
#endif
#ifdef CAVE_SHELL
varying float vPaving;
#endif
#ifdef WIND
attribute float aSway;
uniform float uWindAmt;
#endif
#ifdef TREE
uniform vec2 uTreeCrown;
varying float vLeaf;
#endif
#if defined(GRAIN) || defined(COURSE)
attribute vec3 aGrain;
varying vec3 vGrain;
#endif
#ifdef HIDE
varying vec3 vRest;
varying vec3 vRestN;
#endif
void main() {
  ${VERT_BODY}
  #ifdef MILL_WHEEL
    vWheel = position;
  #endif
  #ifdef CAVE_SHELL
    vPaving = aPaving;
  #endif
  #ifdef HIDE
    vRest = position; vRestN = normal;
  #endif
  #if defined(GRAIN) || defined(COURSE)
    vGrain = mat3(modelMatrix) * aGrain;
  #endif
  #ifdef OAK_FOLIAGE
    // Use the resting wood coordinates so the brushwork travels with a gust.
    vOakUV = vec2(dot(wp.xz, vec2(.82,.57)), wp.y + dot(wp.xz, vec2(-.58,.82))*.57)*.194;
  #endif
  #ifdef WIND
    float ph = uTime * 1.5 + wp.x * 0.09 + wp.z * 0.12;
    float gust = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.28 + sin(ph * 5.3 + wp.y) * 0.1;
    wp.xz += uWind.xy * gust * uWind.z * aSway * uWindAmt;
    wp.y -= abs(gust) * aSway * uWindAmt * 0.12;
  #endif
  vWp = wp.xyz;
  vN = wn;
  vCol = vec3(1.0);
  #ifdef USE_COLOR
    vCol *= color.rgb;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol *= instanceColor;
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
  #if defined(TREE) && defined(USE_INSTANCING)
    vLeaf = smoothstep(0.15,0.26,aSway);
    // Make one visibility decision for the rooted tree. Cutting fragments from
    // its bark left a floating crown above a stump when the camera turned.
    vec3 ray = uPlayer.xyz + vec3(0.0, 1.0, 0.0) - cameraPosition;
    float reach = length(ray);
    if (reach < 15.0 && reach > 0.01) {
      vec3 axis = ray / reach;
      mat4 tree = modelMatrix * instanceMatrix;
      vec3 crown = (tree * vec4(0.0, uTreeCrown.x, 0.0, 1.0)).xyz;
      vec3 trunk = tree[3].xyz;
      vec3 crownToRay = cameraPosition + axis * clamp(dot(crown-cameraPosition,axis),0.0,max(reach-0.8,0.0)) - crown;
      float width = length(tree[0].xyz);
      vec2 groundRay = ray.xz;
      float t = clamp(dot(trunk.xz-cameraPosition.xz,groundRay)/max(dot(groundRay,groundRay),0.001),0.0,0.94);
      vec3 trunkPoint = cameraPosition + ray*t - trunk;
      bool behindBark = length(trunkPoint.xz) < 0.46*width && trunkPoint.y > -0.1 && trunkPoint.y < crown.y-trunk.y;
      if (behindBark || length(crownToRay * vec3(1.0,1.6,1.0)) < uTreeCrown.y * width) gl_Position = vec4(2.0,2.0,2.0,1.0);
    }
  #endif
}
`;

const frag = /* glsl */ `
${UNIFORMS}
#ifdef ROOF_TURF
uniform sampler2D uTurfPigment;
#endif
uniform vec3 uTint;
uniform float uRim;
uniform float uEmissive;
uniform vec4 uFlash;
uniform float uOpacity;
#ifdef OAK_FOLIAGE
uniform sampler2D uOakPigment;
#endif
uniform float uMottle;
uniform float uMoss;
uniform float uStrata;
uniform vec3 uMossCol;
varying vec3 vWp;
#ifdef MILL_WHEEL
varying vec3 vWheel;
uniform float uWheelWater;
#endif
varying vec3 vN;
varying vec3 vCol;
#ifdef OAK_FOLIAGE
varying vec2 vOakUV;
#endif
#ifdef TREE
varying float vLeaf;
#endif
#ifdef CAVE_SHELL
varying float vPaving;
#endif
#if defined(GRAIN) || defined(COURSE)
varying vec3 vGrain;
#endif
#ifdef HIDE
varying vec3 vRest;
varying vec3 vRestN;
#endif
${COMMON}
${LIGHTING}
${FOG}
void main() {
  #if defined(WIND) && !defined(TREE)
    // Foliage never blinds the camera, and it is never a veil. A clump of leaves whose middle lies within three
    // paces of the line from the lens to the hero is not drawn at all; every other clump is drawn whole. (The middle
    // is taken a pace and a half in under the leaf, which is near enough for a round clump, so the cut falls between
    // clumps and the pen draws its edge.) Faded by dither a crown hung as a dark stippled sheet over half a phone.
    if (distance(vWp, uCamPos) < 0.9) discard;
    vec3 mid = vWp - normalize(vN) * 1.4 - uCamPos;
    vec3 wH = uPlayer.xyz + vec3(0.0, 0.95, 0.0) - uCamPos;
    float wl = length(wH);
    // (along the line only what hangs over head height goes, a crown: flowers, reeds and flat stones in this paint
    // stand at the hero's feet and stay, and what is at the lens itself goes whatever its height)
    float wt = wl < 15.0 && vWp.y > uPlayer.y + 2.2 ? clamp(dot(mid, wH / max(wl, 0.001)), 0.0, max(wl - 0.8, 0.0)) : 0.0;
    if (length(mid - wH / max(wl, 0.001) * wt) < 3.0) discard;
  #endif
  #if !defined(ALIVE) && !defined(TREE)
  {
    // Whatever stands between the lens and the hero is cut away in the hero's own shape, hood to boots, with a
    // dithered rim: a brazier's bowl, a post or a cart never hides who you are playing. (The shape is measured
    // where the hero stands, along each line of sight, so it is one size on the screen; it narrows to the boots
    // so the ground they stand on is never cut.)
    vec3 toH = uPlayer.xyz + vec3(0.0, 0.95, 0.0) - uCamPos;
    float hl = length(toH);
    vec3 hd = toH / max(hl, 0.001);
    vec3 toF = vWp - uCamPos;
    float along = dot(toF, hd);
    if (hl < 15.0 && hl > 2.0 && along > 0.0 && along < hl - 0.45) {
      vec3 atH = uCamPos + toF * (hl / max(along, 0.001));
      float hy = clamp(atH.y - uPlayer.y, 0.3, 1.5);
      float off = length(atH - vec3(uPlayer.x, uPlayer.y + hy, uPlayer.z));
      float th = fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)));
      if (off < mix(0.42, 0.74, smoothstep(0.3, 0.8, hy)) * (0.78 + 0.22 * th)) discard;
    }
  }
  #endif
  vec3 N = normalize(vN);
  #ifdef FLAT
    N = normalize(cross(dFdx(vWp), dFdy(vWp)));
  #endif
  #if defined(DOUBLE_SIDED) && !defined(THIN_GRASS)
    if (!gl_FrontFacing) N = -N;
  #endif
  Place pl = placeAt(vWp);
  #ifdef NO_SHADOW
    float sh = 1.0;
  #else
    float sh = sunShadow(vWp, N);
  #endif
  vec3 albedo = vCol * uTint;
  #ifdef MILL_WHEEL
    // Rest-space brush marks revolve with the timber. Fresh splash crosses the
    // rotating boards in world space while distant cheeks stay in the wheel's shade.
    float radius = max(.1, length(vWheel.yz));
    vec2 radial = vWheel.yz / radius;
    vec2 brush = vec2(atan(radial.y,radial.x) * 12.0, radius * .24 + vWheel.x * .14);
    float spoke = 1.0 - smoothstep(7.65,8.15,radius);
    vec2 grain = mix(vec2(brush.x * .25,radius * 3.1),brush * vec2(3.0,.30),spoke);
    float streak = texture2D(uNoiseTex,grain).r;
    float split = smoothstep(.55,.73,streak) * smoothstep(.31,.64,texture2D(uNoiseTex,grain*.35).g);
    float timber = smoothstep(.012,.074,albedo.r - albedo.g);
    float damp = 1.0 - smoothstep(uWheelWater + .18, uWheelWater + 4.0, vWp.y);
    albedo *= mix(1.0, .86 + .23 * streak - .27 * split, timber);
    albedo *= mix(vec3(1.0),vec3(.58,.69,.76),damp * timber);
    albedo += vec3(.012,.023,.026) * damp * timber * smoothstep(.52,.76,streak);
  #endif
  // vertex colours brighter than 1.2 are self-lit (eyes, lantern glass, wisps)
  float hot = max(max(albedo.r, albedo.g), albedo.b);
  float lit = max(0.0, hot - 1.2);
  albedo /= max(1.0, hot);
  #if defined(UPLAND_OAK) && defined(LOOK_CEL)
    // The sunny edges of leaf clusters break across a cool mass. Keep the
    // same marks fixed to the crown as the sun travels and the player walks.
    float leaf = smoothstep(0.005,0.035,albedo.g-albedo.r);
    vec2 leafUV = vec2(dot(vWp.xz,vec2(0.74,0.67)),vWp.y+dot(vWp.xz,vec2(-0.67,0.74))*0.57);
    float cluster = texture2D(uNoiseTex,leafUV*0.058).g;
    float fleck = texture2D(uNoiseTex,leafUV*0.21).r;
    float light = dot(N,uSunDir) + (cluster-0.5)*1.35 + (fleck-0.5)*0.34;
    float rim = smoothstep(0.53,0.66,light+N.y*0.12);
    float daylight = (1.0-uLamp.y)*(1.0-0.75*uFog.w);
    vec3 pigment = mix(vec3(0.46,0.65,0.79),vec3(1.11,1.10,0.88),rim);
    albedo *= mix(vec3(1.0),pigment,leaf*daylight);
    albedo += vec3(0.097,0.10,0.018)*leaf*rim*daylight*smoothstep(0.50,0.73,fleck);
  #endif
  #ifdef ROOF_TURF
    vec2 sodUv = vWp.xz + vec2(.36,-.65)*vWp.y;
    float soil = texture2D(uNoiseTex,sodUv*.077).g;
    vec2 grass = texture2D(uTurfPigment,sodUv*.33).rg;
    float sunward = dot(N,uSunDir);
    float meadow = smoothstep(.12,.40, N.y*.56 + sunward*.27 + (soil-.5)*1.7);
    float blades = smoothstep(.13,.62,grass.r);
    albedo *= mix(vec3(.47,.72,.73),vec3(1.22,1.12,.73),meadow);
    albedo += blades*mix(vec3(.025,.048,.022),vec3(.11,.12,.028),meadow);
  #endif
  #if defined(ANCIENT_CROWN)
    // Shoots turn into the sky together on each outer shoulder. The finer
    // leaf marks stay anchored to the resting bough as the wind moves it.
    vec2 shoots = texture2D(uOakPigment, vOakUV * 0.72).rg;
    float bank = texture2D(uNoiseTex, vOakUV * 0.31).g;
    float edge = dot(N,uSunDir)*0.48 + N.y*0.48 + (bank-0.50)*1.35;
    float leafBank = texture2D(uNoiseTex, vOakUV * 0.74 + vec2(.28,.73)).r;
    float scallop = texture2D(uNoiseTex, vOakUV * 1.23 + vec2(.11,.47)).b;
    float skylight = smoothstep(0.32,0.50,edge + (leafBank-.5)*1.66 + (scallop-.5)*.82);
    float fleck = smoothstep(0.20,0.66,shoots.r);
    albedo *= mix(vec3(0.33,0.57,0.71),vec3(1.13,1.05,0.74),skylight);
    albedo += fleck * mix(vec3(0.010,0.035,0.023), vec3(0.32,0.27,0.045),
      smoothstep(0.02,0.60,edge)*(.55+.45*shoots.g));
  #endif
  #if defined(FIELD_BOULDER) && defined(LOOK_CEL)
    // Warm exposures alternate with violet-grey mineral in the tilted bed.
    // Lichen takes hold in clusters on sheltered shoulders. All marks are
    // attached to the rock in metres, including across its sharp faces.
    vec2 bedding = vec2(dot(vWp, vec3(0.43,0.17,0.88)), dot(vWp, vec3(-0.30,0.91,0.22)));
    float eroded = texture2D(uNoiseTex, bedding * vec2(0.089,0.16)).r;
    float chips = texture2D(uNoiseTex, bedding * 0.39).g;
    float grain = eroded + (chips - 0.5) * 0.29;
    float plane = smoothstep(0.40, 0.55, grain);
    albedo *= mix(vec3(0.47,0.61,0.88), vec3(0.85,0.87,0.91), plane);
    float cleft = (1.0 - smoothstep(0.026,0.079,abs(grain - 0.54))) * smoothstep(0.34,0.59, chips);
    albedo *= 1.0 - cleft * 0.28;
    float lichen = smoothstep(0.57,0.63,grain + 0.085 * N.y) * smoothstep(0.08,0.75,N.y);
    albedo = mix(albedo, vec3(0.166, 0.193, 0.092) * (0.63 + 0.53 * chips), lichen * 0.67);
  #endif
  #ifdef CAVE_SHELL
    // Calcite seams take the dip of the rock. Local colour comes through
    // between the ridges and small fractured flakes catch the cave light.
    vec2 uv = vec2(dot(vWp,vec3(0.71,0.23,0.66)), dot(vWp,vec3(-0.52,0.79,0.33)));
    float strataWarp = texture2D(uNoiseTex, uv*0.038).r;
    float mineral = texture2D(uNoiseTex, uv*vec2(0.046,0.115)+strataWarp*0.095).g;
    float vein = (1.0-smoothstep(0.018,0.087,abs(mineral-0.52))) * smoothstep(0.44,0.65,strataWarp);
    albedo *= mix(vec3(0.79,0.85,0.91),vec3(1.13,1.08,0.94),smoothstep(0.34,0.65,mineral));
    albedo += vein * vec3(0.048,0.063,0.059);
    // Worn setts follow the ground in the market, king's halls and landings.
    vec2 paving = mat2(0.91,-0.42,0.42,0.91)*vWp.xz*vec2(0.68,1.03);
    paving += (texture2D(uNoiseTex,vWp.xz*0.071).rg-0.5)*0.18;
    paving.x += fract(sin(floor(paving.y)*34.83)*175.31);
    vec2 margin = min(fract(paving),1.0-fract(paving));
    float block = fract(sin(dot(floor(paving),vec2(53.21,97.35)))*639.8);
    float mortar = 1.0-smoothstep(0.014,0.051,min(margin.x,margin.y));
    float lay = vPaving * smoothstep(0.70,0.91,N.y);
    albedo *= mix(1.0,0.84+block*0.30-mortar*0.35,lay);
  #endif
  #ifdef MOTTLE
    float n = texture2D(uNoiseTex, vWp.xz * 0.09 + vWp.y * 0.05).r + texture2D(uNoiseTex, vWp.xy * 0.31 + vWp.z * 0.17).g * 0.5;
    albedo *= 1.0 + (n - 0.75) * uMottle;
  #endif
  #ifdef HIDE
  if (lit < 0.001) {
    // A hide is painted on the beast, not on the air it walks through: all of this is laid out in the model's own
    // rest pose, so it stays put on the body as it runs. Close to only; from across a field a beast is its flat colour.
    float hk = 1.0 - smoothstep(16.0, 34.0, distance(vWp, uCamPos));
    // the wash pooled unevenly as it dried
    albedo *= 1.0 + (texture2D(uNoiseTex, vRest.xy * 0.83 + vRest.z * 0.61).r - 0.5) * 0.2;
    vec3 ra = abs(vRestN);
    vec2 hp = ra.y > max(ra.x, ra.z) ? vRest.xz : (ra.x > ra.z ? vRest.zy : vRest.xy);
    #if HIDE == 1
      // fur: short pen ticks down the coat, in staggered columns, gathered into patches with bare coat between
      vec2 hq = hp * vec2(8.0, 5.0);
      hq.y += fract(sin(floor(hq.x) * 12.9898) * 43758.5453);
      vec2 hid = floor(hq), hf = fract(hq);
      float h1 = fract(sin(dot(hid, vec2(127.1, 311.7))) * 43758.5453), h2 = fract(h1 * 57.31);
      float gather = smoothstep(0.34, 0.52, texture2D(uNoiseTex, hp * 0.37 + 0.2).g);
      float hx = 0.5 + (h1 - 0.5) * 0.5 + (hf.y - 0.5) * (0.3 + (h2 - 0.5) * 0.5);
      float hwd = max(fwidth(hq.x) * 0.8, 0.07);
      float tick = (1.0 - smoothstep(hwd, hwd * 1.8, abs(hf.x - hx))) * smoothstep(0.1, 0.2, hf.y) * (1.0 - smoothstep(0.42 + h2 * 0.3, 0.54 + h2 * 0.3, hf.y)) * step(0.25, h2) * gather;
      albedo *= 1.0 - 0.42 * tick * hk;
    #elif HIDE == 2
      // stone: a few wandering cracks and grit
      float hc1 = texture2D(uNoiseTex, hp * 0.31 + 0.17).r, hc2 = texture2D(uNoiseTex, hp * 0.13 + 0.31).b;
      albedo *= 1.0 - 0.5 * smoothstep(0.022, 0.006, abs(hc1 - 0.5)) * smoothstep(0.38, 0.56, hc2) * hk;
      albedo *= 1.0 + (texture2D(uNoiseTex, hp * 1.9).a - 0.5) * 0.22 * hk;
    #elif HIDE == 3
      // skin: darker dapples of uneven size, none on a pale belly
      vec2 hq = hp * 5.0;
      vec2 hid = floor(hq), hf = fract(hq);
      float h1 = fract(sin(dot(hid, vec2(127.1, 311.7))) * 43758.5453), h2 = fract(h1 * 57.31);
      float hr = 0.12 + 0.2 * fract(h2 * 91.7);
      float spot = (1.0 - smoothstep(hr - 0.05, hr, length(hf - 0.5 - (vec2(h1, h2) - 0.5) * 0.45))) * step(0.3, h1);
      albedo *= 1.0 - 0.2 * spot * hk * (1.0 - smoothstep(0.42, 0.6, dot(albedo, vec3(0.3, 0.5, 0.2))));
    #elif HIDE == 5
      // cloth: the brush was dragged down it, and left long soft streaks of thicker and thinner paint
      float drag = texture2D(uNoiseTex, vec2(hp.x * 2.6, hp.y * 0.21) + 0.43).r - 0.5;
      albedo *= 1.0 + drag * 0.42 * hk;
    #endif
  }
  #endif
  #ifdef STRATA
    float sw = texture2D(uNoiseTex, vWp.xz * 0.013).r;
    float sb = texture2D(uNoiseTex, vec2(vWp.y * 0.021 + sw * 0.16, 0.37 + sw * 0.05)).g;
    float steep = 1.0 - smoothstep(0.45, 0.85, abs(N.y));
    albedo *= 1.0 + (smoothstep(0.42, 0.5, sb) * 0.6 + smoothstep(0.62, 0.66, sb) * 0.4 - 0.5) * uStrata * steep;
  #endif
  #ifdef GRAIN
  if (dot(vGrain, vGrain) < 0.25) {
    // plaster (a part with no grain): limewash laid on with a wide brush, patchy, a little stained toward the foot of the wall
    float pfine = 1.0 - smoothstep(30.0, 80.0, distance(vWp, uCamPos));
    vec2 pq = vec2(dot(vWp.xz, vec2(0.8, 0.6)), vWp.y);
    float pw = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * pq * vec2(0.11, 0.2)).r;
    float pw2 = texture2D(uNoiseTex, mat2(0.47, 0.88, -0.88, 0.47) * pq * 0.43 + 0.37).g;
    albedo *= 1.0 + ((smoothstep(0.38, 0.62, pw) - 0.5) * 0.16 + (pw2 - 0.5) * 0.1) * mix(0.4, 1.0, pfine);
  } else {
    // Wood is drawn as boards: a pen line between one board and the next, each board its own tone, and long dry
    // streaks of the brush down its length. The grain runs the long way of the part it is on.
    vec3 gd = normalize(vGrain);
    vec3 sd = cross(gd, N);
    sd = dot(sd, sd) > 0.01 ? normalize(sd) : normalize(cross(gd, vec3(0.31, 0.2, 0.93)));
    float along = dot(vWp, gd);
    // A round part (a trunk, a post, a rail) has a normal that turns across it, and a board laid out from the
    // normal and the place in the world comes out as moire: fine rings where the two beat. Its strips of bark are
    // laid by the angle round the grain instead, fourteen to the turn, which needs no place in the world at all.
    float bent = step(2e-5, dot(fwidth(N), vec3(1.0)));
    vec3 gu = cross(gd, vec3(0.31, 0.2, 0.93));
    gu = dot(gu, gu) > 0.01 ? normalize(gu) : normalize(cross(gd, vec3(1.0, 0.0, 0.0)));
    float turn = atan(dot(N, cross(gd, gu)), dot(N, gu)) * (14.0 / 6.2832);
    // metres to a strip: a handle's strips are too small to draw, a great trunk's are a pace wide
    float girth = length(fwidth(vWp)) / max(fwidth(turn), 1e-5);
    float body = mix(1.0, smoothstep(0.012, 0.05, girth), bent);
    // (the furrows of bark wander a little on their way up, where a sawn board's edge is ruled)
    float wander = (texture2D(uNoiseTex, vec2(turn * 0.05 + 0.3, along * 0.07)).r - 0.5) * 0.7;
    float across = bent > 0.5 ? turn + wander : dot(vWp, sd) / 0.23;
    float bi = floor(across), bf = fract(across);
    float bh = fract(sin(bi * 12.9898 + (1.0 - bent) * floor(dot(vWp, N) * 3.0) * 4.1) * 43758.5453);
    bh = mix(0.5, bh, body);
    float gdist = distance(vWp, uCamPos), fine = 1.0 - smoothstep(26.0, 70.0, gdist);
    float pen = clamp(0.011 / max(girth, 1e-4), 0.015, 0.3);
    float seam = mix(smoothstep(0.09, 0.03, min(bf, 1.0 - bf)), smoothstep(pen * 2.6, pen, min(bf, 1.0 - bf)) * body, bent) * fine;
    // a butt joint here and there along a board
    float jf = fract(along / 2.3 + bh * 7.0);
    seam = max(seam, smoothstep(0.012, 0.004, min(jf, 1.0 - jf)) * step(0.72, bh) * fine * (1.0 - bent));
    float streak = texture2D(uNoiseTex, vec2(across * 0.33 + bh, along * 0.035)).r;
    float streak2 = texture2D(uNoiseTex, vec2(across * 1.3, along * 0.09 + bh)).g;
    albedo *= 0.9 + bh * 0.2;
    albedo *= 1.0 + ((streak - 0.5) * 0.36 + (streak2 - 0.5) * 0.2) * mix(0.35, 1.0, fine);
    albedo *= 1.0 - 0.5 * seam;
  }
  #endif
  #ifdef DABS
  {
    // Leaf, turf and thatch are laid in dabs: short strokes of a lighter and a darker green that run down the
    // surface, so a roof or a bush is never one flat tone.
    // (laid out from the world, not from the face's own normal: a lumpy roof has a different normal on every
    // facet, and the dabs would break at each one)
    float du = dot(vWp.xz, vec2(0.8, 0.6)), dv = vWp.y + dot(vWp.xz, vec2(-0.6, 0.8)) * 0.6;
    float dfine = 1.0 - smoothstep(30.0, 80.0, distance(vWp, uCamPos));
    // (the noise is value noise on a square lattice: sampled askew, twice, so no dab comes out square)
    vec2 dp = vec2(du, dv * 0.3);
    float dn = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * dp * 0.23).r * 0.6 + texture2D(uNoiseTex, mat2(0.47, 0.88, -0.88, 0.47) * dp * 0.31 + 0.3).g * 0.4;
    float dn2 = texture2D(uNoiseTex, mat2(0.92, 0.39, -0.39, 0.92) * dp * 0.07 + 0.5).b;
    float lightDab = smoothstep(0.56, 0.6, dn) * dfine, darkDab = smoothstep(0.44, 0.4, dn) * dfine;
    albedo *= 1.0 + 0.24 * lightDab - 0.32 * darkDab;
    // and thin strokes down the slope, the straw or the blades themselves
    float straw = smoothstep(0.52, 0.6, texture2D(uNoiseTex, vec2(du * 0.9, dv * 0.045)).g) * (1.0 - smoothstep(18.0, 50.0, distance(vWp, uCamPos)));
    albedo *= 1.0 - 0.2 * straw;
    albedo *= 0.9 + 0.2 * smoothstep(0.35, 0.65, dn2);
  }
  #endif
  #ifdef COURSE
  if (dot(vGrain, vGrain) > 0.45 && abs(N.y) < 0.75) { // (a megalith's grain is 0.6 long: dressed, but not coursed)
    // Built stone is laid in courses: a bed joint every third of a metre, and upright joints that break bond from
    // one course to the next. Each block takes its own tone, and the pen goes round it.
    vec3 cs = cross(N, vec3(0.0, 1.0, 0.0));
    cs = normalize(cs);
    float cu = dot(vWp, cs);
    // the beds wander a finger up and down along the wall, and the pen lifts here and there: laid by hand, not ruled
    float wob = texture2D(uNoiseTex, vec2(cu * 0.045, vWp.y * 0.02 + 0.3)).r - 0.5;
    float cv = (vWp.y + wob * 0.14) / 0.34;
    float lift = smoothstep(0.3, 0.52, texture2D(uNoiseTex, vec2(cu * 0.21 + 0.7, vWp.y * 0.33)).g);
    float row = floor(cv), rf = fract(cv);
    float rh = fract(sin(row * 91.7) * 43758.5453);
    float bu = cu / mix(0.5, 1.15, rh) + rh * 5.0;
    float bi = floor(bu), bf = fract(bu);
    float bh = fract(sin((bi + row * 37.0) * 12.9898) * 43758.5453);
    float cfine = 1.0 - smoothstep(24.0, 64.0, distance(vWp, uCamPos));
    float joint = max(smoothstep(0.1, 0.03, min(rf, 1.0 - rf)), smoothstep(0.06, 0.02, min(bf, 1.0 - bf))) * cfine;
    albedo *= mix(1.0, 0.86 + bh * 0.3, cfine);
    albedo *= 1.0 - 0.34 * joint * mix(0.35, 1.0, lift);
  }
  #endif
  #ifdef CRACKS
  {
    // Stone: pigment settled in the grain, and a few wandering cracks where two low waves of noise cross level
    vec3 cq = vWp + N * 0.35;
    vec2 cp = cq.xz + cq.y * vec2(0.58, 0.81);
    float c1 = texture2D(uNoiseTex, cp * 0.11).r, c2 = texture2D(uNoiseTex, cp * 0.047 + 0.31).b;
    float cdist = distance(vWp, uCamPos), cfine = 1.0 - smoothstep(22.0, 60.0, cdist);
    float crack = smoothstep(0.018, 0.004, abs(c1 - 0.5)) * smoothstep(0.42, 0.6, c2) * cfine;
    float grainy = texture2D(uNoiseTex, cp * 0.9).a;
    albedo *= 1.0 + (grainy - 0.5) * 0.22 * cfine;
    albedo *= 1.0 - 0.55 * crack;
  }
  #endif
  #ifdef COURSE
  {
    // A great stone that has stood since before the roads carries lichen in pale and ochre rounds, and on its
    // upright faces the dark runs the rain leaves down from its head. (Megaliths only: they carry a short grain.
    // A wall's blocks are laid in courses and a boulder is bare.)
    float mgg = dot(vGrain, vGrain);
    if (mgg > 0.2 && mgg < 0.45) {
      vec3 lq = vWp + N * 0.35;
      vec3 la = abs(N);
      vec2 lp = la.y > max(la.x, la.z) ? lq.xz : (la.x > la.z ? lq.zy : lq.xy);
      float lk = 1.0 - smoothstep(34.0, 80.0, distance(vWp, uCamPos));
      // (crusts with a ragged edge, a hand or two across and gathered in a few places: ruled rounds on a grid
      // read as a spotted cloth)
      float lb = texture2D(uNoiseTex, lp * 0.29 + 0.13).r, lfine = texture2D(uNoiseTex, lp * 1.9).g;
      float lgather = smoothstep(0.4, 0.62, texture2D(uNoiseTex, lp * 0.07 + 0.57).b);
      float lichen = smoothstep(0.6, 0.625, lb + (lfine - 0.5) * 0.16) * lgather;
      vec3 lcol = mix(vec3(0.7, 0.74, 0.6), vec3(0.8, 0.66, 0.32), smoothstep(0.52, 0.56, texture2D(uNoiseTex, lp * 0.11 + 0.71).g));
      albedo = mix(albedo, lcol * (0.84 + 0.3 * lfine), lichen * 0.42 * lk);
      float upright = 1.0 - smoothstep(0.3, 0.6, la.y);
      float run = texture2D(uNoiseTex, vec2(dot(lq.xz, vec2(0.8, 0.6)) * 0.5, lq.y * 0.03) + 0.17).r;
      albedo *= 1.0 - 0.24 * smoothstep(0.55, 0.68, run) * upright * lk;
    }
  }
  #endif
  #ifdef MOSS
    float mn = texture2D(uNoiseTex, vWp.xz * 0.17 + vWp.y * 0.11).g;
    float mossy = smoothstep(0.62, 0.9, N.y + (mn - 0.5) * 0.5) * uMoss;
    // A dressed top is level all over, so the rule above painted it one flat green (a slab or a wall cap read as a
    // green tile). On the level, moss gathers in patches a pace or two across and the stone shows between them.
    float mpatch = texture2D(uNoiseTex, vWp.xz * 0.061 + 0.37).r * 0.65 + mn * 0.35;
    float level = smoothstep(0.93, 0.99, N.y);
    #ifdef COURSE
      level = max(level, step(0.2, dot(vGrain, vGrain))); // a dressed block's top is one flat face even when it lies to a hill
    #endif
    mossy *= mix(1.0, smoothstep(0.44, 0.56, mpatch), level);
    albedo = mix(albedo, uMossCol * (0.8 + mn * 0.45), mossy);
  #endif
  vec3 col = shade(albedo, N, vWp, pl, sh, uRim, uEmissive + lit * 1.6);
  #if defined(GRAIN) && defined(LOOK_CEL)
    // Grazing sunlight picks out the cut timber planes and the pale daub
    // between them. The dark cuts under the eaves keep their silhouette.
    float village = 1.0-smoothstep(32.0,66.0,max(abs(vWp.x),abs(vWp.z)));
    float beam = uDawn * village * pl.wake * smoothstep(.13,.64,dot(N,uSunDir)) * sh;
    col += vec3(.28,.16,.095) * sqrt(max(lkLuma(albedo),0.0)) * beam;
  #endif
  #ifdef ROOF_TURF
    float skyBounce = (.25+.75*max(N.y,0.0))*pl.wake*(1.0-uLamp.y);
    col += albedo*uSkyColor*(.23+.17*blades)*skyBounce;
    // A moist upper mat keeps some green skylight along the turning ridge.
    // Its cut and the deeper roof shadow still receive the village evening light.
    float mossBack = smoothstep(.15,.76,N.y)*skyBounce;
    col += vec3(.011,.038,.009)*mossBack*(.55+.45*meadow);
    col += uSunColor*vec3(.09,.073,.009)*blades*meadow*sh;
  #endif
  #if defined(TREE) && defined(LOOK_CEL)
    // The light-facing rim of each leaf spray catches the sun. A broader
    // middle value joins it to the cool underside of the same branch.
    float lightSide = dot(N, uSunDir);
    float broken = texture2D(uNoiseTex,vWp.xz*0.53+vWp.y*vec2(0.24,-0.31)).g - 0.5;
    float edge = smoothstep(0.33,0.48,lightSide + 0.25*N.y + 0.34*broken);
    float leaf = vLeaf * pl.wake * (1.0-uLamp.x) * (1.0-uFog.w*0.82);
    vec3 green = mix(vec3(0.61,0.83,0.88),vec3(1.06,1.09,0.84),smoothstep(-0.48,0.25,lightSide));
    col *= mix(vec3(1.0),green,leaf);
    col += leaf * edge * sh * max(N.y+0.26,0.0) * uSunColor * vec3(0.135,0.107,0.018);
    #ifdef OAK_FOLIAGE
      float shelter = copseCover(worldUv(vWp), broken+0.5);
      // The exposed upper sprays still face the sun. Foliage below them
      // turns into a connected green half-tone above the sheltered turf.
      float lowerBough = 1.0-smoothstep(0.12,0.75,lightSide*0.65+N.y*0.6);
      col = meadowUnderstory(col, shelter*leaf*lowerBough*0.66, pl.wake);
      vec2 frond = texture2D(uOakPigment,vOakUV).rg;
      float litShoot = smoothstep(-.15,.48,lightSide + .34*N.y + .35*broken);
      float mark = smoothstep(.18,.66,frond.r);
      col *= 1.0 - leaf*.20*mark*(1.0-litShoot);
      col += leaf*mark*(1.0-litShoot*sh)*vec3(.017,.033,.017);
      col += leaf*litShoot*sh*mark*(.52+.48*frond.g)*uSunColor*vec3(.29,.235,.062);
      #ifdef PASTURE_OAK
        // Diffuse sky joins the shaded heads into one cool body. A short
        // band of warm leaf rims turns toward the real sun across each head.
        float collar = smoothstep(.05,.50,lightSide+.37*N.y+.37*broken+.39*(frond.g-.4));
        float notches = smoothstep(.23,.66,frond.r + .29*broken);
        vec3 body = mix(vec3(.064,.128,.099),vec3(.162,.245,.139),
          smoothstep(-.6,.34,lightSide+.22*N.y));
        body *= .88+.27*smoothstep(.08,.31,vCol.g);
        vec3 crownLight = body*(uSkyColor*.75+vec3(.33,.37,.34))
          + uSunColor*vec3(.49,.398,.062)*collar*mix(.69,1.14,notches)*sh;
        float inner = smoothstep(.34,.71,frond.g);
        crownLight *= .92+.12*notches;
        crownLight += vec3(.022,.032,.019)*inner*(1.0-collar);
        crownLight += uSunColor*vec3(.115,.094,.021)*inner*collar*(.35+.65*sh);
        col = mix(col,crownLight,leaf*.58);
      #endif
    #endif
  #endif
  #ifdef ANCIENT_CROWN
    // Close stands carry a dark joined mid-tone between islands of sun.
    col *= mix(vec3(.27,.46,.49), vec3(1.04,.97,.72), skylight);
    col += vec3(.115,.075,.001)*skylight*sh*(1.0-uLamp.y);
  #endif
  col = mix(col, uFlash.rgb, uFlash.a);
  col = applyFog(col, vWp, pl);
  #if defined(UPLAND_OAK) && defined(LOOK_CEL)
    // Absorb the distant tree belts into the plane of the hillside. The same
    // blue atmospheric key paints the distant terrain in terrainMesh.
    float range = smoothstep(115.0, 520.0, distance(uCamPos,vWp));
    float plane = smoothstep(-0.25,0.55,dot(N,uSunDir));
    vec3 farLeaf = mix(vec3(0.031,0.091,0.086),vec3(0.13,0.205,0.11),plane) * (uSkyColor*0.76+uSunColor*0.43);
    farLeaf = mix(farLeaf,lookHazeCol(uFogColor,0.0),0.14+0.12*range);
    col = mix(col,farLeaf,range*pl.wake*0.90*(1.0-uLamp.y));
  #endif
  gl_FragColor = vec4(col, uOpacity);
}
`;

export type ToonMaterial = THREE.ShaderMaterial & { uniforms: { uTint: { value: THREE.Color }; uFlash: { value: THREE.Vector4 }; uOpacity: { value: number }; uEmissive: { value: number }; uRim: { value: number } } };

export function toon(o: ToonOpts = {}): ToonMaterial {
  const defines: Record<string, string> = {};
  if (o.wheelWaterLevel !== undefined) defines.MILL_WHEEL = '';
  if (o.flat) defines.FLAT = '';
  if (o.wind) defines.WIND = '';
  if (o.treeCrown) defines.TREE = '';
  if (o.noShadow) defines.NO_SHADOW = '';
  if (o.mottle) defines.MOTTLE = '';
  if (o.moss) defines.MOSS = '';
  if (o.strata) defines.STRATA = '';
  if (o.caveShell) defines.CAVE_SHELL = '';
  if (o.apertureBank) defines.APERTURE_BANK = '';
  if (o.grain && LOOK) defines.GRAIN = '';
  if (o.cracks && LOOK) defines.CRACKS = '';
  if (o.dabs && LOOK) defines.DABS = '';
  if (o.course && LOOK) defines.COURSE = '';
  if (o.hide && LOOK) defines.HIDE = String(o.hide);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...G,
      ...(o.wheelWaterLevel !== undefined ? { uWheelWater: { value: o.wheelWaterLevel } } : {}),
      ...(o.treeCrown ? { uTreeCrown: { value: new THREE.Vector2(...o.treeCrown) } } : {}),
      uTint: { value: new THREE.Color(o.color ?? 0xffffff) },
      uRim: { value: o.rim ?? 0 },
      uEmissive: { value: o.emissive ?? 0 },
      uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
      uOpacity: { value: o.opacity ?? 1 },
      uWindAmt: { value: o.wind ?? 0 },
      uMottle: { value: o.mottle ?? 0 },
      uMoss: { value: o.moss ?? 0 },
      uStrata: { value: o.strata ?? 0 },
      uMossCol: { value: new THREE.Color().set(o.mossColor ?? 0x5f8f3a) },
    },
    defines,
    vertexShader: vert,
    fragmentShader: frag,
    vertexColors: o.vertexColors ?? false,
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    depthWrite: o.depthWrite ?? true,
  });
  return m as unknown as ToonMaterial;
}

// ---------------------------------------------------------------- outlines (inverted hull)
const outlineVert = /* glsl */ `
${VERT_COMMON}
uniform float uWidth;
uniform vec3 uCamPos;
#ifdef SMOOTH_N
attribute vec3 aSmooth;
#endif
varying vec3 vWp;
void main() {
  #ifdef SMOOTH_N
    #define normal aSmooth
  #endif
  ${VERT_BODY}
  float d = distance(wp.xyz, uCamPos);
  wp.xyz += wn * uWidth * clamp(d * 0.085, 0.55, 3.2);
  vWp = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const outlineFrag = /* glsl */ `
${UNIFORMS}
uniform vec3 uTint;
varying vec3 vWp;
${COMMON}
${LIGHTING}
${FOG}
void main() {
  Place pl = placeAt(vWp);
  vec3 col = applyFog(uTint * (0.55 + 0.45 * pl.wake), vWp, pl);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Dark hull drawn behind a mesh. Use on characters. `smooth` = geometry has an `aSmooth` attribute. */
export function outlineMaterial(color: THREE.ColorRepresentation = 0x2a2118, width = 0.022, smooth = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uTint: { value: new THREE.Color(color) }, uWidth: { value: width } },
    defines: smooth ? { SMOOTH_N: '' } : {},
    vertexShader: outlineVert,
    fragmentShader: outlineFrag,
    side: THREE.BackSide,
  });
}

// ---------------------------------------------------------------- unlit glow (fire cores, glowworms, magic)
const glowFrag = /* glsl */ `
${UNIFORMS}
uniform vec3 uTint;
uniform float uOpacity;
#ifdef OAK_FOLIAGE
uniform sampler2D uOakPigment;
#endif
varying vec3 vWp;
varying vec3 vCol;
#ifdef OAK_FOLIAGE
varying vec2 vOakUV;
#endif
varying vec3 vN;
${COMMON}
${LIGHTING}
${FOG}
void main() {
  Place pl = placeAt(vWp);
  vec3 col = vCol * uTint;
  float f = 1.0 - exp(-distance(vWp, uCamPos) * uFog.x * 0.6);
  col = mix(col, uFogColor * luma(col), f * (1.0 - pl.under));
  gl_FragColor = vec4(col, uOpacity);${LOOK ? '\n#ifdef VEIL\n  gl_FragColor.a = 0.0;\n#endif' : ''}
}
`;
/** Self-lit colour (HDR: values above 1 bloom). */
export function glow(color: THREE.ColorRepresentation, strength = 2, o: { additive?: boolean; opacity?: number; vertexColors?: boolean; side?: THREE.Side } = {}): THREE.ShaderMaterial {
  const c = new THREE.Color(color).multiplyScalar(strength);
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uTint: { value: c }, uOpacity: { value: o.opacity ?? 1 }, uWindAmt: { value: 0 } },
    // under a look, an opaque glow writes the veil so the post chain draws no line on it
    defines: LOOK && !o.additive && (o.opacity ?? 1) >= 1 ? { VEIL: '' } : {},
    vertexShader: vert,
    fragmentShader: glowFrag,
    vertexColors: o.vertexColors ?? false,
    side: o.side ?? THREE.FrontSide,
    transparent: o.additive || (o.opacity ?? 1) < 1,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !o.additive,
  });
}

/** sRGB hex → linear rgb triple, for baking vertex colours. */
const _c = new THREE.Color();
export function lin(hex: number): [number, number, number] {
  _c.setHex(hex);
  return [_c.r, _c.g, _c.b];
}
