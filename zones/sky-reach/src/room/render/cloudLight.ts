import { GLSL_UNIFORMS, GLSL_FOG } from './shared.ts';
import { ANTISOLAR_ARC } from './transit.ts';

/** Integrate front to back in camera metres. Density and light are filtered
 * independently. Closer rows use a much smaller world step than the towers.
 * We can keep the near edge of the sea in motion without shifting the sun. */
export const CLOUD_LIGHT = /* glsl */ `
${GLSL_UNIFORMS}
${GLSL_FOG}
uniform highp sampler3D uTower;
uniform highp sampler3D uSea;
uniform highp sampler3D uCurl;
${ANTISOLAR_ARC}
uniform vec3 uEye;
uniform vec3 uForward;
uniform vec3 uHoriz;
uniform vec3 uUp;
uniform float uQuality;
varying vec2 vUv;

vec3 rotateSky(vec3 p){
  vec2 axis=normalize(uSunDir.xz);
  return vec3(dot(p.xz,axis),dot(p.xz,vec2(-axis.y,axis.x)),p.y);
}
vec2 cylinder(vec2 p,vec2 d,float radius) {
  float a=max(0.00001,dot(d,d));
  float b=dot(p,d);
  float h=b*b-a*(dot(p,p)-radius*radius);
  return vec2(-b-sqrt(max(0.,h)),-b+sqrt(max(0.,h)))/a;
}
float fleck(vec2 p){
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}

vec3 highDeck(vec3 d,float sa){
  float h=max(0.,d.y);
  vec3 col=skyHaze(d);
  vec3 zenith=mix(vec3(.10,.192,.52),vec3(.052,.149,.414),uPaint*.48);
  vec3 backLight=vec3(.627,.402,.553);
  vec3 sunSide=vec3(1.23,.574,.214);
  vec3 dusk=mix(backLight,sunSide,pow(sa,1.22));
  col=mix(col,dusk,smoothstep(.0,.12,h));
  col=mix(col,zenith,smoothstep(.11,.83,h)*(.99-.37*sa*sa));
  col+=vec3(.162,.14,.104)*(1.-smoothstep(.01,.19,h));
  if(uTide.x>.001){
    vec3 low=mix(vec3(.238,.129,.334),vec3(.893,.228,.147),pow(sa,4.));
    vec3 sky=mix(low,vec3(.027,.032,.144),smoothstep(.005,.403,h));
    sky+=vec3(.24,.037,.068)*exp(-abs(.081-h)*22.)*(.31+.65*sa);
    sky+=ribbons(d,sa,h);
    col=mix(col,sky,uTide.x);
  }
  if(h>.008){
    vec3 dd=rotateSky(d);
    vec2 p=dd.xy/(h+.13);
    float t=.00091*uTime;
    vec2 q=vec2(p.x*.079,p.y*.154);
    vec3 uv=vec3(q-vec2(t,t*.21),.61);
    vec4 n=texture(uCurl,uv);
    vec4 r=texture(uCurl,uv*vec3(2.8,4.2,1.)+.13*n.rgb);
    vec4 small=texture(uCurl,uv*vec3(8.41,16.61,1.)+.082*r.rgb);
    float shape=dot(vec3(n.a,r.g,small.z),vec3(.59,.29,.12));
    float body=smoothstep(.54,.81,shape);
    float thick=max(0.,texture(uCurl,uv+vec3(.055,0.,0.)).a-.45)
               + max(0.,texture(uCurl,uv+vec3(.145,0.,0.)).a-.45)*.46;
    float light=exp(-thick*5.6);
    vec3 high=mix(vec3(.53,.375,.58),vec3(1.18,.70,.43),light);
    high=mix(high,mix(vec3(.086,.047,.157),vec3(.296,.122,.244),light),uTide.x);
    high+=uSunColor*sa*sa*(.16+.26*light)*(1.-.54*uTide.x);
    col=mix(col,high,body*.77*smoothstep(.04,.28,h));
    // Thin ice filaments downwind, dropping off before the centre of the disc.
    float strokes=smoothstep(.52,.80,.54*r.w+.34*small.x+.12*n.z);
    col+=mix(vec3(.31,.18,.15),vec3(.118,.061,.137),uTide.x)*strokes*smoothstep(.14,.5,h);
  }
  return col+uSunColor*(.135*pow(sa,3.6)+.21*pow(sa,17.)+.44*pow(sa,91.))*(1.-.72*uTide.x);
}

vec3 scatter(vec4 sample0, float sa, float edge, float height, float curl, float sea){
  float sun=clamp(sample0.g,0.,1.);
  float top=sample0.b;
  // First scatter along the low key. The very thin fringe faces the sun
  // even if a second, thicker cloud is occluding the lobe behind it.
  float rim=pow(sa,8.)*edge;

  vec3 heart=mix(vec3(.052,.031,.122),vec3(.213,.157,.328),top);
  vec3 ambient=mix(heart,vec3(.368,.306,.551),.74*top+.13*height);
  vec3 deep=vec3(.54,.195,.208)*(.11+sa*sa*.46);
  vec3 indirect=mix(ambient,deep+ambient*.84,.76*sa);
  vec3 bounce=mix(vec3(.15,.079,.068),vec3(.23,.133,.057),sea);
  vec3 lamp=mix(vec3(2.08,1.096,.541),vec3(2.36,.98,.313),sa*sa);
  float silver=rim*(.148+3.88*sun);
  float flame=pow(sa,40.)*(.11+.65*edge);
  vec3 radiance=indirect+bounce*sqrt(max(0.,sun))+
    lamp*sun*(.50+top*.79+.34*curl)+vec3(.56,.49,.48)*top*.26;
  if(uTide.x>.001){
    vec3 core=mix(vec3(.043,.024,.114),vec3(.113,.09,.263),top);
    vec3 dust=mix(vec3(.313,.124,.301),vec3(.785,.222,.132),sa*sa);
    vec3 shine=dust*sun*(.37+top*.72+.21*curl);
    core+=vec3(.155,.044,.067)*sa*sa*sqrt(sun)+vec3(.044,.066,.174)*top;
    radiance=mix(radiance,core+shine,uTide.x);
  }
  radiance+=uSunColor*(silver+flame*(.25+.84*sun))*(1.-.36*uTide.x);
  radiance*=.92+.38*curl;
  return radiance;
}

vec4 castBank(vec3 start,vec3 d,float lo,float hi,float sa,float jitter,vec3 mist,bool sea){
  vec4 total=vec4(0.);
  if(hi<=lo)return total;
  float detail=uQuality;
  float limit=sea?mix(16.,33.,detail):mix(23.,51.,detail);
  float count=min(limit,max(12.,ceil((hi-lo)/(sea?2.8:18.))));
  float stepM=(hi-lo)/count;
  float q=lo+stepM*jitter;
  vec3 shape=sea?vec3(588.8,588.8,94.96):vec3(3440.,3440.,1376.);
  vec3 offset=sea?vec3(.5,.5,40./94.96):vec3(.5,.5,34./1376.);
  // Only the near deck tiles. Keep far towers along the skyline even
  // through the final crossing of a long continuous play session.
  vec3 advect=sea?vec3(.96,.41,0.)*uTime:
    vec3(44.*sin(.008*uTime),27.*sin(.009*uTime),4.*sin(.033*uTime));
  vec3 inv=1./shape;
  float invWarp=sea?1./68.:1./396.;
  float densityM=sea?.193:.031;
  float fade=sea?.00128:.00031;
  for(int i=0;i<51;i++){
    if(float(i)>=count||total.a>.987)break;
    vec3 p=start+d*q;
    vec3 uv=(p-advect)*inv+offset;
    vec4 mass=sea?textureLod(uSea,uv,0.):textureLod(uTower,uv,0.);
    if(mass.r>.032){
      vec3 coord=(p-advect)*invWarp-vec3(.0037,.0016,0.)*uTime;
      vec4 flow=textureLod(uCurl,coord,0.)-.5;
      vec4 sub=textureLod(uCurl,coord*3.81+flow.rgb*.17+vec3(0.,0.,uTime*.003),0.)-.5;
      vec3 n=flow.rgb+.31*sub.rgb;
      vec4 edge=textureLod(uCurl,coord*11.17+sub.rgb*.22,0.)-.5;
      n+=.074*edge.rgb;
      vec3 field=uv+n*(sea?vec3(.038,.038,.106):vec3(.019,.019,.056));
      mass=sea?textureLod(uSea,field,0.):textureLod(uTower,field,0.);
      float small=.74*flow.w+.43*sub.w+.214*edge.w;
      float surface=mass.r+.214*small+.067*(mass.a-.5);
      mass.g=clamp(mass.g+.166*sub.y+.094*edge.z+.182*small,0.,1.);
      mass.b=clamp(mass.b+.197*sub.z+.083*edge.x+.248*small,0.,1.);
      float smoke=smoothstep(.406,.67,surface);
      if(sea){
        smoke*=1.-smoothstep(12.,26.,p.z);
      }else{
        smoke*=smoothstep(401.,577.,length(p.xy))*(1.-smoothstep(1510.,1690.,length(p.xy)));
        smoke*=1.-smoothstep(.93,.998,uv.z);
      }
      if(smoke>.002){
        float extinction=1.-exp(-smoke*densityM*stepM);
        float thin=1.-smoothstep(.357,.758,surface);
        float high=clamp(uv.z*1.57,0.,1.);
        vec3 color=scatter(mass,sa,thin,high,small,sea?1.:0.);
        float fog=1.-exp(-fade*max(q-(sea?26.:439.),0.));
        color=mix(color,mist,min(.81,fog));
        float weight=extinction*(1.-total.a);
        total+=vec4(color,1.)*weight;
      }
    }
    q+=stepM;
  }
  return total;
}
void main(){
  vec2 clip=vUv*2.-1.;
  vec3 ray=normalize(uForward+clip.x*uHoriz+clip.y*uUp);
  float sa=max(0.,dot(ray,uSunDir));
  vec3 bg=highDeck(ray,sa);
  vec3 mist=skyHaze(ray)+mix(vec3(.149,.101,.117),vec3(.047,.039,.093),uTide.x)
    +uSunColor*pow(sa,7.)*(.28-.156*uTide.x);
  vec3 start=rotateSky(uEye-vec3(0.,uCloudY,0.));
  vec3 d=rotateSky(ray);
  float j=fleck(gl_FragCoord.xy);
  float z=abs(d.z)<.0001?.0001:d.z;
  vec2 band=cylinder(start.xy,d.xy,1685.);
  float lo=max(0.,cylinder(start.xy,d.xy,404.).y);
  float hi=min(2940.,band.y);
  if(dot(start.xy,start.xy)>404.*404.)lo=0.;
  if(d.z>0.)hi=min(hi,(1210.-start.z)/z);
  if(d.z<0.)hi=min(hi,(-30.-start.z)/z);
  vec4 towers=castBank(start,d,lo,hi,sa,.14+j*.72,mist,false);
  vec4 bank=vec4(0.);
  if(d.z<0.||start.z<26.){
    float a=(25.-start.z)/z,b=(-39.-start.z)/z;
    float entry=max(0.,min(a,b)),exit=min(2100.,max(a,b));
    // In an almost horizontal view follow only the nearest rolling bank.
    exit=min(exit,entry+414.);
    if(entry<lo||towers.a<.98)bank=castBank(start,d,entry,exit,sa,.12+.76*j,mist,true);
    if(entry<lo){
      towers=bank+towers*(1.-bank.a);
    }else towers+=bank*(1.-towers.a);
    bg=mix(bg,mist,smoothstep(.0,.095,-d.z));
  }
  vec3 result=towers.rgb+bg*(1.-towers.a);
  gl_FragColor=vec4(result,1.-towers.a);
}`;
