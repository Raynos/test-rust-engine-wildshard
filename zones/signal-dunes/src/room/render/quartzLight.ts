// Opaque mineral, one draw including the spent bed and falling fragments.
// The cold light is emitted by interior bands and bevels, without moving
// depth or drawing a sprite over the sight.
import * as THREE from 'three';
import { U, ATMO_PARS } from './atmosphere.ts';
import { LEDGES, sandstone } from './sandstone.ts';
import { QUARTZ_PALETTE } from './quartz.ts';

const vertex=/* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
uniform mat4 uCut[${QUARTZ_PALETTE}];
attribute vec4 aFacet;
attribute float aPiece;
varying vec3 vEast, vUp;
varying vec3 vRestNormal;
varying vec4 vFacet;
varying vec4 vRest;
varying vec3 vNormalRock;
varying vec3 vWorld;
void main(){
  mat4 cut=uCut[int(aPiece)];
  // The fourth row carries state. A spent piece becomes degenerate at
  // its own base. Only the first three rows are spatial.
  vec3 local=(cut*vec4(position,1.)).xyz;
  if(cut[0].w<0.)local=vec3(0.);
  vec4 worldPosition=modelMatrix*vec4(local,1.);
  vWorld=worldPosition.xyz;
  vRest=vec4(position,cut[0].w);
  vFacet=aFacet;
  vec3 n=normalize(mat3(modelMatrix)*mat3(cut)*normal);
  vNormalRock=n;
  vRestNormal=normal;
  vEast=mat3(modelMatrix)*cut[0].xyz;
  vUp=mat3(modelMatrix)*cut[1].xyz;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  vec3 transformedNormal=normalize(mat3(viewMatrix)*n);
  #include <shadowmap_vertex>
}`;

const fragment=/* glsl */ `
precision highp float;
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${ATMO_PARS}
${LEDGES}
varying vec3 vRestNormal;
uniform sampler2D uNoiseTex;
#ifdef HEART_QUARTZ
  uniform vec2 uPressure;
#endif
uniform vec4 uGlow; // blue charge, feed, damage, contact
varying vec4 vFacet;
varying vec4 vRest;
varying vec3 vNormalRock;
varying vec3 vWorld;
void main(){
  vec3 p=vRest.xyz;
  vec3 N=normalize(vNormalRock);
  vec3 V=normalize(cameraPosition-vWorld);
  vec3 R=reflect(-V,N);
  float sun=min(objectShadow(vWorld,N),getShadowMask());
  vec3 key=uSunColor*sun;
  vec3 light=atmoAmbient(N)+key*max(0.,dot(N,uSunDir));
  vec3 H=normalize(uSunDir+V);
  float sp=clamp(dot(N,H),0.,1.);
  float fres=pow(1.-clamp(dot(N,V),0.,1.),2.6);
  // Grain turns with each broken piece, in authored metres.
  vec2 st=p.xy+vec2(.71,-.48)*p.z+vFacet.w;
  vec4 stone=texture2D(uNoiseTex,st*.11);
  vec4 chip=texture2D(uNoiseTex,st*.65);
  float grain=clamp(.81*stone.r+.58*chip.g-.17,0.,1.);
  float heat=vRest.w; // 0 while seated, 1 when the fragment cools
  float feed=mix(uGlow.y,0.,heat);
  float cold=mix(uGlow.x,0.,heat);
  float value=vFacet.y;
  vec3 col;
  if(vFacet.x<1.5){
    // Fracture step and pyrite seam. Keep the darker cuts around it.
    vec3 bw=pow(abs(vRestNormal),vec3(5.));
    bw/=bw.x+bw.y+bw.z;
    vec3 a,b;
    vec3 slip=p+(stone.bgr-.5)*.32+(chip.rgb-.5)*.09;
    vec2 bench=layerRelief(slip*vec3(.059,.12,.045),bw,vRestNormal,a);
    vec2 grit=layerRelief((p+(stone.rbg-.5)*.21)*.41,bw,vRestNormal,b);
    float cavity=clamp(bench.x*.71+grit.x*.53-.26,.13,1.);
    vec3 Nd=normalize(N-orientRelief(a*.71+b*.39+(chip.agr-.5)*.27));
    float ore=step(.5,vFacet.x)*smoothstep(.33,.69,grain)*cavity;
    vec3 rock=mix(vec3(.039,.021,.017),vec3(.29,.17,.081),grain*grain);
    vec3 reflectance=mix(rock,vec3(.6,.29,.044),ore);
    float stain=max(.26,1.+1.33*(bench.y-.5)+.83*(grit.y-.5)+.51*(chip.b-.5));
    col=reflectance*(atmoAmbient(Nd)+key*max(0.,dot(Nd,uSunDir)))*value*cavity*stain;
    col+=key*pow(max(0.,dot(Nd,H)),28.)*(.057+.57*ore)*cavity;
    col+=vec3(.01,.21,.33)*vFacet.z*cold*cavity;
  }else{
    // Fine inclusions are interrupted by larger smoky transverse bands.
    // Dampen the high-frequency layer when the distant joint is tiny.
    float near=1.-smoothstep(.044,.36,length(fwidth(p)));
    float z=dot(p,vec3(.39,1.,.42))+.48*stone.r;
    vec3 across=vec3(dot(V,vEast),dot(V,vUp),dot(V,cross(vEast,vUp)));
    vec3 inset=p+refract(-across,vRestNormal,.65)*.42;
    vec2 lower=inset.xy+vec2(.34,-.58)*inset.z;
    vec4 veilCut=texture2D(uNoiseTex,lower*vec2(.25,.087));
    vec4 details=texture2D(uNoiseTex,st*vec2(1.2,3.6));
    float fault=veilCut.g-.49+(stone.b-.48)*.77+.19*(chip.r-.49);
    float path=(1.-smoothstep(.016,.10,abs(fault)))*smoothstep(.24,.67,chip.b)*near;
    float inclusion=(1.-smoothstep(.002,.016,abs(fault)))*path;
    float fleck=smoothstep(.58,.82,details.g)*smoothstep(.28,.62,stone.a)*near;
    vec4 silk=texture2D(uNoiseTex,vec2(st.x*.29,z*.055+chip.g*.003));
    float lamella=sin(z*13.+stone.g*4.+vFacet.w);
    float strata=.59+.43*(silk.r-.46)+.74*(stone.g-.47)+.36*grain+.11*near*lamella;
    strata*=1.-path*.43+.46*inclusion+fleck*.21;
    float veil=smoothstep(.53,.72,silk.g)*smoothstep(.09,.68,chip.a);
    float bevel=step(3.5,vFacet.x);
    float inner=step(2.5,vFacet.x)-bevel;
    float thread=abs(fract(.48*z+.085*st.x+.048*stone.g+vFacet.w*.38)-.5);
    float flaw=(1.-smoothstep(.002,.014,thread))*near;
    float split=flaw*smoothstep(.12,.85,uGlow.z);
    float core=vFacet.z;
    float facing=.5+.5*dot(N,V);
    float polish=pow(sp,50.)*(.27+bevel*.18);
    vec3 sky=mix(uSkyHorizon,uSkyZenith,clamp(R.y,0.,1.));
    vec3 ref=sky*(.095+.17*fres)*(.52+.48*max(R.y,0.));
    vec3 mineral=mix(vec3(.38,.12,.044),vec3(.003,.164,.29),clamp(cold*2.,0.,1.));
    mineral=mix(vec3(.063,.049,.05),mineral,clamp(feed+.13,0.,1.));
    col=mineral*(light+.068)*(value*.94)*strata;
    col+=ref*(.31+.56*value)+key*polish;
    vec3 warm=vec3(.36,.068,.009)*feed;
    vec3 luminous=mix(warm,vec3(.014,.54,1.13)*cold,clamp(cold*1.8,0.,1.));
    float glint=.18*veil+.45*fres+.14*facing;
    float returnLight=.67+.34*max(0.,R.y)+.11*sin(p.x*.42+p.z*.27);
    float power=strata*value*value*(.46+glint)*returnLight+bevel*(.23+.69*grain)+.46*inner+.86*split;
    float skyGlint=smoothstep(.20,.98,dot(R,normalize(vec3(-.2,.66,-.8))))*.19;
    vec3 highlight=mix(vec3(.43,.69,.98),vec3(.95,.86,.62),smoothstep(-.2,.37,R.y));
    col+=highlight*skyGlint*(.35+.65*strata)*facing*cold;
    col+=highlight*cold*bevel*(.28+.71*pow(max(dot(H,N),0.),26.))*(.5+.69*grain);
    float facet=smoothstep(-.28,.68,dot(N,vec3(.42,.59,-.62)));
    power*=.52+.64*facet+.22*near*veilCut.r;
    power+=.12*(1.-near)*value;
    float silkStreak=smoothstep(.60,.78,silk.g)*near;
    col+=vec3(.24,.59,.82)*cold*(inclusion*.57+fleck*.38+.28*silkStreak);
    col+=luminous*core*power;
    col+=vec3(.34,.56,.63)*(bevel*.32+glint*.23+split*.93)*core*cold;
    col*=1.-.69*flaw*(1.-split)-.23*path-.15*near*(1.-chip.g);
    // The contact only lights the grazed rim and freshly cut facets.
    float pale=smoothstep(.72,.83,sin(z*6.3+silk.b*2.4))*.17*near;
    col+=mix(vec3(.15,.16,.22),vec3(.26,.41,.72),fres)*pale*(fleck*.89+.17);
    col+=vec3(.61,.89,.96)*uGlow.w*(.015+.48*fres+.49*bevel+.4*inner);
  }
  #ifdef HEART_QUARTZ
    // A luminous fault seen through the mineral. The plane turns at
    // each cleavage face. The hot source feeds the beam, the cold front
    // retreats towards the socket at the end of a vent.
    vec3 inward=vec3(dot(V,vEast),dot(V,vUp),dot(V,cross(vEast,vUp)));
    vec3 pathRay=normalize(mix(-inward,refract(-inward,vRestNormal,.65),.52));
    vec3 lens=p+pathRay*clamp(-dot(p,pathRay),0.,6.16);
    vec3 vein=lens+vec3(.16*(stone.a-.5),.29*(stone.r-.5),.14*(chip.r-.5));
    float bore=length(vein*vec3(.88,1.06,1.12));
    float growth=length(p)+.46*(stone.a-.5)+.18*(chip.g-.5);
    float line=abs(vein.x*.72+vein.y*.47-vein.z*.27+.44*(stone.g-.45));
    float tracer=1.-smoothstep(.012,.063+min(.24,fwidth(line)),line);
    float seed=1.-smoothstep(.17,2.74,bore);
    float edge=1.04+6.82*uPressure.x;
    float flow=1.-smoothstep(edge-.64,edge+.33,growth);
    float rim=1.-smoothstep(.04,.51,abs(growth-edge));
    float quartz=step(1.5,vFacet.x);
    float ridge=(.33+.75*grain)*(.71+quartz*.29+.43*fres);
    float gleam=seed*seed*(1.28+tracer*2.4)+seed*(.19+.73*tracer);
    float lightPath=ridge*(gleam*(.46+.54*flow)+rim*(.32+.68*quartz));
    col*=1.-cold*(1.-flow)*.61;
    col+=cold*(vec3(.014,.49,.91)*lightPath+vec3(1.4,1.9,1.57)*seed*seed*seed*ridge*flow);
    col+=vec3(1.77,.35,.019)*feed*uPressure.y*ridge*(.073+gleam+tracer*.84+fres*.29);
  #endif
  gl_FragColor=vec4(atmoFog(col,vWorld),1.);
}`;

export function quartzLight(cuts:THREE.Matrix4[],glow:THREE.Vector4,pressure?:THREE.Vector2) {
  return new THREE.ShaderMaterial({
    name:'Uzur • quartz', vertexShader:vertex,fragmentShader:fragment,lights:true,
    defines:pressure?{HEART_QUARTZ:1}:{},
    uniforms:{
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),...U,
      ...(pressure?{uPressure:{value:pressure}}:{}),
      uCut:{value:cuts},uGlow:{value:glow},uBeds:{value:sandstone()},
    },
  });
}
