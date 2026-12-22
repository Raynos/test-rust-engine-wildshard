/** Hesk keeps two clocks. On the roof the small swimmer follows the
 * leviathan's lap. On the mast he hoists a light for each shrine. */
import type { Vector3 } from 'three';
import { audio } from '../../../cuts/audio.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { beam, bell, brass, ease, hemp, laundry, PI, redwood, SIDES, stay, TAU, V } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Site } from '../sites.ts';
import type { Zone } from '../zone.ts';
import { bronze, dye, enamel, gilt, ink, light, marble, names, night, salt, slate, trim, verde, white } from './palette.ts';

const azurite:Paint={color:[0x123b58,0x209bb0],kind:KIND.metal};
const pearl:Paint={color:0xffe8af,kind:KIND.metal};
const blue:Paint={color:0x57edf0,kind:KIND.glow,emissive:1.33};
const chalk:Paint={color:0xffdcad};
const red:Paint={color:[0x5a293e,0xd14b39],grain:true};
const dock='heights_dock';
const {sin,cos}=Math;

/** The pier's speaking horn. A coil of hammered copper rises out of
 * the gunwale, flaring into a lip patterned after Mossback's fins. */
function horn(b: MeshBuilder) {
  b.push().translate(-1.89, 0, .79).rotateY(-.29);
  b.cyl(.174, .271, .86, 10, redwood, 0, -.023, 0);
  for (const y of [.07, .173, .71, .822]) b.cyl(.244, .237, .064, 10, bronze, 0, y, 0);
  b.box(.377, .155, .58, verde, 0, .881, 0);
  b.push().translate(0, 1.209, 0).rotateY(PI/2);
  b.torus(.391,.087,8,29,brass);
  b.torus(.261,.056,7,24,bronze);
  for (const s of SIDES) {
    b.cyl(.085,.085,.29,8,verde,0,-.144,.082*s);
    b.blob(.15,.15,.049,1,gilt,0,0,.091*s);
    b.blob(.11,.11,.045,1,azurite,0,0,.119*s);
    b.blob(.055,.055,.033,1,blue,0,0,.157*s);
  }
  for (let i=0;i<7;i++) {
    const a=i*PI/3.5+.24;
    b.push().rotateZ(a);
    b.cyl(.102,.102,.076,8,verde,0,.353,0);
    b.cyl(.103,.103,.014,8,gilt,0,.387,0);
    b.pop();
  }
  b.pop();
  b.pole(V(0,1.16,.39),V(0,1.23,.795),.063,8,brass,.029);
  b.pole(V(0,1.217,.747),V(0,1.236,.823),.064,10,bronze,.081);
  b.push().translate(0,1.579,.035).rotateX(-1.27);
  b.lathe([[.075,0],[.092,.39],[.155,.755],[.245,.948],[.457,1.113],[.462,1.15],
    [.392,1.122],[.217,.958],[.101,.733],[.039,.42]],20,brass);
  b.cyl(.135,.091,.272,16,verde,0,.381,0);
  for (const [r,y] of [[.098,.28],[.128,.561],[.143,.653],[.178,.765],[.245,.919],[.474,1.136]]) {
    b.ring(r,.021,5,24,gilt,0,y,0);
  }
  for(let j=0;j<12;j++) {
    b.push().rotateY(j*PI/6);
    b.tri(V(0,.422,.126),V(-.075,.933,.251),V(.075,.933,.251),j%2?azurite:bronze,true);
    b.pole(V(0,.835,.228),V(0,1.127,.471),.012,5,pearl,.024);
    b.blob(.028,.041,.023,0,blue,0,1.143,.473);
    b.pop();
  }
  b.pop().pop();
}

/** On the landing, a pair of flukes clears the painted ring at the
 * same radius as the gust's drop. The dark line runs to the rails. */
