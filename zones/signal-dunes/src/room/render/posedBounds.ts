import * as THREE from 'three';

// A single sphere around a long, curving mount sweeps across the entire
// market. Store the support of each weight channel once per skin instead.
// The index can change between cameras. The bind samples never do.
const supports=new WeakMap<THREE.BufferAttribute|THREE.InterleavedBufferAttribute,THREE.Box3[]>();
const point=new THREE.Vector3(), part=new THREE.Box3();
const fromBind=new THREE.Matrix4(), pose=new THREE.Matrix4();

function measure(g:THREE.BufferGeometry) {
  const {position,skinIndex,skinWeight}=g.attributes;
  let set=supports.get(position);
  if(set)return set;
  set=[];
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i);
    for(let j=0;j<4;j++){
      if(!skinWeight.getComponent(i,j))continue;
      const bone=skinIndex.getComponent(i,j);
      (set[bone]??=new THREE.Box3()).expandByPoint(point);
    }
  }
  supports.set(position,set);
  return set;
}

/** Any blend of two (or four) poses lies inside the union's enclosing
 * box. Include the vertices of *every* positive weight, even on a seam.
 * The caller has updated the render tree for this pass. */
export function posedBounds(mesh:THREE.SkinnedMesh,bounds:THREE.Box3) {
  const set=measure(mesh.geometry);
  const {bones,boneInverses}=mesh.skeleton;
  fromBind.multiplyMatrices(mesh.matrixWorld,mesh.bindMatrixInverse);
  bounds.makeEmpty();
  for(let i=0;i<set.length;i++){
    if(!set[i])continue;
    pose.multiplyMatrices(fromBind,bones[i].matrixWorld).multiply(boneInverses[i]).multiply(mesh.bindMatrix);
    bounds.union(part.copy(set[i]).applyMatrix4(pose));
  }
  return bounds.expandByScalar(.042);
}
