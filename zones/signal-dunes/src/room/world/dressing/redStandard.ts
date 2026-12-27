// The Hollow Banner has an actual hole. From across the pass you can see
// the opposite wall (or the sun) through the same mark as the rider’s flag.
import * as THREE from 'three';
import { M, S, boulder, tubeGeo } from './kit.ts';
import type { Batch, Area } from './kit.ts';
import { mulberry32 } from '../../core/math.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { GATES, postSpacing } from '../trestles.ts';
import { plank } from './wreckWood.ts';
import { loomPanel } from './shelter.ts';
import { wide } from '../../../wide.ts';

const {sin,cos,abs,PI}=Math;
const wine=0x701924, madder=0xad2c1a, coal=0x241e27, straw=0xeab860, flax=0xffe1a4;
const yarn={surf:S.CLOTH,ground:null,double:true};
const cord={surf:S.WOOD,ground:null,color:0x9a6439,color2:0xd5a566,round:true};
const binding={surf:S.CLOTH,ground:null,color:0x4b2822,color2:0x9e3a1c,close:true};
type P=[number,number,number];

export function lashPost(b:Batch,x:number,y:number,z:number,r:number,turns=3,red=false){
  const n=turns*9;
  const tie=Array.from({length:n+1},(_,i)=>{
    const a=PI*2*i/9+1.4;
    const d=r+.003*cos(a+6*i);
    return new THREE.Vector3(x+d*cos(a),y+.026*i/9+.006*sin(a),z+d*sin(a));
  });
  const g=tubeGeo(tie,.015,5);
  b.add(g,null,red?binding:{...cord,close:true});
  g.dispose();
  const end=tie[n];
  b.beam(end.x,end.y,end.z,end.x+.02,y-.077,end.z+.046,.018,{...cord,close:true});
}

function dyedSheet(b:Batch,cols:number,rows:number,drop:number,cut:(u:number,v:number)=>P,
  dye:(u:number,v:number)=>number,light:(u:number,v:number)=>number,wind:number){
  const g=loomPanel(cols,rows,cut);
  const uv=g.attributes.uv, colors=new Float32Array(uv.count*3);
  const c=new THREE.Color();
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    c.setHex(dye(u,v)).multiplyScalar(light(u,v)).toArray(colors,i*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));
  b.add(g,null,{...yarn,shadowLevel:0,sway:(_,h)=>Math.min(1,Math.max(0,-h/drop))**1.3*wind});
  g.dispose();
}

const opening=[[.5,.165],[.765,.39],[.5,.615],[.235,.39],[.5,.165]];
const edge=[[.5,0],[1,0],[1,.5],[1,1],[.5,1],[0,1],[0,.5],[0,0],[.5,0]];
const warp=[straw,flax,coal,wine,madder,madder,wine,madder,coal,straw,wine];

/** Local origin at the middle of the rope. The four gores meet at
 * identical knots from the cut to the hem, including at reduced detail. */
export function hollowBanner(b:Batch,w:number,h:number,seed:number,wind=.39){
  for(let q=0;q<4;q++){
    const a=opening[q],z=opening[q+1];
    const cut=(u:number,v:number):P=>{
      const side=u<.5?0:1;
      const start=edge[q*2+side],end=edge[q*2+side+1],t=2*u-side;
      const depth=[0,.052,.11,.17,.34,.56,.68,.77,.834,.89,1][Math.round(v*10)];
      const at=(k:number)=>(a[k]*(1-u)+z[k]*u)*(1-depth)+depth*(start[k]*(1-t)+end[k]*t);
      const across=at(0),fall=at(1);
      const fold=sin(16*across+.72*fall+seed)+.39*cos(27*across+seed+fall*3.7);
      const tip=fall**7*(.175*abs(2*across-1)+.044*sin(62*across+seed)**6);
      return [w*(across-.5+.038*fold*fall**2+.045*sin(seed)*fall),
        -h*(fall-tip+.014*fold*fall),w*(.052*fold-.069*fall-.105*fall**3)];
    };
    dyedSheet(b,12,10,h,cut,(_,v)=>warp[Math.round(10*v)],
      (u,v)=>.8+.14*cos(15*u+q+2*v)+.12*sin(47*u+v*31+seed)+.1*v,wind);
  }
  for(let i=-2;i<=2;i++){
    const x=i*w*.212;
    b.beam(x,-.086,0,x,.043,.008,.014,{...cord,close:true});
    b.beam(x-.012,.027,.016,x+.017,-.058,-.042,.009,{...cord,close:true});
  }
}

