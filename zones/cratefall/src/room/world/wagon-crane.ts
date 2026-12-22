import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText } from './props.ts';

type Point = [number, number, number];
const pi = Math.PI;
const steel = { color:0x68766e,layer:T.METAL,uvScale:.70,col:false };
const edge = { ...steel,color:0x92988a };
const cast = { ...steel,color:0x484d49 };
const bronze = { ...steel,color:0x998865 };
const rope = { color:0x726b58,layer:T.CANVAS,uvScale:.77,col:false };
const stone = { color:0xa59d88,layer:T.FREESTONE,uvScale:.81,col:true };
const oak = { color:0x87725a,layer:T.TIMBER,uvScale:.72,col:false };

// The fixed pin is in the southwest machinery well. Positive reach on the
// slewing carriage points towards the uncovered northern receiving bay.
export const WAGON_CRANE = {
  x:-4.40, z:8.50, turn:25.60, reach:20.30, sheave:37.10,
  wagonAngle:1.17, bedAngle:1.49, wagonTop:1.48, bedTop:.88,
  parked:29.20, panelX:-4.43, panelZ:-8.75,
};

export function landingPoint(angle: number): [number,number] {
  const c=WAGON_CRANE;
  return [c.x+Math.cos(angle)*c.reach,c.z-Math.sin(angle)*c.reach];
}

function pin(g: Geo, at: Point, radius: number, width: number, tone=bronze) {
  g.cyl(radius,radius,width,16,{...tone,at,rot:[pi/2,0,0]});
}

function mast(g: Geo) {
  const c=WAGON_CRANE;
  const levels=[
    {y:1.52,x:1.83,z:2.19},{y:8.64,x:1.66,z:1.92},
    {y:16.33,x:1.39,z:1.54},{y:23.90,x:1.08,z:1.24},
  ];
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    const x=sx*levels[0].x,z=sz*levels[0].z;
    g.box(1.24,.30,1.45,{...stone,at:[x,.24,z],bevel:.045});
    g.box(1.03,.82,1.16,{...stone,at:[x,.80,z],bevel:.031,color:0x989381});
    g.box(1.13,.19,1.26,{...stone,at:[x,1.305,z],bevel:.034,color:0xb7ad96});
    g.box(.92,.12,1.03,{...cast,at:[x,1.46,z],col:true});
    for(const dx of [-.33,.33])for(const dz of [-.39,.39])
      g.cyl(.054,.064,.075,6,{...bronze,at:[x+dx,1.54,z+dz]});
    for(let i=1;i<levels.length;i++){
      const a=levels[i-1],b=levels[i];
      const foot:Point=[sx*a.x,a.y,sz*a.z], head:Point=[sx*b.x,b.y,sz*b.z];
      g.beam(foot,head,.35,.41,{...steel,col:true});
      for(const offset of [-.182,.182])
        g.beam([foot[0]+offset,foot[1],foot[2]],[head[0]+offset,head[1],head[2]],.065,.49,edge);
    }
  }
  for(let i=1;i<levels.length;i++){
    const a=levels[i-1],b=levels[i];
    for(const side of [-1,1]){
      g.beam([-b.x,b.y,side*b.z],[b.x,b.y,side*b.z],.26,.34,steel);
      g.beam([side*b.x,b.y,-b.z],[side*b.x,b.y,b.z],.26,.34,steel);
      g.beam([-a.x,a.y,side*a.z],[b.x,b.y,side*b.z],.20,.23,{...steel,col:true});
      g.beam([side*a.x,a.y,a.z],[side*b.x,b.y,-b.z],.20,.23,{...steel,col:true});
      g.beam([a.x,a.y,side*a.z],[-b.x,b.y,side*b.z],.10,.085,bronze);
      g.beam([side*a.x,a.y,-a.z],[side*b.x,b.y,b.z],.10,.085,bronze);
      for(const sx of [-1,1])
        g.box(.52,.64,.13,{...cast,at:[sx*b.x,b.y-.07,side*(b.z+.18)],bevel:.04});
    }
  }
  for(const x of [-1.08,1.08])g.box(.54,.58,3.60,{...steel,at:[x,24.15,0],col:true});
  for(const z of [-1.19,0,1.19])g.box(3.45,.33,.54,{...cast,at:[0,24.52,z],col:true});
  g.cylUp(1.88,1.66,.23,28,{...steel,at:[0,24.68,0],col:true});
  g.cylUp(1.68,1.73,.17,28,{...edge,at:[0,24.91,0],col:true});
  for(let i=0;i<10;i++){
    const a=i*pi/5;
    g.at(1.50*Math.sin(a),25.21,1.50*Math.cos(a),a,()=>{
      pin(g,[0,0,0],.136,.29,bronze);
      g.box(.39,.28,.065,{...cast,at:[0,-.03,.181],bevel:.040});
    });
  }
  g.cylUp(1.78,1.75,.24,28,{...steel,at:[0,c.turn-.28,0],col:true});
}

