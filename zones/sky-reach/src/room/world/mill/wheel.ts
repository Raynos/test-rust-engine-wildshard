/** A wheel with no axle. The grain cradles turn on iron rollers outside
 * the post ride. Both shoulders go under the same cap, in opposite directions. */
import type { Group, Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint, MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';
import { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, bake, brass, beam, redwood } from '../kitewick/craft.ts';
import type { hemp, stay } from '../kitewick/craft.ts';
import { sack } from '../kitewick/fittings.ts';
import type { lantern } from '../kitewick/fittings.ts';
import type { Zone } from '../zone.ts';

export const AXLE=V(-105.42,266.24,-68.34);
export const FREIGHT=V(-84.4,266,-66);
export const ochre:Paint={color:[0xb34524,0xf79a40],grain:true,ao:[.73,1]};
export const peacock:Paint={color:[0x173e4d,0x327c83],grain:true,ao:[.7,1]};
export const zinc:Paint={color:[0x303041,0x606475],kind:KIND.metal};
export const gilt:Paint={color:[0xd68038,0xffdc74],kind:KIND.metal};
export const cream:Paint={color:[0xe39958,0xffeec6],grain:true};
export const jade:Paint={color:0x46e1df,kind:KIND.glow,emissive:1.47};
export const honey:Paint={color:0xffb33d,kind:KIND.glow,emissive:1.55};
const {cos,sin}=Math;
const CUPS=16;
const R=9.43;

/** The copper-milled seal is repeated on every till, door and sack. */
export function millSeal(b:MeshBuilder,r:number,core:Paint,rich=false){
  b.push().scale(r);
  b.torus(.864,.111,6,20,brass);
  b.push().rotateX(PI/2);
  b.cyl(.878,.881,.124,14,peacock,0,-.095);
  b.cyl(.261,.312,.176,10,gilt,0,.063);
  b.cyl(.143,.162,.043,10,core,0,.212);
  b.pop();
  for(let i=0;i<8;i++){
    b.push().rotateZ(i*PI/4);
    const a=V(.21,.248,.104),c=V(-.101,.241,.11),d=V(.14,.751,.082),tip=V(-.09,.472,.216);
    b.tri(a,tip,d,brass,true);b.tri(c,tip,d,gilt,true);
    if(rich)b.tri(tip,c,a,cream,true);
    b.pop();
  }
  b.pop();
}

/** A continuous annular collision face is invariant under the wheel's
 * rotation. A rider can bank the full bore, land on top or fall below. */
function bore(zone:Zone){
  const h=zone.h.physics,n=48;
  const pts:number[]=[],faces:number[]=[];
  for(let i=0;i<n;i++){
    const a=i*TAU/n;
    const k=i*4,j=((i+1)%n)*4;
    for(const [r,d] of [[8.238,1.27],[10.36,1.27],[10.36,-1.27],[8.238,-1.27]]){
      pts.push(AXLE.x+r*cos(a),AXLE.y+r*sin(a),AXLE.z+d);
    }
    for(let l=0;l<4;l++){
      const w=(l+1)%4;
      faces.push(k+l,k+w,j+l,k+w,j+w,j+l);
    }
  }
  h.addTrimesh(new Float32Array(pts),new Uint32Array(faces),{surface:'wood'});
}

function drum(b:MeshBuilder){
  for(const side of SIDES){
    b.push().translate(0,0,1.086*side);
    b.torus(8.557,.318,7,68,peacock);
    b.torus(9.975,.149,7,68,zinc);
    b.torus(10.155,.13,6,68,brass);
    b.torus(8.334,.08,5,72,gilt,0,0,.134*side);
    b.torus(8.676,.044,4,72,jade,0,0,.318*side);
    const rim=detail(b,'throughMid');
    for(let j=0;j<CUPS*3;j++){
      b.push().rotateZ(TAU*j/(CUPS*3));
      b.box(.893,.278,.369,j%3?zinc:ochre,0,10.24,0);
      b.box(.687,.071,.401,brass,0,10.361,0);
      b.box(.58,.079,.226,j%3?cream:jade,0,8.258,.015*side);
      b.pop();
    }
    rim();b.pop();
  }
  const n=CUPS*3, r=8.573;
  for(let j=0;j<n;j++){
    b.push().rotateZ(TAU*j/n);
    b.box(2*r*Math.tan(PI/n)+.009,.347,2.142,j%3?redwood:beam,0,r,0);
    b.box(.074,.121,2.171,brass,0,r-.187,0);
    if(j%3===0)b.box(.191,.98,2.237,peacock,0,r+.598,0);
    b.pop();
  }
  for(let i=0;i<CUPS;i++){
    b.push().rotateZ(i*TAU/CUPS);
    for(const s of SIDES){
      const outside=1.091*s;
      for(const d of SIDES){
        b.beam(V(0,9.91,outside),V(d*1.46,8.49,outside),.241,ochre,.227);
        b.beam(V(.19*d,9.891,outside+.119*s),V(1.571*d,8.452,outside+.119*s),.057,brass);
      }
      b.box(.366,1.431,.32,redwood,0,9.394,outside);
      b.push().translate(0,R,outside+.226*s).rotateY(s<0?PI:0);
      millSeal(b,.427,i%4===0?honey:jade);
      b.pop();
      const bolts=detail(b,'near');
      for(let j=0;j<4;j++)b.sphere(.082,6,4,brass,-.136+.09*j,8.851,1.27*s);
      bolts();
    }
    b.pole(V(0,R,-1.32),V(0,R,1.32),.126,7,zinc);
    // Between the cups, the paddles catch the crosswind. Their curve
    // closes inwards to keep the throat free.
    b.push().rotateZ(PI/CUPS).translate(0,R,0).rotateZ(-.526);
    for(let j=0;j<5;j++){
      b.push().translate(.16*cos((j-2)*.441),.264*(j-2),0).rotateZ((j-2)*.155);
      b.box(.117,.28,1.966,j===2?cream:peacock);
      if(j%4===0)b.box(.185,.064,2.01,gilt);
      b.pop();
    }
    b.pop().pop();
  }
}

function cradles(b:MeshBuilder){
  b.box(1.98,.142,1.431,beam,0,-.697,0);
  for(const s of SIDES){
    for(let j=0;j<3;j++){
      b.box(2.092,.238,.096,j===2?cream:ochre,0,-.531+.204*j,s*.697);
      b.box(.103,.248,1.449,redwood,s*.939,-.531+.204*j,0);
    }
    b.box(2.145,.094,.114,peacock,0,-.028,.706*s);
    for(const k of SIDES)b.beam(V(.856*s,-.616,.726*k),V(0,.267,.868*k),.088,zinc);
  }
  const trim=detail(b,'throughMid');
  for(const s of SIDES){
    b.push().translate(s*.499,-.658,0).rotateZ(s*.139);
    sack(b,1.05,P.ivory);
    b.pop();
  }
  trim();
}

/** One wheel draw and one reused cradle cut. Each sling rotates back
 * around its pin, righting the load as it passes over the roof. */
export function wheel(z:Zone,root:Group,levels:TierSwitch[]){
  bore(z);
  const k=new Kit();drum(k.b);
  const rim=bake(root,k,'Hollow mill • sixteen iron bearings',true,levels);
  rim.position.copy(AXLE);
  const cradle=new Kit();cradles(cradle.b);
  const one=bake(rim,cradle,'Hollow mill • grain cradle',true,levels);
  const cups=[one];
  for(let i=1;i<4;i++){
    const g=one.clone();rim.add(g);cups.push(g);
  }
  for(let i=0;i<cups.length;i++)cups[i].position.set(R*sin(i*PI*.5),R*cos(i*PI*.5),0);
  const drive=new Kit(),b=drive.b;
  for(const s of SIDES){
    b.push().translate(0,0,s*1.243);
    b.torus(1.571,.187,6,32,brass);
    for(let j=0;j<12;j++){
      b.push().rotateZ(j*PI/6);
      b.box(.307,.456,.342,zinc,0,1.736,0);
      b.box(.143,1.336,.174,redwood,0,.839,0);
      b.pop();
    }
    b.push().translate(0,0,.27*s).rotateY(s>0?0:PI);
    millSeal(b,1.147,honey,true);
    b.pop().pop();
  }
  b.pole(V(0,0,-1.59),V(0,0,1.59),.41,12,zinc);
  const pinion=bake(root,drive,'Hollow mill • driving pinion',true,levels);
  pinion.position.copy(AXLE).x+=12.133;
  let speed=0,roll=0;
  return (dt:number,on:boolean,back:boolean,near:boolean)=>{
    speed+=((on?(back?.462:-.462):0)-speed)*(1-Math.exp(-dt*2.16));
    roll+=dt*speed;
    rim.rotation.z=roll;
    pinion.rotation.z=-roll*4;
    for(const [i,cup] of cups.entries()){
      cup.visible=near;
      if(near)cup.rotation.z=-roll+.107*speed*sin(2*roll+PI*i*.5);
    }
    return roll;
  };
}