function landing(k:Kit){
  const {b}=k;
  b.ring(1.314,.035,5,36,bronze,0,.014,0);
  b.ring(1.243,.016,4,36,brass,0,.021,0);
  b.ring(.959,.024,4,36,verde,0,.013,0);
  const mid=detail(b,'throughMid');
  horn(b);
  for(let i=0;i<32;i++){
    b.push().rotateY(i*TAU/32);
    b.box(i%4?.055:.118,.023,i%4?.114:.211,i%4?gilt:azurite,0,.017,1.112);
    if(i%4===0)b.box(.059,.026,.061,brass,0,.033,1.069);
    b.pop();
  }
  for(const s of SIDES){
    const a=V(.106*s,.022,.027), tip=V(.792*s,.021,.416);
    b.quad(a,V(.033*s,.021,.233),V(.324*s,.019,.511),tip,verde,true);
    b.tri(a,tip,V(.442*s,.023,-.049),brass,true);
    b.tri(a,V(.337*s,.024,-.033),V(.03*s,.025,-.74),verde,true);
    b.pole(a,tip,.026,6,gilt,.005);
    b.pole(a,V(.03*s,.025,-.74),.021,6,gilt,.009);
    b.box(.177,.025,6.72,red,1.718*s,.009,1.502);
    b.box(.036,.029,6.717,brass,1.653*s,.015,1.502);
    for(let j=0;j<17;j++){
      const z=-1.754+.406*j;
      b.push().translate(1.741*s,.032,z).scale(1,1,1.9);
      b.cyl(.063,.081,.018,4,j%2?gilt:verde);
      b.pop();
    }
  }
  mid();
  // An underslung lattice carries the end of the landing back down
  // to the real rocky shoulder. The only deck is the existing pier.
  for(const s of SIDES){
    b.push().translate(s*1.857,0,0);
    b.beam(V(0,-6.143,-.286),V(0,-1.856,4.933),.247,beam,.324);
    b.beam(V(0,-4.196,-.468),V(0,-1.816,4.933),.167,redwood,.208);
    b.beam(V(0,-.563,4.924),V(0,-2.123,4.924),.222,redwood);
    b.cyl(.241,.211,.161,7,bronze,0,-1.811,4.918);
    for(let j=0;j<3;j++){
      const t=.386+j*.211;
      b.beam(V(0,-6.12+t*4.271,-.319+t*5.18),V(0,-1.852,-.319+t*5.18),.12,redwood);
    }
    b.pop();
  }
}

function track(z:Zone,pt:Vector3,b:MeshBuilder){
  const island=z.isl(dock);
  const yaw=.7,cs=cos(yaw),ss=sin(yaw);
  const hut=(x:number,t:number)=>z.pt(dock,-5.5+x*cs+t*ss,-7-x*ss+t*cs);
  const rng=new Rng(1844);
  const walk=(a:Vector3,c:Vector3,w:number)=>{
    const len=a.distanceTo(c),joints=Math.max(2,Math.round(len/.986));
    const heading=Math.atan2(c.x-a.x,c.z-a.z);
    for(let j=0;j<=joints;j++){
      const q=a.clone().lerp(c,j/joints);
      z.h.world.addClearing(dock,q.x,q.z,w+.693);
      if(j===joints)continue;
      b.reset();
      for(const s of SIDES){
        const dx=s*w*.438;
        const x=q.x+dx*cos(heading),zz=q.z-dx*sin(heading);
        const y=island.topY(x,zz)??q.y;
        const rise=(island.topY(x,zz+.35)??y)-(island.topY(x,zz-.35)??y);
        b.push().translate(x,y-.072,zz).rotateX(-Math.atan(rise/.7)).rotateY(heading+rng.range(-.096,.096));
        b.blob(w*rng.range(.507,.603),.131,rng.range(.614,.76),1,
          {...rng.pick([salt,white,white,white,marble]),lump:[.104,3.2]});
        b.blob(.204,.124,.31,0,slate,s*w*.682,-.032,.167);
        b.pop();
      }
    }
  };
  const foot=pt.clone().lerp(hut(4.04,-3.43),.244),bend=hut(3.83,-2.661);
  const abaft=hut(3.916,1.781),center=z.pt(dock,0,-2.91);
  walk(foot,bend,.853);
  walk(bend,abaft,.9);
  walk(abaft,center,.823);
  walk(center,z.pt(dock,4,-4),1.036);
  walk(hut(1.91,3.46),z.pt(dock,-3.2,1.24),1.013);
  walk(z.pt(dock,-3.2,1.24),z.pt(dock,-10.91,2.811),.885);
  b.reset();
}

