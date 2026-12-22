import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { S, panelGrid, tubeGeo } from './kit.ts';
import type { Area, M } from './kit.ts';

type Dyes=[number,number];
type Ground=(x:number,z:number)=>number;
type Point=[number,number,number];
const pi=Math.PI;

function site(A: Area,x:number,z:number,yaw:number) {
  const c=Math.cos(yaw),s=Math.sin(yaw), y=A.h(x,z);
  const ground:Ground=(u,v)=>A.h(x+u*c+v*s,z+v*c-u*s)-y;
  const r=mulberry32(Math.round(7021*x) ^ Math.imul(7547,Math.round(z*101)));
  return {b:A.props,y,ground,r};
}

// One length of material, shared fold normals, dye and three successively
// coarser cuts. Keep the edges and the actual contact points of the pegs.
export function loomPanel(cols:number, rows:number, at:(u:number,v:number)=>Point, reverse=false) {
  const pos:number[]=[],uv:number[]=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows;
    pos.push(...at(u,v));
    uv.push(u,v);
  }
  const grid=(step:number)=>{
    const knots=(n:number)=>Array.from({length:Math.ceil(n/step)+1},(_,i)=>Math.min(n,i*step));
    return panelGrid(cols+1,knots(cols),knots(rows),reverse);
  };
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(grid(1));
  g.userData.panelLevels=[grid(2),grid(4),grid(8)];
  g.computeVertexNormals();
  return g;
}

/** The edge follows the slope to the last knot. A curled corner holds
 * sand. The tassels have their own irregular ends and lie on the same bed. */
export function carpet(A:Area,x:number,z:number,w:number,l:number,yaw:number,cols:Dyes,inside=false) {
  const {b,y,ground,r}=site(A,x,z,yaw);
  b.frame(x,y,z,yaw,()=>{
    const at=(u:number,v:number):Point=>{
      const x=w*(u-.5)+.011*Math.sin(17*v+u*6);
      const z=l*(v-.5)+.009*Math.cos(u*23+v);
      const fold=Math.pow(Math.max(0,1-Math.hypot(u-.925,v-.06)*5.2),2);
      const lift=.029+.002*Math.cos(33*u+v*4)+.045*fold;
      return [x,ground(x,z)+lift,z];
    };
    b.add(loomPanel(8,12,at),null,{color:cols[0],dye:cols[1],surf:S.RUG,ground:null});
    for(const end of [0,1]) {
      const pos:number[]=[], idx:number[]=[];
      const n=inside?18:36;
      for(let i=0;i<n;i++) {
        const [px,py,pz]=at((i+.5)/n,end);
        const ex=px+.025*(r()-.6),ez=pz+(2*end-1)*(.043+r()*.057);
        const ey=ground(ex,ez)+.019;
        const d=.32*w/n;
        pos.push(px-d,py,pz,px+d,py,pz,ex+d*.53,ey,ez,ex-d*.53,ey,ez);
        const k=i*4;
        if(end)idx.push(k,k+2,k+1,k,k+3,k+2);
        else idx.push(k,k+1,k+2,k,k+2,k+3);
      }
      const fringe=new THREE.BufferGeometry();
      fringe.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      fringe.setIndex(idx);
      fringe.computeVertexNormals();
      b.add(fringe,null,{color:0xceb18b,surf:S.CLOTH,close:true,ground:null});
    }
  });
}

const stick={surf:S.WOOD,color:0x775039,ground:null,round:true};
const guy={surf:S.WOOD,color:0xd4ac75,ground:null,close:true};
const cord={...guy,color:0xbd8653,round:true};
const knot={...cord, color:0x673521};

/** A traveller's shelter. Its ridge runs along Z and the flaps open
 * towards +Z. Upholstery uses a private stream so later camps stay put. */