function receivingWagon(g: Geo) {
  const deck=WAGON_CRANE.wagonTop;
  for(const x of [-.83,.83]){
    for(const z of [-1.23,1.23]){
      g.cyl(.35,.35,.16,16,{...cast,col:true,at:[x,.64,z],rot:[0,0,pi/2]});
      g.cyl(.39,.39,.043,16,{...steel,at:[x-Math.sign(x)*.08,.64,z],rot:[0,0,pi/2]});
      g.box(.23,.28,.39,{...cast,at:[x,.74,z],bevel:.045});
    }
    g.box(.22,.34,3.64,{...steel,col:true,at:[x,1.02,0]});
  }
  for(const z of [-1.23,1.23])g.cyl(.09,.09,2.01,12,{...edge,at:[0,.64,z],rot:[0,0,pi/2]});
  for(const z of [-1.52,0,1.52])g.box(2.57,.19,.28,{...cast,at:[0,1.20,z]});
  for(let i=0;i<8;i++)g.box(2.62,.185,.438,{...oak,at:[0,deck-.093,(i-3.5)*.445],bevel:.015});
  for(const x of [-1.30,1.30])g.box(.080,.20,3.59,{...steel,at:[x,deck-.11,0]});
  g.colBox(2.69,.185,3.57,{at:[0,deck-.093,0]});

}

function settingBed(g: Geo) {
  for(const z of [-1.04,1.04]){
    g.box(2.83,.45,.75,{...stone,at:[0,.325,z],bevel:.048});
    g.box(2.69,.15,.85,{...stone,at:[0,.625,z],color:0xb5b09a,bevel:.022});
    g.box(2.76,.18,.71,{...oak,at:[0,WAGON_CRANE.bedTop-.09,z],col:true});
    for(const x of [-1.20,1.20])g.box(.075,.19,.75,{...cast,at:[x,.774,z]});
  }
}

/** A fitter can reach the deck from the wheelwright's floor while the
 * travelling block is high. Its landing bears on the east-wall sill. */
function inspectionStair(g: Geo, x: number, z: number) {
  const w=1.14, top=WAGON_CRANE.wagonTop, start=z+4.25, tread=.35, count=7;
  const landing=start-count*tread, end=z-1.53, rise=(top-.10)/count;
  for(let i=0;i<count;i++){
    const y=.10+(i+1)*rise, zz=start-(i+.5)*tread;
    g.box(w,.116,tread+.006,{...oak,at:[x,y-.058,zz],bevel:.014,col:true});
    g.box(w+.016,.06,.055,{...edge,at:[x,y-.031,zz+tread/2-.014]});
  }
  for(const side of [-1,1]){
    const xx=x+side*(w*.5-.075);
    g.beam([xx,.135,start+.04],[xx,top-.11,landing],.14,.22,{...steel,col:true});
    g.box(.16,.21,landing-end+.18,{...steel,at:[xx,top-.185,(landing+end)/2]});
  }
  const boards=9;
  for(let i=0;i<boards;i++){
    const d=(landing-end)/boards;
    g.box(w,.146,d-.011,{...oak,at:[x,top-.073,landing-(i+.5)*d],bevel:.010,col:true});
  }
  const inner=x-w*.5, outer=x+w*.5;
  for(const zz of [landing+.026,z-.17,end+.075]){
    g.box(.14,.53,.28,{...cast,at:[6.44,top-.45,zz],bevel:.023});
    g.beam([6.44,top-.21,zz],[inner+.045,top-.21,zz],.14,.18,steel);
    g.beam([6.42,.70,zz],[inner+.10,top-.23,zz],.11,.13,steel);
  }
  // Leave the long west edge clear where the flatbed meets the landing.
  for(const [zz,y] of [[start-.15,.10+rise],[landing,top],[end+.03,top]]){
    g.box(.083,.94,.083,{...steel,at:[outer-.050,y+.45,zz],col:true});
    g.box(.165,.06,.17,{...cast,at:[outer-.050,y+.028,zz]});
  }
  const xx=outer-.050;
  g.beam([xx,.10+rise+.91,start-.15],[xx,top+.91,landing],.080,.080,edge);
  g.beam([xx,top+.91,landing],[xx,top+.91,end-.03],.080,.080,edge);
  g.box(.081,.93,.081,{...steel,at:[inner+.032,top+.445,end+.03],col:true});
  g.box(w,.075,.075,{...edge,at:[x,top+.91,end+.03],col:true});
  g.box(w,.095,.064,{...steel,at:[x,top+.056,end+.03],col:true});
}

