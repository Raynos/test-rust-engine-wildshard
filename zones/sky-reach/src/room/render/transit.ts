/** Solar transit in the Reach. Curtains sit behind the ice clouds in
 * the volume pass. The thin ring and small stars resolve at display size. */
export const ANTISOLAR_ARC = /* glsl */ `
vec3 ribbons(vec3 d,float sa,float h){
  vec2 s=normalize(uSunDir.xz);
  vec2 xz=normalize(d.xz+vec2(.00001,0.));
  vec2 a=vec2(dot(s,xz),dot(vec2(-s.y,s.x),xz));
  float t=uTime*.037;
  // An unbroken band of wind around the world. Avoid an azimuth seam.
  vec2 q=vec2(a.x*a.x-a.y*a.y,2.*a.x*a.y);
  vec2 drift=.54*q+.26*a;
  vec4 eddy=texture(uCurl,vec3(drift*.74,t*.081));
  float bend=.113*a.y-.08*q.x+.183*(eddy.x-.48)+.031*sin(13.*q.y+2.3*eddy.g+t);
  float base=.385+bend;
  float u=h-base;
  float band=smoothstep(-.09,.009,u)*(1.-smoothstep(.011,.299,u));
  vec3 c=vec3(0.);
  if(band>0.){
    vec3 warp=vec3(drift+vec2(u*.116,t*.126),t*.019);
    vec4 f=texture(uCurl,warp*vec3(6.2,5.4,1.)+.4*eddy.z);
    vec4 w=texture(uCurl,warp*vec3(14.7,10.5,1.)+.063*f.y);
    float silk=pow(clamp(f.r*.6+w.b*.4,.0,1.),2.1);
    float fold=u-.031*f.g-.023*eddy.y;
    float hem=exp(-abs(fold)*52.);
    float lip=exp(-abs(fold+.027)*123.);
    float strias=.53+.42*smoothstep(.29,.73,w.r*.73+f.a*.27);
    vec3 dye=mix(vec3(.984,.165,.307),vec3(.133,.57,.81),smoothstep(-.4,.72,-a.x+a.y*.24));
    c=band*(.38+silk*1.54)*(.36+.8*strias)*
      (dye*(.12+.49*hem+.24*lip)+vec3(.51,.214,.437)*.094);
  }
  // Pepper-pink flank of the arch catching the far side of the sun.
  float flank=pow(sa,11.);
  return c+flank*(.48+.45*eddy.x)*vec3(.194,.074,.096);
}
`;

export const SKY_LIGHTS = /* glsl */ `
float pinHash(vec2 id){
  vec3 p=fract(id.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
vec3 lanternStars(vec3 ray,float width){
  // Stereographic projection stays conformal at the pole.
  vec2 uv=ray.xz*139./(1.+ray.y);
  vec2 id=floor(uv);
  float pick=pinHash(id);
  if(pick<.925)return vec3(0.);
  vec2 p=abs(fract(uv)-.17-.66*vec2(pinHash(id+7.7),pinHash(id+43.7)));
  float size=clamp(width*96.,.084,.202);
  float r=length(p);
  float flame=smoothstep(.982,.9999,pick);
  float dotStar=1.-smoothstep(.0,size*(.93+.44*flame),r);
  float crossStar=max(0.,1.-(1.8*r+13.2*min(p.x,p.y)));
  float amount=.44+.27*sin(53.*pick+uTime*(.38+.28*pinHash(id+19.)));
  vec3 tone=mix(vec3(.56,.78,1.14),vec3(1.27,.81,.53),pinHash(id+21.31));
  return tone*(.5+flame)*amount*(dotStar*2.1+crossStar*flame*1.8);
}

vec3 transit(vec3 ray,float sa,vec4 sky){
  float night=uTide.x;
  vec3 c=sky.rgb;
  float width=max(length(dFdx(ray)),length(dFdy(ray)));
  if(ray.y>.104 && sky.a>.016){
    c+=lanternStars(ray,width)*smoothstep(.11,.29,ray.y)*night*night*sky.a*sky.a;
  }
  if(sa<.936)return c;
  vec3 side=normalize(cross(uSunDir,vec3(0,1,0)));
  vec3 top=cross(side,uSunDir);
  vec2 p=vec2(dot(ray,side),dot(ray,top));
  vec2 offset=uTide.y*vec2(.967,-.255);
  float dist=length(p);
  float r=length(p-offset);
  float size=max(.00043,width*.81);
  float disc=1.-smoothstep(.02427-size,.02427+size,r);
  float sun=1.-smoothstep(.0251-size,.0251+size,dist);
  float edge=abs(r-.0248);
  float a=atan(p.y,p.x);
  float flicker=.62+.21*sin(23.*a+uTime*.29)+.17*cos(39.*a+uTime*.37)*cos(7.*a);
  float halo=pow(1.+abs(dist-.025)*17.,-2.27)*(.44+flicker);
  vec3 pearl=mix(vec3(.187,.086,.157),vec3(.034,.018,.085),night);
  pearl+=vec3(.72,.16,.117)*exp(-edge*260.);
  float shine=pow(sa,520.)*1.64+1.34*pow(sa,2230.);
  vec3 gold=mix(uSunColor,vec3(2.42,.913,.226),night);
  vec3 rim=gold*(8.1*sun+shine*(1.-.86*night));
  rim+=night*vec3(1.54,.494,.147)*halo*(1.-smoothstep(.108,.30,dist));
  vec3 front=mix(c+rim,pearl,disc*smoothstep(0.,.32,night));
  float ring=exp(-edge*679.)*(.78+.4*flicker)*night;
  front+=gold*ring*2.38*exp(-abs(dist-.025)*105.);
  return mix(c,front,sky.a);
}
`;
