/** Sign the paper, start the race and unlock the miller's cache.
 * Every moving piece reads the same receipt saved in the story. */
import type { Group, Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { damp } from '../../util/noise.ts';
import { detail } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';
import { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, bake, beam, bell, brass, hemp, redwood } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone, ZoneCtx } from '../zone.ts';
import { cream, gilt, honey, millSeal, ochre, peacock, zinc } from './wheel.ts';
import type { jade } from './wheel.ts';

type Fx=ZoneCtx['fx'];
const scarlet:Paint={color:0xd63428,sss:.66,finish:16};
const linen:Paint={color:0xffecc4,sss:.54,finish:16};
const {sin,cos}=Math;

/** Both ends of the run use the same book. The ink, edge binding
 * and the curled corner follow the slope of its wooden lid. */
function entryBook(b:MeshBuilder,farm:boolean):void{
  const near=detail(b,'near');
  const ink:Paint={color:0x653243};
  const faint:Paint={color:0xb87559};
  b.box(.686,.031,.609,peacock,-.111,.091,-.068);
  b.push().translate(-.111,.152,-.068).rotateX(-PI/2);
  const line=(x:number,y:number,w:number,h:number,paint:Paint)=>{
    b.quad(V(x-w*.5,y-h*.5,0),V(x+w*.5,y-h*.5,0),V(x+w*.5,y+h*.5,0),V(x-w*.5,y+h*.5,0),paint);
  };
  line(0,.141,.567,.008,ink);
  line(0,.122,.567,.004,faint);
  line(-.232,-.062,.005,.338,faint);
  line(.137,-.062,.005,.338,faint);
  for(let i=0;i<6;i++)line(0,.069-i*.061,.567,.003,faint);
  b.push().translate(-.037,.201,.003);
  caption(b,farm?'MILLSTONE':'KITEWICK',.062,.461,ink);
  b.pop();
  for(let row=0;row<4;row++){
    const y=.096-row*.061;
    b.push().translate(-.127,y,.003);
    caption(b,['GRAIN','POST','FLOUR','POST'][row],.031,.184,ink);
    b.pop();
    for(let i=0;i<[4,2,3,1][row];i++){
      b.push().translate(.17+i*.023,y,.003).rotateZ(.171);
      line(0,0,.008,.032,ink);
      b.pop();
    }
  }
  b.push().translate(.014,-.19,.003);
  b.beam(V(-.14,-.006,0),V(-.086,.019,0),.004,ink);
  b.beam(V(-.086,.019,0),V(-.099,-.023,0),.005,ink);
  b.beam(V(-.099,-.023,0),V(-.024,.041,0),.005,ink);
  b.beam(V(-.024,.041,0),V(-.051,-.017,0),.005,ink);
  b.beam(V(-.051,-.017,0),V(.076,.009,0),.005,ink);
  b.pop();
  b.push().translate(.243,.204,.002);
  for(let i=0;i<4;i++){
    b.push().rotateZ(i*PI/2+.438);
    b.tri(V(0,.006,0),V(0,.067,0),V(.026,.019,0),scarlet,true);
    b.pop();
  }
  b.pop();
  b.tri(V(.211,-.279,0),V(.316,-.153,0),V(.239,-.19,.033),{color:P.sail},true);
  b.box(.035,.576,.018,redwood,-.31,0,.004);
  for(let j=-1;j<=1;j++)b.box(.049,.054,.029,brass,-.309,j*.213,.002);
  b.pop();
  near();
}

