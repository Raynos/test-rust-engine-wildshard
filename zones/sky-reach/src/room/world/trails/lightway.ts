import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { brass, PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { glowHalfWidth } from '../ways.ts';
import type { Way } from '../ways.ts';
import { GlowStrip } from './glowStrip.ts';
import type { Zone } from '../zone.ts';

const horn: Paint={color:[0x605258,0xf5d59a],kind:KIND.rock,ao:[.71,1]};
const slate: Paint={color:[0x2e2639,0x745663],kind:KIND.rock,ao:[.75,.93]};
const jade: Paint={color:[0x17253c,0x28616f],kind:KIND.metal};
const bronze: Paint={color:[0x593037,0xc97032],kind:KIND.metal};
const lip: Paint={color:0xffdf83,kind:KIND.metal};
const sky: Paint={color:0x52e4ed,kind:KIND.glow,emissive:1.63};
const glass: Paint={color:[0x087d9c,0xd2ffff],kind:KIND.glow,emissive:.914};
const midnight: Paint={color:0x24334b};
const primer: Paint={color:0x8abdc7,kind:KIND.metal};
type Ground=(x:number,z:number, lift?:number)=>number;

/** Six metres of run-in can disappear into alpine grass. Repeat the
 * colour of the span on the ground, wherever it meets the bank. */
function paving(b:MeshBuilder,land:Ground,d:number){
  const tile=(x0:number,x1:number,a:number,c:number,paint:Paint,h:number)=>{
    const p=(x:number,z:number)=>V(x,land(x,z,h),z);
    const l=p(x0,a),q=p(x0,c),r=p(x1,c),s=p(x1,a);
    b.quad(l,q,r,s,{...paint,flat:true});
    const lip=(x:number,z:number)=>V(x,land(x,z,h-.139),z);
    b.quad(l,lip(x0,a),lip(x0,c),q,slate);
    b.quad(s,r,lip(x1,c),lip(x1,a),slate);
    b.quad(l,s,lip(x1,a),lip(x0,a),slate);
  };
  for(let j=0;j<12;j++){
    const q=j/12;
    const a=-d-.738+(d+1.03)*q,c=a+(d+1.03)/12-.021;
    const w=glowHalfWidth((a+c)/2)-.156+.294*q;
    for(const s of SIDES){
      const p=s>0?.012:-w;
      tile(p,s>0?w:-.012,a,c,j%3===2?{color:0x805a57,kind:KIND.rock}:{color:0x544054,kind:KIND.rock},.081);
      const x=s*(w+.18);
      tile(x-.145,x+.145,a,c,j%2?bronze:jade,.104);
      b.pole(V(x,land(x,a,.128),a),V(x,land(x,c,.128),c),.033,6,j%3===0?lip:sky);
      const close=detail(b,'near');
      for(const t of SIDES){
        b.cyl(.033,.043,.016,6,lip,x+t*.087,land(x,c-.063,.108),c-.063);
      }
      close();
      if(j%3)continue;
      // Each enamel feather curls away from the copper spine.
      // Take the height at both lips so the gauze sits flush on a bank.
      const inlay=(h:number,offset:number,dye:Paint,width:number,reach:number)=>{
        const f=(x:number,z:number)=>{
          x*=s;
          z+=a+offset;
          return V(x,land(x,z,h),z);
        };
        for(let i=0;i<4;i++){
          const u=i/4,v=(i+1)/4;
          const edge=(t:number,side:number)=>f(t*reach,.847-.714*t+.14*Math.sin(PI*t)+side*width*(1-.88*t*t));
          const l=edge(u,-1),r=edge(u,1),p=edge(v,1),q=edge(v,-1);
          if(s>0)b.quad(l,r,p,q,{...dye,flat:true});
          else b.quad(q,p,r,l,{...dye,flat:true});
        }
      };
      inlay(.128,0,bronze,.267,w-.031);
      inlay(.138,.025,jade,.198,w-.05);
      inlay(.148,.062,sky,.104,w-.089);
      inlay(.154,-.103,lip,.025,w-.257);
      const close2=detail(b,'throughMid');
      for(let i=0;i<5;i++){
        const q=i*.177,t=.265+q;
        const x0=s*t, z0=a+.675-.567*t;
        b.pole(V(x0,land(x0,z0,.159),z0),
          V(x0-s*.164,land(x0-s*.164,z0-.223,.159),z0-.223),.026,4,brass,.008);
      }
      close2();
      if(s>0){
        b.push().translate(0,land(0,a+.82,.16),a+.82).scale(1,1,1.72);
        b.cyl(.183,.21,.042,4,brass);
        b.cyl(.129,.136,.032,4,jade,0,.043,0);
        b.cyl(.083,.087,.023,4,glass,0,.069,0);
        b.pop();
      }
    }
  }
}

/** An old lightway is built on two tuning forks. The inner horns
 * drop into the running light. The longer ones carry the glass drops. */
function beacon(k:Kit,s:number) {
  const b=k.b;
  b.push().translate(2.215*s,0,-.631);
  b.lathe([[.483,-.642],[.476,.121],[.383,.336],[.356,.581],[.382,.616],
    [.354,.77],[.241,1.397],[.227,1.853],[.279,2.064]],8,horn);
  b.cyl(.433,.475,.128,8,slate,0,.145,0);
  b.cyl(.405,.337,.127,8,bronze,0,.591,0);
  b.cyl(.295,.297,.286,8,jade,0,1.884,0);
  b.ring(.412,.024,5,12,lip,0,.708,0);
  for(const t of SIDES){
    b.push().translate(0,2.366,0);
    if(t>0)b.torus(.366,.085,6,15,bronze);
    b.torus(.378,.026,6,17,lip,0,0,t*.084);
    b.torus(.284,.023,6,17,sky,0,0,t*.046);
    b.pop();
    b.pole(V(0,.594,.351*t),V(0,1.973,.243*t),.073,6,jade,.064);
    b.pole(V(0,.762,.414*t),V(0,1.838,.322*t),.019,5,sky);
    for(let i=0;i<3;i++){
      b.push().translate(-s*(.36-.048*i),.892+i*.358,.088*t).rotateX(t*.59);
      b.box(.061,.092,.289,sky);
      b.pop();
    }
  }
  b.push().translate(.247*s,2.116,.015).rotateZ(-.244*s);
  b.cyl(.117,.167,1.296,7,jade);
  b.cyl(.135,.112,.191,7,brass,0,1.114,0);
  b.pole(V(0,1.284,0),V(0,1.803,0),.131,7,glass,.016);
  b.pole(V(-.105*s,.429,-.021),V(-.129*s,1.184,-.017),.029,5,brass);
  b.pop();
  b.pole(V(-s*.301,2.2,0),V(-s*.373,2.951,0),.112,6,brass,.009);
  b.pole(V(-s*.242,1.868,0),V(-s*.431,.457,0),.066,7,sky,.022);
  b.push().translate(0,2.398,0).scale(.741,1,.741);
  b.lathe([[.002,-.318],[.196,0],[.143,.156],[.018,.287],[.001,.356]],6,glass);
  b.pop();

  const close=detail(b,'near');
  for(let i=0;i<8;i++){
    b.push().rotateY(i*TAU/8);
    b.sphere(.034,6,4,brass,0,.303,.396);
    b.box(.044,.119,.18,jade,0,.472,.32);
    b.sphere(.031,6,4,lip,0,2.024,.298);
    b.pop();
  }
  for(const t of SIDES) {
    for(let j=0;j<4;j++){
      const a=(j+.5)*PI/4;
      b.push().translate(.391*Math.cos(a),2.366+.391*Math.sin(a),.078*t).rotateZ(a);
      b.box(.091,.046,.069,jade);
      b.pop();
    }
  }
  close();
  b.pop();
  k.light(2.215*s,2.4,-.63,1.578,0x6fdaff);
}

/** A painted board above three waves. Both banks face the rider.
 * The destination on the bottom plank is the island on the other side. */
function boardSign(b:MeshBuilder,what:string){
  b.push().translate(2.414,1.347,-1.223).rotateY(PI-.316);
  b.box(1.509,.776,.126,jade);
  b.box(1.399,.672,.14,midnight);
  for(const s of SIDES){
    b.box(1.498,.036,.156,brass,0,s*.377,0);
    b.box(.048,.77,.148,brass,.744*s,0,0);
  }
  b.push().translate(0,-.171,.079);
  caption(b,what.toUpperCase(),.112,1.21,{color:0xf7d79e});
  b.pop();
  b.push().translate(0,.139,.088).rotateZ(.127);
  b.box(.742,.071,.052,sky);
  for(const s of SIDES){
    b.beam(V(.357*s,0,0),V(.515*s,.076,0),.059,sky);
    b.box(.078,.092,.041,lip,.263*s,.043,0);
  }
  b.pop();
  for(let j=0;j<3;j++)b.box(.113+.068*j,.03,.047,primer,-.158+.115*j,.038+.012*j,.088);
  b.pop();
}

export function lightway(z:Zone,w:Way,reverse:boolean){
  const bank=reverse?w.to:w.from;
  const to=reverse?w.from:w.to;
  const id=bank.place;
  if(!id||!to.place)return;
  const p=bank.pos;
  const strip=new GlowStrip(w,reverse);
  const start=strip.start;
  const dx=p.x-start.x,dz=p.z-start.z,d=Math.hypot(dx,dz);
  const yaw=Math.atan2(dx,dz),c=Math.cos(yaw),s=Math.sin(yaw);
  const island=z.isl(id),base=p.y-.25;
  const kit=z.kit(id).at(p.x,base,p.z,yaw);
  const land:Ground=(x,t,lift=0)=>(island.topY(p.x+c*x+s*t,p.z-s*x+c*t)??base)-base+lift;
  for(let i=0;i<=3;i++)z.h.world.addClearing(id,p.x-dx*i/3,p.z-dz*i/3,Math.max(3.27,glowHalfWidth(-d*i/3)+.77));
  paving(kit.b,land,d);
  for(const dir of SIDES){
    beacon(kit,dir);
    // Keep the Heights spur's existing open edges at the pier.
    if(id!=='heights_dock'&&id!=='kite_camp')kit.solid(dir*2.215,1.5,-.631,.35,1.8,.35,'stone');
  }
  const medium=detail(kit.b,'throughMid');
  const destination=z.isl(to.place).def.name??to.place;
  boardSign(kit.b,destination);
  medium();

  z.glowStrips.push(strip);
  const idSide=`${w.id}:${id}`;
  const ready=()=>{
    const rider=z.ctx?.player;
    return !!rider?.canBoard && rider.mode==='foot' && rider.grounded && !rider.launched;
  };
  const call=p.clone().lerp(start,.64);
  call.y=island.topY(call.x,call.z)??base;
  z.h.sites.addInteractable({
    id:`ride:${idSide}`,kind:'object',pos:call,name:destination,verb:'Ride to',radius:5.35,
    canUse:()=>ready() && strip.ready(z.ctx!.player.pos),
    onUse:()=>z.ctx?.player.mountBoard(),
  });

  // A rider who dropped below the light can reach the blue tiles again.
  // Keep the handline low enough that it never competes with the ride.
  const low=p.clone().addScaledVector(p.clone().sub(start),.53);
  // On the bevel there are exposed ledges below the top height field.
  low.y=base-4.48;
  if(id!=='heights_dock'&&id!=='kite_camp'){
    const landing=start.clone();
    landing.y=(island.topY(start.x,start.z)??base)+.1;
    z.h.sites.addInteractable({
      id:`recover:${idSide}`,kind:'object',pos:low,verb:'Catch wind to',name:'Glow bridge',radius:4.6,
      canUse:()=>ready() && z.ctx!.player.pos.y<base-1.85,
      onUse:()=>z.ctx?.player.rideGust(landing,4.4,1.07),
    });
  }
}
