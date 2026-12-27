import { meshSignature, lightSignature } from './cavesignature.ts';
// Brakkenhold, the dwarven realm under the forest, and the lost deep mine below it.
//
// Everything underground is ONE signed-distance scene (sdf.ts): dwarven halls are crisp `room`s
// (masonry, no noise), natural caves are noisy caverns and tunnels, stairs and ledges are solid
// ramps, the two spiral descents are helices. The scene is meshed in 24-cell chunks on the worker
// pool (cavemesh.ts) and every chunk becomes a frustum-culled mesh plus a static trimesh collider.
// Props (pillars' trim, doors, stalls, rails, trestles, furnaces, crystals...) are built with the
// construction Kit and a little custom geometry, one merged mesh per material per area.
//
// Levels (floor heights):  Gatehall -34 | Market, Railhead -58 | Crawl Nest -66 | Under-works -84
// (Lift Head, Great Forge) | Foundry -86 | Glimmerdeep -104 | lost deep mine: First Gallery -168,
// Pump Halls (spiral stope) -196, Engine Hall -222.
//
// Material ids written into the cave mesh (aCave.x): 0 natural rock, 1 masonry, 2 worked ore rock,
// 3 crystal-lit rock. The cave shader blends triplanar texture pairs by id; see caveMaterial().
import { workbench } from './workbench.ts';
import { HALL_MIDDLE } from '../game/life/hubs.ts';
import { checkedLight, caveLight, restoreLamp } from './cavelight.ts';
import { packedCave } from './cavepack.ts';
import * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { patchMaterial, shared, texPair } from '../../cuts/gfx.ts';
import { bakeLampLightSliced, Kit, kitHold, molten } from './kit.ts';
import type { MatId } from './kit.ts';
import type { Lamps } from './lamps.ts';
import { heightUnder } from './sdf.ts';
import type { SdfField, V3 } from './sdf.ts';
import { meshField, chunkGeometry, lastMeshStats } from './cavemesh.ts';
import type { CaveChunk } from './cavemesh.ts';
import { CART_PATH, cartDist } from './minerail.ts';
export { CART_PATH } from './minerail.ts';
import { marketLight } from './marketlight.ts';
import { groundHeight } from './layout.ts';
import { SHAFT, ledge, openRock } from '../../ways.ts';

import { CELL, Y_GATE, Y_MKT, Y_NEST, Y_MOSS, Y_LOW, Y_FDRY, Y_BAT, Y_TARN, Y_GLIM, Y_L1, Y_L2, Y_ARENA, PLAT_Y, WELL, STOPE, TARN, GLIM, MAW, GATE_PIERS, FORGE_PIERS, FDRY_PIERS, LOC_POS, polyLen, plan, rng, MINE_DOORS, DEEP_LIFT_PATH, placeMineLocs, mineRoutes, minesMap } from './mineplan.ts';
import type { P3, Route, ARENA, helix } from './mineplan.ts';
export { MINE_DOORS, DEEP_LIFT_PATH, placeMineLocs, mineRoutes, minesMap } from './mineplan.ts';

/** Triplanar PBR for the cave mesh, blending texture pairs by the per-vertex material id. */
function caveMaterial(market: THREE.Object3D): THREE.MeshStandardMaterial {
  const rock = texPair('rock_cave'), blk = texPair('stone_blocks'), flr = texPair('stone_floor'), peb = texPair('pebbles');
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.name = 'mines:cave';
  const uniforms: Record<string, THREE.IUniform> = {
    tMarket: { value: marketLight(market, Y_MKT) },
    tCvRockA: { value: rock.map }, tCvRockN: { value: rock.nra }, tCvBlkA: { value: blk.map }, tCvBlkN: { value: blk.nra },
    tCvFlrA: { value: flr.map }, tCvFlrN: { value: flr.nra }, tCvPebA: { value: peb.map }, tCvPebN: { value: peb.nra },
    // per-material albedo tints: natural rock, masonry, worked ore rock, crystal-lit rock
    uCvTint0: { value: new THREE.Color(0.78, 0.72, 0.64) }, uCvTint1: { value: new THREE.Color(0.95, 0.86, 0.72) },
    uCvTint2: { value: new THREE.Color(0.62, 0.52, 0.44) }, uCvTint3: { value: new THREE.Color(0.52, 0.56, 0.68) },
    uCvBake: { value: 0.62 },
    uCvVein: { value: new THREE.Color(0.5, 0.3, 0.14) },
    uCvGlowA: { value: new THREE.Color(0.2, 1.5, 2.0) }, uCvGlowB: { value: new THREE.Color(1.3, 0.45, 2.2) },
  };
  return patchMaterial(m, {
    key: 'minescave13', canopy: false, uniforms,
    vertexPars: /* glsl */ `
      attribute vec2 aCave;
      attribute vec3 aCvLit;
      varying vec3 vCvLit;  // baked lamp irradiance
      varying vec4 vCvW;   // one-hot material weights (rock, masonry, ore, crystal)
      varying float vCvAO;
      varying vec3 vCvN;   // world normal`,
    vertexMain: /* glsl */ `
      {
        float cvM = floor( aCave.x + 0.5 );
        vCvW = vec4( cvM < 0.5 ? 1.0 : 0.0, abs( cvM - 1.0 ) < 0.5 ? 1.0 : 0.0, abs( cvM - 2.0 ) < 0.5 ? 1.0 : 0.0, cvM > 2.5 ? 1.0 : 0.0 );
        vCvAO = aCave.y;
        vCvLit = aCvLit;
        vCvN = normalize( mat3( modelMatrix ) * objectNormal );
      }`,
    fragmentPars: /* glsl */ `
      uniform sampler2D tMarket;
      uniform sampler2D tCvRockA; uniform sampler2D tCvRockN; uniform sampler2D tCvBlkA; uniform sampler2D tCvBlkN;
      uniform sampler2D tCvFlrA; uniform sampler2D tCvFlrN; uniform sampler2D tCvPebA; uniform sampler2D tCvPebN;
      uniform vec3 uCvTint0; uniform vec3 uCvTint1; uniform vec3 uCvTint2; uniform vec3 uCvTint3;
      uniform vec3 uCvVein; uniform vec3 uCvGlowA; uniform vec3 uCvGlowB;
      varying vec4 vCvW; varying float vCvAO; varying vec3 vCvN; varying vec3 vCvLit; uniform float uCvBake;
      vec3 cvNrm; float cvRough; float cvMetal; vec3 cvEmit;
      float cvHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
      float cvNoise( vec3 x ) {
        vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( cvHash( i ), cvHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( cvHash( i + vec3( 0, 1, 0 ) ), cvHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                    mix( mix( cvHash( i + vec3( 0, 0, 1 ) ), cvHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( cvHash( i + vec3( 0, 1, 1 ) ), cvHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
      }
      // triplanar sample of an albedo + packed normal/rough/ao pair, weighted by wt; whiteout-style normal offset
      void cvTri( sampler2D A, sampler2D N, vec3 p, vec3 w, float k, float wt, inout vec3 alb, inout vec3 dn, inout vec2 ra ) {
        vec2 ux = p.zy * k, uy = p.xz * k, uz = p.xy * k;
        vec4 nx = texture2D( N, ux ), ny = texture2D( N, uy ), nz = texture2D( N, uz );
        alb += wt * ( texture2D( A, ux ).rgb * w.x + texture2D( A, uy ).rgb * w.y + texture2D( A, uz ).rgb * w.z );
        vec2 tx = nx.xy * 2.0 - 1.0, ty = ny.xy * 2.0 - 1.0, tz = nz.xy * 2.0 - 1.0;
        dn += wt * ( vec3( 0.0, tx.y, tx.x ) * w.x + vec3( ty.x, 0.0, ty.y ) * w.y + vec3( tz.x, tz.y, 0.0 ) * w.z );
        ra += wt * vec2( nx.b * w.x + ny.b * w.y + nz.b * w.z, nx.a * w.x + ny.a * w.y + nz.a * w.z );
      }
      // top-down sample for floors
      void cvTop( sampler2D A, sampler2D N, vec3 p, float k, float wt, inout vec3 alb, inout vec3 dn, inout vec2 ra ) {
        vec2 u = p.xz * k; vec4 nn = texture2D( N, u );
        alb += wt * texture2D( A, u ).rgb; vec2 t = nn.xy * 2.0 - 1.0; dn += wt * vec3( t.x, 0.0, t.y ); ra += wt * nn.ba;
      }`,
    fragmentColor: /* glsl */ `
      {
        vec3 p = vPhWorld;
        vec3 n = normalize( vCvN );
        vec3 w = pow( abs( n ), vec3( 4.0 ) ); w /= dot( w, vec3( 1.0 ) );
        float up = smoothstep( 0.55, 0.85, n.y );                  // floor-ness
        float mR = vCvW.x, mM = vCvW.y, mO = vCvW.z, mC = vCvW.w;
        // Ground down from the east stair past the thane, with a branch
        // up to the terrace. The tracks split at the actual road junction.
        vec2 hall = p.xz - vec2(64.,-22.);
        float court = (1. - smoothstep(31.,37.,length(hall))) * (1. - smoothstep(0.15,0.75,abs(p.y + 58.))) * up;
        vec2 tuv = (p.xz - vec2(18.,-62.)) / 80.;
        float shadow = texture2D(tMarket, tuv).r * court;
        hall += vec2(cvNoise(p*.34) - .5,cvNoise(p*.29 + 2.) - .5)*.45;
        // The turn starts before the junction. A cart cannot pivot in place.
        hall.y -= .95*exp(-.065*hall.x*hall.x);
        float slope = dot(hall,vec2(0.723,0.691));
        float mainRd = min(length(hall - vec2(clamp(hall.x,-27.,0.),0.)),
                           length(hall - vec2(0.723,0.691) * clamp(slope,0.,30.)));
        float flank = length(hall - vec2(0.7071,-0.7071) * clamp(dot(hall,vec2(0.7071,-0.7071)),0.,9.));
        float path = min(mainRd,flank + .45);
        float grit = cvNoise(p*2.2) - .5;
        float silt = cvNoise(p*.68 + 65.)*.76 + .24*cvNoise(p*5.);
        float lane = court * (1. - smoothstep(1.15,2.31,path + grit*.74 + silt*.36));
        float rut = lane * smoothstep(.29,.59,silt) * (1. - smoothstep(.02,.157,abs(mainRd - .69 + grit*.065)));
        float edging = lane * smoothstep(.4,.76,1.-silt) * (1. - smoothstep(.03,.17,abs(path - 1.31 + grit*.14)));
        float pave = mR * lane * (.51 + silt*.34);
        mR -= pave; mM += pave;
        float rockW = mR + mO + mC;
        vec3 alb = vec3( 0.0 ), dn = vec3( 0.0 ); vec2 ra = vec2( 0.0 );
        // rock face everywhere on natural / ore / crystal rock, gravel on natural floors
        float cvVault = smoothstep( 0.3, 0.7, - n.y ) * mM;        // a masonry hall's vault is the rock it was cut from
        cvTri( tCvRockA, tCvRockN, p, w, 0.19, rockW - up * mR * 0.55 + cvVault, alb, dn, ra );
        cvTop( tCvPebA, tCvPebN, p, 0.58, up * mR * 0.55, alb, dn, ra );   // gravel worked into the rock floor
        // masonry: dressed blocks on walls and vaults, slate flags on floors
        cvTri( tCvBlkA, tCvBlkN, p, w, 0.27, mM * ( 1.0 - up ) - cvVault, alb, dn, ra );
        cvTop( tCvFlrA, tCvFlrN, p, 0.3, mM * up, alb, dn, ra );
        float big = cvNoise( p * 0.031 );
        float strata = 0.88 + 0.12 * sin( p.y * 1.6 + big * 6.0 );
        vec3 tint = mR * uCvTint0 + mM * uCvTint1 + mO * uCvTint2 + mC * uCvTint3;
        alb *= tint * mix( 1.0, ( 0.78 + 0.44 * big ) * strata, rockW );
        alb *= mix( 1.0, 0.9 + 0.2 * cvNoise( p * 0.4 ), mM );      // stone-to-stone variation
        alb = mix( alb, vec3( dot( alb, vec3( 0.3333 ) ) ) * vec3( 0.95, 0.97, 1.02 ), 0.62 * mM );   // grey dwarven stone: the textures are orange
        // a hall's floor: dark flags, each its own shade, with black joints; boots have worn lanes of it smooth
        float cvFl = mM * up;
        float cvFlag = cvNoise( p * vec3( 1.3, 0.0, 1.3 ) + 7.0 );
        float cvWorn = smoothstep( 0.38, 0.62, cvNoise( p * vec3( 0.13, 0.0, 0.13 ) + 31.0 ) ) * smoothstep( 0.35, 0.8, ra.y );
        alb *= mix( 1.0, ( 0.3 + 0.26 * cvFlag ) * mix( 0.4, 1.0, smoothstep( 0.3, 0.75, ra.y ) ), cvFl );
        alb = mix( alb, alb * vec3( 1.12, 0.96, 0.82 ), cvFl * 0.6 );
        // a cave's own floor: gravel trodden dark along the ways through, and damp where the rock sweats
        float cvRf = up * ( mR + mC );
        float cvTrod = smoothstep( 0.42, 0.6, cvNoise( p * vec3( 0.09, 0.0, 0.09 ) + 17.0 ) );
        float cvPud = smoothstep( mix( 0.6, 0.46, mC ), mix( 0.74, 0.6, mC ), cvNoise( p * vec3( 0.21, 0.0, 0.21 ) + 53.0 ) ) * smoothstep( 0.2, 0.6, ra.y );   // (the crystal cavern drips: more of its floor is wet)
        alb = mix( alb, mix( vec3( dot( alb, vec3( 0.3333 ) ) ) * vec3( 1.06, 1.0, 0.92 ), alb, 0.4 ), cvRf );   // (river pebbles in six colours under lamplight read as litter: a cave's gravel is one stone)
        cvPud *= (1. - court*.93);
        cvWorn = mix(cvWorn, .15 + .38*lane + .36*rut, court);
        alb *= mix( 1.0, mix( 0.5, 0.32, cvTrod ) * ( 0.85 + 0.3 * cvNoise( p * vec3( 0.7, 0.0, 0.7 ) + 3.0 ) ) * mix( 1.0, 0.6, cvPud ), cvRf );
        alb *= mix( 1.0, 0.54, mM * ( 1.0 - up ) );                 // walls stand back: the hall is lit at its floor and its fires
        // a wall is not one sheet: damp runs down it in streaks from the vault, and whole reaches of it are darker
        float cvWall = mM * ( 1.0 - up ) * ( 1.0 - cvVault );
        float cvDamp = smoothstep( 0.5, 0.8, cvNoise( p * vec3( 0.6, 0.06, 0.6 ) + 11.0 ) ) * smoothstep( 0.35, 0.65, cvNoise( p * 0.07 + 4.0 ) );
        alb *= mix( 1.0, mix( 1.0, 0.5, cvDamp ) * ( 0.74 + 0.5 * cvNoise( p * 0.09 + 2.0 ) ), cvWall );
        alb *= mix( 1.0, 0.6, cvVault );
        cvRough = clamp( ra.x * mix( 1.0, mix( 0.62, 0.3, cvWorn ), cvFl ) * mix( 1.0, 0.3, cvPud * cvRf ) * mix( 1.0, 0.62, cvTrod * cvRf ) * mix( 1.0, 0.5, cvDamp * cvWall ), 0.2, 1.0 );
        // Powdery ash collects to either side of the cart ruts.
        alb *= 1. - .31*rut - .39*edging;
        alb = mix(alb, dot(alb,vec3(.333)) * vec3(.55,.69,.81), court * (.68 - lane*.38));
        cvRough = mix(cvRough, .77 - .18*lane - .21*rut + .11*grit, court);
        cvMetal = 0.0;
        cvEmit = vec3( 0.0 );
        // worked ore rock: thin copper-gold veins
        // (thin seams, only in patches, broken up by the rock's own detail)
        float vn = cvNoise( p * vec3( 0.35, 0.9, 0.35 ) + vec3( 3.1 ) );
        float vein = ( 1.0 - smoothstep( 0.0, 0.011, abs( vn - 0.5 ) ) ) * mO * smoothstep( 0.55, 0.7, cvNoise( p * 0.06 + vec3( 9.0 ) ) ) * smoothstep( 0.25, 0.6, ra.y );
        alb = mix( alb, uCvVein, vein * 0.8 ); cvMetal += vein * 0.6; cvRough = mix( cvRough, 0.45, vein );
        cvEmit += uCvVein * vein * 0.015;
        // crystal-lit rock: glowing seams, cyan to violet
        float cn = cvNoise( p * 0.27 + vec3( 7.0 ) );
        float seam = ( 1.0 - smoothstep( 0.0, 0.012, abs( cn - 0.5 ) ) ) * mC * smoothstep( 0.58, 0.72, cvNoise( p * 0.045 + vec3( 2.0 ) ) );
        cvEmit += mix( uCvGlowA, uCvGlowB, cvNoise( p * 0.05 ) ) * seam * 0.9;
        alb = mix( alb, vec3( 0.25, 0.4, 0.5 ), seam * 0.6 );
        float ao = mix( 0.2, 1.0, vCvAO ) * mix( 1.0, ra.y, 0.7 );
        diffuseColor.rgb = alb * ao * (1. - shadow*.84);
        // baked lamp light: firelight pooled on stone reads gold, not red, and never clips
        float cvLl = dot( vCvLit, vec3( 0.3333 ) );
        float cvWarm = smoothstep( 0.0, 0.3, ( vCvLit.r - vCvLit.b ) / max( cvLl, 1e-4 ) );
        vec3 cvLit = mix( vCvLit, cvLl * vec3( 1.12, 0.9, 0.66 ), 0.87 * cvWarm ) * ( cvLl / ( cvLl + 0.55 ) ) * 1.25 / ( 1.0 + cvLl * 0.3 );
        cvEmit += diffuseColor.rgb * cvLit * uCvBake * ( 1.0 + 1.6 * mC * ( 1.0 - cvWarm ) );   // crystal light is the cavern's only light: it carries further on its own rock
        // the cool fill: what no lamp reaches is the blue dark of deep stone, not a dimmer brown, so every
        // pool of firelight has something to stand against
        cvEmit += diffuseColor.rgb * vec3( 0.05, 0.085, 0.15 ) * ( 1.0 - smoothstep( 0.0, 0.45, cvLl ) ) * mix( 0.55, 1.0, smoothstep( -0.2, 0.6, n.y ) );
        cvNrm = normalize( n + dn * 0.85 );
        // The lamps are baked, so nothing glints. A worn flag seen at a low angle throws the pooled firelight
        // back: that sheen, broken by each stone's own tilt, is what makes a floor read as stone under fire.
        {
          vec3 cvV = normalize( cameraPosition - p );
          float cvNV = clamp( dot( cvNrm, cvV ), 0.0, 1.0 ), cvFr = pow( 1.0 - cvNV, 4.0 );
          float cvTilt = smoothstep( 0.3, 0.8, dot( dn.xz, cvV.xz ) * 2.6 + 0.2 );     // faces that lean toward the eye
          cvEmit += cvLit * mix( vec3( 1.0 ), vec3( 1.2, 0.82, 0.5 ), cvWarm ) * ( 1.0 + 0.5 * mC * ( 1.0 - cvWarm ) ) * uCvBake * ( cvFl * ( 0.15 + 0.85 * cvWorn ) + cvRf * ( 0.1 + 0.9 * cvPud ) ) * ( cvFr * 1.6 + 0.03 ) * cvTilt * smoothstep( 0.25, 0.7, ra.y );
        }
        cvEmit *= 1. - .68*shadow;
        cvRough = mix(cvRough, .96, shadow);
      }`,
    fragmentNormal: /* glsl */ `
      normal = normalize( ( viewMatrix * vec4( cvNrm, 0.0 ) ).xyz );
      roughnessFactor = cvRough;
      metalnessFactor = cvMetal;
      totalEmissiveRadiance += cvEmit;`,
  });
}

