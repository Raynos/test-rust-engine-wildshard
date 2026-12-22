/**
 * World materials. Everything solid in the zone is drawn by one of these so
 * the whole frame shares one light, one fog and one hand.
 */
import { Color, DoubleSide, FrontSide, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { Side } from 'three';
import { GLSL_COMMON, GLSL_VCOMMON, withShared } from './shared.ts';
import { CARP_SKIN } from './carpSkin.ts';
import { RAY_SKIN } from './raySkin.ts';
import { NEEDLEWORK } from './needlework.ts';
import { SAIL_PRINT } from './woven.ts';
import { KEEL_SHADOW, CLOTH_LIGHT } from './kitewickLight.ts';
import { detailPlate, SURFACE } from './detail.ts';
import type { Tread } from '../world/trails/ruts.ts';
import type { BiomePalette } from '../world/island.ts';
import { BED_GLSL } from '../world/geology.ts';

const lin = (hex: number) => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};

const TERRAIN_VERT = /* glsl */ `
attribute vec4 aMat;
varying vec3 vWpos;
varying vec3 vNormal;
varying vec4 vTint;
varying vec4 vMat;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWpos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal.xyz);
  vTint = color;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TERRAIN_FRAG = /* glsl */ `
${GLSL_COMMON}
${KEEL_SHADOW}
${SURFACE}
${BED_GLSL}
uniform vec3 uGrass;
uniform vec3 uGrass2;
uniform vec3 uRock;
uniform vec3 uRock2;
uniform vec3 uDirt;
uniform sampler2D uWheelMarks;
uniform vec4 uWheelUV;
uniform vec3 uUnder;
varying vec3 vWpos;
varying vec3 vNormal;
varying vec4 vTint;
varying vec4 vMat;
void main(){
  vec3 N = normalize(vNormal);
  vec3 fN = normalize(cross(dFdx(vWpos), dFdy(vWpos)));
  float n1 = vnoise(vWpos.xz * 0.23);
  float n2 = vnoise(vWpos.xz * 1.35 + 20.0);
  float n3 = vnoise3(vWpos * vec3(0.5, 1.4, 0.5));
  float tint = vTint.r;

  // irregular, painterly boundary between turf and stone
  float rockM = smoothstep(0.38, 0.62, vMat.x + (n2 - 0.5) * 0.55 * (1.0 - step(0.999, vMat.x)));
  float pathM = smoothstep(0.35, 0.6, vMat.y + (n2 - 0.5) * 0.35);
  float under = vMat.z;
  float fringe = vMat.w;

  // grass: broad sunlit/gold patches over the base green, small mottling on top
  vec3 g = mix(uGrass, uGrass2, smoothstep(0.38, 0.78, tint + (n1 - 0.5) * 0.35));
  // golden hour: turf leans olive-gold, never lime
  g = mix(g, dot(g, vec3(0.3, 0.6, 0.1)) * vec3(1.38, 1.06, 0.62), 0.34);
  g *= 0.9 + 0.2 * n2;
  g = mix(g, g * vec3(0.82, 0.9, 0.78), fringe * 0.55);

  // rock: stacked sediment beds of uneven thickness, each its own tone, with a thin dark seam
  float warp = vnoise(vWpos.xz * 0.045) * 2.6 + n1 * 0.7 + vnoise3(vWpos * 0.21) * 0.8;
  float strata = rockBed(vWpos) + (warp - 2.1)*.083 + (n3-.5)*.048;
  float bed = floor(strata);
  float bf = fract(strata);
  float tone = .35+.34*hash11(bed * 1.731 + 3.1)+.32*(n1-.5);
  vec3 r = mix(uRock2, uRock, 0.25 + 0.75 * tone);
  r *= 1.0 - 0.105 * (1.0 - smoothstep(0.0, 0.07, bf)) ;
  r *= 0.9 + 0.2 * n3;
  r *= 0.62 + tint * 0.76;
  // within arm's reach a cliff is not one flat tone: thin laminae inside each bed, and grain
  float nearK = 1.0 - smoothstep(3.0, 16.0, distance(vWpos, cameraPosition));
  float nearMul = 1.0;
  if (nearK > 0.0) {
    float fs = vWpos.y * 2.3 + vnoise(vWpos.xz * 0.9) * 0.9 + warp * 3.0;
    nearMul = 1.0 - nearK * (0.24 * (1.0 - smoothstep(0.0, 0.14, fract(fs))) + 0.2 * (hash11(floor(fs) * 3.7 + 1.3) - 0.5));
    nearMul *= 1.0 + nearK * 0.3 * (vnoise3(vWpos * 3.3) - 0.5);
    r *= nearMul;
  }
  // the keel cools and deepens toward its tips, and keeps its beds, seams and grain (flown past at a
  // board's length it was one flat wall of colour)
  float relief = (0.74 + 0.52 * tone) * (1.0 - 0.17 * (1.0 - smoothstep(0.0, 0.07, bf))) * nearMul;
  r = mix(r, uUnder * (0.8 + 0.4 * n3) * relief, under * 0.9);
  // Step-outs are carved into the solid wall at each strong upper lip.
  // Rust stains the pale limestone. Deep recesses keep a blue-green patina.
  float lip=smoothstep(.714,.92,bf)*(1.-smoothstep(.96,1.,bf));
  float mineral=smoothstep(.22,.78,tone*.71+.38*n1);
  float fold=smoothstep(.02,.21,bf)*(1.-smoothstep(.18,.68,bf));
  r*=mix(vec3(.72,.79,.88),vec3(1.04,.95,.83),mineral);
  float damp=texture2D(uDetailPlate,vWpos.xz*.053+vWpos.y*.013).r;
  float deposit=smoothstep(.24,.78,damp+n1*.28);
  r*=.81+.12*smoothstep(.14,.84,bf)+deposit*(lip*.22-.18*fold)+.19*(damp-.52);
  r=mix(r,r*vec3(.54,.75,.81),smoothstep(.24,.82,under)*(.49+.51*(1.-tint)));
  // A rain-scoured vein divides each dipped bed. Work across the
  // stone, so the same colours travel around a joint on every face.
  vec2 bedUV=vec2(dot(vWpos.xz,vec2(.058,-.039)),strata*.231);
  vec4 shale=texture2D(uDetailPlate,bedUV);
  float contact=fract(strata+.054*(shale.g-.5)+.087*(shale.r-.5));
  float bank=hash11(bed+28.911);
  float oxide=smoothstep(.21,.75,shale.r+.58*bank-.247);
  float stain=smoothstep(.33,.67,damp*.57+shale.a*.35+tone*.22);
  vec3 grade=mix(vec3(.291,.362,.484),vec3(.82,.481,.371),oxide);
  grade=mix(grade,vec3(1.041,.94,.83),stain*.615);
  float edge=smoothstep(.67,.86,contact)*(1.-smoothstep(.881,.97,contact));
  float seam=1.-smoothstep(.016,.067,abs(contact-.621));
  float lamina=abs(fract(contact*4.67+.36*shale.g+.137*n3)-.5);
  float lace=1.-smoothstep(.016,.151,lamina);
  float pixels=max(abs(dFdx(strata)),abs(dFdy(strata)));
  float groove=(.176+.299*shale.r)*seam*(1.-smoothstep(.041,.156,pixels))
    +lace*(.042+.151*shale.a)*(1.-smoothstep(.018,.072,pixels));
  r*=grade*(.924+.26*(shale.g-.5)+edge*.221-groove);
  // Small landing stones split along a run of iron-rich beds. The
  // deposit follows the broken lip, including the sheltered underside.
  if (vTint.g > .5) {
    float run = under + .053 * (n3 - .5) + .031 * (shale.r - .5);
    float wash = smoothstep(.17, .42, run);
    float seam = 1. - smoothstep(.006, .061, abs(run - .285));
    float overhang = smoothstep(.29, .333, run) * (1. - smoothstep(.34,.495, run));
    float dry = clamp(.36*deposit + .32*mineral + .44*shale.g,0.,1.);
    r *= mix(vec3(.87,.66,.59),vec3(1.13,1.04,.89),dry);
    r *= 1. - overhang * (.69 - .38 * n2) + seam * (.14 + .63 * dry);
    r *= mix(vec3(1.), vec3(.52,.81,.87), wash * smoothstep(.11,.87, shale.r));
  }
  // moss and sun-bleach catching the up-facing chips
  r = mix(r, mix(r, uGrass * 0.9, 0.55), smoothstep(0.55, 0.9, fN.y) * (1.0 - under) * 0.6 * step(0.5, n2 + 0.2));
  // the shaft of a ring island (flagged by fringe on bare rock): tight beds, water-worn flutes,
  // warm light falling from the lip, and seams where the bound wind glows through
  float shaftM = step(0.999, vMat.x) * smoothstep(0.0, 0.25, fringe);
  float vein = 0.0;
  if (shaftM > 0.0) {
    float st = clamp((fringe - 0.25) / 0.75, 0.0, 1.0);
    float s2 = vWpos.y * 0.42 + warp * 0.55;
    float b2 = floor(s2);
    float f2 = fract(s2);
    vec3 wr = mix(uRock2 * 0.78, uRock * 1.12, hash11(b2 * 2.31 + 9.7));
    wr *= 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.1, f2));
    wr *= 0.8 + 0.34 * smoothstep(0.3, 0.7, vnoise(vWpos.xz * 0.55 + 3.0));
    wr *= 0.9 + 0.2 * n3;
    wr *= mix(vec3(0.6, 0.66, 0.92), vec3(1.3, 1.1, 0.84), smoothstep(0.05, 1.0, st));
    r = mix(r, wr, shaftM);
    vein = step(0.7, hash11(b2 * 5.13 + 1.7)) * (1.0 - smoothstep(0.0, 0.07, f2));
    vein *= smoothstep(0.35, 0.6, vnoise(vWpos.xz * 0.16 + b2 * 3.7));
    vein *= (0.6 + 0.4 * sin(uTime * 1.2 + b2 * 2.1 + vWpos.x * 0.25)) * shaftM;
  }

  vec3 dirt = uDirt * (0.92 + 0.12 * n2);
  dirt = mix(dirt, dirt * 0.88, smoothstep(0.55, 0.8, vnoise(vWpos.xz * 2.2)) * 0.5);
  dirt = mix(dirt, dirt * 1.08, smoothstep(0.6, 0.9, vnoise(vWpos.xz * 9.0)) * 0.4);

  vec3 albedo = mix(g, dirt, pathM * (1.0 - rockM));
  albedo = mix(albedo, r, rockM);
  N = normalize(mix(N, fN, rockM * 0.9));
  if(fringe>.0 && vMat.x<.999){
    // Torn earth on the hanging face of the sod, beneath the green shoots.
    float tuft=texture2D(uDetailPlate,vec2(vWpos.x*.76+vWpos.z*.61,vWpos.y*.36)).g;
    float soil=smoothstep(.078,.521,fringe+.641*(tuft-.5)+.35*(n3-.5));
    albedo=mix(albedo,uDirt*vec3(.413,.321,.231)*(.42+.95*tuft),soil*(1.-smoothstep(.77,1.,fringe)));
  }

  float ao = vTint.a;
  float dst=distance(vWpos,cameraPosition);
  float ground=(1.-smoothstep(22.,65.,dst))*smoothstep(.63,.89,N.y)*smoothstep(.52,.80,fN.y);
  // Unmown grass is olive at the tips, cool bottle green between the stems.
  vec4 wash=texture2D(uDetailPlate,vWpos.xz*.022);
  float till=smoothstep(.31,.72,wash.r+.24*n2-.11);
  vec3 meadow=mix(vec3(.40,.71,.57),vec3(1.02,.83,.46),till);
  albedo*=mix(meadow,vec3(1.),max(rockM,pathM));
  if(ground>0.) {
    vec2 uv=vWpos.xz/8.;
    vec4 grain=texture2D(uDetailPlate,uv);
    vec4 grit=texture2D(uDetailPlate,uv*2.96+vec2(.14,.32));
    float chip=grain.b-.5, loose=grit.b-.5;
    float body=abs(chip)+abs(loose)*.6;
    float lit=abs(texture2D(uDetailPlate,uv+uSunDir.xz*.0048).b-.5);
    float pebble=1.+chip*.93+loose*.55+.84*(abs(chip)-lit);
    float mud=smoothstep(.29,.71,grain.r*.8+wash.r*.28);
    float height=body*.74+.2*grain.g+.11*grit.g;
    float stones=mix(0.6,1.,pathM)*ground;
    vec3 earth=mix(vec3(.56,.45,.41),vec3(1.15,1.09,.98),mud);
    albedo*=mix(vec3(1.),earth,pathM*ground*.67);
    albedo*=mix(1.,pebble+.26*(grain.g-.5)+.19*(grit.g-.5),stones);
    if(uWheelUV.z>0.) {
      // Silt gathers where the wheels have pressed out the loose gravel.
      vec2 coords=(vWpos.xz-uWheelUV.xy+(grit.rg-.5)*.067)*uWheelUV.zw;
      float rut=texture2D(uWheelMarks,coords).r*pathM*ground;
      rut*=smoothstep(.12,.67,1.-body)*(.846+.33*grain.g);
      albedo*=1.-rut*vec3(.42,.52,.55);
      height-=1.96*rut;
    }
    N=bumped(N,vWpos,height,.009*stones);
  }
  if(rockM>.05){
    float wall=stoneField(vWpos*.075,normalize(vNormal));
    float shards=stoneField(vWpos*.29,normalize(vNormal));
    float fade=1.-smoothstep(8.,72.,dst);
    float notch=pow(max(0.,.5-wall)*2.,2.);
    float bedrock=wall*.64+shards*.36;
    albedo*=mix(vec3(1.),mix(vec3(.56,.52,.51),vec3(1.15,1.09,1.05),smoothstep(.26,.77,bedrock)),rockM);
    ao*=1.-.26*notch*rockM;
    vec3 smoothed=normalize(mix(fN,vNormal,.62+.24*smoothstep(.28,.95,N.y)));
    // Differentiate across the actual facet before carrying that
    // relief onto the averaged rock. On a chipped edge the averaged
    // normal can be almost tangent to its own triangle.
    vec3 reliefN=bumped(fN,vWpos,bedrock-.77*groove,.008*fade);
    N=normalize(mix(N,smoothed+reliefN-fN,rockM));
  }
  // Use the actual stone face for shadow bias. A smoothed or
  // bump-mapped normal can offset a sample inside a folded ledge.
  float cliff = rockM * smoothstep(.018,.136,under);
  vec3 towards = normalize(mix(N,fN,.91*cliff));
  float shadow = getShadow(vWpos, towards);
  if (uTownSun.w > 0.) ao *= keelShade((uTownLocal * vec4(vWpos, 1.)).xyz, shadow);
  shadow *= 1.-cliff*(1.-smoothstep(-.089,.127,dot(fN,uSunDir)));
  float sss = (1.0 - rockM) * (1.0 - pathM) * 0.22;
  vec3 col = shadeToon(albedo, N, vWpos, ao, sss, 0.0, shadow);
  // a road in shade keeps the day's warmth (bounce off the lit grass and stone), never a cold mauve
  col *= mix(vec3(1.0), vec3(1.36, 1.08, 0.76), pathM * (1.0 - rockM) * (1.0 - shadow));
  // a cliff turned from the sun is still modelled: a rose fill from the opposite sky picks out its facets and beds,
  // and its seams sink, so shade never reads as one flat wall
  float unlit = rockM * (1.0 - smoothstep(-0.22, 0.6, dot(N, uSunDir)) * shadow) * (1.0 - shaftM);
  float fill = max(dot(fN, normalize(vec3(-uSunDir.x, 0.55, -uSunDir.z + 0.35))), 0.0);
  col += albedo * vec3(0.74, 0.5, 0.56) * fill * fill * 0.6 * unlit * ao;
  col *= 1.0 - unlit * 0.15 * (1.0 - smoothstep(0.0, 0.16, bf));
  col += vec3(0.22, 0.95, 1.1) * vein * 1.5;
  col = applyFog(col, vWpos);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function makeTerrainMaterial(pal: BiomePalette, tread?: Tread): ShaderMaterial {
  const m = new ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    uniforms: withShared({
      uDetailPlate: { value: detailPlate() },
      uGrass: { value: lin(pal.grass) },
      uGrass2: { value: lin(pal.grass2) },
      uRock: { value: lin(pal.rock) },
      uRock2: { value: lin(pal.rock2) },
      uDirt: { value: lin(pal.dirt) },
      uWheelMarks: { value: tread?.plate ?? null },
      uWheelUV: { value: tread?.uv ?? new Vector4(0, 0, 0, 0) },
      uUnder: { value: lin(pal.under) },
    }),
    vertexColors: true,
  });
  return m;
}