/** Shorter strips flanking the uncut approach to a roof. */
export function gateRibbon(b:Batch,w:number,h:number,seed:number,colour=wine,wind=.4){
  const at=(u:number,v:number):P=>{
    const fold=sin(15*u+seed+v*.9)+.37*cos(38*u+seed+v*1.6);
    const hem=.14*v**6*(1-abs(2*u-1))+.105*v**8*sin(11*u+seed)**8;
    return [w*((u-.5)*(1-.08*v)+.062*v*sin(seed)),-h*(v-hem+.014*v*fold),
      .059*w*fold-.079*h*v*v+.063*v*sin(seed+v*4)];
  };
  dyedSheet(b,12,12,h,at,(u,v)=>{
    const i=Math.round(u*12),j=Math.round(v*12);
    if(i===0||i===12||j===0||j===12)return coal;
    if(i===1||i===11||j===10)return straw;
    return j<2?wine:colour;
  },(u,v)=>.74+.13*sin(u*27+seed+v*2)+.15*cos(u*13-v)+.19*v,wind);
}

const brass={surf:S.METAL,color:0xac6b35,color2:0xffc976,ground:null};
const iron={surf:S.METAL,color:0x352836,color2:0x705041,ground:null};
const timber={surf:S.WOOD,color:0x47261c,color2:0x865238,ground:null};
const cap={surf:S.WOOD,color:0x573326,color2:0xa76a42,ground:null};
const planks=[0x875432,0x70432d,0x925c3c,0x603b29,0x855a39];

/** The four legs and the roof use the existing hunt solid. The bright
 * rising ring sits on the grapple point shared by the two pass stages. */
export function stageDeck(b:Batch,h:number,rand:()=>number,pass=false){
  for(let i=0;i<12;i++){
    const x=-1.815+.33*i, reach=1.325+rand()*.06, skew=(rand()-.5)*.046;
    plank(b,[x-skew,h-.085,-reach],[x+skew,h-.085,reach],[0,1,0],.327,.17,planks[i%5],9183+i*43,i%5===2 ? .216 : 0);
    for(const z of [-.92,.92])b.cyl(x,h-.01,z,.027,.027,.024,{...iron,seg:6,close:true});
  }
  plank(b,[-2.024,h-.188,-1.396],[2.024,h-.188,-1.396],[0,0,-1],.233,.102,0x52271d,3314);
  const {halfWidth,halfDepth}=postSpacing;
  for(const side of [-1,1]){
    const x=halfWidth*side;
    for(const j of [-halfDepth,halfDepth]){
      lashPost(b,x,h-.54,j,.141,4,true);
      lashPost(b,x,.48+.077*side,j,.171,3);
      b.cyl(x,h+.344,j,.114,.133,.084,{...brass,seg:8});
      b.cyl(x,h+.408,j,.018,.106,.155,{...iron,seg:7});
    }
    b.beam(x,.41,-halfDepth,x,h-.273,halfDepth,.078,timber);
    b.beam(x,.41,halfDepth,x,h-.273,-halfDepth,.078,timber);
    b.beam(x,h-.95,-.92,x,h-.192,-1.447,.081,cap);
    if(pass)gateShoe(b,x,h);
    else if(side===1)b.beam(x,h-.789,-1.27,x,h-.216,-1.27,.024,iron);
  }
  for(let i=0;i<5;i++){
    const x=(i-2)*.748;
    const len=i===2?1.31:.43+rand()*.51;
    b.frame(x,h-.116,-1.44,PI,()=>{
      if(i===2)hollowBanner(b,.744,len,1.7,.24);
      else gateRibbon(b,.65,pass&&i===0?.28:len,i*.74,i%2===0?wine:madder,.23);
    });
  }
  const grip=new THREE.TorusGeometry(.134,.034,6,16);
  b.add(grip,M(0,h+.16,-.73),{...brass,glow:.105});
  grip.dispose();
  for(const s of [-1,1])b.beam(s*.19,h-.01,-.73,s*.082,h+.073,-.73,.043,brass);
  if(pass)gatePlate(b,h);
  else {
    oilLantern(b,1.63,h-1.217,-1.28,1.23,true);
    // Two indigo pennants and the little bells on the approach side.
    // Keep the central throw clear from both sides of the road.
    b.beam(-1.84,h-.19,1.32,1.84,h-.19,1.32,.068,cap);
    for(const side of [-1,1]){
      b.frame(side*1.37,h-.18,1.34,0,()=>gateRibbon(b,.68,1.09,side*1.6,0x176676,.22));
      for(let k=0;k<3;k++){
        const x=side*(.65+.12*k),y=h-.59-.086*(k%2);
        b.beam(x,h-.19,1.32,x,y,1.32,.014,cord);
        b.cyl(x,y-.13,1.32,.037,.076,.139,{...brass,seg:8});
        b.cyl(x,y-.16,1.32,.082,.082,.034,{...brass,seg:8});
        b.cyl(x,y-.186,1.32,.029,.021,.046,{...iron,seg:6});
      }
    }
  }
}

