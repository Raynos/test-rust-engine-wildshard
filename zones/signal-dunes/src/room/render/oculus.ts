import { apertures } from './galleryLight.ts';
import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';
const B=M.bronze,G=M.gilt,N=M.cavity,S=M.carved;
export const OCULUS=32;

// The brass well is built on a unit circle. Stretch and correct its
// normal after turning to keep the entire illuminated ellipse aligned
// with the dust column below. The first surface faces down.
export function oculus(g:Builder,i:number) {
  const {base,slope}=apertures[i];
  const [x,y,z,h]=base,[sx,sz,rx,rz]=slope;
  const start=g.mat.length,slot=OCULUS+i;
  g.lathe(0,0,0,[
    [-.137,0,slot],[-.137,.787,N,.42],[-.236,.808,G],
    [-.268,.809,B],[-.307,.867,N,.57],[-.321,.889,G],
    [-.29,.905,B],[-.197,.929,M.jade],[-.128,.941,N,.54],
    [-.172,.973,G],[-.188,.99,B],[-.233,1.001,S],
    [-.254,1.094,G],[-.201,1.111,S],[-.016,1.187,N],[.004,1.235,N,.3],
  ],40);
  for(let j=0;j<20;j++){
    const angle=j*Math.PI/10,sa=Math.sin(angle),ca=Math.cos(angle);
    g.box(sa*.903,-.279,ca*.903,.016,.055,.105,angle,0,j%5!==0?B:G);
    g.lathe(sa*1.041,0,ca*1.041,[[-.372,.003,G],[-.306,.025,B],[-.212,.024,N]],6);
  }
  for(let j=start*3;j<g.pos.length;j+=3) {
    const top=h+g.pos[j+1];
    g.pos[j]=x+sx*top+rx*g.pos[j];
    g.pos[j+1]+=y+h;
    g.pos[j+2]=z+sz*top+rz*g.pos[j+2];
    const a=g.nor[j]/rx,b=g.nor[j+2]/rz,c=g.nor[j+1]-sx*a-sz*b;
    const k=1/Math.max(.0001,Math.hypot(a,b,c));
    g.nor[j]=a*k;
    g.nor[j+1]=c*k;
    g.nor[j+2]=b*k;
  }
}