function controls(g: Geo) {
  g.box(.69,.18,.64,{...stone,at:[0,.19,0],bevel:.035});
  g.cylUp(.20,.29,.70,12,{...steel,at:[0,.28,0],col:true});
  g.box(.77,.40,.45,{...cast,at:[0,1.12,0],bevel:.045,col:true});
  g.box(.70,.047,.41,{...edge,at:[0,1.34,0],rot:[.12,0,0]});
  for(const x of [-.21,.21]){
    g.box(.09,.07,.26,{...cast,at:[x,1.37,0],bevel:.013});
    g.beam([x,1.37,.02],[x,1.64,-.105],.044,.044,bronze);
    pin(g,[x,1.64,-.105],.067,.10,cast);
  }
  g.at(0,1.10,.237,0,()=>pixelText(g,'LIFT',.026,{color:0xd6cfae,depth:.012}));
}

export function buildWagonCrane(g: Geo) {
  const c=WAGON_CRANE;
  g.at(c.x,0,c.z,0,()=>mast(g));
  const [wx,wz]=landingPoint(c.wagonAngle),[bx,bz]=landingPoint(c.bedAngle);
  g.at(wx,0,wz,0,()=>receivingWagon(g));
  inspectionStair(g,wx+1.91,wz);
  g.at(bx,0,bz,0,()=>settingBed(g));
  g.at(c.panelX,0,c.panelZ,0,()=>controls(g));
}

/** The crane turns on the low bearing. Its pin-connected compression jib
 * flattens towards the load, with two independent flanges and transverse stays. */
export function craneCarriage(g: Geo) {
  const c=WAGON_CRANE, deck=.77;
  for(const z of [-1.25,1.25]){
    g.box(7.42,.48,.28,{...steel,at:[-1.36,.22,z]});
    g.box(7.50,.10,.46,{...edge,at:[-1.36,.48,z]});
  }
  for(const x of [-4.76,-2.50,-.32,2.03])g.box(.34,.28,3.37,{...cast,at:[x,.45,0]});
  g.box(7.60,.14,3.42,{...steel,col:true,at:[-1.35,deck-.13,0],layer:T.PLATE});
  // Kentledge lies behind both hoisting drums. The stay pins land on the frame
  // beyond the stack, so the bricks aren't carrying the tension in the ties.
  for(let k=0;k<5;k++)g.box(1.80-k*.06,.35,2.80-k*.045,{...cast,
    at:[-3.58,deck+.10+k*.365,0],col:true,bevel:.060,color:k%2?0x67665c:0x5a5e56});
  for(const z of [-1.16,1.16]){
    g.beam([-4.75,deck,z],[-2.05,8.05,z*.65],.29,.29,{...steel,col:true});
    g.beam([.58,deck,z],[-2.05,8.05,z*.65],.36,.38,{...steel,col:true});
    g.beam([-2.05,8.05,z*.65],[13.01,11.86,z*.54],.095,.105,bronze);
    g.beam([-2.05,8.05,z*.65],[6.48,9.74,z*.74],.105,.12,bronze);
    g.beam([-1.65,1.42,z],[.78,1.42,z],.17,.21,edge);
    g.box(.46,1.14,.24,{...cast,at:[.75,1.14,z],bevel:.085});
  }
  pin(g,[-2.05,8.05,0],.30,2.06,edge);
  pin(g,[.75,1.42,0],.31,2.92,bronze);
  // Values below are metres above the turntable at each pinned web station.
  const stations=[
    [.75,1.42,2.32,1.16],[2.54,3.73,6.56,1.10],[4.38,5.64,8.44,.99],
    [6.48,7.27,9.74,.86],[9.38,8.93,10.95,.75],[13.01,10.25,11.86,.60],
    [16.76,11.10,12.22,.46],[c.reach,11.50,12.15,.33],
  ];
  for(const side of [-1,1]){
    for(let i=1;i<stations.length;i++){
      const a=stations[i-1],b=stations[i],z0=side*a[3],z1=side*b[3];
      g.beam([a[0],a[1],z0],[b[0],b[1],z1],.23,.28,{...steel,col:true});
      g.beam([a[0],a[2],z0],[b[0],b[2],z1],.23,.24,{...edge,col:true});
      const foot:Point=i%2?[a[0],a[1],z0]:[a[0],a[2],z0], head:Point=i%2?[b[0],b[2],z1]:[b[0],b[1],z1];
      g.beam(foot,head,.134,.16,steel);
      g.beam([b[0],b[1],z1],[b[0],b[2],z1],.13,.17,cast);
      for(const y of [b[1],b[2]])pin(g,[b[0],y,z1+side*.075],.16,.13,cast);
    }
  }
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i];
    g.beam([b[0],b[2],-b[3]],[b[0],b[2],b[3]],.14,.16,steel);
    g.beam([a[0],a[2],-a[3]],[b[0],b[2],b[3]],.08,.09,edge);
  }
  for(const z of [-.27,.27]) {
    pin(g,[c.reach,c.sheave-c.turn,z],.50,.25,cast);
    for(const dz of [-.139,.139])pin(g,[c.reach,c.sheave-c.turn,z+dz],.54,.04,edge);
    g.tube([[-1.74,2.12,z],[2.54,6.82,z],[6.48,10.02,z],[13.01,12.14,z],
      [16.76,12.49,z],[c.reach,12.03,z]],.054,6,{...rope,curve:false,div:5});
  }
  pin(g,[c.reach,c.sheave-c.turn,0],.145,1.20,bronze);
  // Drum journals and a narrow shelter for the motor. Its open side exposes
  // the running lines to the operator on the outside gallery.
  for(const z of [-.95,.95]){
    g.box(.47,.83,.25,{...steel,at:[-1.73,1.18,z],bevel:.045});
    pin(g,[-1.73,1.70,z],.23,.34,bronze);
  }
  for(const x of [-2.63,-.64])for(const z of [-1.52,-.43])
    g.box(.105,2.36,.105,{...steel,at:[x,1.90,z]});
  g.box(2.29,.78,1.26,{...steel,at:[-1.64,1.11,-1],layer:T.PLATE});
  g.box(2.39,.14,1.52,{...steel,col:true,at:[-1.64,3.16,-1],rot:[-.075,0,0],color:0x767766});
  for(const x of [-4.85,-2.87,-.76,1.68])g.box(.07,1.04,.07,{...steel,at:[x,1.20,1.62]});
  for(const y of [1.08,1.69])g.box(6.54,.067,.067,{...edge,at:[-1.59,y,1.62]});
}