/** A swimmer goes around the roof dial once per lap, stopping at the
 * same two brass gates as the real whale. Its moon lights at the pier. */
function clockFace(k:Kit) {
  const b=k.b;
  b.cyl(.068,.104,1.984,8,bronze,0,-2.262,-.121);
  b.torus(1.134,.133,7,32,redwood);
  b.torus(1.082,.063,7,32,brass,0,0,.093);
  b.torus(1.194,.043,7,36,bronze,0,0,.084);
  b.push().rotateX(PI/2);
  b.cyl(1.08,1.08,.168,32,night,0,-.092,0);
  b.cyl(.891,.891,.213,32,verde,0,-.097,0);
  b.pop();
  for(let j=0;j<36;j++){
    b.push().rotateZ(j*TAU/36);
    b.box(.054,j%3?.087:.146,.047,j%3?pearl:brass,0,.978,.098);
    b.pop();
  }
  for(let i=0;i<12;i++){
    b.push().rotateZ(i*PI/6);
    b.box(.061,.136,.046,i?gilt:blue,0,1.137,.141);
    const p=V(0,.169,.145),q=V(0,i%3?.516:.697,.144),a=V(-.112,.278,.143),c=V(.116,.281,.138);
    b.tri(p,q,a,i%2?bronze:brass,true);
    b.tri(p,c,q,i%2?gilt:ink[0],true);
    b.pop();
  }
  b.torus(.824,.021,5,32,brass,0,0,.146);
  b.torus(.19,.037,6,18,gilt,0,0,.148);
  b.sphere(.133,10,6,night,0,0,.162);
  b.pole(V(0,1.123,0),V(0,1.572,0),.101,8,brass,.017);
  b.push().translate(0,-1.539,.128);
  b.box(3.53,.668,.15,bronze);
  b.box(3.42,.576,.16,night);
  b.push().translate(0,.012,.086);
  caption(b,'OLD MOSSBACK',.258,3.081,pearl);
  b.pop();
  b.pop();
  for(const s of SIDES){
    const a=V(1.988*s,-2.155,-.083),c=V(.572*s,-.719,-.176);
    b.beam(a,c,.124,beam);
    b.cyl(.113,.126,.653,8,gilt,1.63*s,-1.908,.127);
    b.cyl(.044,.126,.314,7,verde,1.63*s,-1.269,.127);
    for(let i=0;i<4;i++){
      const x=s*(1.363+.217*i);
      b.push().translate(x,.224-.188*i,0).rotateZ(-s*(.617+i*.096));
      b.cyl(.041,.162,1.17-.137*i,6,i%2?verde:gilt,0,-.491,0);
      b.pop();
    }
    stay(b,V(.695*s,.821,-.057),V(s*2.117,-1.431,.042),.582,.027,brass);
  }
}

function pointer({b}:Kit){
  b.box(.073,1.12,.077,brass,0,.452,.19);
  b.box(.131,.291,.088,red,0,-.361,.19);
  b.torus(.175,.041,6,15,gilt,0,0,.243);
  b.sphere(.106,9,5,blue,0,0,.24);
}

function swimmer({b}:Kit){
  b.push();
  const fin=V(-.175,.001,.021),p=V(.441,.117,.002);
  b.tri(p,fin,V(.479,-.186,.018),brass,true);
  b.tri(p,fin,V(.162,-.044,.242),verde,true);
  b.push().scale(1.44,.87,.74).sphere(.206,12,7,azurite,-.077,.04,0).pop();
  b.push().scale(1,.48,1).sphere(.222,11,5,chalk,-.129,-.129,0).pop();
  b.sphere(.033,8,4,night,-.246,.043,.149);
  b.sphere(.011,6,4,pearl,-.244,.057,.177);
  b.tri(V(-.081,-.031,.108),V(.149,.026,.106),V(.115,-.224,.204),gilt,true);
  b.push().scale(.724,.29,.293);
  b.sphere(.194,9,5,{color:[0x40542c,0xaac34a]},-.071,.633,0);
  b.pop();
  b.cyl(.008,.013,.073,6,beam,-.127,.203,0);
  b.sphere(.044,7,4,{color:0x87b54c},-.127,.284,0);
  b.pop();
}

