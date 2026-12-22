// Flared nostril, folded lower lip, creased cheek and cupped ears.
// The eye, upper lid and lash fringe sit on separate moving surfaces.
import { hash, mixc } from './beastKit.ts';
import type { shadec, RigDef, Skin, V3 } from './beastKit.ts';
import type { MountSkin } from './bridle.ts';
import { QB } from './quad.ts';

export interface Coat {back:number; belly:number; dark:number; foot:number}
export const lidBone=QB.bagR+1;
const HEAD=QB.head, JAW=QB.jaw;
const TAU=2*Math.PI;
const LIP=0x432a24, LASH=0x201717;
type HeadProfile=[number,number,number,number];

// Distance forward, upper and lower profiles, half breadth.
const skull:HeadProfile[]=[
  [1.091,2.26,2.23,.019],[1.11,2.308,2.189,.058],
  [1.155,2.345,2.159,.088],[1.199,2.365,2.137,.1],
  [1.247,2.368,2.133,.103],[1.29,2.361,2.137,.098],
  [1.326,2.344,2.144,.092],[1.359,2.335,2.149,.085],
  [1.405,2.323,2.157,.078],[1.453,2.308,2.159,.074],
  [1.499,2.295,2.136,.073],[1.54,2.279,2.122,.077],
  [1.567,2.27,2.114,.082],[1.61,2.253,2.109,.083],
  [1.641,2.228,2.106,.072],[1.658,2.2,2.11,.059],
  [1.673,2.177,2.118,.041],[1.682,2.148,2.126,.021],
  [1.686,2.141,2.136,.003],
];
const chin:HeadProfile[]=[
  [1.2,2.219,2.154,.062],[1.242,2.208,2.124,.087],
  [1.29,2.198,2.109,.088],[1.346,2.188,2.101,.075],
  [1.427,2.184,2.097,.063],[1.492,2.165,2.092,.061],
  [1.534,2.157,2.081,.065],[1.58,2.14,2.073,.067],
  [1.619,2.133,2.075,.06],[1.644,2.125,2.085,.047],
  [1.658,2.112,2.095,.027],[1.665,2.108,2.106,.003],
];

export function head(g:MountSkin,C:Coat,rig:RigDef,helmet:boolean){
  const lid=rig.bone('lash veil',HEAD,[0,2.276,-1.314]);
  if(lid!==lidBone)throw Error('Mount head must come after the ears');
  const hair=mixc(C.dark,C.back,.33), nose=mixc(C.dark,LIP,.48);
  const body=(profiles:HeadProfile[],jaw:boolean)=>{
    g.use('coat').sheet(profiles.length,23,(i,j)=>{
      const [z,top,bottom,w]=profiles[i],a=TAU*(j/22-.25);
      const y=(Math.sin(a)+1)*.5;
      const lip=Math.max(0,z-1.52)/.166;
      const width=Math.cos(a)*w*(1+.075*Math.sin(2*a-.3)+lip*.09);
      const x=width*(1-.076*Math.sin(a));
      const fold=lip*(1-Math.abs(Math.cos(a)))**8;
      const col=jaw?mixc(C.belly,nose,.54*lip+Math.pow(y,5)*.48):
        mixc(mixc(C.back,C.belly,(1-y)**2*.7),nose,.55*lip+.2*y*lip);
      const p:V3=[x,bottom+(top-bottom)*y,-z+.013*fold];
      return {p,col,skin:jaw?JAW:HEAD,shade:(.925+.101*hash(i*23.13+j%22))*
        (jaw?1-.44*y:.94+.068*y-.11*fold)};
    });
  };
  body(skull,false);
  body(chin,true);
  // Throat behind the lips, skinned across the opening. No daylight
  // running from the tear duct to the hinge when the animal chews.
  g.use('leather').tube(chin.slice(1,-2).map(([z,top,,w])=>({
    p:[0,top-.011,-z],rx:w*.78,ry:.022,skin:[HEAD,JAW,.5],col:0x402326,
  })),{radial:12,cap0:.1,cap1:.1,side:[1,0,0]});
  for(const s of [-1,1]){
    g.use('coat').blob([s*.058,2.219,-1.268],.041,.078,.099,mixc(C.belly,C.back,.77),HEAD,11,7);
    g.fine(()=>{
      // The mouth turns up at the corner and closes before the chin.
      g.use('leather').limb([[s*.065,2.152,-1.493],[s*.069,2.14,-1.534],[s*.07,2.125,-1.575],
        [s*.063,2.115,-1.612],[s*.041,2.11,-1.643],[s*.004,2.109,-1.661]],.0015,.0036,LIP,
        [HEAD,JAW,.38],{radial:5,side:[1,0,0]});
      g.use('coat').limb([[s*.062,2.144,-1.448],[s*.066,2.122,-1.522],[s*.065,2.107,-1.573],
        [s*.051,2.098,-1.626],[s*.018,2.103,-1.653]],.007,.006,mixc(C.belly,hair,.5),JAW,{radial:7});
      const noseEdge:V3[]=[[s*.069,2.218,-1.584],[s*.073,2.222,-1.59],[s*.074,2.216,-1.605],
        [s*.069,2.206,-1.631],[s*.047,2.193,-1.658],[s*.021,2.176,-1.669]];
      g.limb(noseEdge,.011,.003,hair,HEAD,{radial:8,col1:nose});
      g.use('leather').limb(noseEdge.map(([x,y,z])=>[x+s*.006,y-.005,z] as V3),
        .008,.002,LASH,HEAD,{radial:6,squash:.58,side:[1,0,0]});
      g.use('coat').limb(noseEdge.map(([x,y,z])=>[x+s*.007,y+.006,z+.002] as V3),
        .007,.002,mixc(C.belly,hair,.43),HEAD,{radial:6});
    });
    eye(g,C,s);
    ear(g,C,s);
  }
  if(!helmet){
    // Broken crown of stiff hair above the eyes.
    g.fine(()=>{
      for(let j=0;j<24;j++) {
        const x=.093*(hash(j*4.2)-.5),z=-1.206+.101*(hash(j*4.61)-.5);
        const len=.014+.027*hash(j+21);
        g.use('coat').limb([[x,2.346,z],[x*.86,2.354+len*.61,z+.017],
          [x*.79,2.351+len,z+.023+.035*hash(j)]],.013,.001,hair,HEAD,
          {col1:mixc(C.belly,C.back,hash(j*.6)),radial:4,squash:.59});
      }
    });
  }
}

