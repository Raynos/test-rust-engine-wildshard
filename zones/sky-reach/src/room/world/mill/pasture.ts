import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import type { Island } from '../island.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, beam, brass, hemp, panel, redwood } from '../kitewick/craft.ts';
import { cream, ochre, peacock, zinc } from './wheel.ts';

export type Ground=(x:number,z:number,up?:number)=>Vector3;
export function slope(k:Kit,island:Island):Ground {
  const y=k.world(0,0,0).y;
  return (x,z,up=0)=>{
    const p=k.world(x,0,z);
    return V(x,(island.topY(p.x,p.z)??y)-y+up,z);
  };
}

const stone:Paint={color:[0x6f4756,0xb4866f],kind:KIND.rock,jitter:.071};

/** Bury each pier individually, including the gatepost at the low
 * end of the field. The handrail follows the same local fall. */
export function enclosure(k:Kit,ground:Ground,x:number,z:number,w:number,d:number,
  opening:number,gap:number,pen=false):void {
  const b=k.b;
  const left=x-w*.5,right=x+w*.5,fore=z+d*.5,aft=z-d*.5;
  const a=ground(left,opening+gap*.5),exit=ground(left,opening-gap*.5);
  const top=pen?1.094:.924;
  function stake(p:Vector3,entry:boolean) {
    const size=entry ? .184 : .126;
    b.push().translate(p.x,p.y,p.z);
    b.boxOn(size,top+.441,size,entry?peacock:beam,0,-.28,0);
    b.box(size+.042,.124,size+.043,entry?brass:cream,0,top+.114,0);
    b.push().translate(0,top+.167,0).rotateY(PI/4);
    b.cone(size*.921,entry ? .306 : .113,4,entry?ochre:redwood);
    b.pop();
    const close=detail(b,'near');
    b.cyl(size*1.013,size*1.502,.26,7,stone,0,-.131,0);
    for(let j=0;j<3;j++) b.push().rotateY(PI/4).ring(size*.766,.016,3,4,hemp,0,.261+j*.034,0).pop();
    close();
    b.pop();
  }
  function side(from:Vector3,to:Vector3,entry=false){
    const dx=to.x-from.x,dz=to.z-from.z;
    const len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
    const n=Math.max(1,Math.round(len/1.67));
    let p=from;
    for(let i=1;i<=n;i++) {
      const q=ground(from.x+dx*i/n,from.z+dz*i/n);
      const h=(p.y+q.y+top)*.5;
      k.solid((p.x+q.x)*.5,h,(p.z+q.z)*.5,.089,top*.5+Math.abs(p.y-q.y)*.45,len/n*.5,'wood',yaw);
      for(const y of [top*.466,top*.898]){
        b.beam(V(p.x,p.y+y,p.z),V(q.x,q.y+y,q.z),.083,pen?redwood:peacock,.114);
      }
      const middle=detail(b,'throughMid');
      if(pen||i===1||i===n) b.beam(V(p.x,p.y+top*.449,p.z),V(q.x,q.y+top*.92,q.z),.063,ochre);
      b.beam(V(p.x,p.y+top*.946,p.z),V(q.x,q.y+top*.946,q.z),.041,cream,.092);
      middle();
      const close=detail(b,'near');
      for(const sign of SIDES){
        b.push().translate(p.x,p.y+.712,p.z).rotateY(yaw);
        b.box(.039,.211,.144,zinc,.064*sign,0,0);
        b.blob(.016,.026,.024,0,brass,.087*sign,.037,0);
        b.pop();
      }
      close();
      stake(q,entry&&i===n);
      p=q;
    }
  }
  const p=ground(left,fore),q=ground(right,fore),r=ground(right,aft),s=ground(left,aft);
  stake(a,true);
  side(a,p);
  side(p,q);
  side(q,r);
  side(r,s);
  side(s,exit,true);
  for(const end of [a,exit]){
    for(const side of SIDES){
      const strip=(u:number,v:number)=>V(end.x-.053-u*.427+.122*Math.sin(u*4.831),
        end.y+top+.068-u*.478+v*.071,end.z+.058*side+u*.261*side);
      for(let i=0;i<6;i++){
        const u=i/6,v=(i+1)/6;
        panel(k.cloth,strip(u,0),strip(v,0),strip(v,1),strip(u,1),
          i===3?0xf8c251:side>0?0xe95233:0xffefcc,.281*u,.281*v);
      }
    }
  }
}