const PROP_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
${RAY_SKIN}
${GLSL_VCOMMON}
${CARP_SKIN}
attribute vec4 aMat;
varying vec3 vWpos;
varying vec3 vNormal;
varying vec4 vColor;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec4 vMat;
uniform float uSwayScale;
#ifdef KITEWICK_SAIL
attribute vec3 aBolt;
centroid varying vec3 vBolt;
#endif
void main(){
  #ifdef KITEWICK_SAIL
    vBolt=aBolt;
  #endif
  vRest = position;
  vRestNormal = normal.xyz;
  vec3 transformed = position;
  vec3 objectNormal = normal.xyz;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  #ifdef BELLWING
    swim(transformed,objectNormal);
  #endif
  #ifdef CARP
    paperSwim(transformed,objectNormal);
  #endif
  vec4 lp = vec4(transformed, 1.0);
  vec3 n = objectNormal;
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 wp = modelMatrix * lp;
  float mode=floor(aMat.x*255.+.5);
  bool fire=mode==149.;
  float sway = mode>=29. && mode<=31. ? 0. : aMat.y * uSwayScale;
  if(fire){
    float tick=wp.x*1.77+wp.z*2.6+uTime*9.1;
    float curl=wp.y*5.6;
    wp.xz+=sway*vec2(sin(tick+curl),sin(1.51*tick-curl))*.21;
    wp.y+=sway*(sin(tick)*.20+cos(tick*2.13)*.18);
  }
  if (sway > 0.0) {
    float t = uTime * uWind.w;
    vec2 wd = uWind.xy;
    float ph = dot(wp.xz, wd) * 0.16;
    float gust = vnoise(wp.xz * 0.035 - wd * t * 0.5);
    float a = sin(t * 1.7 - ph) * 0.5 + sin(t * 3.9 - ph * 2.3 + wp.y) * 0.18;
    float amt = (0.25 + gust * 1.25) * uWind.z * sway;
    wp.xz += wd * (a * 0.5 + 0.55) * amt;
    wp.y += sin(t * 2.6 - ph * 1.6 + wp.x) * 0.12 * amt;
  }
  vWpos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  vColor = color;
  vMat = aMat;
  #if defined(CARP) && defined(USE_INSTANCING)
    float size=length(instanceMatrix[0].xyz);
    vec3 dye=vColor.rgb;
    float ruby=smoothstep(.04,.36,dye.r-dye.b)*(1.-smoothstep(.32,.57,dye.g));
    if(size<.79){
      vec3 alt=size>.614 ? vec3(.024,.39,.58) : size>.532 ? vec3(1.21,.64,.195) : vec3(.114,.045,.183);
      vColor.rgb=mix(dye,alt*(.4+.69*dye.r),ruby);
    }
  #endif
  #ifdef BELLWING
    vMat.z*=.77+.42*sin(2.02*uFinBeat+position.z*1.97-abs(position.x)*1.11);
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
  #ifdef HELD_TOOL
    // A real depth test within the assembly, including the sleeve on
    // the near side of the 25 cm world clip. The projectile and its
    // contacts with cover remain in the ordinary scene.
    gl_Position.z=gl_Position.w*(-.991+.192*gl_Position.w);
  #endif
}
`;

const PROP_FRAG = /* glsl */ `
${GLSL_COMMON}
${KEEL_SHADOW}
${CLOTH_LIGHT}
${SURFACE}
${SAIL_PRINT}
${NEEDLEWORK}
varying vec3 vWpos;
varying vec3 vNormal;
varying vec4 vColor;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec4 vMat;
uniform vec3 uTintMul;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uDissolve;
uniform float uActorHeight;
uniform float uGhost;
uniform float uNearFade;
uniform float uNearDist;
uniform vec3 uHero;
void main(){
  // set dressing right up against the lens (a banner, a signboard, a roof edge) thins away instead of filling the screen;
  // never anything as far as the hero: the wall she is backed against stays solid
  if (uNearFade > 0.0 && uNearDist > 0.05) {
    float nd = distance(vWpos, cameraPosition);
    if (nd < uNearDist && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(uNearDist * 0.25, uNearDist, nd)) discard;
  }
  // Do not lose the ground or the next threat inside a passing wing.
  // The far wing stays solid. At bow range keep all but the closest fold.
  if(uActorHeight>0.0){
    float reach=mix(.52,1.33,smoothstep(1.02,2.25,distance(cameraPosition,uHero)));
    float eye=distance(vWpos,cameraPosition);
    if(eye<reach){
      float grid=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(grid>smoothstep(.114,reach,eye))discard;
    }
  }
  // a body the camera is squeezed against thins to a fine dither instead of filling the screen
  if (uGhost > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uGhost) discard;
  // MSAA may shade a covered sample whose pixel centre lies outside
  // a fine bevel. Extrapolation can send a byte field below zero.
  vec4 material = clamp(vMat,0.,1.);
  float kind = floor((material.x * 255. + .5) / 32.);
  float finish = floor(material.x*255. + .5) - 32.*kind;
  // The boom already respects solid walls. Relief, crane arms, rigging
  // and shrine glass extend past those hulls. Part only the scenery
  // between the rider and lens. Keep the floor and the far wall intact.
  if (uNearFade > 0.0) {
    vec3 ch = uHero - cameraPosition;
    vec3 cw = vWpos - cameraPosition;
    float len2 = dot(ch,ch);
    float proj = dot(cw,ch);
    if (proj > 0. && proj < len2 && len2 > .75 &&
        (vWpos.y > uHero.y - 1.18 || cameraPosition.y < uHero.y - 1.18)) {
      float cl = sqrt(len2);
      float t = proj / len2;
      float front = (1.-t)*cl;
      bool post = finish < 16. && mod(finish,4.)==1.;
      bool leaf = kind == 3.;
      if (front > .2 && (leaf || post || cl < 12.)) {
        float perp = length(cw - ch * t);
        float rr = leaf ? mix(.7,1.7,t) : mix(1.04,1.39,t);
        float edge = smoothstep(.2, .54, front);
        float open = (1.0 - smoothstep(rr * (leaf ? .55 : .7), rr, perp)) * edge * (leaf ? .86 : 1.);
        if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < open) discard;
      }
    }
  }
  vec3 albedo = pow(clamp(vColor.rgb, 0., 1.), vec3(2.2)) * uTintMul;
  vec3 N = normalize(vNormal);
  #ifdef DOUBLE_SIDED_N
    if (!gl_FrontFacing) N = -N;
  #endif
  float ao = clamp(vColor.a, 0., 1.);
  float emissive = material.z * 8.0;
  if(kind==4. && finish==21.){
    float phase=dot(vRest,vec3(2.14,4.65,-1.42));
    emissive*=.98+.18*sin(phase+uTime*12.7)+.24*sin(phase*2.11-uTime*17.35);
  }
  bool stitched=kind==0. && finish>=29.;
  float sss = stitched ? .32 : material.w;
  float metal = kind == 7.0 ? 1.0 : 0.0;
  float grain = floor((material.x * 255. - kind * 32. + .5) * .25);
  float rough=.79, gloss=.17;
  bool timber = kind==0. && grain>0.5 && grain<3.5;
  float nearFade = 1. - smoothstep(16.,54.,distance(cameraPosition,vWpos));
  bool detailed=nearFade>0.;
  #ifdef KITEWICK_SAIL
    detailed=detailed || vBolt.z>.5;
  #endif
  if (detailed) {
    vec3 ln = abs(normalize(vRestNormal));
    vec3 p = vRest;
    #ifdef HELD_TOOL
      // The plate is normally cut for floorboards and coat panels.
      // Use a finer grain for inlay, stitching and the burnished grip.
      p*=5.6;
    #endif
    vec2 face=ln.y>max(ln.x,ln.z)?p.xz:(ln.x>ln.z?p.zy:p.xy);
    #ifdef KITEWICK_SAIL
      if(vBolt.z>.5) face=vBolt.xy*vec2(6.65,4.45);
    #endif
    if(stitched)face=material.yw*(finish==29.?vec2(.13,.86):vec2(.69,.81));
    vec4 detail=texture2D(uDetailPlate,face*.37);
    if(timber) {
      vec2 uv=grain<1.5?vec2(p.x,ln.z>ln.y?p.y:p.z):
              grain<2.5?vec2(p.y,ln.z>ln.x?p.x:p.z):vec2(p.z,ln.x>ln.y?p.y:p.x);
      float cap=grain<1.5?ln.x:(grain<2.5?ln.y:ln.z);
      vec2 cut=uv*vec2(.30,.68)+.52*dot(vColor.rgb,vec3(.18,.35,.52));
      vec4 wood=texture2D(uDetailPlate,cut);
      vec4 split=texture2D(uDetailPlate,cut*vec2(.71,2.38)+.19);
      float streak=(wood.a-.53)*.85+(split.a-.53)*.51+.22*(wood.r-.50);
      streak=mix(streak,(detail.g-.5)*.68,smoothstep(.82,.97,cap));
      float polish=smoothstep(.61,.82,wood.r+.2*wood.g);
      albedo*=1.+streak*nearFade;
      albedo=mix(albedo,albedo*vec3(1.09,1.04,.91)+vec3(.021,.014,.005),polish*nearFade);
      rough=mix(.68,.40,polish);
      gloss=.57;
      N=bumped(N,vWpos,streak,.0026*nearFade);
    } else if((kind==0. && finish==16.) || stitched){
      float thread=stitched?needlework(albedo,finish,material.yw,detail):0.;
      #ifdef KITEWICK_SAIL
        if(vBolt.z>.5) sailPrint(albedo,sss,ao,vBolt.xy,detail);
      #endif
      // Hand-woven linen. Stop the crossing threads as soon as the
      // footprint would let them shimmer. The large slubs remain.
      vec2 grid=face*246.;
      vec2 m=1.-smoothstep(vec2(.20),vec2(.49),fwidth(grid));
      vec2 weave=sin(6.283185*(grid+detail.r*.24))*m;
      float slub=detail.g*.48+detail.a*.52-.5;
      float flax=slub*.36+.055*weave.x+.045*weave.y;
      albedo*=1.+flax*nearFade;
      N=bumped(N,vWpos,flax,.00062*nearFade);
      rough=.81-thread*.32;gloss=.26+thread*.31;
    } else if(kind==0. && finish==28.) {
      // Storm dragon nacre. The thin growth ridges travel with the scales,
      // including when a wing or the lower jaw rolls away from the light.
      vec2 q=vec2(p.z,ln.x>ln.y?p.y:p.x);
      vec4 shell=texture2D(uDetailPlate,q*.71);
      float vein=21.6*q.x+9.4*q.y+5.4*shell.g+2.7*detail.a;
      float lines=sin(vein)*(1.-smoothstep(.42,2.,fwidth(vein)));
      float height=(shell.a-.5)*.32+.19*lines;
      N=bumped(N,vWpos,height,.0092*nearFade);
      albedo*=1.+height*.388*nearFade;
      rough=.31+.18*shell.r;gloss=.81;
    } else if(kind==0. && finish==27.) {
      // Cut faces stay in the quarry block's coordinates under the joint.
      // Local seams run slightly downhill. Flecks of quartz catch the sun.
      vec4 chips=texture2D(uDetailPlate,face*1.92 + detail.a*.036);
      vec4 grit=texture2D(uDetailPlate,face*5.62 + chips.rb*.011);
      float vein=abs(fract((p.y-.12*p.x+.04*p.z)*9.3+detail.a*.61+chips.r*.24)-.5);
      float seam=(1.-smoothstep(.003,.039,vein))*(1.-smoothstep(.026,.17,fwidth(vein)));
      float quartz=smoothstep(.76,.947,chips.a+.19*grit.r);
      float h=(chips.a-.43)*.57+(grit.g-.49)*.48+.22*quartz-.23*seam;
      albedo*=1.+h*nearFade;
      N=bumped(N,vWpos,h,.0063*nearFade);
      rough=.85-.39*quartz;gloss=.26+.46*quartz;
    } else if(kind==0. && finish>=24. && finish<=26.){
      // The leading fibres curve into the deeper folds in the coat.
      // Barbs on flight feathers narrow towards their outer vanes.
      float d=ln.x>.63?p.y:p.x;
      vec2 q=vec2(p.z+.37*p.y,d+.147*p.z);
      vec4 coarse=texture2D(uDetailPlate,q*vec2(1.63,2.18));
      vec4 strand=texture2D(uDetailPlate,vec2(q.x*.91,q.y*5.6+coarse.r*.13));
      float h=(coarse.r-.5)*.36+(strand.a-.52)*.84;
      if(finish==24.) {
        h+=.58*(texture2D(uDetailPlate,face*vec2(5.18,2.87)).g-.5);
        rough=.84;gloss=.23;
      }else if(finish==25.){
        float shaft=dot(face,vec2(.31,1.0))*134.;
        h+=.19*sin(shaft+coarse.r*1.81)*(1.-smoothstep(1.1,3.,fwidth(shaft)));
        rough=.49;gloss=.46;
      }else{
        h=.24*h+.07*(coarse.a-.45);
        rough=.38;gloss=.65;
      }
      albedo*=1.+nearFade*h;
      N=bumped(N,vWpos,h,.0021*nearFade);
    } else if(kind==0. && finish>=17. && finish<=23.){
      // Keep lighting on each tightly modelled surface stable when it moves.
      if (finish==17. || finish==21.) {
        float pore=texture2D(uDetailPlate,face*2.1).g-.50;
        float grain2=texture2D(uDetailPlate,face*.62+.08).r-.50;
        albedo*=1.+nearFade*(.067*pore+.058*grain2);
        N=bumped(N,vWpos,pore,.000106*nearFade);
        rough=finish==17.?.55:.37;
        gloss=finish==17.?.47:.58;
      } else if(finish==18.) {
        vec2 flow=vec2(p.y+.21*p.z,p.x+p.z*.42+.006*sin(p.y*43.+p.x*23.));
        vec4 fibre=texture2D(uDetailPlate,flow*vec2(.57,6.54));
        float tuft=(fibre.a-.49)*.97+(detail.g-.50)*.16;
        albedo*=1.+tuft*nearFade;
        N=bumped(N,vWpos,tuft,.00068*nearFade);
        rough=.39;
        gloss=.56;
      } else if(finish==20.) {
        float hide=(detail.g-.5)*.55+(detail.r-.5)*.57;
        albedo*=1.+nearFade*hide;
        N=bumped(N,vWpos,hide,.001*nearFade);
        rough=.56+.21*hide;
        gloss=.68;
      } else {rough=.19;gloss=.15;}
    } else if(kind==0.){
      float roughcast=detail.g-.5;
      albedo*=1.+((detail.r-.54)*.28+roughcast*.36)*nearFade;
      N=bumped(N,vWpos,roughcast,.0018*nearFade);
    } else if(kind==2.){
      float grainS=detail.g-.5;
      albedo*=1.+((detail.r-.48)*.29+grainS*.56)*nearFade;
      N=bumped(N,vWpos,grainS,.0056*nearFade);
    } else if(kind==4.) {
      emissive*=.78+detail.r*.33+.12*detail.g;
      rough=.29;gloss=.44;
    } else if(kind==7.) {
      float distress=smoothstep(.45,.82,detail.g+detail.r*.21);
      rough=.25+.36*distress;
      gloss=1.04;
      albedo*=1.-.22*distress;
      N=bumped(N,vWpos,detail.g,.0007*nearFade);
    }
  }
  if (kind == 2.0) {
    vec3 fN = normalize(cross(dFdx(vWpos), dFdy(vWpos)));
    N = normalize(mix(N, fN, 0.38));
    albedo *= 0.86 + 0.28 * vnoise3(vRest * 1.3);
    // laid stone and bedded rock: uneven courses, each its own tone, a thin dark seam between
    // (so a wall or a boulder still has something to look at from a metre away)
    float course = vRest.y * 1.45 + vnoise(vRest.xz * 0.7) * 0.45;
    float cf = fract(course);
    albedo *= 0.93 + 0.14 * hash11(floor(course) * 1.37 + 5.2);
    albedo *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.07, cf)) * smoothstep(0.25, 0.6, abs(N.y) < 0.7 ? 1.0 : 0.0);
  } else if (kind == 3.0) {
    // leaves: dappled, lighter where they catch the sky
    float d = vnoise3(vRest * 1.9);
    albedo *= 0.82 + 0.36 * d;
    albedo = mix(albedo, albedo * vec3(1.22, 1.1, 0.72), smoothstep(0.55, 0.85, vnoise3(vRest * 0.6 + 7.0)) * 0.45);
  } else if (kind == 6.0) {
    // paving: flagstones of uneven size, each its own tone, dark mortar between
    albedo *= 0.93 + 0.14 * vnoise3(vRest * 2.2);
    if (N.y > 0.7) {
      vec2 pp = vRest.xz * 0.62;
      vec2 ip = floor(pp);
      vec2 fp = fract(pp);
      float d1 = 8.0;
      float d2 = 8.0;
      float cell = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = vec2(hash21(ip + g), hash21(ip + g + 17.3)) * 0.8 + 0.1;
        vec2 rr = g + o - fp;
        float dd = max(abs(rr.x), abs(rr.y));
        if (dd < d1) { d2 = d1; d1 = dd; cell = hash21(ip + g + 5.1); } else if (dd < d2) { d2 = dd; }
      }
      albedo *= (0.82 + 0.34 * cell) * mix(0.6, 1.0, smoothstep(0.0, 0.08, d2 - d1));
    }
  } else if (kind == 0.0) {
    albedo *= 0.93 + 0.14 * vnoise3(vRest * 2.2);
  }
  if (uDissolve > 0.0) {
    if(uActorHeight>0.){
      // Wind lifts the hems first. A gold seam follows the folds on the
      // moving model. World-space noise would boil away on a travelling deck.
      vec3 blade=vRest/uActorHeight;
      float rag=vnoise3(blade*vec3(7.3,4.8,7.3))-.5;
      float fold=.5+.5*sin(23.*blade.y+7.*blade.x+13.*blade.z);
      float dn=clamp(.102+.756*blade.y+.319*rag+.064*fold,.012,.986);
      if(dn<uDissolve)discard;
      float seam=1.-smoothstep(.004,.074,dn-uDissolve);
      albedo=mix(albedo,vec3(1.,.486,.096),seam*.79);
      emissive+=seam*1.448;
    }else{
      float dn = vnoise3(vWpos * 3.0);
      if (dn < uDissolve) discard;
      emissive += (1.-smoothstep(uDissolve, uDissolve + 0.12, dn)) * 6.0;
    }
  }
  float shadow = getShadow(vWpos, N);
  vec3 stained = vec3(0.);
  if (uTownSun.w > 0.) {
    vec3 street = (uTownLocal * vec4(vWpos, 1.)).xyz;
    ao *= keelShade(street, shadow);
    stained = clothLight(street, N);
  }
  vec3 col = shadeToon(albedo, N, vWpos, ao, sss, emissive, shadow);
  if (nearFade > 0. || metal>.5){
    vec3 V = normalize(cameraPosition-vWpos);
    col *= 1.-.53*metal;
    col += finishSurface(N,V,albedo,shadow,ao,metal,rough,gloss)*max(nearFade,metal);
    if(metal>.5&&uLampCount>0)col+=sqrt(albedo)*.28*localLight(N,vWpos,V,.18,3.56);
    if(kind==0. && finish>=17. && finish<=23.) {
      float ndl=dot(N,uSunDir);
      float nv=clamp(dot(N,V),0.,1.);
      vec3 H=normalize(V+uSunDir);
      vec3 R=reflect(-V,N);
      float nh=max(0.,dot(N,H));
      if(finish==17.||finish==21.){
        // Warmer, wide red terminator. Cooler, shorter falloff in the
        // other channels and enough return from the sky to read an eye
        // socket even when the character faces away from the sun.
        vec3 radius=vec3(.35,.20,.13);
        vec3 scatter=clamp((ndl+radius)/(1.+radius),0.,1.);
        vec3 key=mix(uSunColor,vec3(1.62,1.44,1.36),.30);
        vec3 fill=mix(ambientLight(N),vec3(.34,.33,.41),.26);
        fill+=vec3(.043,.042,.047)*nv;
        float roll=pow(1.-nv,3.);
        vec3 flesh=albedo*(fill*.90+.63*key*scatter*shadow)*ao;
        flesh+=vec3(1.,.56,.36)*.044*max(0.,1.-ndl*ndl)*shadow*ao;
        flesh+=roll*(.025+smoothstep(-.3,.35,ndl)*.20)*uSunColor*(.12+.88*shadow);
        // Light returned by the pale road, and the wide open sky to
        // the side of the lens. Give cheeks, the nose and the lower lip
        // distinct planes under a porch or against the setting sun.
        float closeup=(1.-smoothstep(2.5,7.5,distance(cameraPosition,vWpos)))*smoothstep(1.38,1.53,vRest.y);
        if(closeup>.001){
          vec3 vn=mat3(viewMatrix)*N;
          float wrap=max(0.,dot(vn,vec3(-.71,.54,.454))+.12);
          float shine=pow(max(0.,dot(vn,vec3(-.38,.34,.86))),26.);
          float backEdge=pow(1.-nv,2.2)*max(0.,dot(vn,vec3(.78,.49,-.39)));
          vec3 bounced=albedo*vec3(.34,.27,.23)*wrap*wrap;
          bounced+=vec3(.051,.037,.03)*shine+vec3(.24,.163,.105)*backEdge;
          bounced+=vec3(.051,.019,.017)*max(0.,-vn.y-.42);
          flesh+=closeup*ao*bounced;
        }
        if(uLampCount>0)flesh+=albedo*ao*localLight(N,vWpos,V,.52,.46);
        col=mix(col,flesh,.94*nearFade);
        col+=finishSurface(N,V,albedo,shadow,ao,0.,rough,gloss)*nearFade;
      }else if(finish==18.){
        float sky=pow(max(0.,dot(N,normalize(V+vec3(-.2,.89,.4)))),9.);
        float halo=pow(1.-nv,2.8)*smoothstep(-.48,.29,ndl)*(.13+.87*shadow);
        col=col*(.78+.19*ao)+nearFade*sqrt(albedo)*(.24*sky*vec3(.71,.82,1.)+.94*halo*uSunColor);
        float sheen=pow(max(0.,1.-abs(dot(N,H)-.86)*1.74),9.);
        col+=nearFade*(.062*pow(nh,16.)+.075*pow(nh,65.))*uSunColor*shadow;
        col+=nearFade*sqrt(albedo)*ao*(.17*sheen*(shadow*.78+.22)+.078*sky);
      }else if(finish==19. || finish==22.){
        vec3 daylight=ambientLight(N)*.82+uSunColor*.24*max(0.,ndl)*shadow;
        col=albedo*ao*mix(daylight,vec3(.78,.78,.89),.62);
        if(finish==22.) {
          float catchlight=pow(max(0.,dot(R,normalize(vec3(.64,.63,.33)+V*.25))),80.);
          vec3 reflected=mat3(viewMatrix)*R;
          float window=pow(max(0.,dot(reflected,vec3(-.33,.67,.665))),18.);
          col+=vec3(.64,.85,1.)*(.027*max(R.y,0.)+.25*catchlight+.093*window);
          col+=uSunColor*.080*pow(nh,152.)*shadow;
        }
      }else if(finish==23.) {
        // A dark glass body reflects an uninterrupted band of amber sky
        // over the blue islands below. Two travelling highlights.
        float horizon=1.-smoothstep(.012,.07,abs(R.y-.16));
        float cloud=smoothstep(.37,.59,vnoise3(R*3.2+.44))*smoothstep(.13,.22,R.y);
        float sun=pow(nh,160.)*shadow;
        float fres=.3+.70*pow(1.-nv,3.);
        vec3 image=mix(vec3(.025,.057,.095),vec3(.15,.57,.88),smoothstep(-.1,.85,R.y));
        image+=vec3(.46,.64,.66)*cloud+uFogSun*horizon;
        col=col*.31+image*fres+uSunColor*sun*1.8;
      }
    }
    if(kind==0. && finish==28.){
      float edge=1.-clamp(dot(N,V),0.,1.);
      float flash=pow(max(dot(N,normalize(V+vec3(.4,.87,-.26))),0.),11.);
      vec3 coat=mix(vec3(.39,.16,.66),vec3(.054,.76,.76),.5+.5*cos(7.12*edge+vRest.z*.871));
      col+=coat*nearFade*(edge*edge*.28+.18*flash)*(.38+.62*ao);
    }
    if(kind==0. && finish>=24. && finish<=26.){
      float angle=max(0.,dot(N,V));
      float silk=pow(1.-angle,2.84);
      float sky=pow(max(0.,dot(N,normalize(V+vec3(-.147,.941,.12)))),10.);
      float back=pow(max(0.,dot(-V,uSunDir)),4.)*shadow;
      if(finish==24.){
        col*=.84+.16*ao;
        col+=sqrt(albedo)*silk*(.17*ambientLight(N)+(.14+.44*back)*uSunColor);
        col+=.076*sky*sqrt(albedo);
      }else if(finish==25.){
        vec3 iridescence=mix(vec3(.08,.49,.81),vec3(.48,.21,.58),smoothstep(.24,.93,angle));
        col+=iridescence*(.18*sky+.31*silk+.07*back);
      }else{
        col+=silk*(.32*vec3(.49,.84,.98)+.052*uSunColor);
      }
    }
    if (sss>.25 && kind==0.) {
      float sheen=pow(max(0.,1.-max(0.,dot(N,V))),3.);
      col+=sqrt(albedo)*sss*sheen*(.24*ambientLight(N)+.048*uSunColor*shadow);
    }
  } else if (kind == 7.0) {
    // metal: a hard warm glint
    vec3 V = normalize(cameraPosition - vWpos);
    vec3 H = normalize(V + uSunDir);
    col += uSunColor * pow(max(dot(N, H), 0.0), 48.0) * 0.6 * shadow;
  }
  col += (albedo + .16) * ao * stained;
  if (uFlash>.0) {
    float edge=pow(clamp(1.-dot(normalize(cameraPosition-vWpos),N),0.,1.),2.6);
    col+=uFlashColor*vec3(2.4,1.65,1.0)*uFlash*(.015+.9*edge);
  }
  col = applyFog(col, vWpos);
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface PropMatOpts {
  side?: Side;
  swayScale?: number;
  sail?: boolean;
  bellwing?: boolean;
  carp?: boolean;
  heldTool?: boolean;
  /** Dither away within arm's reach of the camera (static set dressing only: never a viewmodel). */
  nearFade?: boolean;
}

