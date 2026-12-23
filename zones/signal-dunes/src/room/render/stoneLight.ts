// Dressed stone of the Undercroft. A room's strongest light and its
// diffuse field are evaluated on the tessellated masonry. Hammer marks,
// cut edges, moving reflections and the lantern resolve per pixel.
import { ports } from './galleryLight.ts';
export const stoneLight = /* glsl */ `
precision highp float;
${ports}
uniform sampler2D uNoiseTex;
uniform float uTime, uGlass;
uniform vec3 uLantern, uLanternCol;
uniform vec4 uBell, uDais;
uniform vec3 uPillars[4];
uniform vec4 uSource, uSeal;
uniform vec3 uFacing;
uniform vec3 uNote;
uniform vec4 uChime[13];
uniform float uQuiet;
#ifdef HANGING_CHIMES
  uniform float uCut;
#endif
varying vec3 vW, vN, vLight, vRay;
varying float vMat, vShade;

float coin(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float bell(vec2 p,float size) { return exp(-dot(p,p)/max(.0001,size)); }
float gleam(vec3 n, vec3 eye, vec3 lamp, float power) {
  vec3 h=eye+lamp;
  return pow(clamp(dot(n,h)*inversesqrt(max(dot(h,h),.00001)),0.,1.),power);
}

// Direction and distance to the nearest cut, including a small chip in
// the corner. Subpixel bevels collapse to the average value of the cut.
vec3 ashlar(vec2 q, vec2 span, float chip, out vec2 id, out vec2 f) {
  vec2 u=q/span;
  u.x+=.5*mod(floor(u.y),2.);
  id=floor(u);
  f=(fract(u)-.5)*span;
  vec2 margin=span*.5-abs(f);
  bool narrow=margin.x<margin.y;
  vec2 face=narrow?vec2(sign(f.x),0.):vec2(0.,sign(f.y));
  float d=min(margin.x,margin.y);
  float corner=(margin.x+margin.y-.052*chip)*.7071;
  if(corner<d) { face=sign(f)*.7071; d=corner; }
  return vec3(face,d);
}
float cut(float x,float r,float px) {
  return 1.-smoothstep(max(.0,r-px*.5),r+max(.001,px*.5),abs(x));
}

void main() {
  vec3 n=normalize(vN);
  vec3 an=abs(n);
  int m=int(vMat+.5);
  bool horizontal=an.y>.66;
  vec3 across=horizontal||an.z>an.x?vec3(1.,0.,0.):vec3(0.,0.,1.);
  vec3 up=horizontal?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec2 uv=vec2(dot(vW,across),dot(vW,up));
  if(m>=9)uv+=vec2(vW.z*.23,vW.x*.15);
  vec2 footprint=fwidth(uv);
  float px=max(footprint.x,footprint.y);
  float nearFade=1.-smoothstep(.055,.235,px);
  vec4 vein=texture2D(uNoiseTex,uv*.127+3.56);
  vec2 grainAxis=mat2(.857,-.516,.516,.857)*uv;
  vec4 spall=texture2D(uNoiseTex,grainAxis*.731+vein.bg*.244);
  vec4 grit=texture2D(uNoiseTex,(uv+vein.rg*.312)*3.413+spall.rg*.229);
  vec4 sand=texture2D(uNoiseTex,grainAxis*9.917+vein.rb*.174);
  float cloud=vein.b*.65+spall.g*.35;
  float gritK=(grit.b-.5)*1.14+(sand.g-.5)*.85;
  float age=clamp((vein.r-.42)*1.43+(spall.r-.47)*1.34+gritK*.58+.39,0.,1.);
  float chip=smoothstep(.49,.71,spall.b+gritK*.32);
  float polish=smoothstep(.37,.64,cloud+gritK*.27);
  vec2 tooth=(grit.rg-.5)*.45+(sand.ba-.5)*.29+(spall.ga-.5)*.145;
  float grain=clamp(1.+gritK*.85+(spall.a-.5)*.71+(vein.a-.5)*.69,.32,1.46);
  float patina=smoothstep(.38,.69,vein.g*.37+spall.r*.63+gritK*.23);
  vec3 gilt=mix(vec3(.51,.246,.067),vec3(.95,.66,.29),polish);
  vec3 verdigris=mix(vec3(.096,.124,.135),vec3(.085,.264,.24),spall.a);
  vec3 eye=normalize(cameraPosition-vW);
  float dist=length(cameraPosition-vW);
  float rough=.62, spec=.08, ao=1., reveal=0.;
  vec3 metal=vec3(1.);
  vec3 extra=vec3(0.);
  vec3 albedo;
  vec2 bump=tooth;
  float footY=vW.y-uDais.y;
  float vault=1.-smoothstep(11.,18.,footY);
  float tall=smoothstep(0.,.51,footY);
  vec3 sun=normalize(vec3(-.52,.84,-.28));

  if(m==0||m==1||m==5||m==6||m==7) {
    bool flag=m==1&&horizontal;
    bool painting=m==5;
    bool carving=m==1;
    vec2 size=painting?vec2(1.5,1.):carving?vec2(1.28,.82):horizontal?vec2(1.78,1.2):vec2(2.12,1.14);
    vec2 id,f;
    vec3 seam=ashlar(uv+(spall.bg-.5)*.037+tooth*.024,size,chip,id,f);
    float roll=coin(id+8.5), dice=coin(id-16.5);
    float cutD=seam.z-chip*.023-smoothstep(.83,.98,age)*.012;
    float joint=smoothstep(-.001-.27*px,.032+px*.28,cutD);
    float bevel=smoothstep(-.01,.012,cutD)*(1.-smoothstep(.01,.051,cutD));
    float wear=1.-smoothstep(.016,.073,cutD);
    // The years of polishing end before the grout. A dry drift lies
    // against it in the upper halls. Black flags stay polished below.
    float tilt=(dice-.5)*.064;
    bump=tooth*(flag?.55:.84)+vec2(tilt,(roll-.5)*.061);
    bump+=seam.xy*bevel*.68*nearFade;
    float stock=clamp(roll*.4+.27*cloud+.33*age,0.,1.);
    albedo=mix(vec3(.107,.115,.134),vec3(.304,.239,.171),stock);
    if(carving||painting) {
      albedo=mix(vec3(.055,.062,.071),vec3(.206,.177,.147),stock);
      float field=smoothstep(.25,.66,age);
      albedo=mix(albedo,vec3(.079,.105,.115),field*.36);
      rough=mix(.57,.23,polish);
      spec=(.17+.27*polish)*(.38+.62*joint);
      if(painting){
        albedo*=.77;
        float band=mod(floor(footY/3.),2.);
        vec3 lapis=mix(vec3(.038,.055,.125),vec3(.205,.074,.032),band);
        albedo=mix(albedo,lapis,(1.-age)*.62);
        // Wash running down the vertical stone.
        float wash=texture2D(uNoiseTex,uv*vec2(2.,.106)+vein.gb*.08).a;
        albedo*=.77+.48*wash;
        spec*=.31;
      }
      // A sparse repeated mark left by the masons. Four cuts contain
      // a fifth. Inlays stay dull when the fight draws a lane over them.
      if(flag){
        float r=length(f);
        float sx=abs(f.x), sy=abs(f.y);
        float stamp=max(cut(r-.109,.009,px),cut(sx,.009,px)*step(sy,.26));
        stamp=max(stamp,cut(sx+sy-.216,.007,px)*step(sx,.118));
        float key=step(.72,dice)*stamp*nearFade*smoothstep(.18,.58,age);
        float border=cut(cutD-.07,.006,px)*smoothstep(.51,.55,age);
        reveal=.63*max(key,.43*border*nearFade);
        albedo=mix(albedo,gilt,reveal*.82);
        spec+=.39*reveal;
        metal=mix(metal,vec3(1.,.59,.217),reveal);
        extra+=vec3(.163,.08,.028)*reveal*(.18+.82*uGlass);
      }
    } else if(horizontal&&n.y>0.) {
      float drift=smoothstep(.62,.81,cloud+chip*.097+wear*.17);
      albedo=mix(albedo,vec3(.52,.382,.235),drift*.83);
      spec=.101+.119*polish;
    }
    if(m==6)albedo*=.58;
    if(m==7)albedo*=.91;
    albedo=mix(albedo,vec3(.37,.263,.18),wear*.45*age);
    ao=(.28+.72*joint)*(.79+.21*smoothstep(.035,.13,cutD));
    ao=mix(ao,1.,smoothstep(.19,.56,px));
  } else if(m==2) {
    float rip=sin(uv.x*9.1+vein.r*6.+spall.g*.6);
    albedo=vec3(.58,.418,.282)*(.9+.1*rip);
  } else if(m==3||m==9) {
    // Worn bronze and needle-thin gilding. Pitting collects at the
    // throat of each bell, away from the polished lip.
    float old=smoothstep(.12,.97,patina+.24*gritK)*(m==3?.86:.56);
    metal=mix(vec3(1.,.64,.30),vec3(.46,.8,.74),old);
    albedo=mix(gilt*(m==3?.52:1.04),verdigris,old);
    spec=mix(.84,1.3,polish)*(1.-old*.74);
    rough=.51-.26*polish;
    bump*=.49;
    reveal=m==3?.15:.37;
    if(vW.z>175.06&&vW.y< -73.95) {
      float ruin=smoothstep(.51,.76,spall.g+gritK*.27+.06*vein.g);
      spec*=.61*(1.-.86*ruin);
      albedo=mix(albedo*.72,verdigris*.68,ruin);
      reveal*=1.-ruin;
    }
  } else if(m==4) {
    // Silvered cutting planes crossing a much darker transparent core.
    // The internal bands travel on independent axes seen through each
    // facet. A conducting pillar takes the hue and seat of the real note.
    vec3 q=normalize(reflect(-eye,n));
    vec2 axis=vec2(vW.x*.78-vW.z*.622,vW.y);
    float rim=pow(1.-clamp(dot(n,eye),.0,1.),2.);
    vec2 curl=axis*vec2(1.13,.048)+q.xy*vec2(.086,.12);
    vec3 cloudA=texture2D(uNoiseTex,curl-vec2(0.,uTime*.014)).rgb;
    float inner=texture2D(uNoiseTex,axis*vec2(.617,.213)+q.xy*.24).b;
    float cutLine=texture2D(uNoiseTex,curl*vec2(5.7,.88)).a;
    float vein=abs(cloudA.g-.63+(inner-.5)*.38);
    float net=cut(vein,.019,px*.54)*nearFade;
    float stria=smoothstep(.566,.811,cutLine);
    float streak=clamp(cloudA.r*.37+cloudA.b*.34+inner*.34,.0,1.);
    float pulse=.86+.14*sin(uTime*1.68+vW.y*.8);
    float path=pow(max(.0,q.y*.52+.48),7.);
    float core=1.-smoothstep(.15,.72,distance(vW.xz,uDais.xz));
    albedo=vec3(.033,.122,.115);
    extra=mix(vec3(.013,.056,.069),vec3(.084,.43,.42),streak*streak);
    extra*=(.71+1.33*uGlass*pulse)*(.55+.84*rim+path*1.3);
    extra+=vec3(.43,1.23,1.21)*(.25*net+.17*stria+.62*rim+.37*path);
    extra+=vec3(.42,1.52,1.19)*core*(.46+.65*streak+.62*stria);
    float play=1.-smoothstep(1.36,1.56,distance(vW.xz,uSource.xy));
    extra+=play*uSource.z*uNote*(.39+.57*streak+stria*1.63)*(.4+.6*uSource.w);
    extra*=1.-.73*uQuiet;
    spec=.72; rough=.184; bump*=.19;
  } else if(m>=32){
    int place=clamp(m-32,0,PORTS-1);
    vec3 a=vW-uFoot[place].xyz;
    vec4 slope=uSlant[place];
    vec2 f=(a.xz-a.y*slope.xy)/slope.zw;
    float u=abs(fract((f.x*.76+f.y*.44)*3.57)-.5);
    float aperture=smoothstep(.056,.126,u)*(1.-smoothstep(.688,.786,length(f)));
    albedo=mix(vec3(.034,.026,.018),gilt,.195);
    spec=.52;
    bump*=.25;
    extra=uLeak[place]*aperture*(.94+.35*grain)*(1.-.61*uQuiet);
  } else if(m==31) {
    albedo=mix(vec3(.017,.105,.48),vec3(.016,.37,.89),polish);
    extra=vec3(.009,.117,.514)*(.81+gritK*.62)+vec3(.23,.49,.63)*chip;
    bump*=.45;
    rough=.85;
  } else if(m==15||m==30) {
    vec2 lines=vec2(vW.x,vW.y+.984*vW.z);
    vec2 fibre=sin(lines*vec2(571.,419.));
    float lint= clamp(.5+.21*gritK+.26*spall.r+.12*fibre.x*fibre.y*nearFade,0.,1.);
    albedo=mix(vec3(.066,.103,.164),vec3(.166,.261,.33),lint);
    if(m==15){
      float repeatX=abs(fract(lines.x*.65)-.5);
      float hem=1.-smoothstep(.049,.059,abs(repeatX-.307));
      float thread=1.-smoothstep(.008,.021,abs(repeatX-.412));
      float pick=abs(fract(lines.y*6.8)-.5)*.042;
      float cut=1.-smoothstep(.009,.018,abs(repeatX-.305)-pick);
      albedo=mix(albedo,vec3(.77,.127,.056),hem);
      albedo=mix(albedo,vec3(.84,.53,.277),max(thread,cut));
    }else{
      albedo=vec3(.792,.603,.359)*(.59+.49*lint);
      albedo*=1.-.57*step(.444,abs(vW.x-33.));
    }
    bump*=.67;
    rough=.91;
    spec=.026;
  } else if(m>=16) {
    vec4 note=uChime[clamp(m-16,0,12)];
    albedo=mix(vec3(.005,.021,.031),note.rgb,.187);
    rough=.296;
    spec=.52;
    bump*=.215;
    extra=note.rgb*(.39+note.w*2.14)*(.664+.53*polish);
  } else if(m==14) {
    float strand=sin(vW.y*93.+(vW.x+vW.z)*18.+gritK*3.);
    albedo=mix(vec3(.24,.126,.058),vec3(.808,.591,.311),.42+.19*strand+.29*polish);
    bump*=1.67;
    rough=.87;
  } else if(m==8) {
    float strip=texture2D(uNoiseTex,uv*vec2(2.91,.275)).r;
    albedo=mix(vec3(.134,.066,.035),vec3(.315,.16,.088),strip);
  } else if(m==10||m==11||m==12||m==13) {
    // Enamel under copper lines. Frosting and lime grow through the
    // failed fired surface and into the recesses of the bas-relief.
    albedo=m==10?vec3(.031,.076,.198):m==11?vec3(.275,.084,.04):m==12?vec3(.023,.025,.03):vec3(.105,.261,.232);
    albedo=mix(albedo,vec3(.281,.209,.153),(m==12?.064:.64)*age*age);
    spec=(m==12?.01:.13+.17*polish);
    rough=.39;
  } else {
    albedo=vec3(.056,.04,.032);
  }

  n=normalize(n+across*bump.x+up*bump.y);
  vec3 L=uLantern-vW;
  float dl=length(L);
  vec3 lamp=L/max(dl,.001);
  float intensity=max(0.,1.-dl/18.)/(1.+dl*dl*.069);
  vec3 torch=uLanternCol*intensity;
  float nv=clamp(dot(n,eye),0.,1.);
  float fres=pow(1.-nv,3.);
  vec3 dominant=vRay/max(length(vRay),.001);
  vec3 gain=vLight*vec3(.831,.776,.64)*(1.-.364*uQuiet*vault);
  vec3 bounce=vec3(.041,.051,.066)+vault*vec3(.029,.026,.016);
  vec3 fill=bounce+gain*(.66+.55*max(0.,dot(n,dominant)))+torch*(.19+.81*max(0.,dot(n,lamp)));
  float power=mix(223.,32.,rough);
  vec3 glints=torch*gleam(n,eye,lamp,power)+gain*gleam(n,eye,dominant,power)*.84;
  for(int j=0;j<PORTS;j++){
    vec4 base=uFoot[j],slope=uSlant[j];
    vec3 a=vW-base.xyz;
    if(a.y<-.25||a.y>base.w)continue;
    vec2 f=(a.xz-slope.xy*a.y)/slope.zw;
    if(dot(f,f)>=1.)continue;
    vec3 dir=normalize(vec3(slope.x,1.,slope.y));
    vec3 key=grille(f,a.y/base.w)*uLeak[j]*(1.-.63*uQuiet);
    float e=max(0.,dot(n,dir));
    fill+=key*(.163+.756*e);
    glints+=key*gleam(n,eye,dir,power*.73)*.74;
  }
  vec2 dp=vW.xz-uDais.xz;
  if(vault>.001){
    // Light leaks through a slit in the gallery. A broader shaft grazes
    // the inscription and thins at the two wings of the wall.
    vec2 shaft=dp-sun.xz/sun.y*(footY-5.);
    float stripe=bell(shaft*vec2(.63,1.),22.);
    float rib=bell((shaft+vec2(5.,-.8))*vec2(1.,.63),5.);
    float band=bell((vW.xz-uDais.xz-vec2(1.,3.))*vec2(.46,1.),29.);
    vec3 gold=vec3(.49,.372,.218)*(.71*band+stripe*.47+rib*.42);
    fill+=gold*vault*(.42+.73*max(dot(n,sun),.0));
    glints+=gold*gleam(n,eye,sun,power*.56);
    float rim=1.-smoothstep(.0,.55,abs(footY));
    if(horizontal&&n.y>0.&&rim>.0) {
      // Mirror only sources on the visible side of the stone. The lobe
      // widens where pitting breaks up the flag and ends at its bevel.
      vec3 ray=reflect(-eye,n);
      float luster=(.25+.88*polish)*(.16+.84*ao);
      vec3 reflected=vec3(0.);
      for(int j=0;j<5;j++) {
        vec3 p=j==4?uDais.xyz:uPillars[min(3,j)];
        vec2 to=p.xz-vW.xz;
        float d=length(to);
        float along=max(0.,dot(ray.xz,to)/max(.12,dot(ray.xz,ray.xz)));
        float diff=length(to-ray.xz*along);
        float high=along*ray.y;
        float radius=j==4?.16:1.15;
        float w=radius+.22+rough*.17*along;
        float fade=smoothstep(.38,1.4,high)*(1.-smoothstep(j==4?5.1:12.,j==4?7.:16.,high));
        fade/=1.+.008*d*d;
        float streak=fade*exp(-diff*diff/(w*w));
        reflected+=vec3(.43,1.,.93)*streak*(j==4?1.:.22);
        float toe=abs(d-radius);
        ao*=.37+.63*smoothstep(.0,.5,d-(j==4?.52:radius));
        fill+=vec3(.085,.32,.32)*exp(-toe*.97)*(.34+.66*uGlass);
      }
      if(uSeal.w>0. && uFacing.z>0.){
        vec3 delta=uSeal.xyz-vW;
        // Mirror the current wrist in the local chipped stone. The
        // letter itself dissolves before the wider rim and the spill.
        float view=dot(ray.xz,uFacing.xy);
        float reach=dot(delta.xz,uFacing.xy)/min(-.08,view);
        if(view<-.08 && reach>0.){
          float radius=length(delta-ray*reach);
          float blur=.085+rough*(.18+.047*reach);
          float ring=exp(-pow(abs(radius-uSeal.w)/blur,2.));
          float centre=exp(-radius*radius/(.74*blur+.101));
          float smear=(.77*ring+.63*centre)*pow(max(0.,-view),.43);
          extra+=uNote*uFacing.z*luster*smear/(1.+.038*reach*reach);
        }
        float d2=dot(delta,delta);
        fill+=uNote*uFacing.z*(.75/(1.+d2))*max(0.,dot(n,normalize(delta)));
      }
      glints+=reflected*luster*(.13+fres*2.5)*(.7+.5*uGlass)*(1.-.7*uQuiet);
      float heel=length(dp+vec2(.0,2.));
      ao*=.21+.79*smoothstep(.51,1.54,heel);
      ao*=.31+.69*smoothstep(0.,1.23,abs(vW.z-175.4));
    }
    if(!horizontal&&footY<1.)ao*=.44+.56*tall;
  }
  float feet=1.-smoothstep(.02,1.26,abs(L.y-1.5));
  float shadow=(1.-.76*feet*bell(L.xz,.164))*(1.-.43*feet*bell(L.xz-vec2(-.15,.16),.59));
  if(uBell.w>.001) {
    vec2 q=vW.xz-uBell.xz;
    vec2 away=normalize(uBell.xz-uDais.xz+vec2(.0001));
    float close=1.-smoothstep(.09,1.02,abs(vW.y-uBell.y));
    float occl=max(.92*bell(q,1.25),.50*bell(q-away*.97,2.08));
    occl=max(occl,.92*(1.-smoothstep(.39,1.08,length(q))));
    shadow*=1.-occl*close*uBell.w;
  }
  ao*=mix(1.,shadow,horizontal?1.:.08);
  ao*=vShade;
  vec3 col=albedo*grain*fill+spec*metal*(glints*(1.+.83*fres)+bounce*(.09+fres*.54));
  col+=reveal*vec3(.094,.056,.023)*(.18+.82*grain);
  col=col*ao+extra*mix(1.,ao,.54);
  float mist=1.-exp(-dist*.011);
  col=mix(col,vec3(.014,.019,.024),mist);
  #ifdef HANGING_CHIMES
    // Cut the continuous beam locally. The casting and its glow each
    // yield as a whole. One screen sample covers all nested surfaces.
    float hide=uCut;
    if(uCut<0.) {
      vec3 sight=uLantern-cameraPosition;
      float reach=length(sight);
      vec3 axis=sight/max(reach,.001);
      float depth=dot(vW-cameraPosition,axis);
      float radial=length(vW-cameraPosition-axis*depth);
      float behind=1.-smoothstep(reach-.76,reach-.05,depth);
      hide=max(1.-smoothstep(.83,1.8,dist),behind*(1.-smoothstep(.69,1.29,radial)));
    }
    float grainAtPixel=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
    if(grainAtPixel<hide)discard;
  #endif
  gl_FragColor=vec4(max(vec3(.0),col),1.);
}`;