/** The old high line remains visible on the mesa. These lower ropes
 * span the real gap between the walls where the road bends into shade.
 * Keep the central hem above a mounted pass and outside the two throws. */
export function underGate(A:Area) {
  const b=A.props;
  const bed=A.h(190,-2);
  const span=(x:number,lo:number,hi:number,h:number,dip:number,main:boolean)=>{
    const pts:THREE.Vector3[]=[];
    const at=(u:number)=>new THREE.Vector3(x+.116*sin(PI*u),bed+h-dip*u*(1-u)*4+.58*u,lo+(hi-lo)*u);
    for(let j=0;j<=32;j++)pts.push(at(j/32));
    const rope=tubeGeo(pts,main ? .057 : .043,6);
    b.add(rope,null,{...cord,color:0x573929});
    rope.dispose();
    for(const i of [-2,-1,0,1,2]){
      const u=.5+i*.142,p=at(u);
      const half=main&&i===0?1.026:main ? .529 : .392;
      const riseA=at(u-half/(hi-lo)),riseB=at(u+half/(hi-lo));
      // A short wooden spreading bar, tied at both ends to the loaded catenary.
      const drop=Math.max(p.y-riseA.y,p.y-riseB.y,.045)+.237;
      b.beam(p.x,p.y-drop,p.z-half-.075,p.x,p.y-drop,p.z+half+.075,main ? .047 : .032,timber);
      for(const q of [riseA,riseB])b.beam(q.x,q.y+.02,q.z,p.x,p.y-drop-.034,q.z,.025,cord);
      b.frame(p.x,p.y-drop,p.z,PI/2,()=>{
        if(main&&i===0)hollowBanner(b,2.09,2.76,.39,.54);
        else gateRibbon(b,2*half,main?(i%2?1.85:2.12):1.37+.33*sin(i*1.42+2),i+2,
          i%2===0?wine:main?madder:0x492733,.48);
      });
    }
  };
  span(189.82,-7.71+wide.north,3.54+wide.south,9.93,1.24,true);
  span(183.64,-9.6+wide.north,2.68+wide.south,11.52,1.21,false);

  // Driven wall pins, doubled braces and an oil cup in each of the two
  // dark pockets between the stages. The lights use the campfire budget.
  const bracket=(x:number,z:number,sign:number,offset:number)=>{
    b.frame(x,bed+offset,z,sign>0?PI:0,()=>{
      b.beam(0,.12,.87,0,.12,-.8,.095,timber);
      b.beam(0,-.74,.8,0,.12,-.4,.077,cap);
      b.beam(0,.54,.28,0,-.72,.28,.116,timber);
      for(const h of [-.64,.42]){
        b.beam(0,h,.92,0,h,.12,.069,iron);
        b.cyl(0,h,.107,.103,.113,.047,{...brass,seg:7,rx:PI/2});
      }
      b.beam(0,.137,-.695,0,-.14,-.695,.024,iron);
      oilLantern(b,0,-.72,-.695,1.71,true);
      lashPost(b,0,.203,.28,.129,5,true);
      b.frame(.045,.04,-.242,PI/2,()=>gateRibbon(b,.36,1.09,4.6,wine,.16));
    });
  };
  bracket(188,.27+wide.south,-1,2.965);
  bracket(192,-5.55+wide.north,1,3.17);
  screeBanks(A);
  gateSpalls(A);
}