/** How far from the lens set dressing dithers away (shared by every prop material; the player keeps it short of the hero). */
export const NEAR_FADE = { value: 1.25 };
/** The hero's chest in the world (shared): leaves between the lens and this point open a window. */
export const HERO_AT = { value: new Vector3(0, -1e4, 0) };

export function makePropMaterial(opts: PropMatOpts = {}): ShaderMaterial {
  const side = opts.side ?? FrontSide;
  return new ShaderMaterial({
    vertexShader: PROP_VERT,
    fragmentShader: PROP_FRAG,
    uniforms: withShared({
      uDetailPlate: { value: detailPlate() },
      uSwayScale: { value: opts.swayScale ?? 1 },
      ...(opts.bellwing ? { uFinBeat: { value: 0 } } : {}),
      uTintMul: { value: new Vector3(1, 1, 1) },
      uFlash: { value: 0 },
      uFlashColor: { value: new Vector3(1, 0.95, 0.85) },
      uDissolve: { value: 0 },
      uActorHeight: { value: 0 },
      uGhost: { value: 0 },
      uNearFade: { value: opts.nearFade ? 1 : 0 },
      uNearDist: NEAR_FADE,
      uHero: HERO_AT,
    }),
    vertexColors: true,
    side,
    defines: {
      ...(side === DoubleSide ? { DOUBLE_SIDED_N: 1 } : {}),
      ...(opts.sail ? { KITEWICK_SAIL: 1 } : {}),
      ...(opts.bellwing ? { BELLWING: 1 } : {}),
      ...(opts.carp ? { CARP: 1 } : {}),
      ...(opts.heldTool ? { HELD_TOOL: 1 } : {}),
    },
  });
}

let _prop: ShaderMaterial | null = null;
let _prop2: ShaderMaterial | null = null;
/** Shared static prop material (single-sided). */
export function propMaterial(): ShaderMaterial {
  return (_prop ??= makePropMaterial({ nearFade: true }));
}
/** Shared static prop material for thin things (leaves, cloth, sails). */
export function propMaterialDouble(): ShaderMaterial {
  return (_prop2 ??= makePropMaterial({ side: DoubleSide, nearFade: true }));
}
