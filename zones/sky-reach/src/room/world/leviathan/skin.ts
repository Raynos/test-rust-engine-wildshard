import { DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Group, BufferGeometry } from 'three';
import { detailPlate, SURFACE } from '../../render/detail.ts';
import { LAYER_SHADOW } from '../../../cuts/engine.ts';
import { GLSL_COMMON, withShared } from '../../render/shared.ts';
import type { World } from '../world.ts';
import { steadyHinge, tailFit } from './saddle.ts';
import { whaleSurface } from './shape.ts';

// A full swimming beat travels down each blade before the next begins. The
// shadow pass and visible surface use the same clock and deformation.
const VERT = /* glsl */ `
uniform float uSwim;
uniform float uPace;
uniform float uHinge;
attribute vec4 aBody;
varying vec4 vBody;
varying vec3 vBind;
varying vec3 vWorld;
varying vec3 vNorm;

mat2 bend(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
void main(){
  float part=aBody.x;
  float t=aBody.y;
  vec3 p=position;
  vec3 n=normal;
  float wave=uSwim;
  float side=sign(p.x);
  float bodyBeat=wave*.76+side*.12;
  if(part<.5 || (part>1.5 && part<2.5)){
    // Open the chest almost imperceptibly. Leave the top of the back fixed.
    float chest=exp(-.0009*(p.z-14.)*(p.z-14.))*(1.-smoothstep(-17.,-8.,p.y));
    p+=n*(sin(wave*.71+position.z*.047)*.32*chest);
    float a=max(0.,(-p.z-33.-uHinge)*.0147);
    float pulse=bodyBeat-1.78*a;
    float amp=a*a*uPace;
    p.y+=sin(pulse)*6.4*amp;
    p.x+=cos(pulse*.68)*2.28*amp;
    n.yz=bend(.0147*a*uPace*(12.8*sin(pulse)-11.392*a*cos(pulse)))*n.yz;
    if(part>1.5){
      float flex=sin(wave*.8-.46-t*1.2);
      p.y+=flex*4.25*t*t;
      n.xy=bend(side*flex*t*.17)*n.xy;
    }
  }else if(part<1.5 || abs(part-4.)<.5){
    float tip=part<1.5?1.:.67;
    float swing=bodyBeat-.4-t*1.05-(1.-tip)*3.1;
    float a=side*tip*(.152+sin(swing)*.32*uPace);
    vec2 hinge=vec2(19.*side,-23.5);
    p.xy=hinge+bend(a)*(p.xy-hinge);
    n.xy=bend(a)*n.xy;
    // The thin trailing edge yields after the stiff leading edge.
    p.y+=t*(1.-aBody.w)*sin(swing-.83)*1.86;
    p.z+=sin(swing-.64)*t*t*3.8;
    n.yz=bend(t*cos(swing)*.17)*n.yz;
  }else if(part<3.5){
    p.y+=t*t*(sin(wave*1.41-t*6.+side)*2.87+sin(wave*.66-t*9.)*1.34);
    p.x+=t*side*cos(wave-t*5.+p.z*.017)*2.12;
  }else{
    p.x+=side*t*t*sin(wave-t*2.+position.z*.08)*1.46;
    p.y+=t*t*cos(wave*1.2+position.y*.042)*1.34;
  }
  vBody=aBody;
  vBind=position;
  vNorm=mat3(modelMatrix)*n;
  vec4 wp=modelMatrix*vec4(p,1.);
  vWorld=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}
`;