// Edges of the two talus skirts at wheel height. Surveyed at 1 m
// intervals starting at x = 178. Keep rubble out of the travelling line.
// A small independent stream leaves both the props and the sim untouched.
const toes = [
  [-7.53,-7.31,-7.04,-6.68,-6.49,-6.47,-6.19,-5.59,-5.42,-5.29,-4.73,-4.4,-4.41,
    -4.39,-4.12,-3.83,-3.85,-4.12,-4.52,-5.07,-5.80,-6.80,-7.36,-7.68,-8.15,-8.55,-9.33],
  [4.36,2.96,1.93,1.31,1.04,1.06,.89,.70,.52,.40,.01,-.27,-.23,
    -.14,-.06,-.08,-.06,.31,1.1,1.58,2.05,2.42,2.64,2.86,3.29,3.62,4.43]
];
function screeBanks(A: Area) {
  const rnd = mulberry32(61749);
  toes.forEach((edge, side) => {
    const outward = side === 0 ? -1 : 1;
    for (let i=.6; i<edge.length-1.6; i+=.38+1.1*rnd()) {
      const size = .088+.203*rnd()**1.5;
      const pieces = 3+Math.floor(rnd()*6);
      for (let j=0; j<pieces; j++) {
        const t = i+(.85*rnd()-.425)*(j?1:.15);
        const k = Math.floor(t), x = 178+t;
        const foot = edge[k]+(edge[k+1]-edge[k])*(t-k);
        const radius = j===0 ? size : .031+size*.55*rnd()**2;
        const z = foot + (side === 0 ? wide.north : wide.south) + outward*(j===0 ? .053 : .076-rnd()**2*.72);
        if (Math.abs(z+2) < 1.34+radius) continue;
        A.rocks.rock(x,z,radius,Math.floor(rnd()*8192),{
          detail: radius>.142 ? 3 : 2, tilt: rnd()-.5, sy: .45+.66*rnd(), sink: .08, collide: false
        });
      }
    }
  });
}

// Two larger, double-wicked cages hang from the ends of the road-facing
// beam. Keep their oil high and clear of the hem. Use the same lights on
// stone and cloth as on the faces passing between the two trestles.
function gateShoe(b:Batch,x:number,h:number){
  const z=-postSpacing.halfDepth;
  const y=h-.19;
  // The inner lamp tucks behind the short hem. Its mate sits on the
  // extended beam, clear of the shelf and the standing lash sightline.
  const arm=-1.3,hook=x<0?-1.36:2.12;
  const base=h-(x<0?1.04:.93);
  const cage={...iron,cutaway:true};
  b.beam(x,y,z,hook,y,arm,.105,{...cap,cutaway:true});
  b.beam(x,h-.98,z,hook,y,arm,.067,cage);
  b.beam(hook,y+.058,arm,hook,base+.346*1.51,arm,.023,cage);
  b.cyl(hook,y+.023,arm,.021,.061,.087,{...brass,seg:7,cutaway:true});
  oilLantern(b,hook,base,arm,1.51,true,3.58);

  // A socket of beaten iron set in a chipped stone shoe. The sloping
  // bank buries each rear post. The near sockets sit just above the road.
  b.cyl(x,-.19,z,.259,.321,.279,{surf:S.STONE,color:0x6d3523,color2:0xb57448,ao:.68,seg:7,ry:.32*x,ground:null});
  b.cyl(x,.077,z,.206,.251,.127,{...iron,seg:8});
  b.cyl(x,.186,z,.172,.204,.237,{...iron,seg:8});
  for(const v of [.139,.381]){
    b.cyl(x,v,z,v<.2?.24:.187,v<.2?.243:.193,.032,{...brass,seg:8});
  }
  for(let j=-1;j<=1;j++){
    const angle=j*PI/4;
    b.beam(x,.256,z,x+.214*sin(angle),.256,z-.214*cos(angle),.028,{...brass,round:true,close:true});
  }
}

