import type { Group } from 'three';
import { bus } from '../../../cuts/events.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, ease } from '../kitewick/craft.ts';
import { flame } from '../kitewick/fittings.ts';
import { lodestar } from '../rootvault/stonework.ts';
import { softLights } from '../skyways.ts';
import type { Zone, ZoneCtx } from '../zone.ts';
import { courtMusic } from './voices.ts';
import { tower } from './arcades.ts';
import { beat, bronze, enamel, gilt, ink, light, marble, names, night, rose, salt, slate, verde, white } from './palette.ts';
import type { Temple } from './palette.ts';
import { brazier, organPipe, pinion } from './spires.ts';

const ice:Paint={color:[0x28b8c8,0xb6fffa],kind:KIND.glow,emissive:1.77};
const sun:Paint={color:[0xff8c55,0xffdc87],kind:KIND.glow,emissive:2.31};
type Pose=(dt:number,time:number,ready:boolean,strike:number)=>void;

/** Common mounting. Each plinth has its own number of sound holes.
 * The stone lip around them hides the join to the last marble tread. */
function mounting(b:MeshBuilder,style:Temple):void {
  b.cyl(1.432,1.514,.224,16,marble,0,1.024,0);
  b.cyl(1.212,1.397,.148,16,salt,0,1.237,0);
  b.cyl(.932,1.147,.557,16,ink[style],0,1.369,0);
  b.cyl(1.113,.976,.234,16,bronze,0,1.871,0);
  b.cyl(1.151,1.196,.106,16,gilt,0,2.089,0);
  const end=detail(b,'throughMid');
  b.cyl(1.212,1.231,.041,16,gilt,0,1.382,0);
  b.cyl(1.464,1.467,.044,16,bronze,0,1.189,0);
  for(let i=0;i<beat[style];i++){
    b.push().rotateY(i*TAU/beat[style]);
    b.beam(V(0,1.183,1.421),V(0,2.084,1.061),.136,slate);
    b.beam(V(0,1.233,1.454),V(0,2.131,1.099),.068,gilt);
    b.rotateY(PI/beat[style]);
    b.pole(V(0,1.616,.914),V(0,1.677,1.161),.209,9,bronze,.151);
    b.pole(V(0,1.677,1.139),V(0,1.688,1.177),.118,9,night);
    b.pop();
  }
  end();
}

function firebed(b:MeshBuilder,height:number):void {
  b.cyl(.986,.899,.144,12,light[0],0,.677,0);
  flame(b,0,.771,0,height,.582,.173);
  const mid=detail(b,'throughMid');
  for(let j=0;j<7;j++) {
    const a=(j+.3)*TAU/7;
    flame(b,Math.sin(a)*.612,.719,Math.cos(a)*.612,
      height*(.55+.218*Math.sin(2.194*j)),.287,a+.482);
  }
  mid();
}

function furnace(k:Kit,make:Part):Pose {
  const b=k.b;
  b.cyl(.889,1.016,.476,10,slate,0,2.052,0);
  b.push().translate(0,2.189,0).scale(1.321);
  brazier(b);
  b.pop();
  for(let j=0;j<8;j++) {
    b.push().rotateY(j*TAU/8);
    b.pole(V(0,1.492,1.322),V(0,2.476,1.427),.088,7,night,.161);
    b.pole(V(0,2.476,1.427),V(0,2.935,1.133),.161,7,bronze);
    b.cyl(.184,.192,.127,7,gilt,0,2.231,1.394);
    b.blob(.142,.142,.119,0,enamel[0],0,2.497,1.494);
    b.pop();
  }
  const pilot=make(({b})=>{
    flame(b,0,0,0,.862,.218,.912);
  },false);
  pilot.position.y+=3.222;
  const fire=make(({b})=>firebed(b,2.994),false);
  fire.position.y+=2.189;
  fire.scale.setScalar(1.321);
  const watch=make(({b})=>{
    for(let i=0;i<9;i++){
      const {x,h,z,tall}=tower(0,i);
      b.push().translate(x,h,z).scale(tall ? .994 : .692);
      firebed(b,tall?2.686:2.163);
      b.pop();
    }
  },false);
  const y=k.world(0,2.189,0).y;
  const center=k.world(0,0,0);
  return (_dt,_time,ready,strike)=>{
    pilot.visible=ready&&!strike;
    fire.visible=strike>0;
    watch.visible=strike>.474;
    if (!strike) return;
    const rise=ease(0,.631,strike);
    const pulse=Math.exp(-2.2*strike)*Math.sin(5.21*strike);
    fire.scale.y=1.321*(.213+rise*.787+.683*pulse);
    fire.position.y=y+(1.321-fire.scale.y)*.73;
    if (watch.visible) {
      // Scale around the drum centre only as the outer fires take.
      watch.scale.y=.982+.018*ease(.474,.848,strike);
      watch.position.y=center.y+(1-watch.scale.y)*9;
    }
  };
}