export function pitch(A:Area,x:number,z:number,yaw:number,w:number,l:number,h:number,cols:Dyes,lining:number) {
  const {b,y,ground,r}=site(A,x,z,yaw);
  const end=l*.5;
  const salt=r()*pi;
  const ridge=(z:number)=>h+.023*Math.sin(z*1.81+salt);
  const arch=(u:number,v:number,side:number):Point=>{
    const span=2*u-1, z=span*(end+.12+v*.157);
    const pull=Math.sin(v*pi), bay=Math.sin(span*pi)**2;
    const pleat=.023*Math.sin(44*u+1.8*v+side+salt)+.014*Math.sin(77*u-3*v);
    const dx=w*.5*v+pull*(pleat-.075-bay*.058);
    const top=ridge(z)+.042;
    const skirt=ground(side*dx,z)+.178-.093*bay;
    const dy=top*(1-v)+skirt*v-pull*(.018+bay*.06)+pleat*pull*.57;
    return [side*dx,dy,z];
  };
  b.frame(x,y,z,yaw,()=>{
    const poles:Array<THREE.Vector3>=[];
    for(let k=0;k<7;k++){
      const p=(k/3-1)*(end+.34);
      poles.push(new THREE.Vector3(0,ridge(p),p));
    }
    b.add(tubeGeo(poles,.047,7,{caps:true}),null,stick);
    for(const s of [-1,1]) {
      const tz=s*end;
      for(const side of [-1,1]) {
        const px=side*w*.334;
        b.beam(px,ground(px,tz)-.115,tz,-side*.044,ridge(tz)+.094,tz,.041,stick);
      }
      // The ridge sticks out past the cloth. Cross-bind each fork.
      for(let i=0;i<4;i++){
        const nz=s*(end+.149+i*.032);
        b.beam(0,ridge(nz),nz,0,ridge(nz+s*.026),nz+s*.026,.057,i===2?knot:cord);
      }
      b.beam(-.123,h-.194,tz,.123,h-.15,tz,.019,cord);
    }
    for(const side of [-1,1]) {
      const fly=loomPanel(24,8,(u,v)=>arch(u,v,side),side>0);
      b.add(fly,null,{color:cols[0],dye:cols[1],surf:S.FLY,double:true,ground:null,
        sway:(x,_y,z)=>.089*Math.sin(pi*2*Math.abs(x)/w)*(.41+.59*Math.cos(1.51*z)**2)});
      for(const s of [-1,0,1]) {
        const [ex,ey,ez]=arch(.5+s*.5,1,side);
        const px=ex+side*(.41+.23*r()),pz=ez+s*.19,py=ground(px,pz);
        b.beam(px,py-.132,pz,px+side*.063,py+.119,pz,.027,{...stick,close:true});
        b.beam(ex,ey,ez,px+side*.046,py+.068,pz,.019,guy);
        b.beam(px+side*.034,py+.04,pz,px+side*.053,py+.079,pz,.036,cord);
        // Short tied ends hang free from a reinforced patch.
        b.beam(ex,ey,ez,ex+.03*side,ey-.064,ez+.013,.032,knot);
      }
      const flap=loomPanel(8,8,(u,v)=>{
        const [ex,ey,ez]=arch(1,v,side);
        const cinch=Math.exp(-Math.pow((v-.64)*5,2));
        const width=.018+w*.057*Math.sin(pi*v)+w*.068*v;
        const dx=ex-side*width*u*(1.-.78*cinch);
        const dz=ez+.037+(.061*Math.cos(15*u-v*3)+.018*u)*Math.sin(v*pi);
        return [dx,ey-.06*u*v,dz];
      });
      b.add(flap,null,{color:cols[1],dye:cols[0],surf:S.FLY,double:true,ground:null});
      const [kx,ky,kz]=arch(1,.64,side);
      b.beam(kx+side*.046,ky,kz+.05,kx-side*.16,ky-.035,kz+.046,.025,cord);
      b.beam(kx,ky,kz+.066,kx+side*.027,ky-.24,kz+.133,.018,cord);
      b.cyl(kx+side*.027,ky-.309,kz+.133,.024,.046,.085,{surf:S.CLOTH,color:0xbc5028,seg:6,ground:null,close:true});
    }
    const rear=loomPanel(12,8,(u,v)=>{
      const [ex,ey,ez]=arch(0,Math.max(.009,v),1);
      const q=(u*2-1)*ex;
      const floor=ground(q,ez);
      const base=ground(ex,ez);
      const dy=ey+(floor-base-.17*(1-Math.abs(u*2-1)))*v;
      return [q,dy,ez+.028+Math.sin(pi*u)*(.1+.04*Math.cos(25*u))*Math.sin(pi*v)];
    });
    b.add(rear,null,{color:cols[0],dye:cols[1],surf:S.FLY,double:true,ground:null});
    // A rolled blanket, held down by two turns of leather strapping.
    const z0=-end*.52;
    const y0=ground(0,z0)+.153;
    b.beam(-w*.203,y0,z0,w*.203,y0,z0,.133,
      {color:lining,color2:0xb68563,surf:S.CLOTH,round:true,ground:null});
    for(const s of [-1,1]) {
      const px=w*.137*s;
      b.beam(px-.032,y0,z0,px+.032,y0,z0,.14,knot);
    }
  });
  carpet(A,x,z,w*.57,l*.81,yaw,[lining,0x99412d],true);
}