let CRYS_MAT: THREE.Material | null = null;
/** unlit vertex-coloured HDR material: crystals, fungi, ore glints, daylight */
function crystalMaterial(): THREE.Material {
  if (CRYS_MAT) return CRYS_MAT;
  // Unlit, but cut: each face has its own brightness by how it faces the eye, a bright edge where it
  // turns away, and light that seems to sit inside it. The colour is held under the clip, so a violet
  // crystal is violet at its tip and not white.
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); m.name = 'mines:crystal';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrV; varying vec3 vCrW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCrV = - mvPosition.xyz; vCrW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrV; varying vec3 vCrW; uniform float uTime;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 fn = normalize( cross( dFdx( vCrV ), dFdy( vCrV ) ) ), vd = normalize( vCrV );
        float facing = abs( dot( fn, vd ) ), edge = pow( 1.0 - facing, 3.0 );
        vec3 c = diffuseColor.rgb; float l = dot( c, vec3( 0.3333 ) );
        c /= 1.0 + l * 0.9;                                           // hold the hue under the clip
        c = max( mix( vec3( dot( c, vec3( 0.3333 ) ) ), c, 1.5 ), 0.0 );     // and deepen it
        // light inside: bands that shift as the eye moves round the crystal
        float inner = 0.5 + 0.5 * sin( dot( vCrW, vec3( 5.1, 3.3, 4.7 ) ) + dot( vd, fn ) * 9.0 + uTime * 0.35 );
        float facet = 0.55 + 0.45 * fract( sin( dot( floor( fn * 3.0 + 0.5 ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        diffuseColor.rgb = c * ( 0.3 + 0.55 * facing * facet + 0.5 * inner * inner ) + ( c * 1.6 + 0.2 ) * edge;
      }`);
  };
  m.customProgramCacheKey = () => 'mines-crystal';
  return (CRYS_MAT = m);
}
let WATER_MAT: THREE.Material | null = null;
function waterMaterial(): THREE.Material {
  return (WATER_MAT ??= Object.assign(new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.05, metalness: 0.1 }), { name: 'mines:water' }));
}
let WEB_MAT: THREE.Material | null = null;
function webMaterial(): THREE.Material {
  if (WEB_MAT) return WEB_MAT;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; const r = rng(5);
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.3;
  const spokes = 15, ang: number[] = [];
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2 + r() * 0.2; ang.push(a); g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 126, 128 + Math.sin(a) * 126); g.stroke(); }
  g.lineWidth = 1;
  for (let rad = 8; rad < 124; rad += 5 + r() * 3) { g.beginPath(); ang.forEach((a, i) => { const rr = rad * (0.9 + r() * 0.15); const x = 128 + Math.cos(a) * rr, y = 128 + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  WEB_MAT = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, color: 0xc8ccd0, fog: true });
  WEB_MAT.name = 'mines:web';
  return WEB_MAT;
}

// ---------------------------------------------------------------------------------------------
// custom geometry: crystals / fungi (vertex-coloured, unlit), webs, water

const _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3();
class Glow {
  readonly p: number[] = [];
  readonly c: number[] = [];
  private v(q: THREE.Vector3, col: THREE.Color, k: number): void { this.p.push(q.x, q.y, q.z); this.c.push(col.r * k, col.g * k, col.b * k); }
  private frame(dir: THREE.Vector3): void {
    _u.copy(dir).normalize();
    _t.set(Math.abs(_u.y) < 0.9 ? 0 : 1, Math.abs(_u.y) < 0.9 ? 1 : 0, 0);
    _v.crossVectors(_u, _t).normalize(); _w.crossVectors(_u, _v);
  }
  /** hexagonal crystal growing from `b` along `dir` */
  crystal(b: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, col: THREE.Color, R: () => number, n = 5): void {
    this.frame(dir);
    const rot = R() * 6.283;
    const ring = (h: number, rr: number): THREE.Vector3[] => { const out: THREE.Vector3[] = []; for (let i = 0; i < n; i++) { const a = rot + (i / n) * 6.283; out.push(b.clone().addScaledVector(_u, h).addScaledVector(_v, Math.cos(a) * rr).addScaledVector(_w, Math.sin(a) * rr)); } return out; };
    const r0 = ring(-r * 0.8, r), r1 = ring(len * 0.74, r * 0.9);
    const tip = b.clone().addScaledVector(_u, len);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, f = 0.65 + R() * 0.55;
      this.v(r0[i], col, 0.12 * f); this.v(r0[j], col, 0.12 * f); this.v(r1[j], col, 0.95 * f);
      this.v(r0[i], col, 0.12 * f); this.v(r1[j], col, 0.95 * f); this.v(r1[i], col, 0.95 * f);
      this.v(r1[i], col, 1.0 * f); this.v(r1[j], col, 1.0 * f); this.v(tip, col, 2.3 * f);
    }
  }
  cluster(b: THREE.Vector3, nrm: THREE.Vector3, count: number, size: number, a: THREE.Color, c2: THREE.Color, R: () => number): void {
    const lc = a.clone().lerp(c2, 0.5); lc.multiplyScalar(1 / Math.max(lc.r, lc.g, lc.b, 1e-3));
    bakeLight(b.x + nrm.x * (0.6 + size * 0.5), b.y + nrm.y * (0.6 + size * 0.5), b.z + nrm.z * (0.6 + size * 0.5), lc.getHex(), Math.min(90, 6 + size * size * 3.6), 6 + size * 3.8);
    for (let i = 0; i < count; i++) {
      const d = nrm.clone().add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(i === 0 ? 0.3 : 1.3)).normalize();
      const s = size * (i === 0 ? 1 : 0.35 + R() * 0.55);
      const o = b.clone().add(new THREE.Vector3(R() - 0.5, (R() - 0.5) * 0.4, R() - 0.5).multiplyScalar(size * 0.5));
      this.crystal(o, d, s, s * (0.13 + R() * 0.06), a.clone().lerp(c2, R()), R);
    }
  }
  /** glowing mushroom: stem plus umbrella cap */
  shroom(b: THREE.Vector3, h: number, r: number, col: THREE.Color, R: () => number): void {
    if (r > 0.25) { const lc = col.clone().multiplyScalar(1 / Math.max(col.r, col.g, col.b)); bakeLight(b.x, b.y + h + 0.4, b.z, lc.getHex(), 1.5 + r * 4, 4 + r * 6); }
    this.crystal(b, new THREE.Vector3((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3), h, r * 0.16, col.clone().multiplyScalar(0.35), R, 3);
    const top = b.clone().add(new THREE.Vector3(0, h, 0)), n = 6, ring: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; ring.push(top.clone().add(new THREE.Vector3(Math.cos(a) * r, -r * 0.35, Math.sin(a) * r))); }
    const apex = top.clone().add(new THREE.Vector3(0, r * 0.3, 0));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.v(ring[i], col, 1.6); this.v(apex, col, 0.7); this.v(ring[j], col, 1.6); this.v(ring[i], col, 0.5); this.v(ring[j], col, 0.5); this.v(top, col, 2.4); }
  }
  /** flat glowing disc facing down (daylight seen through a hole) */
  disc(cx: number, cy: number, cz: number, r: number, col: THREE.Color): void {
    const n = 20; const c = new THREE.Vector3(cx, cy, cz);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283; const R1 = r * (0.85 + 0.15 * Math.sin(i * 2.7)), R2 = r * (0.85 + 0.15 * Math.sin((i + 1) * 2.7)); this.v(c, col, 1); this.v(new THREE.Vector3(cx + Math.cos(a) * R1, cy, cz + Math.sin(a) * R1), col, 0.55); this.v(new THREE.Vector3(cx + Math.cos(b) * R2, cy, cz + Math.sin(b) * R2), col, 0.55); }
  }
  mesh(name: string): THREE.Mesh | null {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, crystalMaterial()); m.name = name;
    const mm = m.material as THREE.MeshBasicMaterial; mm.side = THREE.DoubleSide;
    return m;
  }
}

class Webs {
  readonly p: number[] = []; readonly uv: number[] = []; readonly idx: number[] = [];
  quad(c: THREE.Vector3, nrm: THREE.Vector3, size: number, spin: number): void {
    _u.copy(nrm).normalize(); _t.set(0, 1, 0); if (Math.abs(_u.y) > 0.9) _t.set(1, 0, 0);
    _v.crossVectors(_u, _t).normalize(); _w.crossVectors(_u, _v);
    const b = this.p.length / 3, cs = Math.cos(spin), sn = Math.sin(spin);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = (x * cs - y * sn) * size * 0.5, ly = (x * sn + y * cs) * size * 0.5;
      this.p.push(c.x + _v.x * lx + _w.x * ly, c.y + _v.y * lx + _w.y * ly, c.z + _v.z * lx + _w.z * ly);
      this.uv.push((x + 1) / 2, (y + 1) / 2);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  mesh(name: string): THREE.Mesh | null {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, webMaterial()); m.name = name; m.renderOrder = 2;
    return m;
  }
}

function waterDisc(x: number, y: number, z: number, r: number): THREE.Mesh {
  const g = new THREE.CircleGeometry(r, 48); g.rotateX(-Math.PI / 2); g.translate(x, y, z);
  const m = new THREE.Mesh(g, waterMaterial()); m.name = 'mines:water'; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------------------------
// field queries for placing props

let F: SdfField;
let R: () => number = rng(1);
function floorAt(x: number, y: number, z: number, up = 1.2): number { return heightUnder(F, x, y + up, z, 8) ?? y; }
function ceilAt(x: number, y: number, z: number, max = 70): number { let yy = y + 0.5; while (yy < y + max && F.eval(x, yy, z) < 0) yy += 0.3; return yy - 0.15; }
/** first rock along a horizontal direction; returns [x, z] just in front of it */
function wallAt(x: number, y: number, z: number, dx: number, dz: number, max = 16): [number, number] | null {
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  if (F.eval(x, y, z) > 0) return null;
  for (let t = 0.3; t < max; t += 0.2) if (F.eval(x + dx * t, y, z + dz * t) > 0) return [x + dx * (t - 0.12), z + dz * (t - 0.12)];
  return null;
}
function airNormal(x: number, y: number, z: number): THREE.Vector3 { const g = [0, 0, 0]; F.grad(x, y, z, g); return new THREE.Vector3(-g[0], -g[1], -g[2]).normalize(); }
/** surface point found by marching from (x,y,z) along d */
function hitSurface(x: number, y: number, z: number, d: THREE.Vector3, max = 60): THREE.Vector3 | null {
  if (F.eval(x, y, z) > 0) return null;
  for (let t = 0.2; t < max; t += 0.25) { const px = x + d.x * t, py = y + d.y * t, pz = z + d.z * t; if (F.eval(px, py, pz) > 0) return new THREE.Vector3(px - d.x * 0.1, py - d.y * 0.1, pz - d.z * 0.1); }
  return null;
}
let ROUTES: Route[] = [];
/** horizontal distance to the nearest route segment at a similar height */
function routeDist(x: number, y: number, z: number): number {
  let best = 1e9;
  for (const r of ROUTES) for (let i = 0; i + 1 < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[i + 1];
    if (Math.min(a[1], b[1]) > y + 3.5 || Math.max(a[1], b[1]) < y - 3.5) continue;
    const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t));
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// prop helpers (Kit at the world origin, so local = world)

const LANTERN = 0xffa048, BRAZIER = 0xff7a30, COLD = 0x9fd8ff;
function ax3(x: number, z: number, yaw: number, lz: number, y: number): [number, number, number] { const [px, pz] = at(x, z, yaw, 0, lz); return [px, y, pz]; }
function at(x: number, z: number, yaw: number, lx: number, lz: number): [number, number] { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + lx * c + lz * s, z - lx * s + lz * c]; }

/** lantern: glowing glass under an iron cap (two boxes; Kit.lantern spends three) */
function lantern(k: Kit, x: number, y: number, z: number, o: { color?: number; intensity?: number; dist?: number; size?: number } = {}): void {
  const sz = o.size ?? 0.2;
  k.box('glow', x, y, z, sz * 0.74, sz * 1.16, sz * 0.74, { solid: false });
  k.box('black', x, y + sz * 0.72, z, sz * 1.3, sz * 0.2, sz * 1.3, { solid: false });
  k.box('black', x, y + sz * 0.95, z, sz * 0.6, sz * 0.28, sz * 0.6, { solid: false });
  k.box('black', x, y - sz * 0.66, z, sz * 1.1, sz * 0.14, sz * 1.1, { solid: false });
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) k.box('black', x + ex * sz * 0.46, y, z + ez * sz * 0.46, sz * 0.1, sz * 1.3, sz * 0.1, { solid: false });
  k.lamp(x, y, z, o.color ?? 0xffa040, o.intensity ?? 9, o.dist ?? 13, 0.12);
}
/** wall lantern on an iron bracket; (x, z) at the wall, (nx, nz) out of it */
function sconce(k: Kit, x: number, y: number, z: number, nx: number, nz: number, o: { i?: number; d?: number; color?: number } = {}): void {
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  k.beam('rust', x + nx * 0.05, y + 0.12, z + nz * 0.05, x + nx * 0.62, y + 0.2, z + nz * 0.62, 0.05);
  lantern(k, x + nx * 0.62, y - 0.2, z + nz * 0.62, { size: 0.3, intensity: o.i ?? 16, dist: o.d ?? 18, color: o.color ?? LANTERN });
  // its pool of light on the wall
  const cx = x + nx * 0.05, cz = z + nz * 0.05, tx = -nz * 3, tz = nx * 3, y0 = y - 3.2, y1 = y + 2.8;
  k.quad('wash', [[cx - tx, y0, cz - tz], [cx + tx, y0, cz + tz], [cx + tx, y1, cz + tz], [cx - tx, y1, cz - tz]]);
}
/** lantern on a timber post with an arm */
function postLamp(k: Kit, x: number, y: number, z: number, yaw = 0, h = 3, o: { i?: number; d?: number } = {}): void {
  const [ax, az] = at(x, z, yaw, 0, 0.62);
  k.log('dark', x, y - 0.3, z, x, y + h, z, 0.1, { seg: 6, solid: true });
  k.beam('dark', x, y + h - 0.2, z, ax, y + h - 0.1, az, 0.08);
  k.log('rust', ax, y + h - 0.12, az, ax, y + h - 0.4, az, 0.015, { seg: 3 });
  lantern(k, ax, y + h - 0.58, az, { size: 0.24, intensity: o.i ?? 14, dist: o.d ?? 16 });
}
/** lantern hanging on a chain from the ceiling */
function hangLamp(k: Kit, x: number, y: number, z: number, top: number, o: { i?: number; d?: number; size?: number } = {}): void {
  k.log('rust', x, top + 0.3, z, x, y + 0.3, z, 0.025, { seg: 3 });
  lantern(k, x, y, z, { size: o.size ?? 0.32, intensity: o.i ?? 18, dist: o.d ?? 22 });
}
function brazier(k: Kit, x: number, y: number, z: number, s = 1, lit = true): void {
  k.log('bronze', x, y, z, x, y + 0.18 * s, z, 0.5 * s, { seg: 8, r2: 0.42 * s });
  k.log('bronze', x, y + 0.18 * s, z, x, y + 1.05 * s, z, 0.12 * s, { seg: 6, solid: true });
  k.log('bronze', x, y + 1.05 * s, z, x, y + 1.5 * s, z, 0.32 * s, { seg: 10, r2: 0.68 * s });
  if (!lit) { k.box('black', x, y + 1.44 * s, z, 0.9 * s, 0.06, 0.9 * s, { solid: false, yaw: 0.4 }); return; }
  k.box('ember', x, y + 1.46 * s + 0.02, z, 0.85 * s, 0.08, 0.85 * s, { solid: false, yaw: 0.4 });     // (2 cm over the bowl's lid: at one height the lid could hide the coals)
  k.fires.push({ x, y: y + 1.6 * s, z, size: 1.25 * s });   // (at 0.8 a hall's brazier burned like a candle stub)
  k.lamp(x, y + 2.3 * s, z, BRAZIER, 26 * s, 22 * s, 0.3);
}
function crate(k: Kit, x: number, y: number, z: number, s: number, yaw = 0): void {
  k.box('planks', x, y + s / 2, z, s, s, s, { yaw });
  for (const e of [-1, 1]) k.box('dark', x, y + s / 2 + e * (s / 2 - 0.05), z, s + 0.04, 0.08, s + 0.04, { yaw, solid: false });
}
/**
 * A smith's bellows: two pear boards hinged at the nozzle (local +z), leather pleated between them,
 * iron straps, on a timber sled. `len` along z, `w` across; the lid stands open by `open` radians.
 */
function bellows(k: Kit, x: number, y: number, z: number, yaw: number, len: number, w: number, open = 0.18): void {
  const P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx, lz);
  const N = { solid: false, yaw } as const, h0 = 0.5 * (w / 2.2), rise = Math.sin(open), hl = len / 2;
  const topY = (lz: number): number => y + h0 + 0.3 * (w / 2.2) + (hl - lz) * rise;   // the lid's underside along the body
  // the sled: two runners and three sleepers
  for (const e of [-1, 1]) { const [rx, rz] = P(e * w * 0.42, 0); k.box('logs', rx, y + 0.11, rz, 0.2, 0.22, len + 0.5, N); }
  for (const lz of [-hl * 0.8, 0, hl * 0.8]) { const [cx, cz] = P(0, lz); k.box('logs', cx, y + 0.31, cz, w + 0.2, 0.18, 0.2, N); }
  // the boards
  { const [cx, cz] = P(0, 0); k.box('planks', cx, y + h0 - 0.06, cz, w, 0.12, len, N); k.box('planks', cx, (topY(-hl) + topY(hl)) / 2 + 0.06, cz, w, 0.12, len, { ...N, pitch: open }); }
  for (const lz of [-hl * 0.72, -hl * 0.1, hl * 0.55]) {                    // iron straps across both, studded
    const [cx, cz] = P(0, lz);
    k.box('rust', cx, topY(lz) + 0.135, cz, w + 0.05, 0.03, 0.12, { ...N, pitch: open }); k.box('rust', cx, y + h0 - 0.13, cz, w + 0.05, 0.03, 0.12, N);
    for (const e of [-1, 0, 1]) { const [bx, bz] = P(e * w * 0.38, lz); k.box('steel', bx, topY(lz) + 0.16, bz, 0.06, 0.04, 0.06, { ...N, pitch: open }); }
  }
  // the leather: a wedge that stands in from the boards' edge, with two folds along each side
  const in0 = w / 2 - 0.1;
  for (const e of [-1, 1]) {
    const a = P(e * in0, hl * 0.86), b = P(e * in0, -hl * 0.96);
    const q = [[a[0], y + h0, a[1]], [b[0], y + h0, b[1]], [b[0], topY(-hl * 0.96), b[1]], [a[0], topY(hl * 0.86), a[1]]];
    k.quad('old', e > 0 ? q : [q[1], q[0], q[3], q[2]], true);          // wound to face out: the lamp bake reads the stored normal
    for (const f of [0.36, 0.7]) {
      const a2 = P(e * (in0 + 0.05), hl * 0.8), b2 = P(e * (in0 + 0.07), -hl * 0.95);
      k.beam('hide', a2[0], y + h0 + (topY(hl * 0.8) - y - h0) * f, a2[1], b2[0], y + h0 + (topY(-hl * 0.95) - y - h0) * f, b2[1], 0.07, 0.05, { solid: false });
    }
  }
  { const a = P(in0, -hl * 0.96), b = P(-in0, -hl * 0.96); k.quad('old', [[a[0], y + h0, a[1]], [b[0], y + h0, b[1]], [b[0], topY(-hl * 0.96), b[1]], [a[0], topY(-hl * 0.96), a[1]]], true); }
  // the throat block and the nozzle
  { const [cx, cz] = P(0, hl + 0.2); k.box('logs', cx, y + h0 + 0.1, cz, w * 0.42, 0.5 * (w / 2.2), 0.6, N); k.box('rust', cx, y + h0 + 0.1, cz, w * 0.44, 0.06, 0.62, N); }
  { const a = P(0, hl + 0.45), b = P(0, hl + 1.5); k.log('steel', a[0], y + h0 + 0.1, a[1], b[0], y + h0 + 0.1, b[1], 0.2 * (w / 2.2), { r2: 0.1 * (w / 2.2), seg: 8 }); }
  // the lifting bar at the wide end
  { const a = P(0, -hl + 0.3), b = P(0, -hl - 0.8); k.beam('logs', a[0], topY(-hl + 0.3) + 0.16, a[1], b[0], topY(-hl - 0.8) + 0.2, b[1], 0.12, 0.1, { solid: false }); k.box('rust', b[0], topY(-hl - 0.8) + 0.2, b[1], 0.2, 0.2, 0.06, N); }
  k.collider(x, y + h0 + 0.2, z, w, 2 * h0 + 0.5, len, 'wood', yaw);
}

/** An anvil on an oak stump, its horn to local +z; `hot`: a bar left glowing on the face. */
function anvil(k: Kit, glow: Kit | null, x: number, y: number, z: number, yaw: number): void {
  const N = { solid: false, yaw } as const, P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx, lz);
  k.log('logs', x, y, z, x, y + 0.56, z, 0.4, { seg: 10, r2: 0.36, solid: true });
  for (const hy of [0.12, 0.44]) k.log('rust', x, y + hy, z, x, y + hy + 0.05, z, 0.41, { seg: 10, r2: 0.4 });   // hoops on the stump
  k.box('steel', x, y + 0.62, z, 0.36, 0.12, 0.56, N);                                    // the foot
  k.box('steel', x, y + 0.74, z, 0.2, 0.14, 0.34, N);                                     // the waist
  k.box('steel', x, y + 0.9, z, 0.3, 0.18, 0.74, N);                                      // the face
  { const a = P(0, 0.36), b = P(0, 0.8); k.log('steel', a[0], y + 0.9, a[1], b[0], y + 0.94, b[1], 0.1, { r2: 0.015, seg: 7 }); }   // the horn
  { const [hx, hz] = P(0, -0.42); k.box('steel', hx, y + 0.93, hz, 0.26, 0.1, 0.14, N); }    // the heel
  { const [hx, hz] = P(0.12, 0.05); k.box('logs', hx, y + 1.03, hz, 0.04, 0.04, 0.5, { ...N, yaw: yaw + 0.5 }); const [mx, mz] = P(0.0, 0.25); k.box('rust', mx, y + 1.04, mz, 0.1, 0.09, 0.18, { ...N, yaw: yaw + 0.5 + Math.PI / 2 }); }   // a hammer laid across it
  if (glow) { const [bx, bz] = P(-0.06, -0.12); glow.box('coals', bx, y + 1.005, bz, 0.05, 0.03, 0.44, { ...N, yaw: yaw - 0.3 }); glow.lamp(bx, y + 1.3, bz, 0xff7a28, 3, 4, 0.1, true); }
}

function barrel(k: Kit, x: number, y: number, z: number, s = 1): void {
  // staves that belly at the middle, two iron hoops, a head set below the chime
  k.log('planks', x, y, z, x, y + 0.48 * s, z, 0.3 * s, { seg: 12, r2: 0.36 * s, solid: true });
  k.log('planks', x, y + 0.48 * s, z, x, y + 0.95 * s, z, 0.36 * s, { seg: 12, r2: 0.3 * s });
  for (const [h, r] of [[0.13, 0.33], [0.78, 0.335]]) k.log('rust', x, y + h * s, z, x, y + (h + 0.05) * s, z, r * s, { seg: 12 });
  k.log('dark', x, y + 0.9 * s, z, x, y + 0.955 * s, z, 0.27 * s, { seg: 12 });
}
function sack(k: Kit, x: number, y: number, z: number, yaw: number): void {
  // a full sack sags: a rounded lump, its tied neck fallen to one side
  k.stone('canvas', x, y + 0.24, z, 0.64, 0.58, 0.48, yaw);
  k.stone('canvas', x + Math.sin(yaw) * 0.12, y + 0.55, z + Math.cos(yaw) * 0.12, 0.24, 0.2, 0.22, yaw + 0.4);
}
function clutter(k: Kit, x: number, y: number, z: number, n = 4): void {
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, r = 0.4 + R() * 1.6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, t = R();
    if (t < 0.4) crate(k, px, y, pz, 0.6 + R() * 0.4, R() * 3); else if (t < 0.75) barrel(k, px, y, pz, 0.8 + R() * 0.3); else sack(k, px, y, pz, R() * 3);
  }
}
/** loose fallen stones */
function rubble(k: Kit, x: number, y: number, z: number, n: number, s = 1, mat: MatId = 'blocks'): void {
  n = Math.ceil(n * 0.6);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, r = R() * 2.2 * s, sz = (0.25 + R() * 0.6) * s;
    k.box(mat, x + Math.cos(a) * r, y + sz * 0.35, z + Math.sin(a) * r, sz * 1.4, sz, sz, { yaw: R() * 3, pitch: (R() - 0.5) * 0.5, roll: (R() - 0.5) * 0.5, solid: false });
  }
}
/** mine cart, long axis along yaw */
function mineCart(k: Kit, x: number, y: number, z: number, yaw: number, load = false): void {
  const P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx, lz);
  const parts: number[][] = [[0, 0.42, 0, 1.0, 0.08, 1.6], [-0.52, 0.8, 0, 0.07, 0.8, 1.72], [0.52, 0.8, 0, 0.07, 0.8, 1.72], [0, 0.8, -0.86, 1.1, 0.8, 0.07], [0, 0.8, 0.86, 1.1, 0.8, 0.07]];
  for (const [lx, ly, lz, sx, sy, sz] of parts) { const [px, pz] = P(lx, lz); k.box('rust', px, y + ly, pz, sx, sy, sz, { yaw, solid: false }); }
  for (const lz of [-0.86, 0.86]) { const [px, pz] = P(0, lz); k.box('dark', px, y + 1.22, pz, 1.18, 0.08, 0.12, { yaw, solid: false }); }
  for (const lx of [-0.52, 0.52]) { const [px, pz] = P(lx, 0); k.box('dark', px, y + 1.22, pz, 0.12, 0.08, 1.8, { yaw, solid: false }); }
  for (const lz of [-0.55, 0.55]) { const [ax, az] = P(-0.62, lz), [bx, bz] = P(0.62, lz); k.log('black', ax, y + 0.24, az, bx, y + 0.24, bz, 0.05, { seg: 5 }); for (const s of [-0.58, 0.58]) { const [wx, wz] = P(s, lz), [vx, vz] = P(s * 1.12, lz); k.log('rust', wx, y + 0.24, wz, vx, y + 0.24, vz, 0.22, { seg: 7 }); } }
  if (load) for (let i = 0; i < 6; i++) { const [px, pz] = P((R() - 0.5) * 0.7, (R() - 0.5) * 1.2); k.box('black', px, y + 1.2, pz, 0.35 + R() * 0.2, 0.3, 0.35, { yaw: R() * 3, roll: R() - 0.5, solid: false }); }
  k.collider(x, y + 0.7, z, 1.15, 1.4, 1.8, 'metal', yaw);
}
/** dressed-stone balustrade along a polyline of [x, y(walk surface), z] */
function balustrade(k: Kit, pts: P3[], h = 1.05, mat: MatId = 'blocks'): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 2.4));
    for (let j = 0; j <= n; j++) { if (j === n && i + 2 < pts.length) continue; const t = j / n; const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; k.box(mat, x, y + h / 2 - 0.1, z, 0.36, h + 0.2, 0.36, { solid: false }); }
    k.beam('bronze', a[0], a[1] + h, a[2], b[0], b[1] + h, b[2], 0.2, 0.12);
    k.beam(mat, a[0], a[1] + 0.12, a[2], b[0], b[1] + 0.12, b[2], 0.26, 0.24);
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), pitch = -Math.atan2(b[1] - a[1], len);
    k.collider((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h / 2, (a[2] + b[2]) / 2, 0.3, h, Math.hypot(len, b[1] - a[1]), 'stone', yaw, pitch);
  }
}
/** iron railing (posts + two rails) */
function railing(k: Kit, pts: P3[], h = 1.05): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    k.log('rust', a[0], a[1] - 0.1, a[2], a[0], a[1] + h, a[2], 0.045, { seg: 5 });
    k.beam('rust', a[0], a[1] + h, a[2], b[0], b[1] + h, b[2], 0.06, 0.07); k.beam('rust', a[0], a[1] + h * 0.5, a[2], b[0], b[1] + h * 0.5, b[2], 0.035, 0.035);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    k.collider((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h / 2, (a[2] + b[2]) / 2, 0.12, h, Math.hypot(len, b[1] - a[1]) + 0.05, 'metal', Math.atan2(b[0] - a[0], b[2] - a[2]), -Math.atan2(b[1] - a[1], len));
  }
  const l = pts[pts.length - 1]; k.log('rust', l[0], l[1] - 0.1, l[2], l[0], l[1] + h, l[2], 0.045, { seg: 5 });
}
/** visual stair treads over a ramp surface from a (top or bottom) to b */
function treads(k: Kit, a: P3, b: P3, width: number, rise = 0.2, mat: MatId = 'blocks'): void {
  const dy = b[1] - a[1], n = Math.max(2, Math.round(Math.abs(dy) / rise)), run = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
    const top = Math.max(a[1] + dy * t0, a[1] + dy * t1);
    k.box(mat, a[0] + (b[0] - a[0]) * tm, top - 0.25, a[2] + (b[2] - a[2]) * tm, width, 0.5, run / n + 0.02, { yaw, solid: false });
  }
}
/** timber mine set: two posts and a cap across a passage */
function timberSet(k: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, broken = false): void {
  const [ax, az] = at(x, z, yaw, -w / 2, 0), [bx, bz] = at(x, z, yaw, w / 2, 0);
  k.log('dark', ax, y - 0.2, az, ax + (R() - 0.5) * 0.1, y + h, az, 0.15, { seg: 7, solid: true });
  if (!broken) { k.log('dark', bx, y - 0.2, bz, bx, y + h, bz, 0.15, { seg: 7, solid: true }); k.beam('dark', ax, y + h + 0.1, az, bx, y + h + 0.1, bz, 0.3, 0.26); }
  else { k.log('dark', bx, y - 0.2, bz, bx + 0.3, y + h * 0.55, bz + 0.2, 0.15, { seg: 7 }); k.beam('dark', ax, y + h + 0.1, az, bx, y + 0.5, bz, 0.3, 0.26); }
  for (const [px, pz] of [[ax, az], [bx, bz]]) k.box('dark', px, y + h - 0.3, pz, 0.12, 0.6, 0.5, { yaw, roll: 0.6, solid: false });
}
/** rails + ties along a rail-top polyline, banked on curves */
function track(k: Kit, pts: P3[], o: { gauge?: number; bank?: boolean } = {}): void {
  const g = o.gauge ?? 1.0;
  const bank: number[] = pts.map((_, i) => {
    if (!o.bank || i === 0 || i === pts.length - 1) return 0;
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1x = b[0] - a[0], d1z = b[2] - a[2], d2x = c[0] - b[0], d2z = c[2] - b[2];
    const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
    const turn = (-d1z / l1) * (d2x / l2) + (d1x / l1) * (d2z / l2); // > 0: turning right
    return Math.max(-0.32, Math.min(0.32, (turn / ((l1 + l2) / 2)) * 9));
  });
  // smooth the bank
  const bk = bank.map((_, i) => (bank[Math.max(0, i - 2)] + bank[Math.max(0, i - 1)] + bank[i] + bank[Math.min(bank.length - 1, i + 1)] + bank[Math.min(bank.length - 1, i + 2)]) / 5);
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz) || 1e-6, len = Math.hypot(h, dy);
    const sx = -dz / h, sz = dx / h; // right-hand side
    for (const e of [-1, 1]) {
      const oa = (e * g) / 2;
      const ya = a[1] - e * Math.sin(bk[i]) * g / 2, yb = b[1] - e * Math.sin(bk[i + 1]) * g / 2;
      k.beam('rust', a[0] + sx * oa, ya - 0.05, a[2] + sz * oa, b[0] + sx * oa, yb - 0.05, b[2] + sz * oa, 0.08, 0.11);
    }
    const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, h);
    while (acc < len) { const t = acc / len; const r = bk[i] + (bk[i + 1] - bk[i]) * t; k.box('dark', a[0] + dx * t, a[1] + dy * t - 0.17, a[2] + dz * t, 1.75, 0.11, 0.24, { yaw, pitch, roll: r, solid: false }); acc += 1.4; }
    acc -= len;
  }
}
/** dwarf warden statue (stylised, dressed stone) facing yaw */
function statue(k: Kit, x: number, y: number, z: number, yaw: number, s = 1): void {
  const P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx * s, lz * s);
  k.box('blocks', x, y + 0.6 * s, z, 2.6 * s, 1.2 * s, 2.6 * s, { yaw });
  k.box('bronze', x, y + 1.22 * s, z, 2.3 * s, 0.08, 2.3 * s, { yaw, solid: false });
  k.log('blocks', x, y + 1.2 * s, z, x, y + 4.2 * s, z, 1.0 * s, { seg: 8, r2: 0.82 * s, solid: true });
  k.box('blocks', x, y + 4.4 * s, z, 2.5 * s, 0.8 * s, 1.3 * s, { yaw });
  const [hx, hz] = P(0, 0.12); k.box('blocks', hx, y + 5.3 * s, hz, 0.95 * s, 1.0 * s, 0.95 * s, { yaw, solid: false });
  k.log('bronze', hx, y + 5.75 * s, hz, hx, y + 6.15 * s, hz, 0.58 * s, { seg: 8, r2: 0.2 * s });
  const [bx, bz] = P(0, 0.55); k.log('blocks', bx, y + 5.0 * s, bz, bx, y + 3.3 * s, bz + 0.05, 0.42 * s, { seg: 6, r2: 0.12 * s });
  // great hammer planted before it
  const [mx, mz] = P(0, 1.2); k.log('dark', mx, y + 1.2 * s, mz, mx, y + 4.3 * s, mz, 0.09 * s, { seg: 6 });
  k.box('bronze', mx, y + 1.5 * s, mz, 1.3 * s, 0.6 * s, 0.6 * s, { yaw, solid: false });
  for (const e of [-1, 1]) { const [ax, az] = P(e * 1.05, 0.2), [cx, cz] = P(e * 0.3, 1.15); k.beam('blocks', ax, y + 4.1 * s, az, cx, y + 3.9 * s, cz, 0.42 * s, 0.42 * s); }
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
type Goods = 'ore' | 'food' | 'tools' | 'lamps' | 'cloth';
const DYES: MatId[] = ['dyeR', 'dyeT', 'dyeY'];
/** market stall under a dyed awning with a cut valance; front (customer side) faces yaw. `goods`: what it sells. */
function stall(k: Kit, x: number, y: number, z: number, yaw: number, w = 3.2, d = 2.2, o: { awn?: MatId; goods?: Goods } = {}): void {
  const P = (lx: number, ly: number, lz: number): number[] => { const [px, pz] = at(x, z, yaw, lx, lz); return [px, y + ly, pz]; };
  const awn = o.awn ?? DYES[Math.floor(R() * 3)], goods = o.goods ?? (['ore', 'food', 'tools', 'lamps', 'cloth'] as Goods[])[Math.floor(R() * 5)];
  for (const [lx, lz, h] of [[-w / 2, d / 2, 2.4], [w / 2, d / 2, 2.4], [-w / 2, -d / 2, 2.95], [w / 2, -d / 2, 2.95]]) { const q = P(lx, 0, lz); k.log('dark', q[0], y - 0.1, q[2], q[0], y + h, q[2], 0.08, { seg: 6, solid: true }); }
  const c = P(0, 0.5, d / 2 - 0.35); k.box('planks', c[0], c[1], c[2], w - 0.2, 1.0, 0.6, { yaw });
  const t = P(0, 1.03, d / 2 - 0.35); k.box('dark', t[0], t[1], t[2], w + 0.05, 0.07, 0.74, { yaw, solid: false });
  const sh = P(0, 1.35, -d / 2 + 0.25); k.box('planks', sh[0], sh[1], sh[2], w - 0.3, 0.06, 0.42, { yaw, solid: false });
  const sh2 = P(0, 1.9, -d / 2 + 0.25); k.box('planks', sh2[0], sh2[1], sh2[2], w - 0.3, 0.06, 0.42, { yaw, solid: false });
  // the awning sags between its poles, a valance cut to points hangs from its front edge, a rail carries what is hung up
  const X0 = -w / 2 - 0.25, X1 = w / 2 + 0.25, ZB = -d / 2 - 0.1, ZF = d / 2 + 0.75, NS = 6;
  for (let i = 0; i < NS; i++) {
    const u0 = i / NS, u1 = (i + 1) / NS, sag = (u: number): number => 0.09 * Math.sin(u * Math.PI);
    k.quad(awn, [P(lerp(X0, X1, u0), 3.0 - sag(u0) * 0.4, ZB), P(lerp(X0, X1, u1), 3.0 - sag(u1) * 0.4, ZB), P(lerp(X0, X1, u1), 2.35 - sag(u1), ZF), P(lerp(X0, X1, u0), 2.35 - sag(u0), ZF)], true);
  }
  for (let i = 0; i < 9; i++) { const u0 = i / 9, u1 = (i + 1) / 9, sg = (u: number): number => 0.09 * Math.sin(u * Math.PI); k.tri(awn, [P(lerp(X0, X1, u0), 2.35 - sg(u0), ZF), P(lerp(X0, X1, u1), 2.35 - sg(u1), ZF), P(lerp(X0, X1, (u0 + u1) / 2), 2.02 - sg((u0 + u1) / 2), ZF + 0.02)]); }
  for (const lx of [X0, X1]) k.tri(awn, [P(lx, 3.0, ZB), P(lx, 2.35, ZF), P(lx, 2.05, ZF)]);
  { const a0 = P(-w / 2, 2.32, d / 2), a1 = P(w / 2, 2.32, d / 2); k.log('dark', a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], 0.035, { seg: 5 }); }
  const top = (i: number, n: number, jz = 0.3): number[] => P(-w / 2 + 0.35 + i * (w - 0.7) / Math.max(1, n - 1), 1.07, d / 2 - 0.35 + (R() - 0.5) * jz);
  const hang = (i: number, n: number, drop: number): number[] => P(-w / 2 + 0.4 + i * (w - 0.8) / Math.max(1, n - 1), 2.3 - drop, d / 2);
  const cord = (q: number[], drop: number): void => { k.log('black', q[0], q[1] + drop, q[2], q[0], q[1], q[2], 0.006, { seg: 3 }); };
  if (goods === 'ore') {
    // ore in lumps on the counter, ingots stacked on the shelves, a pan of bright samples
    for (let i = 0; i < 7; i++) { const g = top(i, 7), sz = 0.14 + R() * 0.14; k.stone((['bronze', 'rust', 'black', 'silver', 'rock'] as MatId[])[Math.floor(R() * 5)], g[0], g[1] + sz * 0.3, g[2], sz, sz * 0.75, sz * 0.9, R() * 6); }
    for (const [ly, m] of [[1.38, 'bronze'], [1.93, 'steel']] as [number, MatId][]) for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) { const g = P(-w / 2 + 0.6 + (i + r * 0.5) * 0.36, ly + 0.045 + r * 0.085, -d / 2 + 0.25); k.box(m, g[0], g[1], g[2], 0.32, 0.08, 0.13, { yaw, solid: false }); }
    for (let i = 0; i < 4; i++) { const g = P(w / 2 - 1.2 + i * 0.26, 1.38 + 0.1, -d / 2 + 0.25); k.stone(i % 2 ? 'silver' : 'bronze', g[0], g[1], g[2], 0.2, 0.2, 0.2, R() * 6); }
  } else if (goods === 'food') {
    // loaves, wheels of cheese, a row of jugs, hams and sausages hung from the rail
    for (let i = 0; i < 4; i++) { const g = top(i, 7); k.stone('hide', g[0], g[1] + 0.06, g[2], 0.3 + R() * 0.08, 0.15, 0.19, yaw + (R() - 0.5)); }
    for (let i = 4; i < 7; i++) { const g = top(i, 7, 0.1); for (let n = 0; n < 1 + (i % 2); n++) k.log('canvas', g[0], g[1] + n * 0.1, g[2], g[0], g[1] + 0.095 + n * 0.1, g[2], 0.17 - n * 0.02, { seg: 12 }); }
    for (let i = 0; i < 6; i++) { const g = P(-w / 2 + 0.5 + i * (w - 1) / 5, 1.38, -d / 2 + 0.25), r = 0.07 + R() * 0.02; k.log('bronze', g[0], g[1], g[2], g[0], g[1] + 0.17, g[2], r, { seg: 8, r2: r * 1.25 }); k.log('bronze', g[0], g[1] + 0.17, g[2], g[0], g[1] + 0.27, g[2], r * 1.25, { seg: 8, r2: r * 0.5 }); }
    for (let i = 0; i < 5; i++) { const dr = 0.3 + R() * 0.12, g = hang(i, 5, dr); cord(g, dr); if (i % 2) k.stone('hide', g[0], g[1] - 0.2, g[2], 0.2, 0.42, 0.16, yaw); else k.log('rust', g[0], g[1], g[2], g[0], g[1] - 0.34, g[2], 0.035, { seg: 6 }); }
    for (let i = 0; i < 5; i++) { const g = P(-w / 2 + 0.5 + i * (w - 1) / 4, 1.93, -d / 2 + 0.25); k.stone('canvas', g[0], g[1] + 0.12, g[2], 0.26, 0.26, 0.24, R() * 6); }
  } else if (goods === 'tools') {
    // hammers and chisels laid out, coiled rope, picks hung from the rail, pails on the shelf
    for (let i = 0; i < 5; i++) { const g = top(i, 5, 0.1), a = yaw + 1.2 + (R() - 0.5) * 0.5, L = 0.3 + R() * 0.1; k.log('planks', g[0] - Math.sin(a) * L / 2, g[1] + 0.03, g[2] - Math.cos(a) * L / 2, g[0] + Math.sin(a) * L / 2, g[1] + 0.03, g[2] + Math.cos(a) * L / 2, 0.016, { seg: 5 }); k.box('steel', g[0] + Math.sin(a) * L / 2, g[1] + 0.035, g[2] + Math.cos(a) * L / 2, 0.07, 0.07, 0.17, { yaw: a, solid: false }); }
    for (let i = 0; i < 4; i++) { const g = hang(i, 4, 0.12); cord(g, 0.12); k.log('planks', g[0], g[1], g[2], g[0], g[1] - 0.72, g[2], 0.02, { seg: 5 }); const e = at(0, 0, yaw, 0.26, 0); k.log('steel', g[0] - e[0], g[1] - 0.03, g[2] - e[1], g[0] + e[0], g[1] - 0.03, g[2] + e[1], 0.028, { seg: 5, r2: 0.008 }); }
    for (let i = 0; i < 4; i++) { const g = P(-w / 2 + 0.6 + i * (w - 1.2) / 3, 1.38, -d / 2 + 0.25); k.log('rust', g[0], g[1], g[2], g[0], g[1] + 0.26, g[2], 0.1, { seg: 9, r2: 0.13 }); }
    for (let i = 0; i < 3; i++) { const g = P(-w / 2 + 0.7 + i * 0.5, 1.93 + 0.05, -d / 2 + 0.25); for (let n = 0; n < 3; n++) k.log('rope', g[0], g[1] + n * 0.045, g[2], g[0], g[1] + 0.045 + n * 0.045, g[2], 0.15, { seg: 10 }); }
  } else if (goods === 'lamps') {
    // lanterns lit on the counter and strung from the rail: the brightest stall in the hall
    const lit = (q: number[], sz: number): void => { k.box('glow', q[0], q[1], q[2], sz * 0.7, sz * 1.1, sz * 0.7, { yaw, solid: false }); k.box('black', q[0], q[1] + sz * 0.68, q[2], sz * 1.15, sz * 0.18, sz * 1.15, { yaw, solid: false }); k.box('black', q[0], q[1] - sz * 0.62, q[2], sz, sz * 0.12, sz, { yaw, solid: false }); };
    for (let i = 0; i < 6; i++) { const g = top(i, 6), sz = 0.13 + R() * 0.07; lit([g[0], g[1] + sz * 0.7, g[2]], sz); }
    for (let i = 0; i < 6; i++) { const dr = 0.2 + R() * 0.25, g = hang(i, 6, dr); cord(g, dr); lit([g[0], g[1] - 0.12, g[2]], 0.15); }
    for (let i = 0; i < 5; i++) { const g = P(-w / 2 + 0.5 + i * (w - 1) / 4, 1.38 + 0.12, -d / 2 + 0.25); k.box('rust', g[0], g[1], g[2], 0.14, 0.22, 0.14, { yaw, solid: false }); }
    const lp = P(0, 1.9, d / 2 + 0.2); k.lamp(lp[0], lp[1], lp[2], 0xffb050, 16, 12, 0.1);
  } else {
    // bolts of dyed cloth stacked on the counter and the shelves, a length thrown over the front
    for (let i = 0; i < 7; i++) { const g = top(i % 4, 4, 0.05), up = Math.floor(i / 4) * 0.17, e = at(0, 0, yaw, 0, 0.3); k.log(DYES[(i + 1) % 3], g[0] - e[0], g[1] + 0.09 + up, g[2] - e[1], g[0] + e[0], g[1] + 0.09 + up, g[2] + e[1], 0.09, { seg: 9 }); }
    for (const ly of [1.38, 1.93]) for (let i = 0; i < 5; i++) { const g = P(-w / 2 + 0.55 + i * (w - 1.1) / 4, ly + 0.085, -d / 2 + 0.25), e = at(0, 0, yaw, 0, 0.19); k.log(i % 2 ? 'canvas' : DYES[i % 3], g[0] - e[0], g[1], g[2] - e[1], g[0] + e[0], g[1], g[2] + e[1], 0.085, { seg: 9 }); }
    k.quad(DYES[Math.floor(R() * 3)], [P(-0.5, 1.08, d / 2 - 0.6), P(0.4, 1.08, d / 2 - 0.6), P(0.45, 1.08, d / 2 + 0.03), P(-0.55, 1.08, d / 2 + 0.03)], true);
    k.quad(DYES[Math.floor(R() * 3)], [P(-0.55, 1.08, d / 2 + 0.03), P(0.45, 1.08, d / 2 + 0.03), P(0.5, 0.42, d / 2 + 0.06), P(-0.6, 0.5, d / 2 + 0.06)], true);
  }
  const l = P(w / 2 - 0.2, 2.0, d / 2 + 0.55); k.log('rust', l[0], l[1] + 0.35, l[2], l[0], l[1] + 0.15, l[2], 0.012, { seg: 3 }); lantern(k, l[0], l[1], l[2], { size: 0.17, intensity: 6, dist: 9 });
}
/** A line strung between two points: it sags, and carries pennants and here and there a small lit lantern. */
/** A trestle table with a bench down each side, laid for a meal: tankards, loaves, platters, a cheese, a candle. */
function trestle(k: Kit, x: number, y: number, z: number, yaw: number, D: () => number, len = 2.6): void {
  const P = (lx: number, ly: number, lz: number): number[] => { const [px, pz] = at(x, z, yaw, lx, lz); return [px, y + ly, pz]; };
  const t = P(0, 0.78, 0); k.box('planks', t[0], t[1], t[2], len, 0.07, 0.86, { yaw });
  for (const e of [-1, 1]) {
    // an A-frame under each end; a bench down each side on plank legs
    for (const sd of [-1, 1]) { const a = P(e * (len / 2 - 0.3), 0.75, sd * 0.12), b = P(e * (len / 2 - 0.3), 0, sd * 0.38); k.beam('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.07, 0.07, { solid: false }); }
    const b = P(0, 0.46, e * 0.86); k.box('old', b[0], b[1], b[2], len - 0.2, 0.06, 0.3, { yaw });
    for (const sd of [-1, 1]) { const q = P(sd * (len / 2 - 0.4), 0.22, e * 0.86); k.box('old', q[0], q[1], q[2], 0.07, 0.44, 0.26, { yaw, solid: false }); }
  }
  { const a = P(-len / 2 + 0.3, 0.3, 0), b = P(len / 2 - 0.3, 0.3, 0); k.beam('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.06, 0.06, { solid: false }); }
  const n = 5 + Math.floor(D() * 3);
  for (let i = 0; i < n; i++) {
    const q = P(-len / 2 + 0.3 + (i + D() * 0.6) * (len - 0.6) / n, 0.815, (D() - 0.5) * 0.5), kind = Math.floor(D() * 4);
    if (kind === 0) { k.log('bronze', q[0], q[1], q[2], q[0], q[1] + 0.13, q[2], 0.045, { seg: 7 }); k.box('bronze', q[0] + 0.06, q[1] + 0.07, q[2], 0.02, 0.08, 0.02, { solid: false }); }   // a tankard
    else if (kind === 1) k.stone('canvas', q[0], q[1] + 0.05, q[2], 0.24, 0.12, 0.16, D() * 3);                                                                              // a loaf
    else if (kind === 2) k.log('pale', q[0], q[1], q[2], q[0], q[1] + 0.02, q[2], 0.13, { seg: 10 });                                                                         // a platter
    else k.log('dyeY', q[0], q[1], q[2], q[0], q[1] + 0.09, q[2], 0.1, { seg: 8 });                                                                                           // a cheese
  }
  const c = P((D() - 0.5) * 0.6, 0.815, (D() - 0.5) * 0.2);
  k.log('bronze', c[0], c[1], c[2], c[0], c[1] + 0.02, c[2], 0.06, { seg: 7 }); k.log('pale', c[0], c[1], c[2], c[0], c[1] + 0.15, c[2], 0.022, { seg: 5 });
  k.box('glow', c[0], c[1] + 0.185, c[2], 0.026, 0.06, 0.026, { solid: false });
  k.lamp(c[0], c[1] + 0.5, c[2], 0xffb060, 10, 6.5, 0.25, true);
}
/** A well: a ring of dressed stone round dark water, a windlass on two posts, a bucket on its rope. */
function well(k: Kit, x: number, y: number, z: number): void {
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.box('blocks', x + Math.cos(a) * 1.25, y + 0.4, z + Math.sin(a) * 1.25, 0.72, 0.8, 0.42, { yaw: -a + Math.PI / 2 }); }
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * 6.283; k.box('floor', x + Math.cos(a) * 1.25, y + 0.84, z + Math.sin(a) * 1.25, 0.78, 0.09, 0.56, { yaw: -a + Math.PI / 2, solid: false }); }
  k.log('black', x, y + 0.3, z, x, y + 0.34, z, 1.08, { seg: 14 });
  for (const e of [-1, 1]) { k.log('dark', x + e * 1.3, y, z, x + e * 1.3, y + 2.5, z, 0.09, { seg: 6, solid: true }); k.beam('dark', x + e * 1.3, y + 2.5, z, x + e * 0.75, y + 2.95, z, 0.08, 0.08, { solid: false }); }
  k.beam('dark', x - 0.8, y + 2.95, z, x + 0.8, y + 2.95, z, 0.1, 0.1, { solid: false });
  k.log('old', x - 1.2, y + 2.05, z, x + 1.2, y + 2.05, z, 0.1, { seg: 8 });
  k.log('rust', x + 1.2, y + 2.05, z, x + 1.5, y + 2.05, z, 0.02, { seg: 4 }); k.log('rust', x + 1.5, y + 2.05, z, x + 1.5, y + 1.75, z, 0.02, { seg: 4 }); k.log('old', x + 1.5, y + 1.75, z, x + 1.72, y + 1.75, z, 0.03, { seg: 5 });
  k.rope(x + 0.15, y + 2.0, z, x + 0.15, y + 1.2, z, 0, 0.02);
  k.log('old', x + 0.15, y + 0.9, z, x + 0.15, y + 1.2, z, 0.14, { seg: 8, r2: 0.17 }); k.log('rust', x + 0.15, y + 1.0, z, x + 0.15, y + 1.03, z, 0.155, { seg: 8 });
}
function pennantLine(k: Kit, a: P3, b: P3, sag = 0.9): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(4, Math.round(len / 0.8)), dx = (b[0] - a[0]) / len, dz = (b[2] - a[2]) / len;
  const at2 = (u: number): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
  for (let i = 0; i < n; i++) {
    const p0 = at2(i / n), p1 = at2((i + 1) / n);
    k.log('black', p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.012, { seg: 3 });
    if (i % 5 === 2) { const m = at2((i + 0.5) / n); k.box('glow', m[0], m[1] - 0.16, m[2], 0.1, 0.15, 0.1, { solid: false }); k.box('black', m[0], m[1] - 0.07, m[2], 0.14, 0.03, 0.14, { solid: false }); }
    else {
      // Keep all three seeded draws. Use the two actual suspension heights
      // on a sagging line so the ears never detach from the wire.
      const h = 0.35 + R() * 0.18, twist = (R() - .5) * .15, drift = (R() - .5) * .09;
      const point = (t:number, v:number):P3 => {
        const p = at2((i + t)/n);
        return [p[0] + (dz*twist + dx*drift)*v,p[1] - h*v,p[2] + (-dx*twist + dz*drift)*v];
      };
      const dye = DYES[(i + Math.round(len)) % 3], u = point(.27,0), v = point(.73,0);
      const tail = point(.5,.54);
      if (i % 5 === 1) {
        k.tri(dye,[u,v,tail]); k.tri(dye,[u,tail,point(.3,1)]); k.tri(dye,[tail,v,point(.7,1)]);
      } else k.tri(dye,[u,v,point(.5,1)]);
    }
  }
}
function webQuad(W: Webs, x: number, y: number, z: number, size: number): void {
  // a web stretched across a corner: face it away from the nearest rock
  const n = airNormal(x, y, z);
  W.quad(new THREE.Vector3(x, y, z).addScaledVector(n, 0.4), n.lerp(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5), 0.5), size, R() * 6);
}
/** sconces along a road, alternating sides every `every` metres */
function lightRoad(k: Kit, pts: P3[], every = 15, h = 2.4, o: { i?: number; d?: number; color?: number; skip?: number } = {}): void {
  let acc = o.skip ?? every * 0.5, side = 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    while (acc < len) {
      const t = acc / len, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
      const sx = (-(b[2] - a[2]) / len) * side, sz = ((b[0] - a[0]) / len) * side;
      const w = wallAt(x, y + h, z, sx, sz, 9);
      if (w) sconce(k, w[0], y + h, w[1], -sx, -sz, o);
      side = -side; acc += every;
    }
    acc -= len;
  }
}

// ---------------------------------------------------------------------------------------------
// areas

/** Is there room at (x, z) for something `r` across: nothing solid of this kit's within reach. */
function clearOf(k: Kit, x: number, z: number, r: number): boolean {
  for (const b of (k as unknown as { boxes: { m: THREE.Matrix4; hx: number; hz: number }[] }).boxes) { const e = b.m.elements; if (Math.hypot(e[12] - x, e[14] - z) < Math.hypot(b.hx, b.hz) + r) return false; }
  return true;
}
/** What makes a hall more than a stone box: a plinth course along the foot of each wall, pilasters on bases with a
 *  bronze band and a capital, a belt course at their heads. Built only where the wall stands (not across an arch or
 *  a passage) and where nothing already stands against it. Its own dice, and the kit's dice left as they were. */
function dressHall(k: Kit, cx: number, fy: number, cz: number, sx: number, sz: number, hp: number, o: { step?: number; sconce?: boolean } = {}): void {
  const step = o.step ?? 7;
  kitHold(() => {
    let np = 0;
    for (const [nx, nz, len, half] of [[1, 0, sz, sx / 2], [-1, 0, sz, sx / 2], [0, 1, sx, sz / 2], [0, -1, sx, sz / 2]] as [number, number, number, number][]) {
      // the wall whose inward normal is (nx, nz): t runs along it, d is how far a point stands in from its plane
      const tx = -nz, tz = nx, wx = (t: number, d: number): number => cx - nx * (half - d) + tx * t, wz = (t: number, d: number): number => cz - nz * (half - d) + tz * t;
      /** how far the real wall stands back from the plane at t (it is rounded and blended), or null where it is open */
      const stands = (t: number): number | null => {
        const a = wallAt(wx(t, 2.5), fy + 1.3, wz(t, 2.5), -nx, -nz, 4.4), b = wallAt(wx(t, 2.5), fy + hp * 0.75, wz(t, 2.5), -nx, -nz, 4.4);
        if (!a || !b) return null;
        const da = (wx(t, 0) - a[0]) * nx + (wz(t, 0) - a[1]) * nz, db = (wx(t, 0) - b[0]) * nx + (wz(t, 0) - b[1]) * nz;
        return Math.abs(da) < 0.9 && Math.abs(da - db) < 0.45 ? da : null;
      };
      const box = (mat: MatId, t: number, d: number, y: number, along: number, h: number, deep: number, solid = false): void => { k.box(mat, wx(t, d), y, wz(t, d), nx ? deep : along, h, nx ? along : deep, { solid }); };
      // runs of standing wall: the plinth and the belt course follow them
      let run: number[] = [], back = 0;
      const flush = (): void => {
        if (run.length >= 3) { const t0 = run[0] - 0.5, t1 = run[run.length - 1] + 0.5, tm = (t0 + t1) / 2, L = t1 - t0;
          box('blocks', tm, 0.12 - back, fy + 0.45, L, 0.9, 0.56); box('floor', tm, 0.16 - back, fy + 0.95, L, 0.12, 0.7);
          box('stone', tm, 0.1 - back, fy + hp + 0.25, L, 0.5, 0.5); box('floor', tm, 0.14 - back, fy + hp + 0.55, L, 0.1, 0.62); }
        run = [];
      };
      for (let t = -len / 2 + 1; t <= len / 2 - 1; t += 1) { const d = stands(t); if (d === null || (run.length && Math.abs(d - back) > 0.3)) flush(); if (d !== null) { if (!run.length) back = d; run.push(t); } }
      flush();
      // pilasters
      const n = Math.max(1, Math.round(len / step));
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (i + 0.5) * (len / n), d0 = stands(t), d1 = stands(t - 0.8), d2 = stands(t + 0.8);
        if (d0 === null || d1 === null || d2 === null || !clearOf(k, wx(t, 0.5 - d0), wz(t, 0.5 - d0), 1.3)) continue;
        const b = -d0;
        box('stone', t, b + 0.36, fy + 0.6, 1.6, 1.2, 0.9); box('floor', t, b + 0.38, fy + 1.26, 1.72, 0.12, 0.98);
        box('stone', t, b + 0.26, fy + hp / 2, 1.15, hp, 0.62, true);
        box('bronze', t, b + 0.27, fy + hp * 0.62, 1.22, 0.24, 0.68);
        box('stone', t, b + 0.3, fy + hp - 0.55, 1.36, 0.3, 0.74); box('stone', t, b + 0.36, fy + hp - 0.2, 1.62, 0.4, 0.9);
        if (o.sconce && np++ % 2 === 0) sconce(k, wx(t, b + 0.58), fy + 3.6, wz(t, b + 0.58), nx, nz, { i: 12, d: 15 });
      }
    }
  });
}
/** A heap of broken ore tipped against a wall, with the glint of copper in it. */
function oreHeap(k: Kit, D: () => number, x: number, y: number, z: number, s = 1): void {
  if (!clearOf(k, x, z, 2.2 * s)) return;
  kitHold(() => {
    for (let i = 0; i < 16; i++) {
      const a = D() * 6.283, r = Math.sqrt(D()) * 2.1 * s, w = (0.7 + D() * 0.8) * s * (1.25 - r / (3.2 * s)), hy = Math.max(0, 1.1 * s - r * 0.55);
      k.menhir(D() < 0.4 ? 'black' : 'char', x + Math.cos(a) * r, y - 0.12 + hy, z + Math.sin(a) * r, w, w * (0.55 + D() * 0.3), w * (0.7 + D() * 0.4), { yaw: D() * 6.283, pitch: (D() - 0.5) * 0.5, dome: true, draws: 2, solid: false });
    }
    for (let i = 0; i < 14; i++) { const a = D() * 6.283, r = D() * 1.8 * s; k.box('bronze', x + Math.cos(a) * r, y + Math.max(0.14, 1.45 * s - r * 0.62), z + Math.sin(a) * r, 0.14 + D() * 0.14, 0.1, 0.12 + D() * 0.12, { yaw: D() * 3, pitch: D() - 0.5, roll: D() - 0.5, solid: false }); }
  });
  k.collider(x, y + 0.55 * s, z, 3.0 * s, 1.1 * s, 3.0 * s, 'stone');
}
/** Pit props stacked for the timbermen: a pyramid of logs on two bearers. */
function timberStack(k: Kit, D: () => number, x: number, y: number, z: number, yaw: number, len = 3.6): void {
  if (!clearOf(k, x, z, 1.9)) return;
  const P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx, lz);
  kitHold(() => {
    for (const lz of [-len * 0.3, len * 0.3]) { const [ax, az] = P(-0.75, lz), [bx, bz] = P(0.75, lz); k.beam('dark', ax, y + 0.07, az, bx, y + 0.07, bz, 0.14, 0.14); }
    for (const [row, cnt] of [[0, 4], [1, 3], [2, 2]]) for (let i = 0; i < cnt; i++) {
      const lx = (i - (cnt - 1) / 2) * 0.36, ly = y + 0.31 + row * 0.31, j = (D() - 0.5) * 0.3, [ax, az] = P(lx, -len / 2 + j), [bx, bz] = P(lx, len / 2 + j);
      k.log('logs', ax, ly, az, bx, ly, bz, 0.17, { seg: 7 });
    }
  });
  k.collider(x, y + 0.5, z, 1.6, 1.0, len, 'wood', yaw);
}
/** A cart standing loaded: the cart, and ore to its brim. */
function oreCart(k: Kit, D: () => number, x: number, y: number, z: number, yaw: number): void {
  if (!clearOf(k, x, z, 1.4)) return;
  mineCart(k, x, y, z, yaw, false);
  kitHold(() => { for (let i = 0; i < 7; i++) { const [px, pz] = at(x, z, yaw, (D() - 0.5) * 0.7, (D() - 0.5) * 1.25), w = 0.3 + D() * 0.25; k.menhir(D() < 0.4 ? 'black' : 'rock', px, y + 0.98 + D() * 0.12, pz, w, w * 0.7, w, { yaw: D() * 6, dome: true, draws: 2, solid: false }); } });
}

function gatehall(k: Kit): void {
  const Y = Y_GATE;
  for (const z of GATE_PIERS) {
    for (const x of [104, 120]) {
      k.box('blocks', x, Y + 0.45, z, 4.1, 0.9, 4.1);
      k.box('bronze', x, Y + 0.95, z, 3.5, 0.1, 3.5, { solid: false });
      for (const y of [Y + 3.4, Y + 9.6]) k.box('bronze', x, y, z, 3.36, 0.28, 3.36, { solid: false });
      k.box('blocks', x, Y + 10.55, z, 4.0, 1.1, 4.0, { solid: false });
      k.box('blocks', x, Y + 17.3, z, 3.9, 1.0, 3.9, { solid: false });
    }
    for (const x of [87.5, 136.5]) k.box('blocks', x, Y + 0.4, z, 3.0, 0.8, 3.0);
  }
  for (let i = 0; i + 1 < GATE_PIERS.length; i++) {
    const zm = (GATE_PIERS[i] + GATE_PIERS[i + 1]) / 2;
    for (const x of [104, 120]) k.box('blocks', x, Y + 10.55, zm, 2.8, 0.9, 5.2, { solid: false });
    // braziers down the nave, sconces in the aisles, banners on the clerestory
    if (i % 2 === 0) for (const x of [106.5, 117.5]) brazier(k, x, Y, zm, 1.15);
    sconce(k, 88.95, Y + 4.4, zm, 1, 0); sconce(k, 135.05, Y + 4.4, zm, -1, 0);
    for (const [x, nx] of [[104.05, 1], [119.95, -1]]) {
      const bx = x + nx * 0.06;
      k.quad('canvas', [[bx, Y + 17.0, zm - 1.3], [bx, Y + 17.0, zm + 1.3], [bx, Y + 12.2, zm + 1.3], [bx, Y + 12.2, zm - 1.3]], true);
      k.tri('canvas', [[bx, Y + 12.2, zm - 1.3], [bx, Y + 12.2, zm + 1.3], [bx, Y + 11.4, zm]]);
      k.log('bronze', bx + nx * 0.05, Y + 17.05, zm - 1.6, bx + nx * 0.05, Y + 17.05, zm + 1.6, 0.06, { seg: 6 });
      k.box('bronze', bx + nx * 0.02, Y + 14.6, zm, 0.04, 1.1, 1.1, { yaw: Math.PI / 4, solid: false });
    }
  }
  // bronze inlay down the nave
  for (const x of [108.6, 115.4]) k.box('bronze', x, Y + 0.012, -86, 0.22, 0.03, 70, { solid: false });
  for (const z of GATE_PIERS) k.box('bronze', 112, Y + 0.012, z, 6.8, 0.03, 0.22, { solid: false });
  // the great door (closed), its frame and wardens
  const DZ = -126.4;
  // (ours: it stands open, its leaves back against the walls; in the room it was shut, and one came through it by a fade)
  for (const e of [-1, 1]) {
    const L = new Kit(112 + e * 4.95, Y, DZ + 0.4, e * -1.5); EXTRA.push(L);
    const cx = e * -2.5;
    L.box('bronze', cx, 5.6, 0, 5.0, 11.2, 0.3);
    for (const f of [-1, 1]) {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) L.box('bronze', cx + (c - 0.5) * 2.3, 1.6 + r * 2.65, f * 0.18, 1.9, 2.25, 0.1, { solid: false });
      for (const y of [0.4, 5.6, 10.8]) L.box('rust', cx, y, f * 0.2, 5.0, 0.24, 0.1, { solid: false });
      L.log('rust', cx - e * 0.9, 4.6, f * 0.2, cx - e * 0.9, 4.6, f * 0.42, 0.42, { seg: 12 });
    }
  }
  k.box('blocks', 112, Y + 12.0, DZ + 0.5, 12.4, 1.6, 1.4, { solid: false });
  for (const e of [-1, 1]) k.box('blocks', 112 + e * 5.6, Y + 5.6, DZ + 0.6, 1.2, 11.2, 1.4);
  k.box('blocks', 112, Y + 0.12, DZ + 3.0, 12, 0.24, 4.6, { solid: false });
  for (const e of [-1, 1]) { statue(k, 112 + e * 6.8, Y, -117.5, Math.PI, 1.0); brazier(k, 112 + e * 3.6, Y, -119.8, 1.0); }
  // the hall is a camp: barricades of crates, an overturned cart, fallen masonry, a web or two
  for (const [x, z] of [[93, -110], [131, -104], [96, -78], [129, -72], [93, -62], [131, -58]]) clutter(k, x, Y, z, 4);
  for (const [x, z] of [[100, -96], [124, -64], [92, -86], [133, -90]]) rubble(k, x, Y, z, 7, 1.2);
  mineCart(k, 98.5, Y, -70, 0.4, true);
  // aisle chandeliers
  for (const z of [-104, -86, -68]) for (const x of [96, 128]) hangLamp(k, x, Y + 7.2, z, Y + 11, { i: 14, d: 18 });
  // nave chandeliers: bronze rings of lanterns
  for (const z of [-108, -86, -64]) {
    k.log('rust', 112, Y + 18, z, 112, Y + 12.4, z, 0.05, { seg: 3 });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283; k.beam('bronze', 112 + Math.cos(a) * 2.2, Y + 12.2, z + Math.sin(a) * 2.2, 112 + Math.cos(b) * 2.2, Y + 12.2, z + Math.sin(b) * 2.2, 0.12, 0.12); if (i % 2 === 0) k.box('glow', 112 + Math.cos(a) * 2.2, Y + 12.45, z + Math.sin(a) * 2.2, 0.2, 0.32, 0.2, { solid: false }); }
    k.lamp(112, Y + 11.6, z, LANTERN, 26, 30, 0.05);
  }
}

function stairAndCourt(k: Kit): void {
  treads(k, [112, Y_GATE, -50], [112, Y_MKT, -6], 15.6);
  for (let z = -46; z <= -10; z += 9) { const y = Y_GATE + ((Y_MKT - Y_GATE) * (z + 50)) / 44; sconce(k, 104.1, y + 3.4, z, 1, 0); sconce(k, 119.9, y + 3.4, z, -1, 0); }
  for (const z of [-40, -18]) {
    const top = -16, y = Y_GATE + ((Y_MKT - Y_GATE) * (z + 50)) / 44 + 8;
    k.log('rust', 112, top, z, 112, y + 0.4, z, 0.06, { seg: 3 });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, b = ((i + 1) / 10) * 6.283; k.beam('bronze', 112 + Math.cos(a) * 3, y, z + Math.sin(a) * 3, 112 + Math.cos(b) * 3, y, z + Math.sin(b) * 3, 0.14, 0.14); if (i % 2 === 0) k.box('glow', 112 + Math.cos(a) * 3, y + 0.25, z + Math.sin(a) * 3, 0.22, 0.34, 0.22, { solid: false }); }
    k.lamp(112, y - 0.5, z, LANTERN, 30, 34, 0.05);
  }
  // Lantern Court: a waystone with braziers, signposts, porters' goods
  const Y = Y_MKT;
  k.box('blocks', 117, Y + 0.3, 6, 4.4, 0.6, 4.4); k.box('blocks', 117, Y + 3.2, 6, 1.6, 5.2, 1.6); k.box('bronze', 117, Y + 5.95, 6, 2.0, 0.3, 2.0, { solid: false });
  k.box('ember', 117, Y + 6.15, 6, 1.2, 0.1, 1.2, { solid: false }); k.fires.push({ x: 117, y: Y + 6.3, z: 6, size: 0.9 }); k.lamp(117, Y + 7, 6, BRAZIER, 30, 26, 0.3);
  for (const [x, z] of [[103, 8], [121, -5]]) brazier(k, x, Y, z, 1.1);
  for (const [x, z] of [[122, 9], [99, 9.5], [120, -4]]) clutter(k, x, Y, z, 4);
  sconce(k, 95.2, Y + 4, 9, 1, 0); sconce(k, 124.8, Y + 4, 2, -1, 0); sconce(k, 108, Y + 4, 11.8, 0, -1);
}

/** lane R4-C: the Market Hall's middle (src/game/life/hubs.ts HALL_MIDDLE, the placement list for the lead):
 *  plain stand-ins from the kit's own pieces, so the hall's people walk round real colliders today. A piece
 *  that would land on a way through, a market-street stall or a pennant pole is left out. No R() here: the
 *  hall's seeded dressing after this keeps its numbers. */
export const HALL_BUILT: { kind: string; x: number; z: number; left: string }[] = [];
/** the market street's stalls, for the tests */
export const HALL_STALLS: [number, number][] = [];
const HALL_RNG = rng(8813);
function hallMiddle(k: Kit, Y: number, stood: readonly [number, number][]): void {
  HALL_BUILT.length = 0; HALL_STALLS.length = 0; HALL_STALLS.push(...stood);   // (the market street's and the ring's stalls)
  for (const q of HALL_MIDDLE) {
    const { x, z, yaw } = q, r = Math.hypot(q.size[0], q.size[1]) / 2;
    const rd = routeDist(x, Y, z), st = Math.min(99, ...stood.map(([sx, sz]) => Math.hypot(sx - x, sz - z)));
    let pole = 99; for (let i = 0; i < 7; i++) { const a = 0.3 + (i / 7) * 6.283; pole = Math.min(pole, Math.hypot(59 + Math.cos(a) * 15 - x, -20 + Math.sin(a) * 12 - z)); }
    let flat = true; for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (Math.abs(floorAt(x + ox, Y, z + oz) - Y) > 0.12) flat = false;
    const left = rd < r + 0.8 ? 'way ' + rd.toFixed(1) : st < r + 2.2 ? 'stall ' + st.toFixed(1) : pole < r + 0.6 ? 'pole ' + pole.toFixed(1) : !flat ? 'floor' : '';
    HALL_BUILT.push({ kind: q.kind, x, z, left });
    if (left) continue;
    const P = (lx: number, lz: number): [number, number] => at(x, z, yaw, lx, lz);
    if (q.kind === 'well') well(k, x, Y, z);
    else if (q.kind === 'table') { trestle(k, x, Y, z, yaw, HALL_RNG, 2.2); k.collider(x, Y + 0.45, z, 2.2, 0.9, 2.1, 'wood', yaw); }
    else if (q.kind === 'cart') {
      mineCart(k, x, Y, z, yaw, true);
      k.collider(x, Y + 0.65, z, 1.2, 1.3, 1.85, 'metal', yaw);
    } else if (q.kind === 'store') {
      // crates two high, casks and sacks: a porter's pile
      const C: [number, number, number, number][] = [[-0.7, -0.35, 0.8, 0], [0.15, -0.4, 0.75, 0.3], [-0.65, -0.35, 0.55, 0.8], [0.85, 0.4, 0, 0], [0.2, 0.5, 0, 0]];
      C.forEach(([lx, lz, s, lift], i) => { const [px, pz] = P(lx, lz); if (i < 3) crate(k, px, Y + lift, pz, s, yaw + i * 0.4); else barrel(k, px, Y, pz, 0.95); });
      { const [px, pz] = P(-0.6, 0.55); sack(k, px, Y, pz, yaw + 1); }
      k.collider(x, Y + 0.7, z, q.size[0], 1.4, q.size[1], 'wood', yaw);
    } else {
      workbench(k, x, Y, z, yaw, { len: q.size[0], lamp: true });
    }
  }
}

function market(k: Kit, G: Glow): void {
  const Y = Y_MKT;
  // the hearth: a ring seat of dressed stone round a great bronze fire bowl
  const HX = 58, HZ = -33;
  for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; k.box('blocks', HX + Math.cos(a) * 4.4, Y + 0.3, HZ + Math.sin(a) * 4.4, 1.6, 0.6, 0.9, { yaw: -a + Math.PI / 2 }); }
  k.log('bronze', HX, Y, HZ, HX, Y + 0.9, HZ, 1.0, { seg: 12, r2: 0.6, solid: true });
  k.log('bronze', HX, Y + 0.9, HZ, HX, Y + 1.6, HZ, 1.2, { seg: 16, r2: 2.0 });
  k.box('ember', HX, Y + 1.57, HZ, 2.6, 0.1, 2.6, { yaw: 0.3, solid: false });
  k.fires.push({ x: HX, y: Y + 1.7, z: HZ, size: 1.7 }); k.lamp(HX, Y + 3.5, HZ, BRAZIER, 60, 42, 0.3);
  // stalls round the hall and along the terrace
  const stalls: [number, number][] = [[40, -12], [44, -3], [66, -5], [75, -6], [77, -27], [83, -18], [78, -34], [36, -14]];
  const SELL: Goods[] = ['food', 'ore', 'food', 'tools', 'lamps', 'cloth', 'ore', 'food'];
  stalls.forEach(([x, z], i) => { const yaw = Math.atan2(64 - x, -20 - z); stall(k, x, Y, z, yaw, 3.2, 2.2, { goods: SELL[i], awn: DYES[i % 3] }); { const [cx, cz] = at(x, z, yaw, 2.4, -0.5); clutter(k, cx, Y, cz, 3); } });
  [52, 58, 64].forEach((x, i) => stall(k, x, Y + 6, -48.5, 0, 3.4, 2.2, { goods: (['cloth', 'lamps', 'tools'] as Goods[])[i], awn: DYES[(i + 1) % 3] }));
  // a market street across the middle of the floor, kept off the ways through the hall
  // (wherever the floor is level and clear of the ways through, the hearth, the dais, the ramps and the other stalls)
  const stood: [number, number][] = [], SG: Goods[] = ['food', 'cloth', 'lamps', 'ore', 'tools', 'food', 'cloth', 'ore', 'tools'];
  for (let gz = -9; gz >= -31 && stood.length < 9; gz -= 5.5) for (let gx = 43 + (Math.round(-gz) % 2) * 3; gx <= 79 && stood.length < 9; gx += 6.5) {
    if (routeDist(gx, Y, gz) < 3.3 || Math.abs(floorAt(gx, Y, gz) - Y) > 0.12) continue;
    if (Math.hypot(gx - HX, gz - HZ) < 8.5 || Math.hypot(gx - 31, gz + 22) < 10 || (gz < -26 && (Math.abs(gx - 46) < 4.5 || Math.abs(gx - 70) < 4.5))) continue;
    if (stalls.some(([sx, sz]) => Math.hypot(sx - gx, sz - gz) < 5.5) || stood.some(([sx, sz]) => Math.hypot(sx - gx, sz - gz) < 5.5)) continue;
    let ok = true; for (const [ox, oz] of [[1.8, 1.4], [-1.8, 1.4], [1.8, -1.4], [-1.8, -1.4]]) if (Math.abs(floorAt(gx + ox, Y, gz + oz) - Y) > 0.12 || routeDist(gx + ox, Y, gz + oz) < 1.6) ok = false;
    if (!ok) continue;
    const i = stood.length, yaw = Math.atan2(59 - gx, -20 - gz) + (i % 2 ? 0.25 : -0.2), goods = SG[i];
    stall(k, gx, Y, gz, yaw, 3.0, 2.1, { goods, awn: DYES[(i + 2) % 3] }); stood.push([gx, gz]);
    const [cx, cz] = at(gx, gz, yaw, -2.4, -0.3); clutter(k, cx, Y, cz, 3);
    if (goods === 'ore') { const [mx, mz] = at(gx, gz, yaw, 2.7, -0.2); if (routeDist(mx, Y, mz) > 1.8) mineCart(k, mx, Y, mz, yaw + 0.5, true); }
  }
  hallMiddle(k, Y, [...stood, ...stalls]);
  // lines of pennants and small lanterns from tall poles round the middle of the hall
  const poles: P3[] = [];
  for (let i = 0; i < 7; i++) { const a = 0.3 + (i / 7) * 6.283, x = 59 + Math.cos(a) * 15, z = -20 + Math.sin(a) * 12; if (routeDist(x, Y, z) < 2.2 || stood.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2.6)) continue; const h = 5.6 + R() * 0.8; k.log('dark', x, Y - 0.2, z, x, Y + h, z, 0.11, { seg: 7, r2: 0.07, solid: true }); k.log('bronze', x, Y + h, z, x, Y + h + 0.16, z, 0.1, { seg: 7, r2: 0.02 }); poles.push([x, Y + h - 0.1, z]); }
  for (let i = 0; i < poles.length; i++) { pennantLine(k, poles[i], poles[(i + 1) % poles.length], 0.7); if (poles.length > 3 && i % 2 === 0) pennantLine(k, poles[i], poles[(i + Math.floor(poles.length / 2)) % poles.length], 1.3); }
  // The common tables: where the hall eats. Trestles and benches across the open middle of the floor, a well among
  // them, a barrel or a crate by each. (The middle was thirty metres of bare cobbles: the review's "empty hub".)
  { const D = rng(5521), put: [number, number][] = [];
    const free = (x: number, z: number, r: number): boolean => routeDist(x, Y, z) > r && Math.abs(floorAt(x, Y, z) - Y) < 0.12 && Math.hypot(x - HX, z - HZ) > 8 && Math.hypot(x - 31, z + 22) > 10
      && !stalls.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 4.6) && !stood.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 4.6) && !put.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 4.4) && !HALL_MIDDLE.some((q) => Math.hypot(q.x - x, q.z - z) < 5) && !poles.some((q) => Math.hypot(q[0] - x, q[2] - z) < 2);
    for (let ring = 0; ring < 5 && put.length < 5; ring++) for (let i = 0; i < 10 && put.length < 5; i++) {
      const a = ring * 0.9 + (i / 10) * 6.283, r = 3 + ring * 2.6, x = 59 + Math.cos(a) * r * 1.25, z = -20 + Math.sin(a) * r;
      if (!free(x, z, 2.5)) continue;
      put.push([x, z]);
      const yaw = D() * 3.14; trestle(k, x, Y, z, yaw, D);
      if (D() < 0.7) { const [bx, bz] = at(x, z, yaw, 1.9, 0.9); if (routeDist(bx, Y, bz) > 1.4) barrel(k, bx, Y, bz, 0.9); }
      if (D() < 0.5) { const [bx, bz] = at(x, z, yaw, -1.9, -0.8); if (routeDist(bx, Y, bz) > 1.4) crate(k, bx, Y, bz, 0.6, D() * 3); }
    }
  }
  // the wheel of candles over the middle: the hall's key light
  { const wx = 59, wz = -20, top = ceilAt(wx, Y + 2, wz), wy = Math.min(top - 3, Y + 8.4), r = 2.7;
    for (let i = 0; i < 16; i++) { const a0 = (i / 16) * 6.283, a1 = ((i + 1) / 16) * 6.283; k.log('bronze', wx + Math.cos(a0) * r, wy, wz + Math.sin(a0) * r, wx + Math.cos(a1) * r, wy, wz + Math.sin(a1) * r, 0.09, { seg: 6 }); k.box('glow', wx + Math.cos(a0) * r, wy + 0.24, wz + Math.sin(a0) * r, 0.09, 0.3, 0.09, { solid: false }); k.log('bronze', wx + Math.cos(a0) * r, wy + 0.05, wz + Math.sin(a0) * r, wx + Math.cos(a0) * r, wy + 0.1, wz + Math.sin(a0) * r, 0.11, { seg: 6 }); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.4; k.log('bronze', wx + Math.cos(a) * r, wy, wz + Math.sin(a) * r, wx - Math.cos(a) * r, wy, wz - Math.sin(a) * r, 0.05, { seg: 5 }); k.log('rust', wx + Math.cos(a) * r, wy, wz + Math.sin(a) * r, wx, wy + 3.2, wz, 0.025, { seg: 3 }); }
    k.log('rust', wx, wy + 3.2, wz, wx, top + 0.3, wz, 0.04, { seg: 4 });
    k.lamp(wx, wy - 0.8, wz, 0xffb468, 620, 75, 0.05); }
  // the hall's people, each at their own stall or by the fire
  { const keep = (id: string, i: number): void => { const [x, z] = stalls[i], yaw = Math.atan2(64 - x, -20 - z), [px, pz] = at(x, z, yaw, -2.3, 1.1); k.anchor('npc:' + id, px, pz, Y); };   // beside the stall: a dwarf behind its counter is only a hat
    keep('fishwife', 0); keep('orefactor', 1); keep('brewer', 2); keep('lampwright', 4);
    k.anchor('npc:porter', HX + 6.6, HZ + 2.2, Y); k.anchor('npc:oldminer', HX - 6.2, HZ + 2.8, Y); }
  // the terrace balustrade (gaps for the two ramps) and its ramps
  balustrade(k, [[38.5, Y + 6, -40.3], [43.2, Y + 6, -40.3]]); balustrade(k, [[48.8, Y + 6, -40.3], [67.2, Y + 6, -40.3]]); balustrade(k, [[72.8, Y + 6, -40.3], [77.5, Y + 6, -40.3]]);
  for (const x of [46, 70]) treads(k, [x, Y + 6, -40.2], [x, Y, -29], 4.8);
  // the thane's dais and throne against the west wall
  const DX = 31, DZ = -22;
  for (const [r, h] of [[6.2, 0.35], [5.0, 0.7], [3.8, 1.05]]) k.log('blocks', DX, Y - 0.2, DZ, DX, Y + h, DZ, r, { seg: 20, solid: true });
  k.log('bronze', DX, Y + 1.05, DZ, DX, Y + 1.08, DZ, 3.82, { seg: 20 });
  k.box('blocks', DX - 1.6, Y + 1.55, DZ, 1.2, 1.0, 1.6); k.box('blocks', DX - 2.15, Y + 2.8, DZ, 0.4, 3.5, 2.2, { solid: false });
  for (const e of [-1, 1]) { k.box('blocks', DX - 1.6, Y + 2.25, DZ + e * 0.95, 1.2, 0.4, 0.2, { solid: false }); k.box('bronze', DX - 2.15, Y + 4.7, DZ + e * 0.9, 0.5, 0.5, 0.5, { solid: false, yaw: 0.78 }); }
  k.box('canvas', DX - 1.55, Y + 2.07, DZ, 1.0, 0.1, 1.3, { solid: false });
  for (const e of [-1, 1]) { brazier(k, DX + 2.4, Y + 1.05, DZ + e * 2.4, 0.8); }
  k.anchor('npc:thane', DX + 2.0, DZ, Y + 1.05);
  // banners behind the throne
  for (const e of [-1, 0, 1]) { const w = wallAt(DX - 3, Y + 8, DZ + e * 4.5, -1, 0, 12); if (w) { k.quad('canvas', [[w[0] + 0.15, Y + 11, DZ + e * 4.5 - 1.1], [w[0] + 0.15, Y + 11, DZ + e * 4.5 + 1.1], [w[0] + 0.15, Y + 5, DZ + e * 4.5 + 1.1], [w[0] + 0.15, Y + 5, DZ + e * 4.5 - 1.1]], true); k.log('bronze', w[0] + 0.2, Y + 11.05, DZ + e * 4.5 - 1.4, w[0] + 0.2, Y + 11.05, DZ + e * 4.5 + 1.4, 0.06, { seg: 6 }); } }
  // chain lanterns hanging from the vault
  for (const [x, z] of [[50, -20], [62, -12], [70, -22], [56, -42], [44, -26], [78, -14], [38, -6], [68, -38], [50, -4], [84, -26]]) {
    const top = ceilAt(x, Y + 2, z);
    hangLamp(k, x, Math.min(top - 2, Y + 7 + R() * 2.5), z, top, { i: 46, d: 26, size: 0.42 });
  }
  // terrace and wall sconces
  for (const x of [40, 52, 64, 76]) { const w = wallAt(x, Y + 9.5, -46, 0, -1, 12); if (w) sconce(k, w[0], Y + 9.5, w[1], 0, 1); }
  // the market line gallery: arches and the rails (the rails are laid by the ride)
  for (let x = 27; x <= 63; x += 9) { for (const z of [2.6, 15.4]) k.box('blocks', x, Y + 3.6, z, 1.2, 7.2, 1.2); k.box('blocks', x, Y + 7.6, 9, 1.2, 0.9, 14, { solid: false }); }
  for (const x of [31.5, 49.5]) sconce(k, x, Y + 4, 15.25, 0, -1);
  sconce(k, 40.5, Y + 4, 2.75, 0, 1);
  // fungus glow in the cavern's far corners, a little life
  const green = new THREE.Color(0.35, 1.4, 0.8), teal = new THREE.Color(0.25, 1.0, 1.4);
  for (let i = 0; i < 16; i++) { const a = R() * 6.283, x = 58 + Math.cos(a) * 31 * (0.85 + R() * 0.1), z = -22 + Math.sin(a) * 26 * (0.85 + R() * 0.1); if (routeDist(x, Y, z) < 3) continue; const y = floorAt(x, Y, z); G.shroom(new THREE.Vector3(x, y, z), 0.25 + R() * 0.4, 0.15 + R() * 0.25, R() < 0.5 ? green : teal, R); }
}

function station(k: Kit): void {
  const Y = Y_MKT;
  k.box('blocks', 87, Y + 0.175, 8, 26, 0.35, 3.2);
  k.box('bronze', 87, Y + 0.36, 9.55, 26, 0.04, 0.12, { solid: false });
  // platform canopy
  for (const x of [77, 85, 93]) { k.log('dark', x, PLAT_Y, 6.8, x, PLAT_Y + 3.6, 6.8, 0.12, { seg: 6, solid: true }); k.beam('dark', x, PLAT_Y + 3.6, 6.8, x, PLAT_Y + 3.9, 10.6, 0.14, 0.18); }
  k.beam('dark', 75.5, PLAT_Y + 3.62, 6.8, 94.5, PLAT_Y + 3.62, 6.8, 0.16, 0.2);
  k.box('planks', 85, PLAT_Y + 3.95, 8.6, 20, 0.1, 4.4, { roll: 0, pitch: -0.07, solid: false });
  for (const x of [79, 87, 95]) hangLamp(k, x, PLAT_Y + 2.8, 8.4, PLAT_Y + 3.9, { i: 12, d: 15, size: 0.26 });
  // buffer stop at the end of the line
  k.box('dark', 101.6, Y + 0.6, 11, 0.5, 0.6, 2.0); k.box('bronze', 101.3, Y + 0.75, 11, 0.12, 0.5, 1.6, { solid: false });
  for (const e of [-1, 1]) k.beam('dark', 101.7, Y + 0.95, 11 + e * 0.8, 103.2, Y + 0.1, 11 + e * 0.8, 0.16, 0.16);
  // the siding with parked carts
  track(k, [[70, Y + 0.2, 15.5], [99, Y + 0.2, 15.5]]);
  for (const x of [74, 79.5, 85]) mineCart(k, x, Y + 0.2, 15.5, Math.PI / 2, x !== 79.5);
  // switch house
  const SX = 95.5, SZ = 15.8;
  k.box('blocks', SX, Y + 1.4, SZ, 4.2, 2.8, 0.3); k.box('blocks', SX - 2, Y + 1.4, SZ + 1.1, 0.3, 2.8, 2.2); k.box('blocks', SX + 2, Y + 1.4, SZ + 1.1, 0.3, 2.8, 2.2);
  k.box('planks', SX, Y + 2.95, SZ + 1.1, 4.8, 0.14, 2.9, { solid: false, pitch: 0.12 });
  k.box('glow', SX, Y + 1.7, SZ - 0.2, 1.2, 0.8, 0.06, { solid: false }); k.box('dark', SX, Y + 1.7, SZ - 0.22, 1.36, 0.08, 0.08, { solid: false });
  k.box('planks', SX, Y + 0.6, SZ - 0.5, 1.6, 0.9, 0.5);
  for (let i = 0; i < 3; i++) { k.log('rust', SX - 0.5 + i * 0.5, Y + 0.9, SZ - 0.5, SX - 0.5 + i * 0.5 + (i - 1) * 0.15, Y + 1.8, SZ - 0.7, 0.04, { seg: 5 }); k.box(i === 1 ? 'ember' : 'black', SX - 0.5 + i * 0.5 + (i - 1) * 0.15, Y + 1.85, SZ - 0.7, 0.1, 0.1, 0.1, { solid: false }); }
  // station sign
  for (const x of [84.5, 89.5]) k.log('dark', x, PLAT_Y, 6.5, x, PLAT_Y + 3.0, 6.5, 0.08, { seg: 6 });
  k.box('planks', 87, PLAT_Y + 2.7, 6.5, 5.6, 0.8, 0.1, { solid: false }); k.box('bronze', 87, PLAT_Y + 2.7, 6.44, 4.2, 0.16, 0.04, { solid: false });
  clutter(k, 76, PLAT_Y, 7.6, 3); clutter(k, 99, PLAT_Y, 7.6, 2);
  k.anchor('npc:cartmaster', 97, 8, PLAT_Y);
  sconce(k, 68.2, Y + 4.2, 10, 1, 0); sconce(k, 101.8, Y + 4.2, 15.5, -1, 0);
}

function switchback(k: Kit): void {
  const Yt = Y_MKT, Ym = Y_MKT - 13;
  treads(k, [45, Yt, 25], [21, Ym, 25], 10);
  treads(k, [21, Ym, 35], [45, Y_LOW, 35], 10);
  // balustrade between the flights: down ramp A's south edge, round the top landing
  const pts: P3[] = [];
  for (let x = 21.2; x <= 45.01; x += 3) pts.push([x, Ym + ((Yt - Ym) * (x - 21)) / 24, 29.75]);
  pts.push([45, Yt, 29.75], [51.6, Yt, 29.75]);
  balustrade(k, pts.reverse());
  // sconces on both long walls, stepping down with the flights
  for (let x = 24; x <= 48; x += 6) { const yA = Ym + ((Yt - Ym) * (x - 21)) / 24, yB = Ym + ((Y_LOW - Ym) * (x - 21)) / 24; sconce(k, x, yA + 3.2, 20.15, 0, 1); sconce(k, x, Math.max(yB, Y_LOW) + 3.2, 39.85, 0, -1); }
  // a great chandelier in the void
  const cx = 33, cz = 30, top = -52, y = -66;
  k.log('rust', cx, top, cz, cx, y + 0.5, cz, 0.06, { seg: 3 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, b = ((i + 1) / 12) * 6.283; k.beam('bronze', cx + Math.cos(a) * 3.2, y, cz + Math.sin(a) * 3.2, cx + Math.cos(b) * 3.2, y, cz + Math.sin(b) * 3.2, 0.15, 0.15); if (i % 2 === 0) { k.box('glow', cx + Math.cos(a) * 3.2, y + 0.26, cz + Math.sin(a) * 3.2, 0.24, 0.38, 0.24, { solid: false }); k.beam('rust', cx, y + 4, cz, cx + Math.cos(a) * 3.2, y, cz + Math.sin(a) * 3.2, 0.04, 0.04); } }
  k.lamp(cx, y - 0.6, cz, LANTERN, 40, 36, 0.05);
  // relief on the end wall: a great bronze ring
  k.log('bronze', 14.15, Y_LOW + 20, 30, 14.5, Y_LOW + 20, 30, 4.2, { seg: 28 }); k.log('blocks', 14.4, Y_LOW + 20, 30, 14.7, Y_LOW + 20, 30, 3.6, { seg: 28 });
  k.log('bronze', 14.6, Y_LOW + 20, 30, 14.8, Y_LOW + 20, 30, 1.2, { seg: 6 });
  sconce(k, 49, Yt + 4, 14.2, 0, 1);
}

function liftHead(k: Kit, G: Glow): void {
  const Y = Y_LOW, cx = WELL.x, cz = WELL.z;
  // headframe tripod over the shaft with the sheave wheel
  const apex = Y + 12;
  for (const a of [30, 150, 270]) { const r = (a * Math.PI) / 180, x = cx + Math.cos(r) * 10, z = cz + Math.sin(r) * 10; k.log('dark', x, Y - 0.2, z, cx + Math.cos(r) * 1.2, apex, cz + Math.sin(r) * 1.2, 0.28, { seg: 8, solid: true }); k.box('blocks', x, Y + 0.3, z, 1.3, 0.6, 1.3); for (const f of [0.35, 0.7]) { const r2 = (((a + 120) % 360) * Math.PI) / 180; const p = (q: number, rr: number): number[] => [cx + Math.cos(q) * (10 - 8.8 * rr), Y + 12 * rr, cz + Math.sin(q) * (10 - 8.8 * rr)]; const A = p(r, f), B = p(r2, f); k.beam('dark', A[0], A[1], A[2], B[0], B[1], B[2], 0.16, 0.18); } }
  k.log('bronze', cx - 0.25, apex + 0.6, cz, cx + 0.25, apex + 0.6, cz, 1.9, { seg: 24 });
  k.log('rust', cx - 0.4, apex + 0.6, cz, cx + 0.4, apex + 0.6, cz, 0.22, { seg: 8 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.beam('rust', cx, apex + 0.6, cz, cx, apex + 0.6 + Math.sin(a) * 1.8, cz + Math.cos(a) * 1.8, 0.06, 0.06); }
  // The controls stay on the landings when the car is at the other stop.
  k.anchor('ride:deep_lift', cx, cz - 11, Y);
  k.anchor('ride:deep_lift_up', cx + 3, cz - 4, Y_L1);
  // guide rails down the shaft at the platform corners, and hoist cables
  for (const [dx, dz] of [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]]) k.beam('rust', cx + dx, Y_L1, cz + dz, cx + dx, apex - 0.6, cz + dz, 0.16, 0.16);
  for (let y = Y_L1 + 6; y < Y; y += 10) for (const s of [-1, 1]) k.beam('rust', cx - 1.85, y, cz + s * 1.85, cx + 1.85, y, cz + s * 1.85, 0.1, 0.1);
  for (const dx of [-0.3, 0.3]) k.log('black', cx + dx, apex + 0.6, cz - 1.9, cx + dx, Y + 3, cz - 1.9, 0.03, { seg: 3 });
  // the lift gate on the north rim, and the rim railing (open to the west for the stair)
  for (const e of [-1, 1]) k.log('bronze', cx + e * 2.2, Y, cz - 8.7, cx + e * 2.2, Y + 2.8, cz - 8.7, 0.12, { seg: 8 });
  k.beam('bronze', cx - 2.3, Y + 2.8, cz - 8.7, cx + 2.3, Y + 2.8, cz - 8.7, 0.18, 0.24);
  lantern(k, cx - 2.2, Y + 3.1, cz - 8.7, { size: 0.24, intensity: 14, dist: 16 }); lantern(k, cx + 2.2, Y + 3.1, cz - 8.7, { size: 0.24, intensity: 14, dist: 16 });
  const rim: P3[] = [];
  for (let a = 196; a <= 252; a += 7) { const r = (a * Math.PI) / 180; rim.push([cx + Math.cos(r) * 8.9, Y, cz + Math.sin(r) * 8.9]); }
  railing(k, rim);
  const rim2: P3[] = [];
  for (let a = 288; a <= 420; a += 8) { const r = (a * Math.PI) / 180, x = cx + Math.cos(r) * 8.9, z = cz + Math.sin(r) * 8.9; if (F.eval(x, Y + 1, z) < -0.4) rim2.push([x, Y, z]); else if (rim2.length > 1) break; }
  if (rim2.length > 1) railing(k, rim2);
  const rim3: P3[] = [];
  for (let a = 168; a >= 100; a -= 8) { const r = (a * Math.PI) / 180, x = cx + Math.cos(r) * 8.9, z = cz + Math.sin(r) * 8.9; if (F.eval(x, Y + 1, z) < -0.4) rim3.push([x, Y, z]); else if (rim3.length > 1) break; }
  if (rim3.length > 1) railing(k, rim3);
  // the well walkway: inner railing all the way down, lanterns on the shaft wall
  const pitch = (Y_LOW - Y_L1) / WELL.turns, end = WELL.turns * 360;
  const inner: P3[] = [];
  for (let a = end - 4; a >= 24; a -= 40) { const r = (a * Math.PI) / 180; inner.push([cx + Math.cos(r) * (WELL.rin + 0.3), Y_L1 + (pitch * a) / 360, cz + Math.sin(r) * (WELL.rin + 0.3)]); }
  railing(k, inner);
  for (let a = end - 30; a > 20; a -= 50) {
    const r = (a * Math.PI) / 180, y = Y_L1 + (pitch * a) / 360 + 2.6;
    const w = wallAt(cx + Math.cos(r) * 6, y, cz + Math.sin(r) * 6, Math.cos(r), Math.sin(r), 6);
    if (w) sconce(k, w[0], y, w[1], -Math.cos(r), -Math.sin(r), { i: 14, d: 16 });
  }
  // winch house and the delver's camp
  const WX = 49.5, WZ = 44;
  k.box('blocks', WX, Y + 1.5, WZ - 2, 5, 3, 0.4); k.box('blocks', WX + 2.3, Y + 1.5, WZ, 0.4, 3, 4.4);
  k.box('planks', WX, Y + 3.1, WZ, 5.4, 0.16, 4.8, { solid: false });
  k.log('dark', WX - 1.4, Y + 1.1, WZ, WX + 1.4, Y + 1.1, WZ, 0.75, { seg: 14 }); k.log('rust', WX - 1.5, Y + 1.1, WZ, WX + 1.5, Y + 1.1, WZ, 0.2, { seg: 8 });
  for (const e of [-1, 1]) k.box('rust', WX + e * 1.55, Y + 0.6, WZ, 0.2, 1.2, 1.2);
  k.beam('black', WX, Y + 1.8, WZ, cx, apex + 0.6, cz - 1.9, 0.04, 0.04);
  k.box('canvas', 45.5, Y + 0.1, 40.8, 0.9, 0.2, 2.1, { yaw: 0.2, solid: false });
  crate(k, 47.5, Y, 40.6, 0.8, 0.3); barrel(k, 48.6, Y, 41.4); sack(k, 46.8, Y, 39.9, 0.5);
  postLamp(k, 45, Y, 39.8, Math.PI, 2.8);
  k.anchor('npc:delver', 44.5, 42.6, Y);
  // bottom of the well: landing, buffers, lanterns
  const B = Y_L1;
  for (const [dx, dz] of [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]]) k.box('dark', cx + dx, B + 0.35, cz + dz, 0.6, 0.7, 0.6);
  sconce(k, cx - 8.2, B + 3, cz - 1.5, 1, 0, { i: 16, d: 18 });
  // ore glints down in the shaft wall
  const amber = new THREE.Color(2.2, 1.0, 0.3);
  for (let i = 0; i < 14; i++) { const a = R() * 6.283, y = B + 3 + R() * 70; const p = hitSurface(cx, y, cz, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 14); if (p) G.cluster(p, airNormal(p.x, p.y, p.z), 3, 0.5 + R() * 0.4, amber, new THREE.Color(1.6, 0.6, 0.2), R); }
}

function corridorAndForge(k: Kit, glow: Kit): void {
  const Y = Y_LOW;
  for (let x = -4; x <= 24; x += 7) { for (const z of [44.5, 51.5]) k.box('blocks', x, Y + 3.2, z, 1.2, 6.4, 1.0); k.box('blocks', x, Y + 6.9, 48, 1.2, 1.0, 8, { solid: false }); }
  for (const x of [0.5, 14.5]) { sconce(k, x, Y + 3.6, 44.1, 0, 1); sconce(k, x + 3.5, Y + 3.6, 51.9, 0, -1); }
  // pier trim
  for (const [x, z] of FORGE_PIERS) { k.box('blocks', x, Y + 0.5, z, 4.4, 1.0, 4.4); for (const y of [Y + 4, Y + 12]) k.box('bronze', x, y, z, 3.75, 0.3, 3.75, { solid: false }); k.box('blocks', x, Y + 22.8, z, 4.6, 1.2, 4.6, { solid: false }); }
  // the great furnace on the south wall, mouth facing north
  const FX = -30, FZ = 66;
  k.box('blocks', FX, Y + 4.5, FZ + 2.5, 14, 9, 4);            // back mass
  for (const e of [-1, 1]) k.box('blocks', FX + e * 4.6, Y + 4.5, FZ - 1.5, 4.8, 9, 4);  // cheeks
  k.box('blocks', FX, Y + 7.25, FZ - 1.5, 4.4, 3.5, 4);       // lintel mass over the mouth
  k.box('black', FX, Y + 0.1, FZ - 1.2, 4.4, 0.2, 3.6, { solid: false });
  k.box('black', FX, Y + 2.75, FZ + 0.48, 4.3, 5.5, 0.1, { solid: false });
  k.box('bronze', FX, Y + 5.6, FZ - 3.55, 4.8, 0.3, 0.2, { solid: false });
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) k.box('bronze', FX + e * 2.35, Y + 1 + i * 1.3, FZ - 3.55, 0.25, 0.25, 0.15, { solid: false });
  // stack, tapering into the vault
  for (const [y0, h, w] of [[9, 4, 9], [13, 4, 7], [17, 7, 5]]) k.box('blocks', FX, Y + y0 + h / 2, FZ + 2, w, h, w * 0.7, { solid: false });
  for (const y of [9.1, 13.1, 17.1]) k.box('bronze', FX, Y + y, FZ + 2, 9.3 - (y - 9) * 0.5, 0.25, 6.6 - (y - 9) * 0.35, { solid: false });
  // crucible cradle and the molten runs: a trough from the mouth north to a basin, then branching
  const run: [number, number, number, number][] = [[FX, FZ - 3.5, FX, 52], [FX - 10, 52, FX + 10, 52], [FX - 10, 52, FX - 10, 45], [FX + 10, 52, FX + 10, 45]];
  for (const [ax, az, bx, bz] of run) {
    const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    for (const e of [-1, 1]) { const [ox, oz] = at(mx, mz, yaw, e * 0.55, 0); k.box('blocks', ox, Y + 0.16, oz, 0.3, 0.32, len + 0.6, { yaw, solid: false }); }
    k.box('black', mx, Y + 0.08, mz, 0.85, 0.1, len + 0.4, { yaw, solid: false });
    glow.box('molten', mx, Y + 0.24, mz, 0.8, 0.04, len + 0.35, { yaw, solid: false });
    // its glow on the floor and the kerbs beside it
    for (let t = 1.5; t < len; t += 3.5) { const [lx, lz] = at(ax, az, yaw, 0, t); glow.lamp(lx, Y + 0.7, lz, 0xff6a1c, 7, 8, 0.15, true); }
  }
  for (const x of [FX - 10, FX + 10]) { k.log('blocks', x, Y, 43, x, Y + 0.7, 43, 1.6, { seg: 14 }); k.log('black', x, Y + 0.7, 43, x, Y + 0.72, 43, 1.25, { seg: 14 }); glow.log('molten', x, Y + 0.72, 43, x, Y + 0.75, 43, 1.2, { seg: 14 }); }
  glow.box('molten', FX, Y + 0.25, FZ - 1.2, 4.2, 0.08, 3.4, { solid: false });
  for (let i = 0; i < 26; i++) { const x = FX - 1.8 + R() * 3.6, z = FZ - 0.9 + R() * 1.3, hgt = 0.5 + (z - FZ + 0.9) * 0.7, w = 0.5 + R() * 0.45; glow.stone(i % 3 ? 'coals' : 'char', x, Y + 0.3 + R() * hgt, z, w, w * 0.7, w * 0.9, R() * 3); }
  for (const dx of [-1.1, 0.1, 1.2]) glow.fires.push({ x: FX + dx, y: Y + 1.5, z: FZ - 0.4, size: 2.4 });
  glow.smokes.push({ x: FX, y: Y + 5.8, z: FZ - 3.2, size: 1.6 });
  glow.lamp(FX, Y + 3, FZ - 4.5, 0xff6a20, 54, 24, 0.25);
  glow.lamp(FX, Y + 2.6, FZ - 5.5, 0xff8a3c, 210, 55, 0.12, true);   // lit, the furnace mouth lights the hall from low down: bright near it, raking across the floor, the vault left dark
  for (const x of [FX - 10, FX + 10]) glow.lamp(x, Y + 1.6, 43, 0xff6a1c, 9, 9, 0.2);   // the two basins
  // bellows (the quest pulls its chain at forge + (-5, 3))
  const BX = -33.5, BZ = 58.5;
  bellows(k, BX, Y, BZ, 0, 4.2, 2.2);
  k.log('rust', BX, Y + 0.6, BZ + 3.5, BX + 0.6, Y + 1.2, FZ - 3.5, 0.14, { seg: 8 });   // the blast pipe on to the furnace
  k.log('steel', -29, Y + 24, 55, -29, Y + 1.6, 55, 0.03, { seg: 4 }); k.box('bronze', -29, Y + 1.5, 55, 0.3, 0.2, 0.3, { solid: false });
  k.beam('logs', -29, Y + 6, 55, BX, Y + 1.75, BZ - 2.7, 0.1, 0.1);
  // anvils, quench trough, tool racks, coal
  for (const [x, z, yaw] of [[-21.5, 45.5, 0.3], [-38, 46, -0.2]]) { k.log('dark', x, Y, z, x, Y + 0.6, z, 0.45, { seg: 9, solid: true }); k.box('rust', x, Y + 0.78, z, 0.5, 0.36, 1.1, { yaw }); const [hx, hz] = at(x, z, yaw, 0, 0.75); k.box('rust', hx, Y + 0.86, hz, 0.3, 0.2, 0.5, { yaw }); }
  k.box('blocks', -12, Y + 0.45, 60, 1.6, 0.9, 5); k.box('black', -12, Y + 0.86, 60, 1.2, 0.04, 4.6, { solid: false });
  for (const [x, z] of [[-50.5, 44], [-50.5, 64]]) { k.box('dark', x, Y + 1.5, z, 0.3, 3, 5); for (let i = 0; i < 6; i++) k.log(R() < 0.5 ? 'rust' : 'dark', x + 0.3, Y + 0.4, z - 2 + i * 0.8, x + 0.4, Y + 2.4, z - 2 + i * 0.8, 0.04, { seg: 3 }); }
  for (const [x, z] of [[-46, 68], [-14, 68]]) for (let i = 0; i < 10; i++) k.stone('char', x + (R() - 0.5) * 3, Y + 0.15 + R() * 0.4, z + (R() - 0.5) * 1.6, 0.6 + R() * 0.5, 0.45 + R() * 0.3, 0.6, R() * 3);
  clutter(k, -48, Y, 66, 4); clutter(k, -12, Y, 38, 4);
  // chains with hooks from the vault
  for (const [x, z] of [[-38, 50], [-22, 58], [-14, 46], [-40, 60]]) { const len = 8 + R() * 8; k.log('rust', x, Y + 24, z, x, Y + 24 - len, z, 0.05, { seg: 3 }); k.box('rust', x, Y + 23.7 - len, z, 0.2, 0.5, 0.06, { solid: false }); }
  // ---- the smith's corner, against the north-east pier by the east basin
  {
    const px = -16, pz = 41.8;                                   // the pier's south face
    // a hearth: a stone bench with a fire bed, an iron hood over it
    k.box('blocks', px, Y + 0.25, pz + 0.9, 3.8, 0.5, 1.8);                                   // the hearthstone
    for (const e of [-1, 1]) k.box('blocks', px + e * 1.5, Y + 1.5, pz + 0.65, 0.8, 2.0, 1.3);   // jambs
    k.box('blocks', px, Y + 2.72, pz + 0.7, 4.0, 0.44, 1.5); k.box('char', px, Y + 2.48, pz + 0.72, 2.4, 0.05, 1.3, { solid: false });                                      // a sooted lintel
    // an iron hood over the fire bed: plates that lean in to a flue, riveted, black with soot at the lip
    {
      const y0 = Y + 2.3, y1 = Y + 3.6, z0 = pz + 1.72, zb = pz + 1.34, w0 = 1.55, w1 = 0.7;
      k.quad('plate', [[px - w0, y0, z0], [px + w0, y0, z0], [px + w1, y1, zb - 0.5], [px - w1, y1, zb - 0.5]], true);
      for (const e of [-1, 1]) k.quad('plate', [[px + e * w0, y0, z0], [px + e * w0, y0, zb - 0.1], [px + e * w1, y1, zb - 0.7], [px + e * w1, y1, zb - 0.5]], true);
      k.box('rust', px, y0 + 0.02, z0 + 0.01, 2 * w0 + 0.1, 0.1, 0.05, { solid: false });
      k.box('char', px, y0 + 0.14, z0 - 0.02, 2 * w0 - 0.1, 0.16, 0.03, { solid: false, pitch: -0.28 });
      for (let i = 0; i < 9; i++) k.box('steel', px - w0 + 0.2 + i * (2 * w0 - 0.4) / 8, y0 + 0.02, z0 + 0.04, 0.05, 0.05, 0.03, { solid: false });
      for (const e of [-1, 1]) k.beam('rust', px + e * (w0 - 0.05), y0, z0, px + e * (w1 + 0.02), y1, zb - 0.5, 0.06, 0.04, { solid: false });
      k.box('plate', px, y1 + 0.55, zb - 0.6, 2 * w1, 1.1, 0.34, { solid: false });        // the flue, up into the breast
    }
    bellows(k, px - 3.34, Y + 0.32, pz + 1.97, Math.PI / 2 + 0.3, 1.9, 0.95, 0.24);     // the hand bellows, on trestles, its nozzle at the coals
    for (const dz of [-0.55, 0.55]) { const [tx0, tz0] = at(px - 3.34, pz + 1.97, Math.PI / 2 + 0.3, 0, dz); for (const e of [-1, 1]) k.beam('logs', tx0 + 0.0, Y + 0.36, tz0, tx0 + e * 0.05, Y, tz0 + e * 0.42, 0.09, 0.09); }
    anvil(k, glow, px + 0.4, Y, pz + 3.4, 0.9);
    k.box('black', px, Y + 1.5, pz + 0.04, 2.3, 2.0, 0.06, { solid: false });                   // the fireback
    k.box('blocks', px, Y + 3.5, pz + 0.6, 3.6, 1.3, 1.2); k.box('blocks', px, Y + 4.7, pz + 0.5, 3.0, 1.1, 1.0); k.box('blocks', px, Y + 5.9, pz + 0.4, 2.4, 1.3, 0.8);   // the breast, stepping in
    for (let i = 0; i < 14; i++) glow.stone(i % 3 ? 'coals' : 'char', px - 0.9 + R() * 1.8, Y + 0.56 + R() * 0.22, pz + 0.3 + R() * 0.9, 0.34 + R() * 0.24, 0.22, 0.3, R() * 3);
    for (const dx of [-0.5, 0.45]) glow.fires.push({ x: px + dx, y: Y + 0.95, z: pz + 0.7, size: 1.5 });
    glow.lamp(px, Y + 1.4, pz + 1.9, 0xff7a28, 80, 24, 0.3);
    glow.smokes.push({ x: px, y: Y + 2.7, z: pz + 1.5, size: 0.6 });
    // split wood in a rack, ends to the hall
    const wx = -24.6, wz = 40.6;
    for (const e of [-1, 1]) { k.box('dark', wx + e * 0.95, Y + 0.85, wz, 0.12, 1.7, 0.12); k.box('dark', wx + e * 0.95, Y + 0.85, wz + 0.8, 0.12, 1.7, 0.12); }
    k.box('dark', wx, Y + 0.1, wz + 0.4, 2.0, 0.1, 0.95, { solid: false }); k.box('dark', wx, Y + 1.72, wz + 0.4, 2.1, 0.1, 1.0, { solid: false });
    for (let row = 0; row < 6; row++) for (let i = 0; i < 7; i++) { const r = 0.105 + R() * 0.03, x = wx - 0.78 + i * 0.26 + (row % 2) * 0.12 + (R() - 0.5) * 0.04, y = Y + 0.27 + row * 0.235; if (x > wx + 0.82) continue; k.log(R() < 0.3 ? 'pale' : 'logs', x, y, wz + 0.02, x, y, wz + 0.82 + (R() - 0.5) * 0.08, r, { seg: 7 }); }
    k.collider(wx, Y + 0.85, wz + 0.4, 2.0, 1.7, 0.95, 'wood');
    // sacks of charcoal slumped by the wood, a bucket of water for the quench
    for (const [dx, dz, yaw] of [[1.6, 0.9, 0.4], [2.2, 0.5, -0.6], [1.9, 1.5, 1.3]]) sack(k, wx + dx, Y, wz + dz, yaw);
    barrel(k, px + 2.9, Y, pz + 1.6, 0.7);
    // tools on a rail: tongs, hammers, a poker
    const tx = -12.3, tz = 42.6;
    for (const e of [-1, 1]) k.box('dark', tx + e * 1.1, Y + 0.95, tz, 0.12, 1.9, 0.12);
    k.box('dark', tx, Y + 1.8, tz, 2.4, 0.1, 0.12, { solid: false });
    for (let i = 0; i < 7; i++) {
      const x = tx - 0.85 + i * 0.28, len = 0.7 + R() * 0.5;
      k.log('rust', x, Y + 1.78, tz + 0.08, x + (R() - 0.5) * 0.06, Y + 1.78 - len, tz + 0.1, 0.018, { seg: 5 });
      if (i % 3 === 0) k.box('rust', x, Y + 1.74 - len, tz + 0.1, 0.16, 0.1, 0.08, { solid: false });            // a hammer's head
      else if (i % 3 === 1) { k.log('rust', x + 0.03, Y + 1.78, tz + 0.08, x - 0.03, Y + 1.78 - len, tz + 0.1, 0.016, { seg: 5 }); }   // tongs: a second leg
    }
    // a shelf of ingots: the top row still hot
    const sx = -9.9, sz = 43.4;
    for (const e of [-1, 1]) k.box('dark', sx, Y + 0.95, sz + e * 0.75, 0.5, 1.9, 0.1);
    for (const h of [0.35, 0.95, 1.55]) { k.box('dark', sx, Y + h, sz, 0.5, 0.07, 1.5, { solid: false }); for (let i = 0; i < 5; i++) { if (R() < 0.2) continue; (h > 1.5 ? glow : k).box(h > 1.5 ? 'coals' : 'rust', sx, Y + h + 0.085, sz - 0.56 + i * 0.28, 0.3, 0.1, 0.16, { solid: false }); } }
    glow.lamp(sx - 0.4, Y + 1.8, sz, 0xff6a20, 5, 6, 0.1, true);
    k.collider(sx, Y + 0.95, sz, 0.5, 1.9, 1.6, 'wood');
    // what stands about: a quench barrel, sacks of charcoal, a bucket
    barrel(k, -22.6, Y, 41.4); barrel(k, -13.6, Y, 44.6, 0.8); sack(k, -18.6, Y, 41.2, 0.4); sack(k, -19.3, Y, 40.7, 1.6);
    k.log('rust', -23.4, Y, 43.2, -23.4, Y + 0.36, 43.2, 0.17, { seg: 10, r2: 0.2 });
    sconce(k, px - 1.85, Y + 3.6, 40.4, -1, 0, { i: 20, d: 18 });
  }
  k.anchor('npc:smith', -20, 47.2, Y);
  workbench(k, -24.7, Y, 46.2, Math.PI / 2, { smith: true });
  k.anchor('bench:forge', -23.2, 46.2, Y);   // lane V: the hunter's bench, by the quench barrel (src/game/hobby)
  // the forge's hands: one at the far anvil, one at the bellows, one by the coal
  k.anchor('npc:striker', -36.7, 47.2, Y).anchor('npc:bellowshand', -31.2, 57.2, Y).anchor('npc:prentice', -19.1, 65.2, Y);
  for (const [x, z, nx, nz] of [[-51.8, 50, 1, 0], [-51.8, 62, 1, 0], [-8.2, 40, -1, 0], [-8.2, 62, -1, 0], [-40, 34.2, 0, 1], [-20, 34.2, 0, 1]]) sconce(k, x, Y + 4.5, z, nx, nz, { i: 18, d: 22 });
  for (const [x, z] of [[-30, 44], [-30, 60]]) hangLamp(k, x, Y + 9, z, Y + 24, { i: 22, d: 28, size: 0.38 });
  // the hall's walls and what the work leaves by them
  dressHall(k, -30, Y, 52, 44, 36, 8.5);
  { const D = rng(4107);
    for (const [x, z, sc] of [[-49.3, 37, 1.2], [-11, 67.3, 1.1], [-49.4, 65.5, 0.9], [-27, 67.6, 1]]) oreHeap(k, D, x, Y, z, sc);
    timberStack(k, D, -10.6, Y, 55, 0); timberStack(k, D, -38, Y, 67.8, Math.PI / 2, 4.2);
    oreCart(k, D, -47, Y, 44, 0.3); oreCart(k, D, -12.5, Y, 36.8, Math.PI / 2 + 0.1); }
}

function foundry(k: Kit): void {
  const Y = Y_FDRY, LX = 18, LZ = 116;
  for (const [x, z] of FDRY_PIERS) { k.box('blocks', x, Y + 0.5, z, 4, 1, 4); k.box('bronze', x, Y + 4, z, 3.35, 0.3, 3.35, { solid: false }); }
  // three valve stations round the loc (the quest's valves stand just in front of them)
  const ring: P3[] = [];
  for (const [ox, oz] of [[7, 0], [-4, 6], [-4, -6]]) {
    const a = Math.atan2(oz, ox), x = LX + Math.cos(a) * 9, z = LZ + Math.sin(a) * 9, yaw = Math.atan2(LX - x, LZ - z);
    k.log('rust', x, Y - 0.2, z, x, Y + 18.2, z, 0.62, { seg: 12, solid: true });
    for (const y of [0.4, 4, 10.5]) k.log('bronze', x, Y + y, z, x, Y + y + 0.25, z, 0.8, { seg: 12 });
    const [sx, sz] = at(x, z, yaw, 0, 1.3);
    k.log('rust', x, Y + 1.6, z, sx, Y + 1.6, sz, 0.3, { seg: 10 });
    k.log('bronze', sx, Y + 1.6, sz, ...ax3(sx, sz, yaw, 0.18, Y + 1.6), 0.14, { seg: 8 });
    const [wx, wz] = at(x, z, yaw, 0, 1.55);
    for (let i = 0; i < 10; i++) { const a0 = (i / 10) * 6.283, a1 = ((i + 1) / 10) * 6.283; const p0 = at(wx, wz, yaw, Math.cos(a0) * 1.0, 0), p1 = at(wx, wz, yaw, Math.cos(a1) * 1.0, 0); k.beam('bronze', p0[0], Y + 1.6 + Math.sin(a0) * 1.0, p0[1], p1[0], Y + 1.6 + Math.sin(a1) * 1.0, p1[1], 0.1, 0.1); if (i % 2 === 0) k.beam('bronze', wx, Y + 1.6, wz, p0[0], Y + 1.6 + Math.sin(a0) * 1.0, p0[1], 0.06, 0.06); }
    const [gx, gz] = at(x, z, yaw, 0.0, 0.66); k.log('glow', gx, Y + 3.0, gz, ...ax3(gx, gz, yaw, 0.05, Y + 3.0), 0.28, { seg: 12 });
    k.log('rust', gx, Y + 3.0, gz, ...ax3(gx, gz, yaw, -0.02, Y + 3.0), 0.34, { seg: 12 });
    k.lamp(gx, Y + 3.2, gz, 0xffb050, 8, 10, 0.05);
    ring.push([x, Y + 11, z]);
  }
  // ring main and great pipes
  for (let i = 0; i < 3; i++) { const a = ring[i], b = ring[(i + 1) % 3]; k.log('rust', a[0], a[1], a[2], b[0], b[1], b[2], 0.45, { seg: 10 }); }
  k.log('rust', ring[0][0], Y + 13.5, ring[0][2], ring[0][0], Y + 13.5, 93.5, 0.9, { seg: 14 });
  k.log('rust', ring[0][0], Y + 11, ring[0][2], ring[0][0], Y + 13.5, ring[0][2], 0.45, { seg: 10 });
  for (const z of [100, 112, 124, 136]) { k.log('rust', -5.5, Y + 9, z, 41.5, Y + 9, z, 0.55, { seg: 12 }); k.log('bronze', -5.5, Y + 9, z, -4.9, Y + 9, z, 0.75, { seg: 12 }); k.log('bronze', 40.9, Y + 9, z, 41.5, Y + 9, z, 0.75, { seg: 12 }); }
  // amber boilers along the west wall
  for (const z of [104, 118]) {
    k.log('rust', -2.5, Y + 2.6, z - 5, -2.5, Y + 2.6, z + 5, 2.1, { seg: 16, solid: true });
    for (const dz of [-4, 0, 4]) k.log('bronze', -2.5, Y + 2.6, z + dz, -2.5, Y + 2.6, z + dz + 0.3, 2.2, { seg: 16 });
    k.box('blocks', -2.5, Y + 0.35, z, 3.6, 0.7, 9);
    k.box('ember', -0.35, Y + 1.2, z + 3, 0.1, 0.8, 1.4, { solid: false }); k.lamp(0.5, Y + 1.4, z + 3, 0xffa030, 12, 12, 0.3);
    k.log('rust', -2.5, Y + 4.6, z, -2.5, Y + 18, z, 0.5, { seg: 10 });
  }
  // the dormant casting floor: a grid of moulds under a gantry crane
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = 8 + i * 6, z = 126 + j * 4.2; k.box('rust', x, Y + 0.15, z, 3.2, 0.3, 2.4, { solid: false }); k.box('black', x, Y + 0.31, z, 2.6, 0.03, 1.8, { solid: false }); }
  for (const z of [123.5, 137]) { k.beam('rust', -4, Y + 10, z, 40, Y + 10, z, 0.4, 0.5); for (const x of [6, 30]) k.log('rust', x, Y, z, x, Y + 10, z, 0.22, { seg: 8, solid: true }); }
  k.beam('rust', 22, Y + 10.3, 123.5, 22, Y + 10.3, 137, 0.5, 0.6);
  k.log('rust', 22, Y + 10, 130, 22, Y + 5, 130, 0.05, { seg: 3 });
  k.log('bronze', 22, Y + 3.6, 130, 22, Y + 5, 130, 0.7, { r2: 1.1, seg: 14 });
  k.box('black', 22, Y + 4.95, 130, 1.6, 0.05, 1.6, { solid: false });
  // haulers' bays and clutter
  for (const [x, z] of [[38, 98], [38, 108], [-2, 134]]) clutter(k, x, Y, z, 5);
  for (const x of [28, 34]) mineCart(k, x, Y, 96.5, 0, true);
  for (const [x, z, nx, nz] of [[-5.8, 98, 1, 0], [41.8, 112, -1, 0], [41.8, 128, -1, 0], [10, 93.2, 0, 1], [26, 138.8, 0, -1], [41.8, 98, -1, 0]]) sconce(k, x, Y + 5, z, nx, nz, { i: 18, d: 22 });
  for (const [x, z] of [[18, 104], [18, 128]]) hangLamp(k, x, Y + 8, z, Y + 18, { i: 22, d: 26, size: 0.38 });
  dressHall(k, 18, Y, 116, 48, 46, 7.5, { sconce: true });
  { const D = rng(4211);
    for (const [x, z, sc] of [[-3.4, 96, 1.2], [39.4, 136, 1.2], [-3.6, 120, 1], [12, 137, 1], [39.6, 119, 0.9]]) oreHeap(k, D, x, Y, z, sc);
    timberStack(k, D, 40, Y, 104, 0); timberStack(k, D, 2, Y, 137.4, Math.PI / 2, 4.2);
    oreCart(k, D, -2.6, Y, 108, 0.2); }
}

function deepGallery(k: Kit): void {
  const Y = Y_L1;
  // timber sets along the galleries
  for (let x = 6; x <= 30; x += 5) timberSet(k, x, Y, 55, Math.PI / 2, 5.0, 4.4, x === 11);
  for (let z = 26; z <= 34; z += 4) timberSet(k, 24, Y, z, 0, 5.0, 4.4);
  for (let x = 28; x <= 46; x += 5) timberSet(k, x, Y, 27, Math.PI / 2, 5.0, 4.4, false);
  for (let x = 2; x <= 14; x += 4) timberSet(k, x, Y, 40, Math.PI / 2, 5.0, 4.4, x === 2);
  // rails in the galleries, abandoned carts
  track(k, [[4, Y + 0.2, 55], [33, Y + 0.2, 55]]);
  track(k, [[26, Y + 0.2, 27], [47, Y + 0.2, 27]]);
  mineCart(k, 12, Y + 0.2, 55, Math.PI / 2, true); mineCart(k, 6, Y + 0.1, 40.6, Math.PI / 2 + 0.25, false);
  // shift-tag boards on the chamber's west wall: rows of bronze tags, many still hanging
  for (const z of [38, 42.5]) {
    k.box('planks', 16.35, Y + 2.2, z, 0.12, 1.6, 3.2, { solid: false });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) if (R() < 0.8) { k.box('bronze', 16.45, Y + 1.65 + r * 0.36, z - 1.4 + c * 0.35, 0.03, 0.18, 0.13, { solid: false }); k.box('rust', 16.45, Y + 1.78 + r * 0.36, z - 1.4 + c * 0.35, 0.05, 0.04, 0.04, { solid: false }); }
    k.box('dark', 16.4, Y + 3.05, z, 0.14, 0.12, 3.4, { solid: false });
  }
  for (const [x, z] of [[33, 40], [19, 49], [35, 50.5]]) clutter(k, x, Y, z, 4);
  rubble(k, 1.5, Y, 40, 12, 1.4, 'dark'); rubble(k, 5, Y, 55, 8, 1.0);
  k.box('planks', 30, Y + 0.45, 40, 2.4, 0.08, 1.2); for (const [dx, dz] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) k.log('dark', 30 + dx, Y, 40 + dz, 30 + dx, Y + 0.45, 40 + dz, 0.05, { seg: 5 });
  for (const [x, z] of [[24, 44], [12, 55], [24, 30], [36, 27], [8, 40]]) hangLamp(k, x, Y + 3.6, z, ceilAt(x, Y + 2, z), { i: 12, d: 15, size: 0.24 });
}

function pumpHalls(k: Kit, G: Glow): void {
  const Y = Y_L2, cx = STOPE.x, cz = STOPE.z;
  const pitch = (STOPE.top - Y) / STOPE.turns, end = STOPE.turns * 360;
  // The mouth of the drift and the last turn of the helix meet along one
  // edge. A landing gives the return walk room to turn above the 16 m drop.
  k.box('planks', 59.72, STOPE.top-0.09, 15.42, 4.5, 0.28, 5.72, { walk:true });
  for (const x of [57.7,60.7]) {
    k.box('dark', x, STOPE.top-0.37, 15.42, 0.24, 0.32, 5.65, { solid:false });
    k.beam('dark', x, STOPE.top-3.15, 17.93, x, STOPE.top-0.49, 13.41, 0.19);
  }
  railing(k, [[57.62,STOPE.top,17.8],[57.62,STOPE.top,12.7],[60.1,STOPE.top,12.7]],0.96);
  k.lamp(57.82,STOPE.top+1.19,13.04,0xffb05a,6,6,0.06,true);
  // ledge edge posts with rope
  const edge: P3[] = [];
  for (let a = end - 6; a >= 30; a -= 22) { const r = (a * Math.PI) / 180; edge.push([cx + Math.cos(r) * (STOPE.rin + 0.35), Y + (pitch * a) / 360, cz + Math.sin(r) * (STOPE.rin + 0.35)]); }
  railing(k, edge, 0.95);
  for (let a = end - 25; a > 20; a -= 45) { const r = (a * Math.PI) / 180, y = Y + (pitch * a) / 360 + 2.4; const w = wallAt(cx + Math.cos(r) * 20, y, cz + Math.sin(r) * 20, Math.cos(r), Math.sin(r), 9); if (w) sconce(k, w[0], y, w[1], -Math.cos(r), -Math.sin(r), { i: 14, d: 18 }); }
  // broken scaffolds against the wall
  for (const a of [40, 130, 215, 300]) {
    const r = (a * Math.PI) / 180, bx = cx + Math.cos(r) * 14, bz = cz + Math.sin(r) * 14, yaw = Math.atan2(Math.cos(r), Math.sin(r));
    for (let lvl = 0; lvl < 3; lvl++) {
      const y = Y + lvl * 4.5, broken = lvl === 2 || (a === 130 && lvl === 1);
      for (const [lx, lz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) { const [px, pz] = at(bx, bz, yaw, lx, lz); if (!(broken && lx > 0 && lz > 0)) k.log('dark', px, y - (lvl ? 0 : 0.2), pz, px, y + 4.5, pz, 0.1, { seg: 6, solid: lvl === 0 }); }
      const [px, pz] = at(bx, bz, yaw, 0, 0);
      if (lvl > 0) k.box('planks', px, y + 0.05, pz, 3.4, 0.1, 2.2, { yaw, roll: broken ? 0.35 : 0, pitch: broken ? 0.2 : 0, solid: !broken && lvl === 0 });
      const [ax, az] = at(bx, bz, yaw, -1.6, 1), [qx, qz] = at(bx, bz, yaw, 1.6, -1);
      k.beam('dark', ax, y + 0.3, az, qx, y + 4.2, qz, 0.08, 0.08);
    }
    const [lx, lz] = at(bx, bz, yaw, 0.5, 2.6); k.box('planks', lx, Y + 0.08, lz, 1.4, 0.1, 3.0, { yaw: yaw + 0.5, roll: 0.1, solid: false });
  }
  // the hoist over the pit and the pump works on the floor
  for (const a of [90, 210, 330]) { const r = (a * Math.PI) / 180; k.log('dark', cx + Math.cos(r) * 9, Y - 0.2, cz + Math.sin(r) * 9, cx, Y + 14, cz, 0.24, { seg: 8, solid: true }); }
  k.log('rust', cx, Y + 14, cz, cx, Y + 4, cz, 0.05, { seg: 3 }); k.box('rust', cx, Y + 3.6, cz, 1.2, 0.8, 1.2, { solid: false });
  for (const [x, z] of [[cx - 6, cz + 5], [cx + 6, cz - 6]]) { k.log('rust', x, Y, z, x, Y + 3.2, z, 0.9, { seg: 12, solid: true }); k.log('bronze', x, Y + 3.2, z, x, Y + 3.5, z, 1.05, { seg: 12 }); k.log('rust', x, Y + 2.5, z, cx + (x - cx) * 2.4, Y + 2.5, cz + (z - cz) * 2.4, 0.35, { seg: 10 }); }
  mineCart(k, cx + 4, Y, cz + 9, 1.2, true); clutter(k, cx - 8, Y, cz - 7, 4);
  for (let i = 0; i < 8; i++) k.box('black', cx + 10 + R() * 3, Y + 0.25, cz - 2 + R() * 4, 0.7, 0.5, 0.7, { yaw: R() * 3, solid: false });
  hangLamp(k, cx, Y + 7, cz, Y + 14, { i: 24, d: 30, size: 0.36 });
  // amber ore crystals in the walls
  const amber = new THREE.Color(2.4, 1.1, 0.3), copper = new THREE.Color(1.8, 0.7, 0.25);
  for (let i = 0; i < 24; i++) { const a = R() * 6.283, y = Y + 1 + R() * 30; const p = hitSurface(cx, y, cz, new THREE.Vector3(Math.cos(a), (R() - 0.5) * 0.3, Math.sin(a)), 30); if (p) G.cluster(p, airNormal(p.x, p.y, p.z), 3 + ((R() * 3) | 0), 0.6 + R() * 0.7, amber, copper, R); }
}

function engineHall(k: Kit): void {
  const Y = Y_ARENA;
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, x = Math.cos(a) * 17, z = Math.sin(a) * 17; k.box('blocks', x, Y + 0.5, z, 4.6, 1.0, 4.6); for (const y of [Y + 4, Y + 14]) k.box('bronze', x, y, z, 3.95, 0.3, 3.95, { solid: false }); }
  // cover: broken pillar stumps and fallen drums
  for (const [x, z, h] of [[9, 4, 2.6], [-9, 5, 2.2], [4, 10.5, 1.8], [-3, -2, 0], [12, -8, 3.0], [-12, -6, 2.4], [21, 9, 2.0], [-21, 10, 2.8], [16, 19, 1.6], [-16, 19, 2.0], [22, -12, 2.2], [-22, -13, 1.8]]) {
    if (h <= 0) continue;
    k.box('blocks', x, Y + h / 2, z, 2.6, h, 2.6, { yaw: R() });
    k.box('blocks', x + 1.8, Y + 0.6, z + 0.8, 2.6, 1.2, 1.2, { yaw: R() * 3, solid: false });
  }
  // the planting vault: a sealed reliquary whose door faces the hall 9 m north of the centre
  const VZ = -9;
  k.box('blocks', 0, Y + 0.3, VZ - 4, 11, 0.6, 9.5);
  k.box('blocks', 0, Y + 3.9, VZ - 4.6, 8.6, 6.6, 7.4);
  k.box('blocks', 0, Y + 7.6, VZ - 4.6, 9.6, 0.8, 8.4, { solid: false });
  k.box('blocks', 0, Y + 8.8, VZ - 4.6, 6, 1.6, 5.6, { solid: false });
  k.box('bronze', 0, Y + 3.0, VZ - 0.85, 3.6, 5.0, 0.2, { solid: false });
  for (let r = 0; r < 3; r++) k.box('rust', 0, Y + 1.2 + r * 1.7, VZ - 0.72, 3.7, 0.18, 0.08, { solid: false });
  k.log('bronze', 0, Y + 3.4, VZ - 0.75, 0, Y + 3.4, VZ - 0.5, 0.9, { seg: 20 });
  k.log('glow', 0, Y + 3.4, VZ - 0.5, 0, Y + 3.4, VZ - 0.47, 0.35, { seg: 12 });
  for (const e of [-1, 1]) { k.box('blocks', e * 2.3, Y + 3.0, VZ - 0.6, 0.9, 6.0, 0.6, { solid: false }); brazier(k, e * 4.6, Y + 0.6, VZ - 0.2, 0.9); }
  // braziers round the rim, chains from the dome, the entry arch
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4; brazier(k, Math.cos(a) * 25, Y, Math.sin(a) * 25, 1.2); }
  for (let i = 0; i < 7; i++) { const a = R() * 6.283, r = 6 + R() * 16; const x = Math.cos(a) * r, z = Math.sin(a) * r; const top = ceilAt(x, Y + 3, z), yb = Y + 9 + R() * 8; k.log('rust', x, top, z, x, yb, z, 0.08, { seg: 3 }); lantern(k, x, yb - 0.5, z, { size: 0.5, intensity: 34, dist: 30 }); }
  k.box('blocks', -9.2, Y - 0.4, 25.6, 6.4, 0.8, 6, { yaw: 0.36 });
  for (const e of [-1, 1]) k.box('blocks', -10 + e * 3.4, Y + 3.5, 27, 1.4, 7, 1.4, { yaw: 0.36 });
  k.box('blocks', -10, Y + 7.4, 27, 8.4, 1.2, 1.6, { yaw: 0.36, solid: false });
  for (let i = 0; i < 5; i++) { const a = R() * 6.283, r = 5 + R() * 15; k.log('rust', Math.cos(a) * r, Y + 0.2, Math.sin(a) * r, Math.cos(a) * r + 0.3, Y + 0.2, Math.sin(a) * r, 0.8 + R() * 0.8, { seg: 12 }); }
  taproot(k, Y, VZ);
}

/**
 * What the hall is named for. The Heartpine's taproot comes down through the dome and sits on the planting
 * vault like a hand on a box: its roots run over the vault's shoulders to the floor, brass collars grip it,
 * and the engine's pipes drink from the collars. Its sap is the hall's warm light; a conduit in the floor
 * carries it to the ring the Engine stands in. (The hall was a stone drum with a door in it.)
 */
function taproot(k: Kit, Y: number, VZ: number): void {
  const Q = rng(4177), TX = 0, TZ = VZ - 4.6, top = ceilAt(TX, Y + 12, TZ, 60), foot = Y + 9.5, N = { solid: false } as const;
  // the root itself, in leaning lengths, thick at the dome
  const spine: [number, number, number, number][] = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; spine.push([TX + Math.sin(t * 2.8 + 0.6) * 1.5 * (1 - t), top + 2 + (foot - top - 2) * t, TZ - 1.4 * (1 - t) * Math.cos(t * 2.1), 3.6 - 1.7 * t]); }
  for (let i = 0; i < 6; i++) { const a = spine[i], b = spine[i + 1]; k.log('root', a[0], a[1], a[2], b[0], b[1], b[2], a[3], { r2: b[3], seg: 14 }); }
  // lesser roots that left it higher up and hang beside it
  for (let i = 0; i < 9; i++) {
    const a = Q() * 6.283, sp = spine[1 + ((Q() * 3) | 0)], r0 = sp[3] * 0.8; let x = sp[0] + Math.cos(a) * r0, z = sp[2] + Math.sin(a) * r0, y = sp[1], r = 0.3 + Q() * 0.35;
    for (let j = 0; j < 4; j++) { const nx = x + Math.cos(a) * (0.5 + Q() * 0.9) + (Q() - 0.5) * 0.8, nz = z + Math.sin(a) * (0.5 + Q() * 0.9) + (Q() - 0.5) * 0.8, ny = y - 2.2 - Q() * 2.4; if (ny < Y + 10.5) break; k.log('root', x, y, z, nx, ny, nz, r, { r2: r * 0.66, seg: 6 }); x = nx; y = ny; z = nz; r *= 0.66; }
  }
  // the roots that grip the vault: over the cap, down the wall, out along the floor
  const grips: [number, number, number, number][] = [   // where each meets the floor (x, z), its outward heading, its girth
    [-3.45, VZ - 0.5, 0.35, 0.5], [3.5, VZ - 0.45, -0.3, 0.56], [-4.75, VZ - 2.9, -1.3, 0.62], [4.8, VZ - 3.6, 1.25, 0.5],
    [-4.7, VZ - 6.4, -1.9, 0.46], [4.75, VZ - 6.9, 2.0, 0.58], [-1.6, VZ - 8.75, 3.0, 0.5], [2.2, VZ - 8.7, -2.9, 0.44],
  ];
  for (const [gx, gz, hd, g] of grips) {
    const dx = gx - TX, dz = gz - TZ, dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
    const ex = TX + ux * (dl + 0.25), ez = TZ + uz * (dl + 0.25);                           // the cap's edge above it
    k.log('root', TX + ux * 1.3, foot + 0.9, TZ + uz * 1.3, TX + ux * dl * 0.62, Y + 9.0, TZ + uz * dl * 0.62, g * 1.5, { r2: g * 1.25, seg: 8 });
    k.log('root', TX + ux * dl * 0.62, Y + 9.0, TZ + uz * dl * 0.62, ex, Y + 7.9, ez, g * 1.25, { r2: g * 1.1, seg: 8 });
    const tx = -uz, tz = ux; let wx = ex, wy = Y + 7.9, wz = ez, wr = g * 1.1, sx = 0, sy = 0, sz = 0;
    for (let j = 1; j <= 4; j++) {
      const f = j / 4, off = j < 4 ? (Q() - 0.5) * 0.9 : 0, out = j < 4 ? Q() * 0.18 : 0;
      const nx = ex + (gx - ex) * f + tx * off + ux * out, nz = ez + (gz - ez) * f + tz * off + uz * out, ny = Y + 7.9 - 7.4 * f, nr = g * (1.1 - 0.2 * f + (j === 4 ? 0.25 : 0));
      // The stone vault already supplies this wall. Extra root cylinders
      // project into the Engine's walkable apron beside the vault.
      k.log('root', wx, wy, wz, nx, ny, nz, wr, { r2: nr, seg: 8 });
      if (j === 2) { sx = nx; sy = ny; sz = nz; }
      wx = nx; wy = ny; wz = nz; wr = nr;
    }
    { const o = (Q() < 0.5 ? -1 : 1) * (0.7 + Q() * 0.6); k.log('root', sx, sy, sz, sx + tx * o * 0.6, sy - 2.0, sz + tz * o * 0.6, g * 0.5, { r2: g * 0.4, seg: 6 }); k.log('root', sx + tx * o * 0.6, sy - 2.0, sz + tz * o * 0.6, gx + tx * o + ux * 0.3, Y + 0.1, gz + tz * o + uz * 0.3, g * 0.4, { r2: g * 0.22, seg: 6 }); }
    // out along the floor, forking once
    const fx = Math.sin(hd), fz = Math.cos(hd), L = 2.2 + Q() * 2.2;
    k.log('root', gx, Y + 0.5, gz, gx + fx * L, Y + 0.12, gz + fz * L, g * 0.9, { r2: g * 0.36, seg: 7 });
    const h2 = hd + (Q() < 0.5 ? -0.8 : 0.8); k.log('root', gx + fx * L * 0.45, Y + 0.3, gz + fz * L * 0.45, gx + fx * L * 0.45 + Math.sin(h2) * L * 0.7, Y + 0.06, gz + fz * L * 0.45 + Math.cos(h2) * L * 0.7, g * 0.5, { r2: g * 0.14, seg: 6 });
    k.collider(gx + fx * L * 0.3, Y + 0.3, gz + fz * L * 0.3, g * 1.6, 0.6, L * 0.6, 'wood', hd);
  }
  // sap in the bark: thin bright seams down the root and the two front grips
  for (let i = 0; i < 5; i++) {
    const a = 0.5 + i * 1.26 + Q() * 0.5;
    for (let j = 1; j < 6; j++) { const p0 = spine[j], p1 = spine[j + 1] ?? [spine[j][0], foot - 0.3, spine[j][2], spine[j][3]]; if (j === 5 && !spine[j + 1]) break; const w0 = a + j * 0.22, w1 = a + (j + 1) * 0.22;
      k.beam('molten', p0[0] + Math.cos(w0) * (p0[3] + 0.02), p0[1], p0[2] + Math.sin(w0) * (p0[3] + 0.02), p1[0] + Math.cos(w1) * (p1[3] + 0.02), p1[1], p1[2] + Math.sin(w1) * (p1[3] + 0.02), 0.07, 0.07, N); }
  }
  // brass on it: two collars bolted round the root, and the pipes that drink from them down the vault's face
  for (const j of [3, 5]) {
    const c = spine[j]; k.log('bronze', c[0], c[1] - 0.35, c[2], c[0], c[1] + 0.35, c[2], c[3] + 0.22, { seg: 16 });
    for (let b = 0; b < 10; b++) { const a = b * 0.6283; k.box('rust', c[0] + Math.cos(a) * (c[3] + 0.25), c[1], c[2] + Math.sin(a) * (c[3] + 0.25), 0.2, 0.34, 0.2, { ...N, yaw: -a }); }
  }
  for (const e of [-1, 1]) {
    const c = spine[5], x0 = c[0] + e * (c[3] + 0.2), xw = e * 3.0;
    k.log('bronze', x0, c[1], c[2] + 0.6, xw, Y + 9.3, VZ - 1.6, 0.26, { seg: 8 });
    k.log('bronze', xw, Y + 9.3, VZ - 1.6, xw, Y + 7.9, VZ - 0.55, 0.26, { seg: 8 });
    k.log('bronze', xw, Y + 7.9, VZ - 0.55, xw, Y + 0.6, VZ - 0.55, 0.26, { seg: 8 });
    for (const y of [Y + 6.4, Y + 4.1, Y + 1.8]) k.log('rust', xw, y, VZ - 0.55, xw, y + 0.22, VZ - 0.55, 0.33, { seg: 8 });   // flanges
    k.log('bronze', xw, Y + 0.6, VZ - 0.55, xw, Y + 0.95, VZ - 0.55, 0.4, { seg: 10 });
  }
  // the conduit: from the vault's step to a ring round the middle of the floor, brass rails with the sap between
  const RR = 7.5, zs = VZ + 0.75;
  for (const e of [-1, 1]) k.box('bronze', e * 0.16, Y + 0.02, (zs - RR) / 2, 0.1, 0.06, zs + RR, N);
  k.box('coals', 0, Y + 0.012, (zs - RR) / 2, 0.12, 0.04, zs + RR, N);
  for (let i = 0; i < 40; i++) {
    const a = (i + 0.5) * 0.15708, c = Math.cos(a), sn = Math.sin(a), L = RR * 0.158;
    for (const dr of [-0.16, 0.16]) k.box('bronze', c * (RR + dr), Y + 0.02, sn * (RR + dr), 0.1, 0.06, L, { ...N, yaw: -a });
    k.box('coals', c * RR, Y + 0.012, sn * RR, 0.12, 0.04, L, { ...N, yaw: -a });
  }
  for (let i = 0; i < 6; i++) {                                                    // and on from the ring to each pier's plinth
    const a = (i * Math.PI) / 3, c = Math.cos(a), sn = Math.sin(a), r0 = RR + 0.2, r1 = 14.6, rm = (r0 + r1) / 2;
    k.box('bronze', c * rm, Y + 0.02, sn * rm, 0.34, 0.05, r1 - r0, { ...N, yaw: Math.PI / 2 - a });
    k.box('coals', c * rm, Y + 0.03, sn * rm, 0.1, 0.05, r1 - r0, { ...N, yaw: Math.PI / 2 - a });
  }
  // its light: on the root, down the vault's face, and low along the conduit
  k.lamp(TX, foot + 6, TZ + 5.5, 0xffa040, 60, 34, 0.05, true);
  k.lamp(TX - 5, foot + 2, TZ + 3, 0xff9838, 34, 22, 0.05, true); k.lamp(TX + 5, foot + 2, TZ + 3, 0xff9838, 34, 22, 0.05, true);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * 0.7854; k.lamp(Math.cos(a) * RR, Y + 1.1, Math.sin(a) * RR, 0xff9a3c, 9, 9, 0.05, true); }
  k.lamp(0, Y + 1.0, zs - 3, 0xff9a3c, 8, 8, 0.05, true);
}

const EXTRA: Kit[] = [];
/** Ours: the stair behind Brakkenhold Gate and the shaft under it, dressed like the Deep Well. */
function wayIn(k: Kit): void {
  const pts = ROUTES.find((r) => r.id === 'way in')!.pts, inner: P3[] = [];
  treads(k, pts[2], pts[1], 7.4);
  lightRoad(k, pts.slice(1, 4), 8, 2.6, { i: 14, d: 16, skip: 6 });
  for (let t = SHAFT.turns - 0.1; t >= 0.1; t -= 1 / 18) inner.push(ledge(t, SHAFT.rin + 0.3));
  railing(k, inner);
  for (let t = SHAFT.turns - 0.08; t > 0.06; t -= 50 / 360) {
    const [x, y, z] = ledge(t, 6), dx = (x - SHAFT.x) / 6, dz = (z - SHAFT.z) / 6, w = wallAt(x, y + 2.6, z, dx, dz, 6);
    if (w) sconce(k, w[0], y + 2.6, w[1], -dx, -dz, { i: 14, d: 16 });
  }
  brazier(k, SHAFT.x, Y_GATE, SHAFT.z, 1.3);
  for (const [x, z, nx, nz] of [[112, -131, -1, 0], [113, -131, 0, -1]]) { const w = wallAt(x, Y_GATE + 3, z, nx, nz, 8); if (w) sconce(k, w[0], Y_GATE + 3, w[1], -nx, -nz, { i: 14, d: 16 }); }
}

function rootwayAndNest(k: Kit, G: Glow, W: Webs): void {
  // timber supports and lanterns along the Rootway
  const crawl = ROUTES.find((r) => r.id === 'crawl')!.pts;
  lightRoad(k, crawl.slice(2), 16, 2.3, { i: 12, d: 16 });
  // Mossdeep: glowing fungus, hanging roots
  const green = new THREE.Color(0.4, 1.6, 0.7), teal = new THREE.Color(0.3, 1.2, 1.5), pale = new THREE.Color(1.1, 1.4, 0.9);
  for (let i = 0; i < 46; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 13, x = 6 + Math.cos(a) * r * 1.1, z = -108 + Math.sin(a) * r * 0.95; if (routeDist(x, Y_MOSS, z) < 2.2) continue; const y = floorAt(x, Y_MOSS, z); if (Math.abs(y - Y_MOSS) > 1.5) continue; G.shroom(new THREE.Vector3(x, y, z), 0.2 + R() * 0.7, 0.12 + R() * 0.35, R() < 0.45 ? green : R() < 0.7 ? teal : pale, R); }
  roots(k, 6, Y_MOSS, -108, 13, 16);
  // the Crawl Nest: webs, roots, bones, egg sacks
  const pinkish = new THREE.Color(1.2, 1.4, 0.8);
  for (const [x, z, n] of [[-38, -168, 26], [-62, -157, 14], [-18, -180, 14], [MAW.x, MAW.z - 2, 8]]) {
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3(R() - 0.5, 0.2 + R() * 0.8, R() - 0.5).normalize();
      const p = hitSurface(x, Y_NEST + 2, z, d, 22); if (!p) continue;
      webQuad(W, p.x, p.y, p.z, 2 + R() * 3.5);
    }
    roots(k, x, Y_NEST, z, 10, n);
    for (let i = 0; i < n / 2; i++) { const a = R() * 6.283, r = 3 + R() * 9; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (routeDist(px, Y_NEST, pz) < 2.5) continue; const y = floorAt(px, Y_NEST, pz); if (Math.abs(y - Y_NEST) > 2) continue; if (R() < 0.5) { for (let j = 0; j < 3; j++) G.crystal(new THREE.Vector3(px + (R() - 0.5) * 0.6, y, pz + (R() - 0.5) * 0.6), new THREE.Vector3(R() - 0.5, 1.4, R() - 0.5), 0.5 + R() * 0.3, 0.22, pinkish, R); } else bones(k, px, y, pz); }
  }
  // the Maw: the ragged hole, daylight above, the rope ladder down
  const top = groundHeight(MAW.x, MAW.z) - 2.6;
  // (ours: the shaft is open, so no disc of painted daylight)
  k.lamp(MAW.x, Y_NEST + 10, MAW.z, 0xbfd8ff, 22, 26, 0);
  // the nest's own light: the egg sacks' pale glow, gathered into one wide key (it was black six paces from a lamp)
  k.lamp(-40, Y_NEST + 9, -167, 0xc4dc9c, 130, 60, 0.04, true);
  const lx = -46.6, lz = -177.9;
  for (const e of [-0.32, 0.32]) k.log('dark', lx + e, top, lz, lx + e, Y_NEST, lz, 0.03, { seg: 3 });
  for (let y = Y_NEST + 0.35; y < top; y += 0.42) k.box('planks', lx, y, lz, 0.72, 0.05, 0.09, { solid: false });
  k.box('dark', lx, Y_NEST + 0.15, lz + 0.6, 1.6, 0.3, 0.9, { solid: false });
  postLamp(k, -43.5, Y_NEST, -179.5, 0.6, 2.6, { i: 12, d: 16 });
  for (const [x, z] of [[-30, -160], [-48, -166], [-24, -176], [-56, -154]]) { const y = floorAt(x, Y_NEST, z); if (routeDist(x, y, z) > 2.5) postLamp(k, x, y, z, R() * 6, 2.6, { i: 10, d: 14 }); }
}
function roots(k: Kit, x: number, y: number, z: number, r: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, rr = Math.sqrt(R()) * r, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    let top = ceilAt(px, y + 2, pz, 30); if (top - y < 4) continue;
    let len = 1.5 + R() * Math.min(5, top - y - 3), rad = 0.09 + R() * 0.12, cx = px, cz = pz;
    for (let s = 0; s < 3 && len > 0.3; s++) { const nx = cx + (R() - 0.5) * 0.6, nz = cz + (R() - 0.5) * 0.6, seg = len / (3 - s); k.log('bark', cx, top + 0.3, cz, nx, top - seg, nz, rad, { seg: 4, r2: rad * 0.7 }); cx = nx; cz = nz; top -= seg; len -= seg; rad *= 0.72; }
  }
}
function bones(k: Kit, x: number, y: number, z: number): void {
  for (let i = 0; i < 4; i++) { const a = R() * 3, l = 0.4 + R() * 0.5; k.log('canvas', x + (R() - 0.5), y + 0.05, z + (R() - 0.5), x + (R() - 0.5) + Math.cos(a) * l, y + 0.05, z + (R() - 0.5) + Math.sin(a) * l, 0.035, { seg: 3 }); }
  k.box('canvas', x, y + 0.12, z, 0.22, 0.2, 0.28, { yaw: R() * 3, solid: false });
}

function glimmerdeep(k: Kit, G: Glow): void {
  const cyan = new THREE.Color(0.25, 1.7, 2.4), violet = new THREE.Color(1.5, 0.5, 2.6), ice = new THREE.Color(0.9, 1.8, 2.4);
  const cy = Y_GLIM + 14;
  // big clusters on floor, walls and vault
  for (let i = 0; i < 85; i++) {
    const d = new THREE.Vector3(R() * 2 - 1, R() * 1.6 - 0.75, R() * 2 - 1).normalize();
    const p = hitSurface(GLIM.x + (R() - 0.5) * 20, cy + (R() - 0.5) * 8, GLIM.z + (R() - 0.5) * 20, d, 50);
    if (!p) continue;
    if (routeDist(p.x, p.y, p.z) < 4.5) continue;
    if (cartDist(p.x, p.y, p.z) < 3) continue;
    const n = airNormal(p.x, p.y, p.z);
    const big = R() < 0.25;
    G.cluster(p, n, big ? 7 : 4, big ? 4 + R() * 4 : 1.2 + R() * 1.8, R() < 0.6 ? cyan : violet, R() < 0.5 ? ice : violet, R);
  }
  // floor clusters near the loc
  for (let i = 0; i < 26; i++) { const a = R() * 6.283, r = 6 + R() * 20, x = GLIM.x + Math.cos(a) * r, z = GLIM.z + Math.sin(a) * r; if (routeDist(x, Y_GLIM, z) < 3.2 || cartDist(x, Y_GLIM + 1, z) < 3) continue; const y = floorAt(x, Y_GLIM, z); if (Math.abs(y - Y_GLIM) > 2) continue; G.cluster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 1, 0), 5, 1.4 + R() * 2.4, R() < 0.5 ? cyan : violet, ice, R); }
  for (const [x, z, c] of [[-80, -52, 0x7fe8ff], [-100, -70, 0xc890ff], [-96, -50, 0x7fe8ff], [-74, -74, 0xb080ff]]) k.lamp(x, Y_GLIM + 5, z, c, 30, 30, 0.08, true);
  // the stop at the end of the line: plank platform, buffer, lantern posts
  const end = CART_PATH[CART_PATH.length - 1];
  k.box('planks', end[0] - 1.5, Y_GLIM + 0.3, end[2] + 2.3, 7, 0.12, 2.4, { yaw: Math.PI / 2 - 0.25 });
  for (const dx of [-4, 1]) k.log('dark', end[0] + dx, Y_GLIM - 0.2, end[2] + 2.3, end[0] + dx, Y_GLIM + 0.3, end[2] + 2.3, 0.12, { seg: 6 });
  k.box('dark', end[0] + 1.6, Y_GLIM + 0.6, end[2], 0.5, 0.6, 2.0, { yaw: Math.PI / 2 - 0.2 });
  postLamp(k, end[0] - 4, Y_GLIM, end[2] + 3.6, Math.PI, 3, { i: 14, d: 18 });
  // dwarven survey markers and lanterns along the ledge path
  lightRoad(k, ROUTES.find((r) => r.id === 'glimmer')!.pts.slice(-6), 12, 2.4, { i: 12, d: 15, color: COLD });
}

function roostAndTarn(k: Kit, G: Glow): void {
  // Dripwing Roost: guano mounds, bones, lanterns on the floor, stalactites in the chimney mouth
  const bx = -158, bz = -16, Y = Y_BAT;
  for (let i = 0; i < 18; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 16, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r; if (routeDist(x, Y, z) < 2.5) continue; const y = floorAt(x, Y, z); if (Math.abs(y - Y) > 1.5) continue; if (R() < 0.6) k.box('black', x, y + 0.12, z, 1.2 + R() * 1.6, 0.3 + R() * 0.3, 1 + R() * 1.4, { yaw: R() * 3, solid: false }); else bones(k, x, y, z); }
  for (const [x, z] of [[-150, -8], [-166, -26], [-144, -24], [-140, 2]]) { const y = floorAt(x, Y, z); if (routeDist(x, y, z) > 2.2) postLamp(k, x, y, z, R() * 6, 2.8, { i: 14, d: 20 }); }
  const pale = new THREE.Color(0.9, 1.5, 1.2);
  for (let i = 0; i < 30; i++) { const a = R() * 6.283, r = 9 + R() * 9, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r; const y = floorAt(x, Y, z); if (routeDist(x, y, z) < 2 || Math.abs(y - Y) > 1.5) continue; G.shroom(new THREE.Vector3(x, y, z), 0.15 + R() * 0.4, 0.1 + R() * 0.2, pale, R); }
  // roosting ledge lanterns high in the chimney, so its height reads
  for (const [y, r] of [[-56, 10], [-42, 9], [-29, 7.5]]) for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + y; const w = wallAt(-160, y + 1.5, -18, Math.cos(a), Math.sin(a), 14); if (w) sconce(k, w[0], y + 1.5, w[1], -Math.cos(a), -Math.sin(a), { i: 10, d: 14, color: 0xffc070 }); void r; }
  // The Undertarn: still black water, the island's lantern plinths, causeway lamps
  const tx = TARN.x, tz = TARN.z, T = Y_TARN;
  for (const [ox, oz] of [[8, 0], [0, 8], [-8, 0], [0, -8]]) {
    const x = tx + ox, z = tz + oz;
    k.box('blocks', x, T + 0.45, z, 1.3, 0.9, 1.3); k.box('blocks', x, T + 1.2, z, 0.9, 0.7, 0.9, { solid: false }); k.box('bronze', x, T + 1.58, z, 1.1, 0.08, 1.1, { solid: false });
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) k.log('rust', x + dx, T + 1.6, z + dz, x + dx * 0.6, T + 2.5, z + dz * 0.6, 0.03, { seg: 3 });
    k.box('black', x, T + 2.0, z, 0.36, 0.6, 0.36, { solid: false }); k.box('rust', x, T + 2.55, z, 0.5, 0.06, 0.5, { solid: false });
  }
  k.box('bronze', tx, T + 0.02, tz, 4, 0.04, 0.3, { solid: false }); k.box('bronze', tx, T + 0.02, tz, 0.3, 0.04, 4, { solid: false });
  for (const a of [(-3 * Math.PI) / 4, -Math.PI / 4]) for (const r of [11, 19]) for (const e of [-1, 1]) { const x = tx + Math.cos(a) * r + Math.cos(a + Math.PI / 2) * e * 1.9, z = tz + Math.sin(a) * r + Math.sin(a + Math.PI / 2) * e * 1.9; if (r === 11 && e < 0) postLamp(k, x, T, z, a + Math.PI, 2.6, { i: 14, d: 18 }); else { k.box('blocks', x, T + 0.5, z, 0.5, 1.0, 0.5); } }
  // the tarn's own light: the glow of its fungus and water, one wide cold key over the island
  k.lamp(tx, T + 10, tz, 0x58c4e0, 240, 75, 0.03, true);
  const shore = new THREE.Color(0.35, 1.1, 1.5);
  for (let i = 0; i < 40; i++) { const a = R() * 6.283, r = 20 + R() * 9, x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r * 0.95; const y = floorAt(x, T + 1, z); if (routeDist(x, y, z) < 2.4 || y < T - 1 || y > T + 4) continue; G.shroom(new THREE.Vector3(x, y, z), 0.2 + R() * 0.5, 0.15 + R() * 0.3, shore, R); }
  for (let i = 0; i < 12; i++) { const a = R() * 6.283; const p = hitSurface(tx + Math.cos(a) * 16, T + 4 + R() * 8, tz + Math.sin(a) * 16, new THREE.Vector3(Math.cos(a), 0.2, Math.sin(a)), 30); if (p) G.cluster(p, airNormal(p.x, p.y, p.z), 3, 0.8 + R() * 0.8, shore, new THREE.Color(0.6, 0.9, 1.6), R); }
  for (const [x, z] of [[-150, 90], [-108, 108], [-140, 120], [-112, 74]]) { const y = floorAt(x, T, z); if (routeDist(x, y, z) > 2.2 && Math.abs(y - T) < 1.5) postLamp(k, x, y, z, R() * 6, 2.8, { i: 12, d: 18 }); }
}

function rideProps(k: Kit, G: Glow): void {
  // rails the whole way, banked, at rail-top = cart floor - 0.45
  const rail = CART_PATH.map((p) => [p[0], p[1] - 0.45, p[2]] as P3);
  track(k, rail.filter((_, i) => i % 3 === 0 || i === rail.length - 1), { bank: true });
  // trestles wherever the line runs high over the ground
  let last = -1e9, acc = 0;
  for (let i = 1; i < rail.length; i++) {
    acc += Math.hypot(rail[i][0] - rail[i - 1][0], rail[i][2] - rail[i - 1][2]);
    if (acc - last < 3.6) continue;
    const p = rail[i], q = rail[Math.min(rail.length - 1, i + 1)], o = rail[i - 1];
    const g = heightUnder(F, p[0], p[1] - 0.4, p[2], 90);
    if (g === null || p[1] - g < 1.6) continue;
    last = acc;
    const dx = q[0] - o[0], dz = q[2] - o[2], l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l, yaw = Math.atan2(dx, dz);
    const H = p[1] - 0.3 - g;
    k.beam('old', p[0] - sx * 1.4, p[1] - 0.32, p[2] - sz * 1.4, p[0] + sx * 1.4, p[1] - 0.32, p[2] + sz * 1.4, 0.26, 0.3);
    const spread = 1.3 + H * 0.07;
    for (const e of [-1, 1]) { const gx = p[0] + sx * e * spread, gz = p[2] + sz * e * spread; const gy = heightUnder(F, gx, p[1] - 0.4, gz, 90) ?? g; k.log('old', p[0] + sx * e * 1.2, p[1] - 0.3, p[2] + sz * e * 1.2, gx, gy - 0.3, gz, 0.19, { seg: 7, solid: true }); }
    for (let y = 3.5; y < H - 0.5; y += 6) { const s0 = 1.2 + (spread - 1.2) * (y / H), s1 = 1.2 + (spread - 1.2) * (Math.min(H, y + 6) / H); k.beam('old', p[0] - sx * s0, p[1] - 0.3 - y, p[2] - sz * s0, p[0] + sx * s0, p[1] - 0.3 - y, p[2] + sz * s0, 0.12, 0.16); if (y + 6 < H) k.beam('old', p[0] - sx * s0, p[1] - 0.3 - y, p[2] - sz * s0, p[0] + sx * s1, p[1] - 0.3 - y - 6, p[2] + sz * s1, 0.08, 0.1); }
    void yaw;
    if ((i % 5) === 0 && H > 6) lantern(k, p[0] + sx * 1.5, p[1] - 0.8, p[2] + sz * 1.5, { size: 0.22, intensity: 10, dist: 14 });
  }
  // stringers under the ties on the trestle sections are implied by the cap beams; lanterns in the tunnels
  for (let i = 18; i < CART_PATH.length - 6; i += 14) {
    const p = CART_PATH[i], q = CART_PATH[i + 1];
    const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
    const side = (i / 14) % 2 ? 1 : -1;
    const w = wallAt(p[0], p[1] + 1.2, p[2], (-dz / l) * side, (dx / l) * side, 4);
    if (w) sconce(k, w[0], p[1] + 1.2, w[1], (dz / l) * side, (-dx / l) * side, { i: 12, d: 14 });
  }
  // a few crystals deep in the Long Drop so it has a floor to look down to
  const cyan = new THREE.Color(0.25, 1.6, 2.2), violet = new THREE.Color(1.3, 0.5, 2.4);
  for (let i = 0; i < 14; i++) { const x = -30 + (R() - 0.5) * 22, z = -20 + (R() - 0.5) * 18; const y = heightUnder(F, x, -95, z, 40); if (y === null) continue; G.cluster(new THREE.Vector3(x, y, z), airNormal(x, y + 0.3, z), 4, 1.5 + R() * 2.5, cyan, violet, R); }
  k.lamp(-30, -112, -20, 0x7fd8ff, 40, 40, 0.05);
  // crystal seams down the walls of the Long Drop, so the chasm reads from the trestle
  for (let i = 0; i < 30; i++) { const d = new THREE.Vector3(R() * 2 - 1, (R() - 0.6) * 0.9, R() * 2 - 1).normalize(); const p = hitSurface(-30, -80 - R() * 34, -20, d, 40); if (!p || cartDist(p.x, p.y, p.z) < 4) continue; G.cluster(p, airNormal(p.x, p.y, p.z), 3 + ((R() * 3) | 0), 0.9 + R() * 1.6, R() < 0.6 ? cyan : violet, violet, R); }
}

// ---------------------------------------------------------------------------------------------
// build

function yieldMain(): Promise<void> { return new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = (): void => { ch.port1.close(); res(); }; ch.port2.postMessage(0); }); }

export interface MinesStats { triangles: number; chunks: number; propTriangles: number; materials: number; meshMs: number; bakeMs: number; lights: number; totalMs: number; cartLength: number; liftLength: number }
export let minesStats: MinesStats | null = null;

/** a light that only exists in the baked cave lighting (crystal glow, daylight down the Maw...) */
interface BakeLight { x: number; y: number; z: number; color: number; intensity: number; dist: number }
let BAKE: BakeLight[] = [];
function bakeLight(x: number, y: number, z: number, color: number, intensity: number, dist: number): void { BAKE.push({ x, y, z, color, intensity, dist }); }

/** Lamp light baked into the cave mesh vertices (`aCvLit`), so every lantern lights the rock round it
 *  even though only a handful of point lights are live at once. Lambert with a soft range window and
 *  a three-sample SDF occlusion test along the ray, so light does not pass through rock. */
async function bakeCave(chunks: CaveChunk[], lights: BakeLight[], onProgress?: (f: number) => void): Promise<Float32Array[]> {
  const out = chunks.map((c) => new Float32Array(c.positions.length));
  const col = new THREE.Color();
  let slice = performance.now();
  for (let li = 0; li < lights.length; li++) {
    const L = lights[li], Rr = L.dist * 1.5, R2 = Rr * Rr;
    col.setHex(L.color);
    const cr = col.r * L.intensity, cg = col.g * L.intensity, cb = col.b * L.intensity;
    for (let ci = 0; ci < chunks.length; ci++) {
      const c = chunks[ci], b = c.bounds;
      const dx0 = Math.max(b.min[0] - L.x, 0, L.x - b.max[0]), dy0 = Math.max(b.min[1] - L.y, 0, L.y - b.max[1]), dz0 = Math.max(b.min[2] - L.z, 0, L.z - b.max[2]);
      if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > R2) continue;
      const p = c.positions, n = c.normals, o = out[ci];
      for (let v = 0; v < p.length; v += 3) {
        const lx = L.x - p[v], ly = L.y - p[v + 1], lz = L.z - p[v + 2];
        const d2 = lx * lx + ly * ly + lz * lz;
        if (d2 > R2) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const ndl = (n[v] * lx + n[v + 1] * ly + n[v + 2] * lz) / d;
        if (ndl <= 0.02) continue;
        let vis = 1;
        if (d > 2.5) {
          // rock between the lamp and the surface? (skip the last metre so the surface itself does not count)
          for (const t of [0.3, 0.55, 0.8]) {
            const s = t * (d - 1.0) / d;
            if (F.eval(p[v] + lx * s + n[v] * 0.6, p[v + 1] + ly * s + n[v + 1] * 0.6, p[v + 2] + lz * s + n[v + 2] * 0.6) > 0.25) vis -= 0.4;
          }
          if (vis <= 0) continue;
        }
        const w = 1 - d2 / R2, win = w * w;
        const k = (ndl * 0.8 + 0.2) * vis * win / (1 + d2 * 0.35);
        o[v] += cr * k; o[v + 1] += cg * k; o[v + 2] += cb * k;
      }
    }
    if (performance.now() - slice > 10) { onProgress?.(li / lights.length); await yieldMain(); slice = performance.now(); }
  }
  return out;
}

/** Build Brakkenhold: cave meshes + colliders, props, lamps. Meshing runs on the worker pool. */
export async function buildMines(physics: Physics, lamps: Lamps, onProgress?: (f: number) => void): Promise<THREE.Group> {
  const t0 = performance.now();
  placeMineLocs();
  const P = plan();
  ROUTES = P.routes;
  F = P.s.build();
  R = rng(1234);
  BAKE = [];
  onProgress?.(0.02);
  const lighting=caveLight('minesLight');
  const meshInput=meshSignature(F,CELL);
  const chunks = await packedCave('mines',meshInput) ?? await meshField(F, { cell: CELL, chunk: 24, ao: true, onProgress: (d, t) => onProgress?.(0.02 + (0.6 * d) / Math.max(1, t)) });
  const meshMs = performance.now() - t0;
  const group = new THREE.Group(); group.name = 'mines';
  // props, one Kit per area so each area culls on its own
  const areas: [string, (k: Kit, g: Glow, w: Webs) => void][] = [
    ['gatehall', (k) => gatehall(k)], ['stair', (k) => stairAndCourt(k)], ['market', (k, g) => market(k, g)], ['station', (k) => station(k)],
    ['switchback', (k) => switchback(k)], ['lifthead', (k, g) => liftHead(k, g)], ['foundry', (k) => foundry(k)],
    ['deep1', (k) => deepGallery(k)], ['deep2', (k, g) => pumpHalls(k, g)], ['arena', (k) => engineHall(k)],
    ['nest', (k, g, w) => rootwayAndNest(k, g, w)], ['glimmer', (k, g) => glimmerdeep(k, g)], ['roost', (k, g) => roostAndTarn(k, g)], ['ride', (k, g) => rideProps(k, g)],
  ];
  const kits: Kit[] = [];
  const webs = new Webs();
  EXTRA.length = 0;
  areas.push(['way in', (k) => wayIn(k)]);
  for (const [name, fn] of areas) {
    const k = new Kit(0, 0, 0); const g = new Glow();
    fn(k, g, webs);
    kits.push(k);
    group.add(k.finish(physics, 'mines:' + name));
    const gm = g.mesh('mines:' + name + ':glow'); if (gm) group.add(gm);
    await yieldMain();
  }
  for (const [i, L] of EXTRA.entries()) group.add(L.finish(physics, 'mines:leaf' + i));
  // the forge (with its relightable glow as a separate child)
  {
    const k = new Kit(0, 0, 0), glow = new Kit(0, 0, 0);
    corridorAndForge(k, glow);
    kits.push(k, glow);
    group.add(k.finish(physics, 'mines:forge'));
    const fg = glow.finish(null, 'forgeGlow'); fg.name = 'forgeGlow';
    // Keep cold amber in the masonry bake. Only the live light, fire and
    // running metal change when Dorrik pulls the bellows.
    const front = { value: -6 };
    (fg.getObjectByName('forgeGlow:molten') as THREE.Mesh).material = molten(front);
    const coals = fg.getObjectByName('forgeGlow:coals') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
    coals.material = coals.material.clone();
    const bright = coals.material.color.clone(), dark = new THREE.Color(.03,.013,.008);
    for (const lamp of glow.lamps) lamp.bare = true;
    const fires = [...glow.fires, ...glow.smokes], initial = fires.map(f => f.size);
    const intensities = glow.lamps.map(l => l.intensity);
    fg.userData.heat = (t: number) => {
      front.value = -6 + 39 * t;
      const glowUp = Math.min(1, t * 4);
      coals.material.color.lerpColors(dark, bright, glowUp);
      fires.forEach((f, i) => { f.size = initial[i] * glowUp; });
      glow.lamps.forEach((l, i) => { l.intensity = intensities[i] * (.16 + .84 * glowUp); });
    };
    group.add(fg);
  }
  const wm = webs.mesh('mines:webs'); if (wm) group.add(wm);
  group.add(waterDisc(TARN.x, TARN.water, TARN.z, TARN.lake + 2.5));
  for (const k of kits) lamps.add(k.lamps, k.fires, k.smokes);
  onProgress?.(0.7);
  // bake every lamp (and the bake-only glows) into the rock, then build the chunk meshes
  const tb = performance.now();
  const lights=[...kits.flatMap(k=>k.lamps),...BAKE];
  const input=lightSignature(meshInput,lights,0.3);
  group.userData.meshInput=meshInput;
  group.userData.lightInput=input;
  const cache=checkedLight(await lighting,input);
  const saved=chunks.map(c=>cache?.get('chunk:'+c.key));
  const lit = saved.every(a=>a!==undefined) ? saved : await bakeCave(chunks, lights, (f) => onProgress?.(0.7 + 0.2 * f));
  const bakeMisses: {name:string;ms:number}[] = [];
  const maxPropSlice = await bakeLampLightSliced(group, lights, { miss:cache ? (name,ms)=>bakeMisses.push({name,ms}) : undefined, restored:restoreLamp(cache), wrap: 0.3, solid: (x, y, z) => F.eval(x, y, z) > 0.25 }, yieldMain);
  const bakeMs = performance.now() - tb;
  for (const c of chunks) openRock(c);
  const cave = new THREE.Group(); cave.name = 'mines:cave';
  const mat = caveMaterial(group.getObjectByName('mines:market')!);
  let slice = performance.now(), tris = 0;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const g = chunkGeometry(c);
    g.setAttribute('aCvLit', new THREE.BufferAttribute(lit[i], 3));
    const m = new THREE.Mesh(g, mat);
    m.name = 'mines:chunk:' + c.key; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false;
    cave.add(m);
    physics.addTrimesh(c.positions, c.indices, 'stone');
    tris += c.indices.length / 3;
    if (performance.now() - slice > 8) { onProgress?.(0.9 + (0.1 * i) / chunks.length); await yieldMain(); slice = performance.now(); }
  }
  group.add(cave);
  onProgress?.(1);
  // stats
  let propTris = 0; const mats = new Set<THREE.Material>();
  group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; mats.add(m.material as THREE.Material); if (o.parent !== cave) { const g = m.geometry; propTris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; } });
  minesStats = { triangles: tris, chunks: chunks.length, propTriangles: propTris, materials: mats.size, meshMs, bakeMs, lights: kits.reduce((a, k) => a + k.lamps.length, 0) + BAKE.length, totalMs: performance.now() - t0, cartLength: polyLen(CART_PATH), liftLength: polyLen(DEEP_LIFT_PATH) };
  (window as unknown as Record<string, unknown>).__mines = {
    stats: minesStats, bakeMisses, maxPropSlice, mesh: lastMeshStats, routes: mineRoutes(), locs: LOC_POS, doors: MINE_DOORS, cart: CART_PATH, lift: DEEP_LIFT_PATH, map: minesMap, field: F,
  };
  return group;
}
