// Heavy wool hangs over the shoulder, stitched to a narrow leather facing.
// The rider, stirrups and lashings all share the body's moving saddle frame.
import { R, hash, lerp, mixc, shadec } from './beastKit.ts';
import type { Skin, V3 } from './beastKit.ts';
import type { MountSkin, TackPalette } from './bridle.ts';
import { QB, spineSkin } from './quad.ts';
import type { QuadSpec } from './quad.ts';

const TWINE=0xb98b51, FLAX=0xe3c797, THREAD=0xe5ba65;
const COPPER=0xbd7b36, GOLD=0xe5ae50, NAVY=0x192f46;
const TAU=Math.PI*2;
type Profile=(z:number)=>[number,number,number];

export function travellingRug(g:MountSkin, body:QuadSpec, prof:Profile, T:TackPalette, war:boolean, packs:boolean) {
  const field=war?0x762121:mixc(T.field,0xab4320,.32);
  const selvedge=war?0x362126:NAVY;
  const dye=war?[0xab2721,0x862021,0xc28136]:[T.cushion,0xb34121,THREAD,NAVY];
  const cols=17, rows=29;
  for(const side of [-1,1]) {
    const anchor=(u:number,v:number)=>{
      const z=lerp(-.607,.689,u);
      const weights=spineSkin(body,z);
      const [y,w,h]=prof(z);
      const edge=Math.abs(2*u-1)**3;
      const hem=1.056+(war?-.068:packs?.09:0)+edge*.072+.015*Math.sin(23*u+side)+.008*Math.sin(39*u);
      const crest=y+h+.098+.092*Math.sin(Math.PI*u);
      const arc=Math.min(1,(1-v)*1.84)*Math.PI*.5;
      const roll=Math.cos(arc);
      const fall=Math.min(1,v/.457);
      const ribs=.013*Math.sin(u*46+v*4+side)+.006*Math.cos(u*71+v*2);
      const width=w+.027+.012*edge+(.063+.024*edge)*(1-fall)+ribs*(1-v);
      const x=side*Math.sin(arc)*width;
      const yy=lerp(hem,y+.137,fall)+roll*(crest-y-.137);
      const p:V3=[x,yy,z+.013*Math.sin(v*11+u*4)*(1-v)];
      return {p,skin:weights};
    };
    g.use('rug').textile(rows,cols,(i,j)=>{
      const u=i/(rows-1),v=j/(cols-1);
      const q=anchor(u,v);
      return {...q,col:field,shade:.81+.19*hash(i*3.712+j*.717)+.09*Math.sin(46*u+v*4+side)};
    });
    // Both faces of the turned hem share the edge. The knots come through
    // the facing rather than starting below the cloth.
    g.fine(()=>{
      g.use('weave').sheet(rows,4,(i,j)=>{
        const u=i/(rows-1),{p,skin}=anchor(u,0);
        p[0]+=side*[.011,.008,-.011,-.015][j];
        p[1]+=[.024,-.003,-.007,.026][j];
        return {p,col:j===1?THREAD:selvedge,skin};
      });
      for(const edge of [0,1]){
        const list=Array.from({length:cols},(_,i)=>anchor(edge,i/(cols-1)));
        g.use('weave').limb(list.map(t=>t.p),.009,.005,FLAX,i=>list[i].skin,{radial:5});
      }
      for(let i=0;i<14;i++){
        const u=(i+.5)/14;
        const {p:[x,y,z],skin}=anchor(u,0);
        const h=.082+.019*hash(i*3.52)+.019*(i%3===0?1:0);
        const x1=x+side*(.012+.015*hash(i*17.7)),z1=z+.021*hash(i+2);
        const col=dye[(i+(side>0?1:0))%dye.length];
        g.use('weave').limb([[x,y+.019,z],[x1,y-.021,z1]],.006,.009,TWINE,skin,{radial:5});
        g.tube([
          R([x1,y-.017,z1],.012,.012,selvedge,skin),
          R([x1,y-.038,z1],.018,.019,THREAD,skin),
          R([x1+side*.006,y-h+.024,z1+.01],.027,.028,col,skin),
          R([x1+side*.011,y-h,z1+.012],.021,.022,col,skin),
        ],{radial:7,cap1:.23,disp:(r,a)=>[0,r===3?.018*(hash(a+i)-.5):0,0]});
      }
    });
  }
}