const FRAG = /* glsl */ `
${GLSL_COMMON}
${SURFACE}
uniform float uSwim;
uniform float uSong;
varying vec4 vBody;
varying vec3 vBind;
varying vec3 vWorld;
varying vec3 vNorm;
float narrow(float x, float w){
  float aa=min(w*.85,fwidth(x)*.55);
  return 1.-smoothstep(w-aa*.7,w+aa+.0001,abs(x));
}
float marks(vec2 q, float size){
  vec2 cell=floor(q);
  float seed=hash21(cell);
  vec2 spot=fract(q)-.5+.41*(vec2(seed,hash21(cell+191.))-.5);
  return (1.-smoothstep(.55,1.,length(spot)/(size*(.27+.73*seed))))*smoothstep(.19,.4,seed);
}
void main(){
  vec3 p=vBind;
  vec3 n=normalize(vNorm);
  vec3 view=normalize(cameraPosition-vWorld);
  if(dot(n,view)<0.)n=-n;
  float dist=distance(vWorld,cameraPosition);
  float kind=vBody.x;
  float t=vBody.y;
  float lat=vBody.z;
  float chord=vBody.w;
  float s=clamp((72.-p.z)/166.,0.,1.);
  // All the pores and rosettes use rest coordinates. They travel with him.
  vec2 uv=vec2(p.z+.48*p.x,p.y+.31*p.x);
  vec4 skin=texture2D(uDetailPlate,uv*vec2(.046,.071));
  vec4 fine=texture2D(uDetailPlate,uv*vec2(.21,.37)+skin.r*.04);
  float mottled=vnoise3(p*vec3(.14,.21,.083))*.69+.31*skin.r;
  float noise=mottled-.5;
  float pore=(fine.g-.48)*.4+(fine.r-.5)*.27+(skin.r-.5);
  float f=.22;
  float flesh=.16;
  float ao=1.;
  float height=.076*pore;
  float stars=0.;
  float band=0.;
  vec3 ivory=vec3(.84,.634,.424);
  vec3 river=vec3(.029,.29,.35);
  vec3 ink=vec3(.014,.052,.118);
  vec3 gilt=vec3(.88,.395,.096);
  vec3 col=ink;
  if(kind<.5){
    float sea=lat+.19+.062*cos(.134*p.z)+.16*noise+.06*pore;
    float chest=1.-smoothstep(-.19,.035,sea);
    float brow=smoothstep(.31,1.36,lat+noise*.65);
    float cloud=smoothstep(.32,.77,mottled+.19*pore);
    col=mix(ink,river,.2+.45*cloud+.33*brow);
    float stripe=sin(p.z*.52+1.25*sin(p.z*.14)+lat*4.+noise*1.2);
    float rosette=(1.-smoothstep(.04,.34,abs(stripe+.58*cos(p.x*.88))))*brow;
    col=mix(col,vec3(.13,.48,.405),.48*rosette);
    col=mix(col,vec3(.03,.17,.193),.62*smoothstep(.28,.92,lat));
    col=mix(col,ivory*(.84+noise*.27),chest);
    // Throat corrugations have geometry even when seen from below.
    float folds=pow(.5+.5*cos((lat+1.5707963)*47.5),2.);
    float throat=smoothstep(.52,.76,-lat)*smoothstep(.01,.045,s)*(1.-smoothstep(.38,.62,s));
    ao-=throat*folds*.39;
    col*=1.-throat*folds*.19;
    height-=throat*folds*.062;
    float smile=-.411-.13*exp(-s*30.)+.132*sin(min(1.,s/.205)*3.14159)+.058*smoothstep(.13,.2,s);
    float lip=(lat-smile)*15.;
    float jaw=(1.-smoothstep(.173,.216,s))*smoothstep(.0001,.009,s);
    float mouth=narrow(lip,.31)*jaw;
    col=mix(col,vec3(.122,.047,.064),jaw*(1.-smoothstep(.16,1.25,abs(lip)))*.82);
    col=mix(col,vec3(.021,.008,.023),mouth);
    ao*=1.-mouth*.73;
    float lipRim=narrow(lip-.71,.14)*jaw;
    col=mix(col,vec3(.76,.37,.192),lipRim*.77);
    // A very old, asymmetric constellation. The main current forks and
    // rejoins. Pinpricks of light run the whole length of the flank.
    float face=smoothstep(.17,.24,s);
    float y=lat+.09*sin(p.z*.153)-.12+.044*pore;
    float phase=.213*p.z+.91*cos(.076*p.z)+.42*sin(.147*p.z);
    float braid=sin(phase);
    float crescent=sin(phase+2.3+cos(phase*.51));
    float rune=narrow(y-.13*braid,.013)*smoothstep(-.91,-.12,cos(.52*phase))+
      narrow(y+.117*crescent+.024,.008)*smoothstep(-.37,.52,cos(.77*phase+.95));
    float island=1.-smoothstep(.73,1.24,abs(y));
    float ray=face*narrow(y-.33*braid,.019)*smoothstep(.13,.7,braid);
    float scale=clamp(16.*(1.-smoothstep(.65,1.,s)),4.,16.);
    vec2 plane=vec2(p.z,lat*scale);
    float freckles=marks(plane*.71+.17, .185);
    float fleck=marks(plane*.318,.158);
    col=mix(col,vec3(.62,.805,.727),island*smoothstep(-.14,.06,lat)*(.26*freckles+.58*fleck));
    col=mix(col,gilt,.87*ray);
    band=face*min(1.,rune)*island;
    float pearl=(1.-smoothstep(.69,1.,length(vec2(y*13.,braid*11.))))*face;
    stars=face*island*(.23*freckles+fleck*max(0.,.77+noise))+pearl;
    // A shallow scar from an old encounter, visible on his port bow.
    float cut=abs(p.z-48.4+lat*7.+.32*noise);
    float scar=(1.-smoothstep(.1,.23,cut))*smoothstep(.27,.39,lat)*(1.-smoothstep(.6,.87,lat))*step(p.x,0.);
    col=mix(col,vec3(.52,.58,.52),scar*.82);
    height-=scar*.05;
    f=mix(.38,.67,chest);
    flesh+=chest*.1;
  }else if(abs(kind-3.)<.45){
    float curl=smoothstep(.22,.98,t);
    col=mix(ink,gilt,smoothstep(.15,.25,abs(curl-.5)));
    band=.46*smoothstep(.04,.95,t);
    stars=smoothstep(.85,.935,t);
    f=.39;
    flesh=.44;
  }else{
    float pale=1.-smoothstep(-.09,.38,lat);
    float rim=abs(chord);
    float pulse=kind<1.5?12.:kind>4.5?5.:10.;
    float vein=t*pulse+.64*(1.-chord)-1.07*t*t;
    float ribs=narrow(sin(vein*3.14159+noise*.41),.13);
    float edge=smoothstep(.77,.94,rim);
    vec3 teal=mix(ink,river,.24+.72*t+.36*noise);
    col=mix(teal,mix(vec3(.11,.41,.47),ivory,.83*t),pale*.78);
    col=mix(col,vec3(.64,.81,.74),ribs*.46*t);
    col=mix(col,ivory,.77*edge);
    col=mix(col,gilt,smoothstep(.91,.987,rim)*.86);
    col=mix(col,ink,.73*narrow(rim-.821,.029));
    float spot=marks(vec2(t*24.,lat*3.6),.196);
    stars=spot*(1.-edge)*smoothstep(.15,.47,t);
    band=narrow(rim-.68,.043)*smoothstep(.1,.44,t);
    if(kind>4.5){
      col=mix(col,gilt,.74*t);
      band+=ribs*.46;
    }
    height+=ribs*.035;
    flesh=.22+.47*t;
    ao=.75+.25*smoothstep(0.,.29,t);
    f=.43;
  }
  col*=vec3(.99,1.,1.02)+noise*.31+pore*.19;
  n=bumped(n,vWorld,height,(1.-smoothstep(22.,146.,dist))*.76);
  float shadow=getShadow(vWorld,n);
  vec3 lit=shadeToon(col,n,vWorld,ao,flesh,0.,shadow);
  lit+=finishSurface(n,view,col,shadow,ao,0.,f,.58);
  float song=pow(max(0.,cos(uSwim*1.65+p.z*.094)),6.);
  float flow=(.45+.29*song+uSong*(.28+1.82*song));
  lit+=vec3(.135,1.91,2.58)*flow*(min(1.,stars)+.63*band);
  gl_FragColor=vec4(applyFog(lit,vWorld),1.);
}
`;

