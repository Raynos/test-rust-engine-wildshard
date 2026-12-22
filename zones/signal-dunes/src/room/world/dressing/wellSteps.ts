// The eastern landing was repaired with stone from several buildings.
// The dry end settles into the square. A pair of courses stays submerged.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { addStaticTrimesh } from '../../core/physics.ts';
import { lipPoint, lipYaw, treadDepth } from '../wellLanding.ts';
import { M, S } from './kit.ts';
import type { Area } from './kit.ts';

export function landing(A:Pick<Area,'h'>) {
  return Array.from({length:10},(_,j)=>{
    const radius=9.1+j*treadDepth,{x,z}=lipPoint(radius);
    const elevation=A.h(x,z)+.135-.08*Math.max(0,(j-6)/3);
    return {x,z,elevation,radius,width:2.74+.21*Math.cos(j*.43)+j*.032};
  });
}

const stoneColors=[0xa87550,0xbe8d64,0x976648,0xad7c52,0xb07f5c,0xaf8a69];

function wornStone(w:number,d:number,h:number,seed:Rng,side:boolean) {
  const u=w*.5,v=d*.5,chip=()=>.012+seed()**2*(side?.063:.048);
  const cut=[[-u,-v+chip()],[-u+chip(),-v],[-u*.24,-v+.01*seed()],[u-chip(),-v],
    [u,-v+chip()],[u,v-chip()],[u-chip(),v],[u*.28,v-.013*seed()],[-u+chip(),v],[-u,v-chip()],
    [-u+.011+seed()*.021,v*.39],[-u+.009*seed(),-v*.34]];
  const n=cut.length,points:number[]=[0,h,0],colors:number[]=[1,1,1],uv=[1024.5,.5],tri:number[]=[],low:number[]=[];
  const add=(x:number,y:number,z:number,val:number)=>{
    points.push(x,y,z);
    colors.push(val,val*(.945+.065*val),val*(.928+.072*val));
    uv.push(1024.5+x/w,.5+z/d);
  };
  const lip=cut.map(([x,z])=>{
    const worn=x<0?1:0;
    const k=(.011+seed()*.011)+worn*seed()**3*.04;
    return {x,z,k,h:h-.001-seed()*.007-worn*seed()*.006};
  });
  for(const p of lip)add(p.x*(1-p.k/u),p.h,p.z*(1-p.k/v),.82+seed()*.16);
  for(const p of lip)add(p.x,p.h-p.k,p.z,.68+seed()*.23);
  // Duplicate the shoulder so the vertical face gets its own lighting.
  for(const p of lip)add(p.x,p.h-p.k,p.z,.59+seed()*.22);
  for(const p of lip)add(p.x*1.023,.003,p.z*1.016,.25+seed()*.17);
  for(let k=0;k<n;k++){
    const a=1+k,b=1+(k+1)%n;
    tri.push(0,b,a,a,b,a+n,b,b+n,a+n);
    tri.push(a+2*n,b+2*n,a+3*n,b+2*n,b+3*n,a+3*n);
  }
  const corners=[0,3,5,8];
  for(let k=0;k<4;k++){
    const a=corners[k]+1,b=corners[(k+1)%4]+1;
    low.push(0,b,a,a,b,a+3*n,b,b+3*n,a+3*n);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(tri);
  g.computeVertexNormals();
  g.userData.panelLevels=[low];
  return g;
}

// Ease each riser for the walking capsule. The middle and both ends
// of every course are measured in the same local frame as the stone.
// Continue the extreme rows and sides back under the graded basin.
function support(A:Area,steps:ReturnType<typeof landing>) {
  const points:number[]=[],ids:number[]=[];
  const row=(r:number,y:number,width:number,buried=false)=>{
    const start=points.length/3;
    const offset=width*.5-.05;
    for(const side of [-offset-.71,-offset,offset,offset+.71]){
      const {x,z}=lipPoint(r,side);
      points.push(x,buried||Math.abs(side)>offset ? A.h(x,z)-.025 : y,z);
    }
    if(start)for(let j=0;j<3;j++){
      const k=start+j;
      ids.push(k-4,k-3,k,k-3,k+1,k);
    }
  };
  row(steps[0].radius-.88,0,steps[0].width,true);
  for(const {radius,elevation,width} of steps){
    for(const span of [-.135,.135])row(radius+treadDepth*span,elevation,width);
  }
  const last=steps[steps.length-1];
  row(last.radius+.62,0,last.width,true);
  addStaticTrimesh(new Float32Array(points),new Uint32Array(ids));
}

export function wellSteps(A:Area) {
  // Replace five monolithic slabs without shifting the rest of town.
  for(let i=0;i<5;i++)A.props.rng();
  const rng=mulberry32(3234924);
  const place=(r:number,side:number,y:number,w:number,d:number,deep:number,edge=false)=>{
    const p=lipPoint(r,side),g=wornStone(d,w,deep,rng,edge);
    const color=stoneColors[Math.floor(rng()*stoneColors.length)];
    A.props.add(g,M(p.x,y-deep,p.z,lipYaw+(rng()-.5)*.014),{surf:S.STONE,color,ground:null,shadowLevel:0});
    g.dispose();
  };
  const steps=landing(A);
  support(A,steps);
  for(const [j,row] of steps.entries()){
    const {elevation,radius,width}=row;
    const h=.343;
    let start=-width*.5;
    const n=j%2===0?3:4;
    for(let i=0;i<n;i++){
      const len=i===n-1?width*.5-start:width/n*(.79+.41*rng());
      place(radius,start+len*.5,elevation+.002+rng()*.006,len-.011,treadDepth-.009,h);
      start+=len;
    }
    for(const side of [-1,1]){
      if(j===0||j===9||(side>0&&j===1))continue;
      const rail=(width*.5+.142)*side;
      const cap=elevation+.02+rng()*.124;
      place(radius,rail,cap,.275,treadDepth-.01,.49,true);
      const p=lipPoint(radius,rail);
      A.solid(p.x,cap-.245,p.z,treadDepth*.5-.003,.245,.126,lipYaw);
    }
  }
}