function stirrup(g:MountSkin,s:number,leather:number){
  const skin=QB.body;
  // Sole of the travelling boot sits 70 mm below the ankle target.
  const z=-.19;
  const path:V3[]=[
    [s*.183,1.93,-.217],[s*.283,1.824,-.251],
    [s*.345,1.693,-.217],[s*.366,1.567,z],[s*.377,1.536,z],
  ];
  g.use('leather').limb(path,.029,.019,leather,skin,{radial:7,side:[0,0,1],squash:.38});
  const iron:V3[]=[[s*.377,1.556,z],[s*.337,1.508,z],[s*.332,1.414,z],
    [s*.352,1.381,z],[s*.46,1.381,z],[s*.48,1.393,z],[s*.484,1.442,z],
    [s*.472,1.496,z],[s*.425,1.545,z],[s*.377,1.556,z]];
  g.use('brass').limb(iron,.012,.012,COPPER,skin,{radial:6,side:[0,0,1],squash:.75});
  g.fine(()=>{
    g.limb([[s*.331,1.381,z],[s*.405,1.379,z],[s*.48,1.381,z]],.04,.04,GOLD,skin,
      {radial:8,squash:.31,side:[0,0,1]});
  });
}

function pannier(g:MountSkin,s:number,leather:number,war:boolean) {
  const bone=s<0?QB.bagL:QB.bagR;
  const umber=war?0x301a16:0x542e1a, edge=war?0x6d231f:0x84401f;
  const z=.335;
  // A separate folded lid rolls over the mouth. Ends of both straps
  // return to the rail above the swinging bag.
  g.use('leather').tube([
    R([s*.411,1.641,z],.06,.174,leather,bone,0,4),
    R([s*.426,1.591,z],.092,.202,umber,bone,0,5),
    R([s*.447,1.46,z+.012],.111,.216,umber,bone,0,5),
    R([s*.447,1.287,z+.02],.119,.217,umber,bone,0,5),
    R([s*.435,1.217,z+.014],.108,.21,edge,bone,0,5),
    R([s*.413,1.18,z+.016],.083,.173,leather,bone,0,4),
  ],{radial:16,side:[1,0,0],cap0:.14,cap1:.19,
    disp:(i,a)=>[s*.004*Math.sin(7*a+i),.009*Math.cos(3*a+i),.003*Math.cos(i*2+a)]});
  const path=[[.334,1.573],[.36,1.661],[.469,1.689],[.541,1.639],
    [.573,1.571],[.58,1.49],[.582,1.414]];
  const flap=(r:number,u:number):V3=>{
    const [x,y]=path[r];
    const end=u**6;
    return [s*(x-.026*end+.004*Math.cos(9*u+r)), y+.019*u*u-.038*(1-end)*((r/6)**4)-.022*end,
      z+.223*u+.009*r/6];
  };
  g.use('leather').sheet(7,15,(i,j)=>({
    p:flap(i,j/7-1),col:i===6?leather:edge,skin:bone,
    shade:(.79+.23*hash(i*31.3+j*7.3))*(j===3||j===11?.59:1),
  }));
  for(const t of [-1,1]){
    const at=z+.13*t;
    const toss:Skin=[QB.body,bone,.46];
    g.use('leather').limb([[s*.167,1.95,at-.034],[s*.241,1.907,at],
      [s*.317,1.796,at],[s*.361,1.645,at]],.024,.023,leather,
      j=>j===0?QB.body:j===3?bone:toss,{radial:6,side:[0,0,1],squash:.3});
    g.fine(()=>{
      const lane=path.map((_,i)=>{
        const p=flap(i,.61*t);
        p[0]+=s*.011;
        p[1]+=.009;
        return p;
      });
      lane.push([s*.59,1.371,at+.012],[s*.575,1.339,at+.016],[s*.566,1.303,at+.016]);
      g.use('leather').limb(lane,.023,.016,leather,bone,{radial:7,side:[0,0,1],squash:.34});
      const band:V3[]=[];
      for(let i=0;i<=12;i++)band.push([s*.598,1.388+.029*Math.cos(i*TAU/12),at+.011+.031*Math.sin(i*TAU/12)]);
      g.use('brass').limb(band,.005,.005,GOLD,bone,{radial:5,side:[1,0,0]});
      g.limb([[s*.599,1.359,at+.01],[s*.604,1.394,at+.01]],.004,.003,COPPER,bone,{radial:5});
      g.blob([s*.597,1.47,at+.009],.009,.012,.012,COPPER,bone,7,4);
      const fold=path.map((_,i)=>flap(i,t));
      g.use('leather').limb(fold,.008,.005,umber,bone,{radial:5,col1:TWINE});
      for(const j of [0,1]){
        g.use('brass').blob([s*.582,1.351-j*.02,at+.016],.003,.004,.004,0x26170c,bone,5,3);
      }
      // Return piping goes across the bag under the turned hem.
      const seam:V3[]=[];
      for(let i=0;i<11;i++){
        const angle=i*Math.PI/10;
        seam.push([s*(.45+.116*Math.cos(angle)),1.427+.217*Math.sin(angle),
          z+t*(.197+.02*Math.cos(angle*2))]);
      }
      g.use('leather').limb(seam,.008,.007,leather,bone,{radial:5});
    });
  }
  g.fine(()=>{
    const welt=Array.from({length:21},(_,i)=>flap(6,i/10-1));
    g.use('weave').limb(welt,.005,.005,TWINE,bone,{radial:5});
    for(let i=0;i<21;i++){
      const k=i/10-1;
      const [x,y,w]=flap(6,k);
      g.use('weave').limb([[x+s*.004,y+.017,w-.005],[x+s*.005,y+.017,w+.005]],.0025,.0025,
        FLAX,bone,{radial:4});
    }
    g.use('leather').blob([s*.579,1.504,z+.013],.012,.057,.055,umber,bone,12,6);
    g.use('brass').blob([s*.59,1.504,z+.013],.011,.045,.046,COPPER,bone,12,6);
    g.use('leather').blob([s*.601,1.504,z+.013],.005,.034,.035,leather,bone,10,4);
    g.use('brass').blob([s*.606,1.504,z+.013],.004,.017,.016,GOLD,bone,8,5);
  });
}

