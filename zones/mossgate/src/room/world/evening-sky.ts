import * as THREE from 'three';
import type { Heights } from './heights.ts';

// Visibility of the western sky above the ridge. Two rays bracket its bright
// cloud bank. Store their limiting receiver heights at each point in the yard.
export function eveningSky(ground: Heights, buildings: THREE.Object3D[]): THREE.DataTexture {
  const size = 144, width = 96, step = width / size;
  const top = new Float32Array(size * size);
  const coord = (i: number) => (i+0.5)*step-width/2;
  for (let z=0;z<size;z++) for (let x=0;x<size;x++) top[z*size+x] = ground.h(coord(x),coord(z));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const group of buildings) {
    group.updateMatrixWorld(true);
    group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mesh = obj.geometry, p = mesh.getAttribute('position'), index = mesh.index;
      const count = index?.count ?? p.count;
      const vertex = (v: THREE.Vector3,i:number) =>
        v.fromBufferAttribute(p,index ? index.getX(i) : i).applyMatrix4(obj.matrixWorld);
      for (let i=0;i<count;i+=3) {
        vertex(a,i); vertex(b,i+1); vertex(c,i+2);
        const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
        const area=bx*cz-bz*cx;
        if (Math.abs(area)<0.00001) continue;
        const left=Math.max(0,Math.ceil((Math.min(a.x,b.x,c.x)+width/2)/step-0.5));
        const right=Math.min(size-1,Math.floor((Math.max(a.x,b.x,c.x)+width/2)/step-0.5));
        const back=Math.max(0,Math.ceil((Math.min(a.z,b.z,c.z)+width/2)/step-0.5));
        const front=Math.min(size-1,Math.floor((Math.max(a.z,b.z,c.z)+width/2)/step-0.5));
        for(let z=back;z<=front;z++) for(let x=left;x<=right;x++) {
          const rx=coord(x)-a.x, rz=coord(z)-a.z;
          const u=(rx*cz-rz*cx)/area, v=(bx*rz-bz*rx)/area;
          if(u>=0 && v>=0 && u+v<=1) {
            const k=z*size+x;
            top[k]=Math.max(top[k],a.y+u*(b.y-a.y)+v*(c.y-a.y));
          }
        }
      }
    });
  }
  const depths = new Uint16Array(size*size*2);
  for(let z=0;z<size;z++) for(let x=0;x<size;x++) {
    for(let ray=0;ray<2;ray++) {
      const north = ray ? 0.37 : 0.12, rise = ray ? 0.53 : 0.32;
      let limit = -100;
      for(let i=1;i<=42;i++) {
        const sx=x-i, sz=z+Math.round(north*i);
        if(sx<0 || sz>=size) break;
        limit=Math.max(limit,top[sz*size+sx]-i*step*rise);
      }
      depths[(z*size+x)*2+ray]=THREE.DataUtils.toHalfFloat(limit);
    }
  }
  const texture=new THREE.DataTexture(depths,size,size,THREE.RGFormat,THREE.HalfFloatType);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
