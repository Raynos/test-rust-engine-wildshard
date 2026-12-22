import type { Group } from 'three';
import { signalLeg } from '../../game/data/journey.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, beam, ease, hemp, panel, redwood } from '../kitewick/craft.ts';
import { turbine } from '../rootvault/controls.ts';
import type { Zone } from '../zone.ts';
import { bronze, enamel, gilt, ink, light, marble, night, slate, verde } from './palette.ts';
import type { Temple } from './palette.ts';
import { organPipe } from './spires.ts';
import { signalWing } from './signalWing.ts';

/** All five prompts settle after the island collision meshes are built.
 * Mount the controls beside the final standing spots, facing the player. */
function mount(z:Zone,id:string,dx:number,dz:number,stand:Group):void {
  stand.name=id+' • stand';
  stand.visible=false;
  z.onBind.push(()=>{
    const p=z.h.sites.interactable(id)?.pos;
    if(!p)return;
    const x=p.x+dx,d=p.z+dz;
    const floor=z.h.physics.groundY(x,d,p.y+1.27,4.41);
    stand.position.set(x,floor??p.y,d);
    stand.rotation.y=Math.atan2(-dx,-dz);
    stand.visible=true;
  });
}

function base(b:MeshBuilder,style:Temple):void {
  b.cyl(.389,.485,.829,8,slate,0,-.617,0);
  b.cyl(.338,.427,.144,8,marble,0,.193,0);
  b.cyl(.279,.341,.122,8,bronze,0,.332,0);
  b.cyl(.161,.204,.677,8,ink[style],0,.448,0);
  b.cyl(.234,.146,.122,8,gilt,0,1.096,0);
  const end=detail(b,'near');
  b.cyl(.195,.212,.051,8,enamel[style],0,.664,0);
  b.cyl(.209,.214,.027,8,bronze,0,.716,0);
  b.cyl(.179,.191,.063,8,gilt,0,.948,0);
  for(const s of SIDES){
    b.beam(V(s*.321,.251,.053),V(s*.141,.641,.087),.067,bronze);
    b.beam(V(s*.277,.214,-.161),V(s*.129,.623,-.132),.071,gilt);
  }
  end();
}

function towStand({b}:Kit):void {
  base(b,0);
  b.box(1.121,.244,.474,redwood,0,1.047,0);
  for (const s of SIDES) {
    const x=.427*s;
    b.beam(V(s*.209,.348,0),V(x,1.063,0),.114,beam);
    b.box(.133,.611,.216,bronze,x,1.314,0);
    b.pole(V(s*.487,1.474,0),V(s*.537,1.474,0),.144,9,night);
  }
  b.pole(V(-.641,1.474,0),V(.644,1.474,0),.083,9,bronze);
  b.pole(V(-.348,1.474,0),V(.348,1.474,0),.224,12,hemp);
  const end=detail(b,'near');
  for(let j=0;j<11;j++){
    b.push().translate(-.285+j*.057,1.474,0).rotateY(PI/2);
    b.torus(.222,.028,5,12,hemp);
    b.pop();
  }
  end();
}

function windlass(b:MeshBuilder):void {
  for(const s of SIDES){
    b.pole(V(s*.312,0,0),V(s*.361,0,0),.318,12,ink[0]);
    b.push().translate(s*.321,0,0).rotateY(PI/2);
    b.torus(.312,.031,5,14,gilt);
    b.pop();
  }
  b.push().translate(.611,0,0).rotateY(PI/2);
  b.torus(.343,.043,6,14,redwood);
  for(let j=0;j<6;j++) {
    b.push().rotateZ(j*PI/3);
    b.cyl(.034,.048,.384,6,gilt);
    b.cyl(.046,.038,.154,6,j===0?enamel[0]:beam,0,.377,0);
    b.pop();
  }
  b.pop();
}