/** Daily bearings painted into the westerly gable. The path round
 * the house starts on the sign's left, where Hesk meets visitors. */
function chart(b:MeshBuilder){
  b.push().translate(-1.044,1.914,.171);
  for(const s of SIDES){
    b.box(.104,1.653,.118,beam,s*.843,0,-.07);
    b.box(1.924,.082,.127,redwood,0,s*.596,0);
  }
  for(let i=0;i<8;i++)b.box(1.617,.139,.076,i%2?night:verde,0,.497-.142*i,.012);
  b.push().translate(.138,-.235,.084);
  caption(b,'HESK',.192,.847,chalk);
  b.pop();
  b.pole(V(-.261,-.226,.099),V(-.662,-.226,.099),.031,6,gilt);
  for(const s of SIDES)b.pole(V(-.699,-.226,.099),V(-.528,-.226+s*.123,.099),.041,6,gilt,.023);
  for(let j=0;j<3;j++){
    const x=(j-1)*.512;
    b.push().translate(x,.136+.112*(j%2),.074);
    b.lathe([[.039,-.171],[.119,-.073],[.213,.006],[.216,.031],[.107,.048]],7,bronze);
    b.cyl(.122,.188,.039,7,enamel[j],0,.038,0);
    b.cyl(.016,.064,.136,6,trimPaint[j],0,.064,0);
    for(const s of SIDES)b.pole(V(.124*s,.045,0),V(.124*s,.109,0),.014,5,pearl);
    b.pop();
  }
  b.pop();
  b.push().translate(0,2.853,.131);
  b.box(4.707,.143,.199,beam);
  for(let j=0;j<23;j++){
    const x=(j-11)*.199;
    b.box(.069,.156,.13,j%3?bronze:brass,x,-.089,.041);
  }
  for(const s of SIDES){
    b.push().translate(2.098*s,0,0);
    b.beam(V(-.518*s,-.019,0),V(.063*s,-.721,.02),.097,redwood);
    b.cyl(.049,.047,.439,7,red,0,-.363,.033);
    bell(b,0,-.613,.071,.356);
    b.pop();
  }
  b.pop();
}
const trimPaint=trim.map(color=>({color}));

/** The same three colours, counts and names as the mechanisms out on
 * the Gale Ring. A shrine's lamp travels up the cord when it answers. */