type Part=(build:(k:Kit)=>void,shadow?:boolean)=>Group;

function windmill(k:Kit,make:Part):Pose {
  const b=k.b;
  const axis=5.913;
  b.cyl(.38,.711,axis-2.091,10,white,0,2.161,-.242);
  b.cyl(.623,.789,.442,10,verde,0,2.184,-.242);
  b.cyl(.704,.778,.073,10,gilt,0,2.436,-.242);
  b.pole(V(0,axis,-1.051),V(0,axis,.674),.381,10,bronze,.279);
  b.torus(2.146,.172,6,26,verde,0,axis,-.418);
  const mid=detail(b,'throughMid');
  b.torus(2.359,.042,5,26,gilt,0,axis,-.417);
  b.torus(1.991,.031,5,26,bronze,0,axis,-.546);
  for(let i=0;i<5;i++){
    b.push().translate(0,axis,-.443).rotateZ((i+.5)*TAU/5);
    b.beam(V(0,0,0),V(0,2.16,0),.124,verde);
    b.pole(V(0,1.88,0),V(0,2.446,0),.132,7,bronze,.084);
    b.blob(.214,.219,.197,0,gilt,0,2.348,0);
    b.pop();
  }
  mid();
  b.pole(V(0,axis,-1.033),V(0,axis,-1.212),.571,10,verde,.592);
  b.push().translate(0,axis,-1.213).rotateY(PI);
  lodestar(b,.689,enamel[1]);
  b.pop();
  const rotor=make(({b})=>{
    for(let i=0;i<5;i++){
      b.push().rotateZ(i*TAU/5);
      pinion(b,2.714,1.187,-.172,1.637,.237,enamel[1],gilt);
      b.push().translate(0,0,-.239).rotateZ(.516);
      pinion(b,2.142,.688,-.234,.951,-.126,ink[1],white);
      b.pop().pop();
    }
    b.pole(V(0,0,-.347),V(0,0,.416),.667,12,verde,.479);
    b.torus(.582,.089,6,16,gilt,0,0,.281);
    const close=detail(b,'near');
    for(let i=0;i<5;i++) {
      b.push().rotateZ(i*TAU/5);
      b.pole(V(.141,1.192,.234),V(.251,1.459,.277),.088,6,bronze,.114);
      b.torus(.063,.021,4,8,gilt,.246,1.447,.38);
      b.blob(.049,.047,.037,1,ink[1],.246,1.447,.381);
      b.push().translate(.324,1.699,.286).rotateZ(-.428);
      b.box(.279,.279,.056,ink[1]);
      b.box(.174,.174,.081,gilt);
      b.box(.091,.091,.091,light[1]);
      b.pop().pop();
    }
    close();
    b.push().translate(0,0,.423);
    lodestar(b,.771,enamel[1]);
    b.pop();
  });
  rotor.position.copy(k.world(0,axis,.51));
  const bright=make(({b})=>{
    b.torus(.637,.036,4,20,ice,0,0,.396);
    b.blob(.218,.219,.158,1,ice,0,0,.608);
    for(let i=0;i<5;i++){
      b.push().rotateZ(i*TAU/5);
      b.beam(V(.024,.699,.209),V(.223,1.476,.304),.052,ice);
      b.beam(V(.223,1.476,.304),V(.878,2.253,.388),.042,ice);
      b.beam(V(.878,2.253,.388),V(1.427,2.676,.405),.031,ice);
      b.pop();
    }
  },false);
  rotor.add(bright);
  bright.position.set(0,0,0);
  bright.rotation.set(0,0,0);
  let phase=0;
  return (dt,time,ready,strike)=>{
    phase+=dt*((ready ? .286 : .071)+1.653*ease(0,.736,strike));
    rotor.rotation.z=phase+.047*Math.sin(1.83*time);
    bright.visible=strike>0;
  };
}