/** Sloping lid, wax, quill and a page that comes off when you sign. */
export function ledger(zone:Zone,root:Group,b:MeshBuilder,steps:TierSwitch[],at:Vector3,farm:boolean){
  const island=zone.isl(farm?'millstone':'kitewick');
  const {x,z}=at;
  at.y=island.topY(x,z)??island.def.y;
  zone.h.physics.addBox(x,at.y+.455,z,.367,.511,.476,0,{surface:'wood'});
  const yaw=-PI/2+(farm?-.133:.296);
  b.push().translate(x,at.y,z).rotateY(yaw);
  b.box(1.271,.239,.86,beam,0,.097,0);
  for(const side of SIDES){
    b.box(.142,.989,.698,peacock,side*.447,.593,0);
    b.box(.175,.157,.731,brass,side*.447,.284,0);
    b.box(.067,.611,.741,gilt,side*.447,.581,0);
    b.box(.194,.11,.77,gilt,side*.447,1.023,0);
  }
  for(let j=0;j<3;j++){
    const y=.321+j*.249;
    b.box(.811,.219,.588,redwood,0,y,0);
    b.sphere(.061,6,4,brass,0,y,.334);
  }
  b.push().translate(0,1.01,0).rotateX(.317);
  b.box(1.17,.151,.823,ochre);
  b.box(.641,.061,.561,linen,-.111,.117,-.068);
  entryBook(b,farm);
  b.box(1.198,.134,.126,brass,0,.087,.361);
  b.pop();
  const near=detail(b,'throughMid');
  b.cyl(.074,.097,.244,8,zinc,.394,1.081,.038);
  b.cyl(.093,.104,.038,8,gilt,.394,1.284,.038);
  b.push().translate(.379,1.228,.032).rotateZ(-.341);
  b.pole(V(0,0,0),V(0,.721,0),.016,5,gilt);
  for(let j=0;j<6;j++)for(const side of SIDES){
    const a=.221+j*.077;
    b.tri(V(0,a,0),V(side*.112*sin(j*.56+.43),a+.114,.017),V(0,a+.105,0),side>0?scarlet:cream,true);
  }
  b.pop();
  b.pole(V(-.341,1.131,-.317),V(-.341,2.25,-.317),.052,7,peacock);
  b.pole(V(-.389,2.158,-.317),V(.52,2.158,-.317),.047,6,brass);
  b.pole(V(.296,2.141,-.317),V(.296,2.004,-.317),.027,5,hemp);
  bell(b,.296,1.776,-.317,.331);
  b.push().translate(-.341,2.199,-.317);millSeal(b,.208,honey);b.pop();
  near();
  b.pop();

  const k=new Kit(),c=k.b;
  c.box(.623,.413,.046,linen);
  c.tri(V(-.308,.204,.031),V(.308,.204,.031),V(0,-.066,.088),{color:0xf5bd6e},true);
  c.sphere(.075,9,6,scarlet,0,-.071,.069);
  c.sphere(.032,7,5,honey,0,-.071,.134);
  const mail=bake(root,k,'Millstone • receipt for signing',false,steps);
  mail.position.copy(at);
  mail.rotation.y=yaw;
  const leg=farm?'return':'outbound';
  const key='millstone:'+leg+':';
  let last:boolean|undefined,t=0;
  return (dt:number,rpg:ZoneCtx['rpg'],fx:Fx)=>{
    const wants=(cargo:string)=>!!rpg.flag(key+cargo)&&!rpg.flag(key+cargo+':signed');
    const ready=wants('post')||wants('freight');
    t+=dt;
    mail.position.y=at.y+1.631+.07*sin(t*3.146);
    mail.rotation.z=.097*sin(2.143*t);
    mail.visible=ready;
    if(last!==undefined&&last!==ready){
      if(ready)fx.burst(mail.position,16,[1,.88,.33],2.4,.086,.95,6);
      else fx.flutter(mail.position,9,[.98,.79,.34],2.85,.71);
    }
    last=ready;
  };
}

