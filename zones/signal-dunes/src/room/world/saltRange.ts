import * as THREE from 'three';
import { fbm2, noise2, ridged2, smoothstep } from '../core/math.ts';
import { bakeLedgeLight } from '../render/ledge.ts';
import { tileMesh } from '../render/visibility.ts';
import { makeRockMaterial, ROCK_PALETTES } from './rocks.ts';

// Beyond the white basin a granite spine breaks into outward-leaning
// teeth, then low, isolated islands. A dropped block leaves the Glass
// Spire silhouetted in sky when you're on the final Singer approach.
// Coordinates are metres along and across the former high water line.
const faults = [
  // chainage, depth, top, width of cap, outward dip, fall on either side
  [-104, 306, 49, 14, 1.21, .73, .81],
  [ -65, 241, 58, 10, 1.86, 1.09, .68],
  [ -41, 220, 63,  5, 1.56, 1.76, 1.25],
  [  -7, 296, 19, 14, .87, .67, .41],
  [  62, 310, 32, 23, .88, .45, .64],
  [ 122, 271, 47, 11, 1.53, .81, 1.72],
  [ 136, 251, 57,  4, 1.29, 1.2, 1.93],
  [ 189, 309, 25,  5, .94, .51, .72],
  [ 236, 296, 32, 12, .87, .36, .93],
  [ 268, 218, 23,  6, 1.20, 1.35, 1.72],
  [ 293, 229, 42,  7, 1.4, .91, 1.95],
  [ 310, 229, 37,  6, 1.77, .86, 1.36],
  [ 357, 286, 67, 14, 1.52, .77, 1.65],
  [ 419, 264, 45, 12, .92, .59, 1.27],
];

function coast(x: number, z: number) {
  const fold = fbm2(x/65,z/54,3,701);
  const s = x+fold*18+noise2(x/19,z/20,731)*3.4;
  let high = -50;
  for (const [station,depth,peak,width,dip,left,right] of faults) {
    const a = s-station-(z-depth)*.42;
    const b = z-depth+a*.17;
    const u = a < 0 ? -a*left : a*right;
    const v = Math.abs(b)*dip;
    const d = Math.max(u+.3*v,v+.34*u);
    high = Math.max(high, peak - Math.max(.13*d,d-width) + a*.13);
  }
  const fracture = ridged2(s/15,z/42,3,11) - .52;
  const y = high+fold*11+fracture*17+fbm2(x/12,z/16,3,69)*7;
  const seam = (y-.16*x+fold*7)/7.8;
  const f = seam-Math.floor(seam);
  const step = (smoothstep(.53,.82,f)-f)*4.1;
  const fade = smoothstep(159,187,z)*smoothstep(404,341,z)
    *smoothstep(-191,-128,x)*smoothstep(520,478,x);
  return -42 + (42+y+step)*fade;
}

export function saltRange() {
  const nx=254, ny=70;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(nx*ny*3), dust = new Float32Array(nx*ny);
  const index: number[] = [];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const a=-191+i*711/(nx-1), r=159+j*245/(ny-1);
    const x=161+r*Math.cos(a/230), z=151+r*Math.sin(a/230);
    const k=j*nx+i;
    const h=coast(a,r);
    p[k*3]=x; p[k*3+1]=h; p[k*3+2]=z;
    dust[k]=.16+.73*(1-smoothstep(-4,21,h+noise2(x/14,z/8,119)*14));
    if(i&&j) {
      const m=k-nx-1;
      if(Math.max(h,p[(k-1)*3+1],p[(m+1)*3+1],p[m*3+1])>-19)
        index.push(m,m+1,k-1,k-1,m+1,k);
    }
  }
  g.setAttribute('position',new THREE.BufferAttribute(p,3));
  g.setAttribute('aDust',new THREE.BufferAttribute(dust,1));
  g.setIndex(index);
  g.computeVertexNormals();
  bakeLedgeLight(g,nx,false);
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g,makeRockMaterial({
    ...ROCK_PALETTES.ash, dark:0x3c3240, light:0x766064, dustAmount:.74,
  }));
  mesh.name='Glass Flats • outer islands';
  mesh.matrixAutoUpdate=false;
  tileMesh(mesh,28,0,'cliff');
  return mesh;
}