function bedroll(g:MountSkin, T:TackPalette, leather:number, war:boolean) {
  const core=QB.body, z=.618;
  const yarn=war?0x4d2824:mixc(T.field,0x7b291b,.47);
  const center=(x:number)=>1.997-.026*(x/.362)**2;
  const radius=(x:number)=>.113-.016*Math.exp(-((Math.abs(x)-.231)**2)/.00059);
  const rings=Array.from({length:27},(_,i)=>{
    const x=(i/26-.5)*.704,r=radius(x);
    return R([x,center(x),z],r,r*.952,i===0||i===26?shadec(yarn,.17):yarn,core);
  });
  g.use('carpet').tube(rings,{radial:18,side:[0,0,1],cap0:.018,cap1:.018});
  for(const s of [-1,1]){
    // The spiral end is recessed under an uneven rolled lip.
    g.fine(()=>{
      const turns:V3[]=[];
      for(let i=0;i<=48;i++){
        const t=i/48, a=TAU*t*3.21+1.14;
        const r=.016+.085*t+.002*Math.sin(a*4.623);
        turns.push([s*(.354+.003*Math.sin(a*.63)+t*t*.004),center(.35)+.93*r*Math.sin(a),z+r*Math.cos(a)]);
      }
      g.use('weave').limb(turns,.008,.015,shadec(yarn,.46),core,{radial:6,side:[1,0,0],
        col1:mixc(yarn,T.tassel,.086),squash:.84,shade:(i,a)=>.72+.27*hash(i+18*Math.sin(a))});
      const rim=turns.slice(33).map(([x,y,z]):V3=>[x+s*.012,y,z]);
      g.limb(rim,.002,.003,mixc(yarn,T.tassel,.24),core,{radial:5});
    });
    {
      const x=.229;
      const cord:V3[]=[];
      const anchorY=center(x);
      for(let i=0;i<=19;i++){
        const a=i*TAU/19;
        cord.push([s*x,anchorY+.101*Math.sin(a),z+.106*Math.cos(a)]);
      }
      g.use('leather').limb(cord,.022,.022,leather,core,{radial:6,squash:.39,side:[1,0,0]});
      g.fine(()=>{
        g.use('brass').limb([[s*(x-.024),anchorY,z+.112],[s*(x+.024),anchorY,z+.112]],.01,.01,COPPER,core,{radial:6});
        g.use('leather').limb([[s*x,anchorY-.011,z+.112],[s*x,anchorY-.062,z+.098],[s*x,anchorY-.097,z+.066],[s*x,anchorY-.119,z+.031]],
          .018,.014,leather,core,{radial:6,squash:.31,side:[1,0,0]});
      });
      g.use('leather').limb([[s*x,anchorY-.09,z+.045],[s*.203,1.85,.55],[s*.163,1.867,.406],[s*.109,2.124,.467]],
        .029,.024,leather,core,{radial:6,squash:.43,side:[1,0,0]});
    }
  }
}