/** The five rear pipes are fixed. The large hollow bell hangs on
 * two trunnions and the clapper overtakes it after the first strike. */
function carillon(k:Kit,make:Part):Pose {
  const b=k.b;
  const axis=6.319;
  b.cyl(.809,1.112,.714,12,rose,0,2.158,0);
  b.cyl(.913,.881,.116,12,gilt,0,2.856,0);
  b.box(2.621,.296,.718,marble,0,3.029,-.701);
  const close=detail(b,'near');
  b.ring(.969,.052,5,18,bronze,0,2.537,0);
  for(let j=0;j<3;j++){
    b.push().rotateY(j*TAU/3);
    b.push().translate(0,2.506,.956).rotateX(-.417);
    b.pole(V(0,0,-.051),V(0,0,.079),.252,11,bronze);
    b.pole(V(0,0,.079),V(0,0,.103),.218,11,ink[2]);
    for(let i=0;i<3;i++) {
      b.torus(.057+i*.076,.017,4,11,gilt,0,0,.103);
    }
    b.pop().pop();
  }
  close();
  for(let i=-2;i<=2;i++){
    b.push().translate(i*.566,3.166,-.889+.027*i*i).rotateZ(-.194*i);
    organPipe(b,6.168-Math.abs(i)*.817,.289);
    b.pop();
  }
  for(const s of SIDES){
    const x=1.579*s;
    b.pole(V(.763*s,2.196,.338),V(x,3.981,.324),.243,9,bronze,.192);
    b.pole(V(x,3.943,.324),V(x,axis,.324),.219,9,ink[2],.162);
    b.pole(V(x,axis,.324),V(.999*s,axis+.897,-.813),.161,8,gilt);
    b.cyl(.251,.239,.18,9,gilt,x,3.886,.324);
    b.pole(V(x,axis,.071),V(x,axis,.67),.327,10,bronze);
    b.torus(.317,.051,5,14,gilt,x,axis,.657);
    b.blob(.193,.193,.172,0,enamel[2],x,axis,.691);
  }
  b.pole(V(-1.821,axis,.324),V(1.821,axis,.324),.151,8,night);
  b.torus(1.796,.076,5,25,bronze,0,axis-.517,-.616);
  const bell=make(({b})=>{
    b.box(1.288,.304,.326,bronze);
    b.cyl(.287,.417,.372,11,slate,0,-.474,0);
    b.lathe([[.039,-.41],[.413,-.543],[.616,-1.314],[1.108,-1.803],
      [1.237,-1.841],[1.203,-1.684],[.914,-1.399],[.73,-.791],
      [.692,-.557],[.517,-.372],[.197,-.27],[.003,-.27]],18,bronze);
    b.ring(1.109,.066,5,20,gilt,0,-1.611,0);
    b.cyl(.751,.805,.221,18,ink[2],0,-.949,0,true);
    const mid=detail(b,'throughMid');
    for(let i=0;i<3;i++)b.ring(.719+i*.016,.027,4,18,gilt,0,-.583-i*.061,0);
    for(let j=0;j<12;j++){
      b.push().rotateY(j*TAU/12);
      b.blob(.074,.074,.072,0,gilt,0,-.824,.767);
      b.push().translate(0,-1.214,.879).rotateX(-.314).rotateZ(PI/4);
      b.box(.236,.236,.058,enamel[2]);
      b.box(.113,.113,.071,gilt);
      b.pop().pop();
    }
    mid();
  });
  bell.position.copy(k.world(0,axis,.324));
  const tongue=make(({b})=>{
    b.cyl(.101,.079,1.458,8,night,0,-1.604,0);
    b.blob(.218,.266,.208,1,bronze,0,-1.567,0);
    b.ring(.217,.026,4,11,gilt,0,-1.577,0);
    b.torus(.111,.031,4,11,night,0,-1.917,0);
  });
  bell.add(tongue);
  tongue.position.set(0,-.41,0);
  tongue.rotation.set(0,0,0);
  const light=make(({b})=>{
    for(let i=0;i<3;i++){
      b.push().translate((i-1)*.214,axis-1.152,0).rotateY((i-1)*.317);
      b.torus(1.901+i*.283,.031+i*.009,4,30,sun);
      b.pop();
    }
  },false);
  return (_dt,time,ready,strike)=>{
    const swell=ready ? .042 : .006;
    const pulse=Math.exp(-strike*.528);
    bell.rotation.x=.386*pulse*Math.sin(strike*3.567)+swell*Math.sin(time*2.43);
    tongue.rotation.x=-.763*pulse*Math.sin(strike*4.138)+swell*Math.sin(time*3.17);
    light.visible=strike>0;
    light.rotation.y=1.4+.378*Math.sin(time*1.418);
  };
}

