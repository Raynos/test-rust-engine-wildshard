import { Rng } from '../../core/util.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';
import type { Ctx } from './kit.ts';

type Point = [number, number, number];

/** Freight siding from the southern turning yard to the stop at the north edge of the loading crane. */
export function dockApron(c: Ctx, deck: number) {
  const z0 = 168.8, z1 = 195.2, left = 35.2, right = 56.70;
  const rand = new Rng(57816);
  // Lay stone to the terrain plane. Only the last metre meets the cast berth sill.
  const pavingY = (x: number,z: number) => {
    const soil=c.h(x,z);
    const blend=Math.max(0,Math.min(1,(z0+1.1-z)/1.1));
    return soil + (deck-soil)*blend + .020;
  };
  // Each group stays in its local scene chunk as the player crosses the yard.
  for (let row=0;row<44;row++) {
    const near=z0+(z1-z0)*row/44, far=z0+(z1-z0)*(row+1)/44;
    c.putY(46,0,near,0,g=>{
      const raw=new Raw(g);
      let x=left;
      while (x<right-.01) {
        const width = x===left && row%2 ? .44 : rand.range(.74,1.14);
        const next = right-x<width+.35 ? right : x+width;
        const grey = rand.pick([0x969084,0xa69c8a,0x8b8880,0x9f998d,0xaaa59a,0x938f83]);
        raw.mat(grey,T.FREESTONE);
        const chip=rand.range(.018,.095), relief=rand.range(.009,.02);
        const u=rand.next(),v=rand.next();
        const ring=[[x+.012,near+chip],[x+.012,far-.034],[x+.052,far-.013],
          [next-chip,far-.013],[next-.012,far-chip],[next-.012,near+.052],[next-.042,near+.011],[x+chip,near+.011]];
        const face:number[]=[], foot:number[]=[];
        for(const [px,pz] of ring){
          const nx=Math.sign(px-(x+next)/2),nz=Math.sign(pz-(near+far)/2);
          const y=pavingY(px,pz);
          face.push(raw.v(px-46-nx*.013,y+relief,pz-near-nz*.013,0,1,0,u+px*.74,v+pz*.74));
          foot.push(raw.v(px-46,y-.009,pz-near,nx*.4,.72,nz*.4,u+px*.74,v+pz*.74,.73));
        }
        for(let k=1;k<face.length-1;k++)raw.tri(face[0],face[k],face[k+1]);
        for(let k=0;k<face.length;k++){const j=(k+1)%face.length;raw.quad(face[k],foot[k],foot[j],face[j]);}
        x=next;
      }
    },false,0);
  }
  // One smooth centreline and its normals define both grooves and both steel running surfaces.
  const axis=(z:number)=>46.20 - 7.15*(1-Math.cos(Math.PI*Math.max(0,Math.min(1,(z-170)/24))))/2;
  const railPoint=(z:number,offset:number,lift:number):Point=>{
    const derivative=(axis(z+.01)-axis(z-.01))/.02, norm=Math.hypot(1,derivative);
    const x=axis(z)+offset/norm, wz=z-offset*derivative/norm;
    return [x,(wz<z0?deck+.020:pavingY(x,wz))+lift,wz];
  };
  for(let z=159.2;z<z1-.001;z+=.5){
    const finish=Math.min(z+.5,z1);
    c.putY(46,0,z,0,g=>{
      const raw=new Raw(g);
      for(const side of [-1,1]){
        for(const [inset,outset,lift,color] of [[.62,.81,.021,0x484340],[.721,.798,.036,0xa6a29b]]) {
          raw.mat(color,T.METAL);
          const points = [[z,inset],[finish,inset],[finish,outset],[z,outset]];
          if(side<0)points.reverse();
          const ids=points.map(([wz,d])=>{const [px,y,pz]=railPoint(wz,side*d,lift);return raw.v(px-46,y,pz-z,0,1,0,px*.58,pz*.58);});
          raw.quad(ids[0],ids[1],ids[2],ids[3]);
        }
      }
    },false,0);
  }
  // Rail stops attach to the end of each crown at the crane and at the south transfer bay.
  for(const z of [159.42,z1-.22])for(const side of [-1,1]){
    const [x,y,wz]=railPoint(z,side*.755,.036);
    c.putY(x,y,wz,0,g=>{g.box(.16,.11,.40,{at:[0,.054,0],color:0x645d4d,layer:T.METAL,col:'none'});},false,0);
  }
}
