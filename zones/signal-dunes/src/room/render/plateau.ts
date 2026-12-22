// Static casters of the entire valley in one immutable depth mesh.
// A phone texel covers 35 cm. Keep the local sun, the player's eye,
// skinned stone and all physics on their own original geometry.
import * as THREE from 'three';
import { shadowIndex } from './geology.ts';

type Part = { mesh: THREE.Mesh; ids: Uint32Array | Uint16Array };

/** Take the same snapshot as the full map. Nothing else has to carry
 * the depth index, including the dynamic index of a visible cliff. */
export function plateauGeometry(meshes:THREE.Mesh[], texel:number) {
  const parts:Part[]=[];
  let count=0;
  for(const mesh of meshes) {
    const g=mesh.geometry, pos=g.getAttribute('position');
    const source=g.index?.array;
    const ids=source instanceof Uint16Array || source instanceof Uint32Array
      ? source : Uint32Array.from({length:g.index?.count??pos.count},(_,i)=>source?.[i]??i);
    const scale=mesh.matrixWorld.getMaxScaleOnAxis();
    // Bounds are in metres, while simplification takes local coordinates.
    // Interleaved, packed or degenerate sources still cast the whole mesh.
    const cut=pos instanceof THREE.BufferAttribute && pos.itemSize===3 && !pos.normalized &&
      pos.array instanceof Float32Array && scale>0 ? shadowIndex(ids,pos.array,texel/scale) : ids;
    if (!cut.length)continue;
    parts.push({mesh,ids:cut});
    count+=cut.length;
  }
  if(!count)return;
  const positions=new Float32Array(count*3);
  const indices=new Uint32Array(count);
  const p=new THREE.Vector3();
  let size=0, j=0;
  for(const {mesh,ids} of parts) {
    const xyz=mesh.geometry.getAttribute('position');
    const remap=new Uint32Array(xyz.count);
    for(const i of ids) {
      if(!remap[i]) {
        p.fromBufferAttribute(xyz,i).applyMatrix4(mesh.matrixWorld).toArray(positions,size*3);
        remap[i]=++size;
      }
      indices[j++]=remap[i]-1;
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(positions.slice(0,size*3),3));
  g.setIndex(new THREE.BufferAttribute(size<=65535?new Uint16Array(indices):indices,1));
  g.computeBoundingSphere();
  return g;
}