// The course that carried the old barrier has split at either end.
// Set the long dimension into the bank and keep only a thin lip on
// the playable ground. No posts, footpaths or anchors move.
export function gateSpalls(a:Area){
  const rand=mulberry32(36908);
  for(const p of wide.on ? [] : GATES){
    const c=cos(p.yaw),s=sin(p.yaw);
    function stone(u:number,v:number,w:number,d:number,rise:number,turn:number){
      const x=p.x+c*u+s*v,z=p.z-s*u+c*v;
      const y=a.h(x,z);
      const g=boulder(Math.floor(rand()*9),w>.21?3:2,4.15);
      a.rocks.add(g,M(x,y-(w>.21?.045:.024),z,p.yaw+turn,.023-rand()*.095,(rand()-.5)*.172,[w,rise,d]));
    }
    for(const side of [-1,1]){
      const x=side*postSpacing.halfWidth;
      stone(x+side*.46,-1.145,.312,.266,.21,side*.29);
      stone(x+side*.36,-1.39,.21,.125,.143,-side*.2);
      stone(x-side*.394,-1.025,.203,.203,.119,.15);
      stone(x-side*.177,-1.235,.158,.103,.115,-.32);
      stone(x+side*1.18,-1.206,.408,.198,.136,-.065);
      for(let i=0;i<19;i++){
        const lateral=(rand()-.37)*2.58;
        const width=.035+rand()**2*.11;
        stone(x+side*lateral,-1.319-rand()**2*.63,width,width*(.38+.38*rand()),.028+.51*width,rand()*PI);
      }
    }
  }
}

// The ring is small in the approach shot. Spread its load to the
// posts on either side, carrying the open diamond into the top view.
function gatePlate(b:Batch,h:number){
  const q=-.73;
  const worn={surf:S.METAL,color:0x3c241e,color2:0x993927,ground:null};
  for(const side of [-1,1]){
    // The flat binding dives into the boards on the far side.
    const angle=side*.11;
    b.box(.87*side,h-.033,q-.096,1.52,.054,.162,{...iron,ry:angle});
    b.box(.87*side,h+.008,q-.096,1.51,.017,.086,{...worn,ry:angle});
    for(const j of [0,1,2,3]){
      const x=.48+j*.299;
      b.cyl(x*side,h+.022,q-.11*x,.019,.031,.013,{...brass,close:true,seg:6});
    }
    for(const z of [-postSpacing.halfDepth,postSpacing.halfDepth]){
      const x=side*postSpacing.halfWidth;
      b.cyl(x,h-.043,z,.206,.228,.069,{...iron,seg:7});
      b.cyl(x,h+.026,z,.129,.181,.027,{...brass,seg:7});
      b.cyl(x,h+.173,z,.133,.14,.043,{...worn,seg:7});
    }
  }
  b.cyl(0,h-.054,q,.387,.426,.082,{...iron,seg:4});
  b.cyl(0,h+.024,q,.341,.373,.011,{...brass,seg:4});
  b.cyl(0,h+.034,q,.284,.316,.006,{...worn,seg:4});
  for(const dir of [-1,1]){
    b.cyl(0,h+.039,q+dir*.193,.023,.031,.012,{...brass,seg:7});
  }
}