function orrery(k:Kit) {
  const b=k.b;
  b.cyl(.231,.277,3.537,9,red,0,10.86,0);
  b.lathe([[.289,10.1],[.378,10.538],[.812,10.882],[.98,11.075],[.675,11.183],
    [.42,11.382],[.278,12.867],[.391,13.304],[.21,13.56]],12,verde);
  b.ring(.914,.051,5,21,brass,0,11.132,0);
  b.ring(.371,.047,5,14,gilt,0,13.287,0);
  b.ring(3.942,.074,5,42,bronze,0,13.713,0);
  b.ring(3.784,.034,5,42,brass,0,13.563,0);
  b.ring(2.963,.076,5,36,gilt,0,12.587,0);
  b.cyl(.258,.298,1.061,12,brass,0,13.362,0);
  b.sphere(.594,14,9,blue,0,14.479,0);
  b.cyl(.048,.186,2.47,8,brass,0,14.9,0);
  for(let j=0;j<9;j++){
    const i=j%3;
    b.push().rotateY(.58+j*TAU/9);
    b.pole(V(0,11.106,.626),V(0,12.587,2.964),.087,6,beam);
    b.pole(V(0,12.587,2.964),V(0,13.713,3.954),.088,7,gilt,.06);
    b.pole(V(0,13.758,.114),V(0,13.713,3.953),.077,6,redwood);
    b.pole(V(0,13.692,3.952),V(0,15.326,.081),.031,5,hemp);
    b.pole(V(0,13.639,3.91),V(0,13.821,3.98),.119,6,brass);
    if(i===0){
      b.beam(V(0,13.728,3.27),V(0,13.841,5.757),.179,redwood,.23);
      b.beam(V(0,13.276,3.543),V(0,13.864,4.974),.09,brass);
      b.pole(V(0,13.844,5.251),V(0,16.007,.081),.031,5,brass);
      b.sphere(.233,10,6,brass,0,13.846,5.714);
      b.push().translate(0,13.992,5.408).rotateX(.308);
      b.cyl(.029,.212,.847,6,enamel[j/3]);
      b.pop();
    } else {
      // The perforated shutters brace each pair of adjacent spars.
      bell(b,0,12.896,3.94,.903);
      b.cyl(.042,.038,.36,6,hemp,0,13.395,3.94);
      for(const s of SIDES){
        b.push().translate(0,13.789,3.975).rotateX(-.829);
        b.tri(V(0,0,0),V(s*.355,.179,1.198),V(0,.101,1.715),enamel[Math.floor(j/3)],true);
        b.pole(V(0,0,0),V(0,.103,1.8),.047,6,brass,.013);
        b.pop();
      }
    }
    b.pop();
  }
  const close=detail(b,'throughMid');
  for(let i=0;i<42;i++){
    b.push().rotateY(i*TAU/42);
    b.box(.088,.102,i%3?.23:.388,brass,0,13.664,3.859);
    b.pop();
  }
  close();
  for(const s of SIDES){
    const a=V(0,16.875+s*.387,0);
    const c=V(1.913,16.92+s*.419,-.329);
    const e=V(1.678,16.785,.024);
    laundry(k.cloth,a,c,e,V(0,16.817,0),s===1?0xdf6432:0x18898b,0,.484);
    laundry(k.cloth,c,V(3.516,16.631+s*.729,.678),V(2.376,16.788+s*.074,.482),e,
      s===1?0xffc353:0x63c6c2,.484,.91);
  }
  // Low threshold, compass tick marks and the numbered silk skeins.
  b.lathe([[.593,-.261],[.517,.081],[.392,.173],[.321,.664],[.19,.714]],12,slate);
  for(let i=0;i<9;i++)b.ring(.24-i*.003,.023,5,13,i%2?hemp:gilt,0,.731+i*.043,0);
  for(let j=0;j<3;j++){
    b.push().rotateY(.58+j*TAU/3);
    b.box(.399,.361,.269,bronze,0,1.204,.125);
    b.box(.321,.278,.298,ink[j],0,1.204,.125);
    b.push().translate(0,1.207,.278);
    caption(b,names[j].toUpperCase(),.079,.28,chalk);
    b.pop();
    bell(b,0,1.482,.369,.36);
    b.box(.172,.171,.6,redwood,0,1.852,.218);
    b.pop();
  }
}

function lantern({b,cloth}:Kit,i:number){
  b.lathe([[.03,-.843],[.196,-.612],[.37,-.482],[.531,-.114],[.487,.325],[.252,.628],[.047,.796]],12,enamel[i]);
  b.ring(.369,.056,5,15,brass,0,-.481,0);
  b.ring(.492,.052,5,15,verde,0,.312,0);
  b.cyl(.042,.583,.253,8,brass,0,.584,0);
  for(let j=0;j<8;j++){
    b.push().rotateY(j*PI/4);
    b.pole(V(0,-.476,.364),V(0,.117,.533),.018,5,gilt);
    b.pole(V(0,.117,.533),V(0,.601,.363),.019,5,gilt);
    b.pole(V(0,-.735,0),V(0,-1.29,.218),.019,5,hemp);
    b.pop();
  }
  for(const s of SIDES)laundry(cloth,V(-.254,-1.143,.1*s),V(-.184,-2.992,.491*s),
    V(.042,-2.684,.433*s),V(.218,-1.143,.081*s),dye[i],0,.752);
}