export function windingDrum(g: Geo) {
  pin(g,[0,0,0],.135,2.30,edge);
  for(const z of [-.42,.42]){
    pin(g,[0,0,z],.36,.72,cast);
    for(const dz of [-.37,.37])pin(g,[0,0,z+dz],.425,.064,edge);
    const turns:Point[]=[];
    for(let i=0;i<=48;i++){const a=i*pi/4;turns.push([.367*Math.cos(a),.367*Math.sin(a),z-.31+i*.62/48]);}
    g.tube(turns,.030,5,{...rope,curve:false,div:48});
  }
}

/** Wheel tyres travel flat on a timber skid. The y origin lies on its feet.
 * The two bogies and their bight are part of the moving block and tackle. */
export function castingLoad(g: Geo) {
  for(const z of [-.80,.80])g.box(2.43,.19,.25,{...oak,at:[0,.095,z],bevel:.025});
  for(let k=0;k<6;k++)g.box(.372,.16,2.08,{...oak,at:[(k-2.5)*.39,.27,0],bevel:.015});
  for(let i=0;i<3;i++){
    const y=.35+i*.26,r=.95-i*.035;
    g.lathe([[r-.18,y],[r,y],[r+.028,y+.05],[r+.02,y+.21],[r-.17,y+.23],[r-.18,y]],32,
      {...cast,color:i%2?0x7b7a6d:0x636a65});
  }
  for(const z of [-.80,.80]){
    g.box(2.56,.17,.19,{...steel,at:[0,1.23,z],color:0xa48252});
    for(const side of [-1,1]){
      g.box(.12,1.17,.11,{...bronze,at:[side*1.19,.665,z]});
      g.beam([side*1.19,1.30,z],[side*.15,2.65,side*.14],.068,.076,rope);
    }
  }
  for(const z of [-.27,.27]){
    for(const dz of [-.15,.15])g.box(.38,.56,.078,{...steel,at:[0,2.68,z+dz],bevel:.065});
    pin(g,[0,2.82,z],.175,.25,edge);
  }
  pin(g,[0,2.60,0],.13,.73,bronze);
}