function tow(z:Zone):void {
  const stand=z.piece(towStand);
  mount(z,'shrine_ember_tow',1.212,.179,stand);
  const spool=z.piece(({b})=>windlass(b));
  stand.add(spool);
  spool.position.y=1.474;
  spool.name='Ember • haul in';
  const line=z.piece(({b})=>{
    b.cyl(.047,.047,1,7,hemp);
    for(const edge of [.114,.129,.144,.863,.878,.893])
      b.cyl(.056,.056,.012,7,ink[0],0,edge,0);
  });
  line.name='Ember • secured tow';
  const target=z.pt('shrine_ember',0,0).add(V(1.841,6.017,10.439));
  const up=V(0,1,0), direction=V(0,1,0);
  line.visible=false;
  z.onBind.push(()=>{
    line.position.set(0,1.484,-.19);
    stand.localToWorld(line.position);
    direction.subVectors(target,line.position);
    line.scale.y=direction.length();
    line.quaternion.setFromUnitVectors(up,direction.normalize());
    line.visible=stand.visible;
  });
  const knot=z.piece(({b})=>{
    b.cyl(.129,.147,.134,8,light[0]);
    b.ring(.131,.024,5,10,gilt,0,.109,0);
  });
  knot.name='Ember • quick release';
  stand.add(knot);
  knot.position.set(0,1.046,.269);
  knot.visible=false;
  let before:object|undefined;
  let turn=0;
  z.ticks.push((dt,{rpg})=>{
    const started=rpg.flag('shrine_ember_tow_started')||rpg.flag('shrine_ember_ready');
    turn=started ? before!==rpg.core.state ? 1 : Math.min(1,turn+dt*.814) : 0;
    before=rpg.core.state;
    spool.rotation.x=-2.27*TAU*ease(0,1,turn);
    knot.visible=turn>.76;
    knot.position.y=rpg.flag('shrine_ember_ready')?1.076:.974;
  });
}

/** The spur settles along the first tangent of the signalling run. */
function weathercock({b,cloth}:Kit):void {
  b.cyl(.087,.139,.632,8,verde,0,-.321,0);
  b.box(.088,.096,2.483,bronze,0,0,-.174);
  for(const s of SIDES) {
    const tip=V(0,0,1.286), elbow=V(s*.229,.106,.647);
    b.quad(V(0,0,.861),V(0,-.093,.661),tip,elbow,gilt,true);
    b.tri(V(0,.147,.809),tip,elbow,bronze,true);
    b.beam(V(0,0,-.627),V(0,s*.421,-1.594),.058,bronze);
    const a=V(0,0,-.712), d=V(0,.392*s,-1.531);
    b.tri(a,d,V(.071,0,-1.247),enamel[1],true);
    const p=(u:number,r:number)=>V(.195*u*Math.sin(7*u),.357*s-.397*u+.083*r,-1.443-1.219*u);
    for(let i=0;i<8;i++){
      const u=i/8,v=(i+1)/8;
      panel(cloth,p(u,0),p(v,0),p(v,1),p(u,1),i===1?0xfff2c3:s===1?0xe49d54:0x309d9f,.431*u,.431*v);
    }
  }
  b.torus(.316,.036,5,16,gilt,0,.081,0);
  b.cyl(.201,.186,.111,9,light[1],0,.058,0);
  b.cone(.133,.357,8,gilt,0,.231,0);
}

function vane(z:Zone):void {
  const stand=z.piece(({b})=>{
    base(b,1);
    b.cyl(.129,.19,1.326,8,verde,0,1.141,0);
    b.cyl(.181,.171,.232,8,ink[1],0,1.969,0);
    b.cyl(.214,.169,.087,8,gilt,0,2.189,0);
    b.pole(V(0,1.413,0),V(0,1.413,.418),.114,8,night);
    b.torus(.395,.039,5,14,bronze,0,1.413,.352);
    b.ring(.516,.034,5,18,gilt,0,2.183,0);
    for(let j=0;j<5;j++){
      b.push().rotateY(j*TAU/5);
      b.beam(V(0,2.156,.071),V(0,2.181,.553),.067,bronze);
      b.pop();
    }
  });
  mount(z,'shrine_gale_vane',-1.271,-.649,stand);
  const needle=z.piece(weathercock);
  stand.add(needle);
  needle.name='Gale • signal vane';
  needle.position.y=2.519;
  const wheel=z.piece(({b})=>turbine(b,5));
  stand.add(wheel);
  wheel.position.set(0,1.413,.403);
  wheel.scale.setScalar(.753);
  const yaw=Math.atan2(-1.7,5.2);
  let before:object|undefined;
  let start=0;
  z.ticks.push((dt,{rpg})=>{
    const turned=signalLeg(rpg)!=='vane';
    start=turned ? before!==rpg.core.state ? 1 : Math.min(1,start+dt*.93) : 0;
    before=rpg.core.state;
    needle.rotation.y=yaw-stand.rotation.y+1.813*(1-ease(0,.896,start))
      +.177*Math.sin(10.96*start)*Math.sin(PI*start)+.047*Math.sin(z.time*2.31);
    wheel.rotation.z+=dt*(turned ? 2.804 : .17);
  });
}

