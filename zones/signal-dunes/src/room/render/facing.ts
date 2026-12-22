import * as THREE from 'three';

const x=new THREE.Vector3(),y=new THREE.Vector3();

/** Group similar facing directions into the cells on the outside of
 * a 5×5×5 cube. Use triangle winding, never the smoothed shading normal. */
export function faceCode(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,n:THREE.Vector3) {
  n.crossVectors(x.subVectors(b,a),y.subVectors(c,a));
  const k=Math.max(Math.abs(n.x),Math.abs(n.y),Math.abs(n.z));
  if(k<1.e-9)return 62;
  return Math.round(2*n.x/k)+Math.round(2*n.y/k)*5+Math.round(2*n.z/k)*25+62;
}

/** An upper bound on facing for every triangle in a cell. In a frame
 * along the axis, each face plane has unit axial slope, a transverse
 * slope of at most 'tilt', and a signed bias at most 'offset'. Only
 * reject the whole group if the largest possible signed value is below
 * zero. Using the planes keeps silhouette faces around a convex bend. */
export class Facing {
  readonly axis:THREE.Vector3;
  private offset=-Infinity;
  private tilt=0;
  private readonly origin: THREE.Vector3;
  constructor(code:number,origin:THREE.Vector3) { this.origin = origin;
    this.axis=new THREE.Vector3(code%5-2,Math.floor(code/5)%5-2,Math.floor(code/25)-2).normalize();
  }
  include(point:THREE.Vector3,n:THREE.Vector3) {
    const along=n.dot(this.axis);
    if(along<=0){this.offset=Infinity;return;}
    this.offset=Math.max(this.offset,n.dot(x.subVectors(this.origin,point))/along);
    this.tilt=Math.max(this.tilt,n.lengthSq()/(along*along)-1);
  }
  away(eye:THREE.Vector3) {
    x.subVectors(eye,this.origin);
    const axial=x.dot(this.axis);
    const limit=axial+this.offset+.013;
    return limit<0 && limit*limit>this.tilt*Math.max(0,x.lengthSq()-axial*axial);
  }
}

/** The render list is fixed before onBeforeRender runs. A later cell,
 * instance or shadow selection can be empty. Three r187 still binds the
 * program and submits a count-zero draw in that case. Skip the command,
 * keeping the renderer's paired cleanup callbacks intact. */
export function skipEmptyBatches(renderer:THREE.WebGLRenderer,
  reaches?:(camera:THREE.Camera,obj:THREE.Object3D,geo:THREE.BufferGeometry)=>boolean) {
  const direct=renderer.renderBufferDirect.bind(renderer);
  renderer.renderBufferDirect=(camera,scene,geo,material,obj,group)=>{
    if(geo.drawRange.count===0 || group?.count===0)return;
    if((obj as THREE.InstancedMesh).isInstancedMesh && (obj as THREE.InstancedMesh).count===0)return;
    if(geo.index?.count===0)return;
    if(reaches&&!reaches(camera,obj,geo))return;
    direct(camera,scene,geo,material,obj,group);
  };
}
