import * as THREE from 'three';
import { fbm2, lerp, noise2, ridged2, smoothstep } from '../core/math.ts';
import { bakeLedgeLight } from '../render/ledge.ts';
import { tileMesh } from '../render/visibility.ts';
import { makeRockMaterial, ROCK_PALETTES } from './rocks.ts';

// The older escarpment across the north pass. A lower, receding staircase
// continues the fall line of the summit. Its peak stays below the iron-dark
// moving crown. Every metre is beyond the last walkable dune.
const ribs = [
  // crest x, distance north of gate, height, west and east fall, slope of talus
  [-145,104,24,.65,.82,.63],[-92,80,37,.6,.9,.68],[-50,121,45,.68,.57,.89],
  [ -29, 44,37,.55,.74,.88],[ 12,72,55,.91,.67,.81],[ 45,98,79,.82,.64,.86],
  [  69, 52,79,.79,1.4,1.2],[126,80,117,1.12,1.87,1.13],[128,38,145,1.08,1.43,1.49],
  [  97, 49,103,1.36,1.1,1.24],[142,32,147,1.65,2.12,1.89],
  [ 176,108,104,.68,1.3,.92],[237,86,66,.77,.44,.68],[300,129,80,.9,.64,.73],
];

export function northernFall(x:number,z:number) {
  const d=-z-250;
  const fold=fbm2(x/57,d/54,3,34);
  const offset=x+fold*12+noise2(x*.036,d*.04,92)*3.1;
  let h=-90;
  for(const [cx,depth,y,l,r,slope] of ribs){
    const across=offset-cx+(d-depth)*(.26+.29*Math.sin(cx));
    const s=Math.abs(across)*(across<0?l:r);
    const t=Math.abs(d-depth)*slope;
    h=Math.max(h,y-Math.max(s+.47*t,t+.39*s));
  }
  const flutes=ridged2(offset*.045,d*.013,3,5);
  const wall=fbm2(offset/14,d/19,3,64);
  const y=h+(flutes-.5)*21+fold*12+wall*8;
  const dip=x*.11+noise2(x*.007,d*.008,736)*8;
  const row=(y+dip)/10;
  const f=row-Math.floor(row);
  const shelf=(smoothstep(.44,.77,f)-f)*6.1;
  const crest=y+shelf+noise2(offset*.17,d*.164,18)*1.27;
  return lerp(-40,crest,smoothstep(-9,23,d+fold*6)*smoothstep(209,134,d)*smoothstep(-234,-157,x)*smoothstep(388,295,x));
}

export function northRange() {
  const nx=281, nz=87;
  const xyz=new Float32Array(nx*nz*3), dust=new Float32Array(nx*nz);
  const indices:number[]=[];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=-234+(622/(nx-1))*i,z=-252-(207/(nz-1))*j;
    const k=j*nx+i;
    const y=northernFall(x,z);
    xyz[k*3]=x;xyz[k*3+1]=y;xyz[k*3+2]=z;
    dust[k]=.34*(1-smoothstep(4,78,y+noise2(x*.042,z*.033,657)*28));
    if(i&&j) {
      const a=k-1-nx;
      if(Math.max(y,xyz[(k-1)*3+1],xyz[(k-nx)*3+1],xyz[a*3+1])>-21)
        indices.push(a,a+1,k-1,k-1,a+1,k);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(xyz,3));
  g.setAttribute('aDust',new THREE.BufferAttribute(dust,1));
  g.setIndex(indices);
  g.computeVertexNormals();
  bakeLedgeLight(g,nx,false);
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mat=makeRockMaterial({...ROCK_PALETTES.sleeper,dark:0x4d3c34,light:0x927356,dustAmount:.58});
  const m=new THREE.Mesh(g,mat);
  m.name='North pass • far rampart';
  m.matrixAutoUpdate=false;
  m.castShadow=false;
  m.receiveShadow=false;
  tileMesh(m,26,0,'cliff');
  return m;
}