function eye(g:MountSkin,C:Coat,s:number){
  const z=-1.311,y=2.278;
  const brow=mixc(C.back,C.belly,.23);
  g.use('coat').blob([s*.087,y+.006,z],.027,.042,.06,mixc(C.dark,C.back,.15),HEAD,13,8);
  g.blob([s*.091,y+.029,z+.003],.022,.024,.058,brow,HEAD,11,6);
  g.use('glass').blob([s*.104,y,z],.016,.018,.028,0x372016,HEAD,14,9);
  g.fine(()=>{
    g.blob([s*.118,y,z-.001],.0026,.009,.014,0x100c0d,HEAD,11,7);
    // Lids meet just below the centre of the eyeball. Keep the corners
    // attached to the skull whilst the rim and lashes descend together.
    const rim=(t:number,upper:boolean,h:number):V3=>{
      const open=(1-t*t);
      const lift=upper?.0126:-.0135;
      const x=.098-.016*t*t+(.025-h*.02)*open;
      return [s*(x+.008*Math.sin(Math.PI*h)),
        y+.004*t+lift*(open+1.81*h),z+.041*t*(1+.33*h)];
    };
    for(const upper of [false,true]){
      g.use('coat').sheet(6,17,(i,j)=>{
        const h=i/5,t=j/8-1;
        const skin:Skin=upper?[HEAD,lidBone,(1-t*t)*(1-h)]:HEAD;
        const col=i===0?LASH:i===1?C.dark:i<=3&&upper?brow:C.back;
        return {p:rim(t,upper,h),col,skin,shade:i===1?.67:.92+.12*hash(j*7.11)};
      });
    }
    // The fringe follows the moving rim. Shorter toward the tear duct.
    for(let i=0;i<18;i++){
      const t=(i/17-.5)*1.81;
      const [x,yy,zz]=rim(t,true,.01);
      const len=(.014+.009*hash(i+5))*(.98-t*t*.55);
      const v:Skin=[HEAD,lidBone,1-t*t];
      g.use('leather').fan([[x,yy-.001,zz-.002],[x,yy+.001,zz+.002],
        [x+s*len,yy-.004+.007*hash(i*3.1),zz+.006*t]],LASH,v,{col1:0x372016});
    }
  });
}

function ear(g:MountSkin,C:Coat,s:number){
  const bone=s<0?QB.earL:QB.earR;
  // A rounded cup with the rim rolled forward and a darker, hollow centre.
  const xy=[[.071,2.293,-1.171,.016],[.084,2.317,-1.169,.027],[.111,2.353,-1.164,.038],
    [.139,2.379,-1.151,.037],[.158,2.394,-1.138,.026],[.171,2.4,-1.126,.009],[.172,2.4,-1.125,.002]];
  g.use('coat').sheet(xy.length,15,(i,j)=>{
    const [x,y,z,w]=xy[i],a=(j/14)*TAU;
    const u=Math.cos(a),v=Math.sin(a);
    const inner=v<-.4;
    const col=inner?mixc(C.dark,LIP,.65):v<.1?C.belly:C.back;
    const zz=v<0?.012*v+.017*(v**4):.023*v;
    const p:V3=[(x+u*w*.71)*s,2.303+(y-2.303)*.84-u*w*.76,z+zz*(w/.037)];
    return {p,col,skin:i===0?[HEAD,bone,.45]:bone,shade:inner?.6+.28*u*u:.92};
  });
}
