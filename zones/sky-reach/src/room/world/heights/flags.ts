import type { Vector3 } from 'three';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, beam, brass, hemp, panel } from '../kitewick/craft.ts';

/** The corners are sewn to the same two points used by the line. A
 * narrow fold through the middle catches the sun as each cloth swings. */
export function prayerLine(k:Kit,a:Vector3,c:Vector3,n:number,sag:number,colors:number[]):void {
  const b=k.b, cloth=k.cloth;
  const along=c.clone().sub(a).setY(0);
  const length=along.length();
  const outward=V(along.z,0,-along.x).normalize();
  const point=(t:number)=>{
    const p=a.clone().lerp(c,t);
    p.y-=4*t*(1-t)*sag;
    return p;
  };
  const pitch=Math.max(.021,length/n);
  const size=Math.min(.744,.393+.218*pitch);
  const end=detail(b,'throughMid');
  const flying=detail(cloth,'throughMid');
  for(let i=0;i<n;i++){
    const t=(i+.5)/n;
    const w=Math.min(.344,.318/pitch)/n;
    const left=point(t-w),right=point(t+w);
    const color=colors[i%colors.length],trim=colors[(i+1)%colors.length];
    b.beam(point(i/n),left,.021,hemp);
    b.beam(left,right,.024,hemp);
    b.beam(right,point((i+1)/n),.021,hemp);
    const height=size*(1+.114*Math.sin(13.72*i));
    const fold=(u:number,v:number)=>{
      const gather=v<.62 ? 0 : (v-.62)*.935;
      const s=u*(1.-2*gather)+gather;
      const p=left.clone().lerp(right,s);
      p.y-=height*v;
      return p.addScaledVector(outward,v*(Math.sin(i*4.37+v*5)*.092+.084*Math.sin(u*PI)));
    };
    const rows=[0,.119,.632,.784,1];
    for(let j=0;j<4;j++) {
      const p=rows[j],q=rows[j+1];
      for(let h=0;h<2;h++) {
        const u=h*.5,v=u+.5;
        panel(cloth,fold(u,p),fold(u,q),fold(v,q),fold(v,p),j===0||j===2?trim:color,
          .343*p,.343*q,.63);
      }
    }
  }
  end();
  flying();
}

export function pennant(k:Kit,x:number,y:number,z:number,w:number,h:number,color:number,trim:number,rot:number):void {
  const b=k.b, cloth=k.cloth;
  b.push().translate(x,y,z).rotateY(rot);
  cloth.push().translate(x,y,z).rotateY(rot);
  const r=w*.5;
  const amount=Math.min(.23,h*.122);
  const weight=(v:number)=>v*v*.328+Math.sin(v*PI)*.138;
  const fly=(u:number,v:number)=>{
    const fold=Math.sin(v*6.28+u*.447)*amount+.08*Math.sin(u*6.283);
    const tail=h*Math.max(0,v-.7)*.544*(1.-Math.abs(u));
    return V(u*r+v*.083,-v*h-tail,v*fold+amount*Math.sin(v*PI));
  };
  // A long diamond woven into the central band. Its points meet
  // along the actual seams so the reverse carries the same pattern.
  const rows=[0,.036,.113,.244,.307,.39,.476,.554,.626,.711,.795,.867,.954,1];
  const cols=[-1,-.923,-.662,-.37,-.103,.103,.37,.662,.923,1];
  const mid=detail(cloth,'throughMid');
  for(let i=0;i<rows.length-1;i++) {
    const a=rows[i],c=rows[i+1];
    for(let j=0;j<cols.length-1;j++){
      const u=cols[j],v=cols[j+1];
      const diamond=Math.abs(i-5)+Math.abs(j-4)===2;
      const edge=i===0 || i===11 || i===12 || j===0 || j===8 || diamond || (i===5 && j===4);
      panel(cloth,fly(u,a),fly(u,c),fly(v,c),fly(v,a),edge?trim:color,weight(a),weight(c));
    }
  }
  mid();
  const far=detail(cloth,'far');
  for(let i=0;i<3;i++){
    const a=i/3,c=(i+1)/3;
    panel(cloth,fly(-1,a),fly(-1,c),fly(1,c),fly(1,a),i===2?trim:color,weight(a),weight(c));
  }
  far();
  b.pole(V(-r-.147,0,0),V(r+.147,0,0),.041,7,beam);
  const close=detail(b,'near');
  for (const s of SIDES) {
    b.pole(V(s*(r+.027),0,0),V(s*(r+.087),0,0),.059,7,brass);
    const p=V(s*r*.853,0,0);
    for(let i=0;i<3;i++) b.push().translate(p.x+s*i*.024,0,0).rotateY(PI/2)
      .torus(.047,.013,3,8,hemp,0,0,0,TAU).pop();
  }
  close();
  b.pop();
  cloth.pop();
}
