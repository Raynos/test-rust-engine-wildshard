import { audio } from '../../../cuts/audio.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, beam, brass, hemp, panel, redwood } from '../kitewick/craft.ts';
import { cask, sack } from '../kitewick/fittings.ts';
import { foundation, wash } from '../kitewick/masonry.ts';
import type { Zone } from '../zone.ts';
import { floor } from './threshold.ts';
import { cream, honey, millSeal, ochre, peacock, zinc } from './wheel.ts';

const grain:Paint={color:[0xbd6d44,0xffd974],ao:[.71,1]};
const basalt:Paint={color:[0x584252,0x967774],kind:KIND.rock,ao:[.651,.921],jitter:.071};
const tones=[P.ivory,0xffedc9,0xfbd597,0xffe4b0];
const teal=0x326c71;

/** The sail is bent over nine battens. The seam along the root,
 * and the top of each pocket, have no loose cloth to blow about. */
function wing(b:MeshBuilder,c:MeshBuilder,mark:number):void {
  b.pole(V(0,.123,0),V(0,6.887,0),.159,8,beam,.083);
  b.cyl(.112,.109,.26,8,brass,0,6.747,0);
  b.cone(.094,.224,8,cream,0,7.001,0);
  const tip=(u:number,v:number)=>{
    const chord=1.082+.501*v+.148*Math.sin(PI*v);
    return V(-.142+u*chord,1.333+v*5.421-u*.137,.061+u*(.261-.552*v));
  };
  for(let i=0;i<9;i++){
    const t=i/8;
    b.beam(tip(-.161,t),tip(1.063,t),i===0||i===8 ? .093 : .058,i===0||i===8?peacock:redwood);
    if(i===8)continue;
    b.beam(tip(1,t),tip(1,t+.125),.059,redwood);
    const end=detail(b,'throughMid');
    for(let j=0;j<3;j++){
      const u=(j+1)*.25;
      b.beam(tip(u,t),tip(u,t+.125),.036,beam);
    }
    end();
    const cloth=(u:number,h:number)=> {
      const p=tip(u,t+.125*h);
      p.z+=.033+.132*Math.sin(PI*h)*Math.sin(PI*u);
      return p;
    };
    const spans=[0,.086,.462,.526,.915,1];
    const mid=detail(c,'throughMid');
    for(let j=0;j<spans.length-1;j++){
      const u=spans[j],v=spans[j+1];
      const color=i===0||i===6||j===0||j===4?teal:i===7||j===2?mark:tones[(j*3+i)%4];
      for(let r=0;r<2;r++){
        const a=r*.5,d=a+.5;
        panel(c,cloth(u,a),cloth(u,d),cloth(v,d),cloth(v,a),color,r ? .091 : 0,r?0:.091);
      }
    }
    mid();
    const far=detail(c,'far');
    panel(c,cloth(0,0),cloth(0,1),cloth(1,1),cloth(1,0),i===6?teal:i===7?mark:P.ivory,0,0);
    far();
    const close=detail(b,'near');
    b.ring(.153-.055*t,.023,4,8,hemp,0,1.39+t*5.42,0);
    b.beam(tip(.901,t),tip(1,t+.084),.024,hemp);
    b.beam(tip(1,t),tip(.892,t+.061),.029,hemp);
    close();
  }
  b.beam(V(0,.263,0),tip(.948,0),.076,ochre);
  b.pole(V(0,.364,.367),tip(1,.087),.018,5,hemp);
}

export function sails({b,cloth}:Kit):void {
  b.pole(V(0,0,-.312),V(0,0,.271),.486,12,redwood,.534);
  for(let j=0;j<4;j++) {
    b.push().rotateZ(j*PI/2);
    cloth.push().rotateZ(j*PI/2);
    wing(b,cloth,j%2?0xdc5b31:0xeaa541);
    b.box(.273,.242,.288,brass,0,.552,0);
    b.pop();
    cloth.pop();
  }
  b.push().translate(0,0,.297);
  millSeal(b,.648,honey,true);
  b.pop();
}

function runner(b:MeshBuilder):void {
  b.cyl(.761,.814,.309,18,wash,0,.883,0);
  b.cyl(.768,.786,.062,18,brass,0,1.077,0);
  b.cyl(.339,.479,.117,10,peacock,0,1.181,0);
  b.cyl(.123,.131,3.061,9,beam,0,1.272,0);
  for(let i=0;i<12;i++){
    b.push().rotateY(i*TAU/12);
    b.beam(V(0,1.193,.451),V(.117,1.193,.743),.032,basalt);
    b.pop();
  }
  for(const y of [1.337,2.791,3.877]){
    b.cyl(.182,.191,.141,9,zinc,0,y,0);
    b.cyl(.193,.2,.027,9,brass,0,y+.081,0);
  }
  b.cyl(.753,.753,.087,16,peacock,0,3.377,0);
  b.cyl(.892,.913,.132,16,redwood,0,3.451,0);
  for(let i=0;i<28;i++){
    b.push().rotateY(i*TAU/28);
    b.box(.112,.179,.231,i%3?cream:ochre,0,3.496,.916);
    b.pop();
  }
}