export function growSkin(node: Group, world: World, shell:BufferGeometry) {
  const fit=tailFit(shell);
  const close = whaleSurface(false,fit), distant = whaleSurface(true,fit);
  const hinge = { value: 0 };
  const clock = { value: 0 }, pace = { value: 1 }, song = { value: 0 };
  const uniforms = withShared({uHinge:hinge, uSwim:clock, uPace:pace, uSong:song, uDetailPlate:{value:detailPlate()}});
  const painted = new ShaderMaterial({uniforms, side:DoubleSide, vertexShader:VERT, fragmentShader:FRAG});
  const depth = new ShaderMaterial({uniforms, side:DoubleSide, vertexShader:VERT, colorWrite:false,
    fragmentShader:'void main(){gl_FragColor=vec4(1.);}'});
  depth.allowOverride = false;
  const hide = new Mesh(close, painted);
  hide.name = 'Old Mossback • beneath the garden';
  const shadow = new Mesh(close, depth);
  shadow.name = 'Old Mossback • flukes and fingers';
  shadow.layers.set(LAYER_SHADOW);
  node.add(hide, shadow);
  const here = new Vector3();
  world.onView.push(eye => {
    const d = eye.distanceTo(node.getWorldPosition(here));
    shadow.visible = d < 206;
    const next = d < (hide.geometry === close ? 232 : 208) ? close : distant;
    if (next !== hide.geometry) shadow.geometry = hide.geometry = next;
  });
  return (t: number, speed: number, sing: number, rider?:Vector3) => {
    hinge.value = rider ? steadyHinge(node.worldToLocal(here.copy(rider))) : 0;
    clock.value = t;
    pace.value = speed;
    song.value = sing;
  };
}