/** A low saddle with a raised rear rail. The centre of the padding still
 * bears the seat at 2.05 m. All the edge work is outside the sitting area. */
function saddle(g:MountSkin,T:TackPalette,leather:number,war:boolean) {
  const skin=QB.body;
  const wood=war?0x361a14:0x4f2916;
  const cloth=mixc(T.cushion,0x39241b,.18);
  const welt=mixc(cloth,0x110d16,.6);
  const seam=[
    [.5,1.86,.14,.05],[.411,1.893,.212,.091],
    [.33,1.913,.257,.105],[.20,1.926,.273,.119],
    [.1,1.93,.28,.125],[-.16,1.93,.27,.12],
    [-.3,1.913,.24,.109],[-.398,1.889,.196,.088],[-.46,1.86,.12,.044],
  ];
  g.use('weave').tube(seam.map(([z,y,w,h])=>R([0,y,z],w,h,cloth,skin,0,2.44)),{
    radial:16,cap0:.4,cap1:.4,
    shade:(i,a)=>.74+.16*hash(i*7.21+a*3.27)+.15*Math.sin(a),
    color:(_i,a)=>Math.abs(Math.sin(a))<.2?welt:null,
  });
  g.fine(()=>{
    for(const s of [-1,1]){
      const edge=(lift:number,nudge:number)=>seam.map(([z,y,w,h]):V3=>[s*(w+nudge),y+lift*h,z]);
      g.use('leather').limb(edge(-.23,-.012),.017,.022,wood,skin,{radial:6,squash:1.2,side:[1,0,0]});
      g.use('weave').limb(edge(.026,.001),.007,.009,war?0x883421:TWINE,skin,{radial:6});
      g.limb(edge(.132,-.002),.003,.005,FLAX,skin,{radial:5});
      g.limb(edge(.185,-.003),.004,.008,welt,skin,{radial:5});
      // A sling holds the forward panel of the pad against the saddle.
      const strip:V3[]=[[s*.197,1.889,-.398],[s*.2,1.928,-.398],[s*.171,1.957,-.399],
        [s*.105,1.979,-.4],[s*.039,1.984,-.4]];
      g.use('leather').limb(strip,.032,.025,leather,skin,{radial:6,side:[0,0,1],squash:.34});
      g.use('brass').blob([s*.205,1.918,-.399],.008,.014,.014,GOLD,skin,7,4);
    }
  });

  g.use('leather').tube([
    R([0,1.9,-.4],.065,.056,wood,skin), R([0,2.007,-.431],.053,.052,wood,skin),
    R([0,2.142,-.458],.039,.034,leather,skin), R([0,2.25,-.448],.031,.032,leather,skin),
    R([0,2.307,-.441],.039,.044,wood,skin),
  ],{side:[1,0,0],radial:10,cap1:.17});
  g.use('brass').blob([0,2.329,-.44],.047,.036,.047,war?0x535058:COPPER,skin,10,5);
  g.use('leather').limb([[0,1.9,.4],[0,2.08,.48],[0,2.171,.47]],.05,.03,wood,skin,{radial:8});
  g.limb([[-.128,2.121,.47],[0,2.171,.47],[.128,2.121,.47]],.026,.026,wood,skin,{radial:7,side:[0,0,1]});
  g.fine(()=>{
    for(const [y,z,r] of [[2.282,-.444,.042],[2.154,-.456,.043],[2.06,-.442,.055]]){
      g.use('brass').tube([R([0,y-.009,z],r,r,COPPER,skin),
        R([0,y,z],r+.003,r+.003,GOLD,skin),R([0,y+.009,z],r,r,COPPER,skin)],
        {side:[1,0,0],radial:12,cap0:-1,cap1:-1});
    }
    const grip:V3[]=[];
    for(let i=0;i<=60;i++){
      const t=i/60,r=.037-.004*t,a=t*TAU*6;
      grip.push([Math.cos(a)*r,2.158+.117*t,-.457+t*.014+Math.sin(a)*r]);
    }
    g.use('weave').limb(grip,.009,.01,war?0x59191a:TWINE,skin,{radial:5,col1:leather});
  });
}

export function travelKit(g:MountSkin,T:TackPalette,leather:number,war:boolean) {
  for(const side of [-1,1]) {
    stirrup(g,side,leather);
    pannier(g,side,leather,war);
  }
  saddle(g,T,leather,war);
  bedroll(g,T,leather,war);
}