/** The bell mouth turns from vertical into the listener's hands.
 * The decoy has a broken rim and an early, doubled return. */
function hearing(k:Kit,kind:'answer'|'false'|'song'):void {
  const b=k.b;
  base(b,2);
  for(let i=0;i<3;i++){
    b.push().translate((i-1)*.248,.947,-.171).rotateZ((1-i)*.133);
    const h=kind==='false'?1.217+.35*i:kind==='song'?1.761-.149*i:2.59-.448*i;
    organPipe(b,h,.153);
    b.pop();
  }
  b.cyl(.184,.281,.267,8,bronze,0,1.171,0);
  b.blob(.211,.211,.243,1,bronze,0,1.437,0);
  b.push().translate(0,1.453,.062).rotateX(PI/2-.131);
  b.cyl(.122,.139,.348,10,night);
  b.cyl(.131,.128,.049,10,gilt,0,.288,0);
  b.cyl(.285,.113,.316,12,bronze,0,.331,0,true);
  b.cyl(.243,.136,.197,12,slate,0,.369,0,true);
  b.cyl(.109,.109,.008,10,night,0,.358,0);
  b.cyl(.291,.221,.112,12,ink[2],0,.546,0,true);
  if(kind==='false'){
    b.push().translate(0,.639,0).rotateX(PI/2).rotateZ(-.412);
    b.torus(.291,.044,6,14,bronze,0,0,0,5.145);
    b.pop();
  }else{
    b.ring(.289,.045,6,16,gilt,0,.652,0);
    b.ring(.171,.021,6,16,gilt,0,.429,0);
  }
  b.pop();
  for(const s of SIDES) {
    const x=.389*s;
    b.beam(V(0,.978,0),V(x,1.416,.152),.086,bronze);
    b.pole(V(x,1.417,.033),V(x,1.417,.487),.044,7,ink[2]);
    b.blob(.058,.06,.057,0,gilt,x,1.416,.479);
  }
  b.box(1.064,.074,.089,redwood,0,1.871,-.074);
  const dye=kind==='song'?0xdc4739:kind==='answer'?0x934477:0x603751;
  for(const s of SIDES) {
    const x=s*.448;
    const p=(t:number,u:number)=>V(x+.149*u+.263*t*t*s,1.88-1.036*t,.231*Math.sin(t*6.39)*t-.053);
    for(let i=0;i<8;i++){
      const a=i/8,c=(i+1)/8;
      panel(k.cloth,p(a,0),p(c,0),p(c,1),p(a,1),i===6?0xfde193:dye,.403*a,.403*c);
    }
  }
}

function pipe(z:Zone,kind:'answer'|'false'|'song',dx:number,dz:number):void {
  const id=kind==='song'?'crew_song_pipe':'shrine_echo_'+kind;
  const stand=z.piece(k=>hearing(k,kind));
  mount(z,id,dx,dz,stand);
  const pulses=z.piece(({b})=>{
    for(let i=0;i<3;i++)b.torus(.216+.086*i,.018,4,18,light[2],0,0,.071*i);
  },false);
  stand.add(pulses);
  pulses.position.set(0,1.531,.669);
  pulses.name=id+' • reply';
  pulses.visible=false;
  z.ticks.push((_dt,{rpg,player})=>{
    const nearby=player.pos.distanceToSquared(stand.position)<24**2;
    if(!nearby){pulses.visible=false;return;}
    const complete=kind==='song'?rpg.flag(id):rpg.flag('shrine_echo_ready');
    const phase=(z.time%3.114)/3.114;
    const echo=kind==='false'?phase*2.461%1:phase;
    pulses.visible=complete?kind==='answer':phase<.691&&echo<.521;
    if(!pulses.visible)return;
    pulses.scale.setScalar(complete ? .691 : .527+ease(.034,.417,echo)*.717);
    pulses.position.z=complete ? .701 : .596+echo*.671;
  });
}

export function fittings(z:Zone,style:Temple):void {
  if(style===0)tow(z);
  else if(style===1){vane(z);signalWing(z);}
  else{
    pipe(z,'answer',-.316,1.117);
    pipe(z,'false',1.079,-.319);
    pipe(z,'song',.918,-.676);
  }
}