/** Two racing colours, a turning chronograph and one brass bell. */
export function pennant(zone:Zone,root:Group,b:MeshBuilder,steps:TierSwitch[],at:Vector3){
  const x=at.x-.488,z=at.z+.134;
  const y=zone.isl('millstone').topY(x,z)??at.y;
  b.push().translate(x,y,z).rotateY(2.07);
  b.cyl(.33,.511,.321,8,redwood,0,-.093);
  b.cyl(.337,.351,.084,8,brass,0,.219);
  b.cyl(.084,.134,2.626,9,peacock,0,.301);
  b.pole(V(-.258,2.682,0),V(1.527,2.682,0),.046,7,brass);
  b.sphere(.139,8,6,honey,0,2.939,0);
  for(let j=0;j<8;j++)for(let i=0;i<4;i++){
    const p=(v:number,t:number)=>V(.126+v*1.285,2.662-t*.719,.087*sin(v*7+.413*t));
    const u=j/8,t=i/4;
    b.quad(p(u,t),p(u+.125,t),p(u+.125,t+.25),p(u,t+.25),{...((i+j)%2?peacock:linen),sway:.131*u},true);
  }
  b.push().translate(0,1.491,.099).rotateX(PI/2);
  b.cyl(.455,.479,.129,22,brass);
  b.cyl(.401,.413,.062,22,peacock,0,.113);
  b.pop();
  for(let j=0;j<12;j++){
    b.push().translate(0,1.491,.269).rotateZ(j*PI/6);
    b.box(.041,.093,.026,j%3?cream:gilt,0,.339,0);b.pop();
  }
  bell(b,-.298,2.319,0,.378);
  b.pop();
  const k=new Kit();
  k.b.sphere(.062,6,4,brass,0,0,0);
  k.b.tri(V(-.052,-.099,0),V(.045,-.099,0),V(0,.341,0),honey,true);
  const dial=bake(root,k,'Millstone • starter',false,steps);
  dial.position.set(x+sin(2.07)*.317,y+1.491,z+cos(2.07)*.317);
  dial.rotation.y=2.07;
  let hand=0;
  return (dt:number,clock:number,race:string|null,fx:Fx)=>{
    if(race==='racing'){
      if(!hand)fx.burst(dial.position,9,[.133,.789,.786],1.58,.066,.721,3);
      hand+=dt;
    } else if(!race)hand=0;
    dial.rotation.z=hand?-TAU*hand/6:.017*cos(clock*2.31);
  };
}

export function highCache(zone:Zone,root:Group,b:MeshBuilder,steps:TierSwitch[],at:Vector3){
  const x=at.x,z=at.z-.386,y=zone.isl('millstone').topY(x,z)??at.y;
  zone.h.physics.addBox(x,y+.336,z,.613,.375,.367,0,{surface:'wood'});
  b.push().translate(x,y,z);
  b.box(1.292,.132,.887,beam,0,.081,0);
  b.box(1.094,.119,.708,zinc,0,.121,0);
  for(const side of SIDES){
    for(let j=0;j<4;j++){
      b.box(1.23,.139,.072,j===3?ochre:peacock,0,.191+.131*j,.36*side);
      b.box(.064,.142,.732,j===3?ochre:peacock,.584*side,.191+.131*j,0);
    }
    for(const s of SIDES)b.box(.128,.615,.093,gilt,s*.471,.341,.392*side);
    b.box(1.28,.056,.126,brass,0,.584,.357*side);
  }
  b.push().translate(0,.437,.418);millSeal(b,.188,honey);b.pop();
  b.pop();
  const k=new Kit(),c=k.b;
  for(let j=0;j<10;j++){
    const a=(j-4.5)*PI/10;
    c.push().translate(0,cos(a)*.273,.386+.389*sin(a)).rotateX(a*.786);
    c.box(1.241,.082,.145,peacock);
    for(const s of SIDES)c.box(.134,.064,.152,brass,.471*s,.061,0);
    c.pop();
  }
  for(const s of SIDES){
    c.push().translate(.577*s,.012,.383).rotateZ(PI/2).scale(.671,1,1);
    c.cyl(.388,.388,.073,18,ochre,0,-.039,0);
    c.pop();
  }
  const lid=bake(root,k,'Millstone • high cache',true,steps);
  lid.position.set(x,y+.619,z-.386);
  const treasure=new Kit();
  for(let j=0;j<18;j++){
    const a=j*2.41,u=Math.sqrt(j/18);
    treasure.b.cyl(.082,.082,.061,9,j%4?gilt:honey,.394*u*cos(a),.242-.111*u,.216*u*sin(a));
  }
  const coins=bake(root,treasure,'Millstone • eighteen marks',false,steps);
  coins.position.set(x,y+.22,z);
  let last:boolean|undefined,f=0;
  return(dt:number,opened:boolean,fx:Fx)=>{
    if(last===false&&opened){
      fx.burst(lid.position,31,[1,.634,.098],4.25,.122,.785,9);
      fx.flutter(lid.position,13,[1,.844,.371],3.479,.868);
    }
    f=last===undefined?+opened:damp(f,+opened,7.9,dt);
    lid.rotation.x=-1.874*f;
    coins.visible=f<.79;
    coins.position.y=y+.227+f*f*1.93;
    last=opened;
  };
}