/** The same controls work in any visit order. On Continue an already
 * lit beacon has finished ringing and does not replay its ceremony. */
export function heart(z:Zone,id:string,k:Kit,name:string,color:number,style:Temple):void {
  const c=k.world(0,0,0);
  const parts=[['pilot','furnace','watch fires'],['wheel','winds'],['bell','clapper','echoes']][style];
  let index=0;
  const make:Part=(build,shadow=true)=>{
    const piece=z.piece(build,shadow);
    piece.name=names[style]+' • '+parts[index++];
    piece.position.copy(c);
    piece.rotation.order='YXZ';
    piece.rotation.y=style*.7;
    return piece;
  };
  mounting(k.b,style);
  const pose=[furnace,windmill,carillon][style](k,make);
  k.solid(0,1.8,0,1.2,1.6,1.2,'stone');
  const beam=softLights(z.h.scene,[
    {pos:V(c.x,c.y+.8,c.z),r:13,color,power:.55},
  ],[
    {top:V(c.x,c.y+150,c.z),height:148,rTop:2.4,rBot:1.6,color,power:.9},
  ]);
  const flag='lit:'+id;
  const liberated='shrine_order:'+names[style].toLowerCase();
  const music=courtMusic(k,style);
  let previous:object|undefined;
  let strike=0;
  pose(0,0,false,0);
  if(beam) beam.visible=false;
  const present=(dt:number,ctx:ZoneCtx)=>{
    const {rpg}=ctx;
    const fresh=previous!==rpg.core.state;
    previous=rpg.core.state;
    const lit=!!rpg.flag(flag)||!!rpg.flag(liberated)||rpg.unlocked('cinder_gull');
    const ready=lit||!!rpg.flag(id+'_ready');
    strike=lit ? fresh ? 22 : Math.min(22,strike+dt) : 0;
    pose(dt,z.time,ready,strike);
    music(dt,ctx,lit,fresh);
    if(beam) beam.visible=lit;
  };
  z.ticks.push(present);
  z.onBind.push(ctx=>present(0,ctx));
  z.questObject(id,k.world(0,1.9,2.8),name,'Light',{
    radius:4,
    onUse:()=>{
      bus.emit('questFlag',{flag});
      if(z.ctx)present(.001,z.ctx);
      const fx=z.ctx?.fx;
      if(!fx)return;
      const rgb:[number,number,number]=[((color>>16)&255)/80,((color>>8)&255)/80,(color&255)/80];
      fx.pillar(V(c.x,c.y+1,c.z),rgb,60,120);
      for(let i=0;i<3;i++)fx.ring(V(c.x,c.y+1,c.z),1+i*2,16+i*12,1+i*.4,rgb,.6);
    },
  });
}