function hopper(b:MeshBuilder):void {
  b.cyl(.861,.944,.326,16,foundation,0,floor,0);
  b.cyl(.799,.824,.276,16,basalt,0,.596,0);
  const trim=detail(b,'near');
  for(let i=0;i<18;i++){
    b.push().rotateY(i*TAU/18);
    b.box(.115,.281,.091,redwood,0,.733,.794);
    b.box(.082,.148,.078,brass,0,.769,.836);
    b.blob(.026,.026,.018,0,zinc,0,.783,.882);
    b.pop();
  }
  trim();
  b.cyl(.843,.843,.067,16,zinc,0,.729,0);
  for(const s of SIDES){
    b.boxOn(.138,2.411,.136,beam,.829*s,floor,-.132);
    b.beam(V(.691*s,.61,.461),V(.838*s,1.361,-.127),.112,redwood);
    b.box(.158,.204,.171,brass,.819*s,1.41,-.132);
    b.box(.181,.081,.177,ochre,.833*s,2.236,-.132);
  }
  b.cyl(.879,.24,.862,10,redwood,0,1.624,0,true);
  b.cyl(.789,.217,.813,10,beam,0,1.681,0,true);
  b.cyl(.911,.882,.084,10,peacock,0,2.468,0,true);
  b.cyl(.803,.789,.089,10,grain,0,2.327,0);
  const kernels=detail(b,'near');
  for(let i=0;i<44;i++){
    const a=2.399963*i,r=.213+.549*Math.sqrt(i/44);
    b.blob(.041,.032,.079,0,grain,Math.sin(a)*r,2.417,Math.cos(a)*r);
  }
  kernels();
  for(let i=0;i<10;i++){
    b.push().rotateY(i*TAU/10);
    b.beam(V(0,1.556,.204),V(0,2.507,.884),.088,cream);
    b.pop();
  }
  b.ring(.778,.026,4,16,brass,0,2.309,0);
  b.ring(.344,.036,4,16,zinc,0,1.786,0);
  b.push().translate(0,1.15,.736).rotateX(.383);
  b.box(.439,.061,.757,redwood,0,0,.338);
  b.box(.341,.039,.664,cream,0,.039,.329);
  for(const s of SIDES)b.box(.061,.141,.739,beam,s*.191,.047,.331);
  b.pop();
  b.cyl(.316,.264,.431,11,redwood,0,floor,1.343);
  b.ring(.283,.021,4,11,zinc,0,.378,1.343);
  for(const s of SIDES)b.torus(.067,.017,4,8,brass,s*.301,.551,1.343);
  for(let i=0;i<18;i++){
    const a=2.399963*i,r=.334+.422*Math.sqrt(i/18);
    b.blob(.042,.011,.031,0,cream,Math.sin(a)*r,.268,1.343+Math.cos(a)*r);
  }
  b.ring(.302,.023,4,11,zinc,0,.629,1.343);
  b.blob(.268,.131,.242,1,cream,0,.681,1.343);
}

function chamber(k:Kit):void {
  const b=k.b;
  b.push().translate(0,0,-.654);
  hopper(b);
  b.pop();
  k.solid(0,1.48,-.521,.845,1.25,.918);
  const end=detail(b,'near');
  for(let j=1;j<=7;j++){
    if(j%2&&j<7){
      b.push().rotateY(j*PI/4+PI/16);
      b.box(.736,1.094,.121,zinc,0,2.224,2.6);
      b.box(.596,.943,.058,honey,0,2.223,2.513);
      b.box(.067,.951,.088,beam,0,2.221,2.478);
      b.box(.635,.063,.106,beam,0,2.379,2.472);
      b.box(.952,.082,.38,redwood,0,1.716,2.513);
      b.pop();
    }
    const a=j*PI/4;
    b.push().rotateY(a);
    b.beam(V(0,3.992,.081),V(0,4.167,2.723),.188,redwood);
    b.box(.231,.203,.367,brass,0,4.154,2.531);
    b.push().translate(.026,floor,2.22);
    if(j===2||j===5||j===6){
      b.scale(.932);
      cask(b);
    } else sack(b,1.144,P.ivory);
    b.pop();
    if(j===3||j===4||j===6){
      for(let n=-1;n<=1;n+=2){
        b.push().translate(n*.564,floor,2.247);
        sack(b,.946,P.sail);
        b.pop();
      }
    }
    b.pop();
  }
  end();
  for(const s of SIDES) {
    b.cyl(.022,.024,.892,6,zinc,s*1.56,3.318,.942);
    k.lantern(s*1.56,2.936,.942,1.229);
  }
}

export function drive(z:Zone,k:Kit):void {
  chamber(k);
  const wheel=z.piece(sails);
  wheel.name='Millstone • windshaft';
  wheel.position.copy(k.world(0,9.278,4.809));
  wheel.rotation.order='YXZ';
  wheel.rotation.y=.5;
  wheel.rotation.z=.681;
  wheel.scale.setScalar(.921);
  const stone=z.piece(({b})=>runner(b));
  stone.name='Millstone • runner';
  stone.position.copy(k.world(0,0,-.654));
  const leading=k.world(0,5.4,4.812);
  const bearing=k.world(0,1.347,-.654);
  let speed=0;
  z.ticks.push((dt,{player,rpg,combat})=>{
    const signal=rpg.flag('millstone_vane');
    const wanted=signal ? signal===2 ? -.641 : .641 : 0;
    speed+=(wanted-speed)*(1-Math.exp(-dt*1.716));
    const prior=wheel.rotation.z;
    wheel.rotation.z+=speed*dt;
    stone.rotation.y=.5-wheel.rotation.z*2.25;
    if(Math.abs(speed)<.114||player.pos.distanceToSquared(bearing)>44**2||player.frozen
      ||!player.alive||rpg.dialog.current||combat.inCombat())return;
    const quarter=2/PI;
    const vane=Math.floor(wheel.rotation.z*quarter);
    if(vane!==Math.floor(prior*quarter)){
      audio.play('mill_sail',{pos:leading,power:Math.abs(vane)%2});
    }
    const knock=Math.floor(wheel.rotation.z*quarter*3+.38);
    if(knock!==Math.floor(prior*quarter*3+.38)){
      audio.play('mill_roll',{pos:bearing,power:Math.abs(speed)});
    }
  });
}