function lifted({b}:Kit,i:number){
  b.lathe([[.046,-.843],[.213,-.612],[.385,-.482],[.545,-.114],[.498,.325],[.271,.618]],12,light[i]);
  for(let j=0;j<3;j++){
    b.ring(.817-j*.219,.034,5,17,light[i],0,.164-.481*j,0);
    b.cyl(.163,.043,.771,6,light[i],0,1.12+j*.652,0);
  }
}

export function heightsBerth(z:Zone,site:Site,dockPhase:number){
  const {pos,yaw}=site;
  const center=z.pt(dock,0,0);
  const lot=z.kit(dock);
  landing(lot.at(pos.x,pos.y-.15,pos.z,yaw-PI));
  track(z,pos,lot.b);
  orrery(lot.at(center.x,center.y,center.z));
  const clock=z.pt(dock,-5.5,-7);
  clock.x-=2.283*sin(.7);
  clock.z-=2.283*cos(.7);
  chart(lot.at(clock.x,clock.y,clock.z,.7+PI).b);
  clock.y+=5.083;
  clockFace(lot.at(clock.x,clock.y,clock.z,.7+PI));
  const hand=z.piece(pointer);
  hand.name='Mossback • lap hand';
  hand.position.copy(clock);
  hand.rotation.order='YXZ';
  hand.rotation.y=.7+PI;
  const fish=z.piece(swimmer);
  hand.add(fish);
  fish.position.set(0,.796,.245);
  const back=z.piece(({b})=>{
    b.sphere(.177,9,6,blue,0,1.341,.066);
    b.torus(1.293,.023,5,36,blue);
  },false);
  back.position.copy(clock);
  back.name='Mossback • berth light';
  back.rotation.y=hand.rotation.y;
  const lamps=names.map((name,i)=>{
    const a=.58+TAU*i/3;
    const chain=z.piece(({b})=>b.cyl(.028,.031,1,6,hemp,0,-1,0),false);
    chain.position.copy(center).add(V(5.214*sin(a),13.811,5.214*cos(a)));
    const globe=z.piece(k=>lantern(k,i)), fire=z.piece(k=>lifted(k,i),false);
    globe.name=name+' • mast light';
    globe.add(fire);
    globe.position.copy(chain.position);
    globe.rotation.y=a;
    return {globe,fire,chain,a,flag:'lit:shrine_'+name.toLowerCase(),order:'shrine_order:'+name.toLowerCase(),rise:0};
  });
  let docked=false;
  return (u:number,arrived:boolean,dt:number)=>{
    hand.rotation.z=(dockPhase-u)*TAU;
    fish.rotation.z=-hand.rotation.z+.074*sin(4.5*z.time);
    back.visible=arrived;
    const rpg=z.ctx!.rpg;
    const near=z.ctx!.player.pos.distanceToSquared(pos)<76**2;
    if(near&&arrived&&!docked)audio.play('ferry_bell',{pos:clock,pitch:1.392,volume:.671});
    docked=arrived;
    for(let i=0;i<lamps.length;i++){
      const l=lamps[i];
      const up=rpg.flag(l.flag)||rpg.flag(l.order)||rpg.unlocked('cinder_gull');
      const d=up?1:0;
      l.rise+=Math.max(-dt*.84,Math.min(dt*.84,d-l.rise));
      l.fire.visible=!!up;
      const length=4.05-2.867*ease(0,1,l.rise);
      l.chain.scale.y=length;
      const tilt=.173*sin(z.time*1.784+i*2.3),side=sin(tilt)*.752;
      l.globe.rotation.set(0,l.a,tilt,'YXZ');
      l.globe.position.y=l.chain.position.y-length-.752*cos(tilt);
      l.globe.position.x=l.chain.position.x+cos(l.a)*side;
      l.globe.position.z=l.chain.position.z-sin(l.a)*side;
    }
  };
}
