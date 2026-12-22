// Distant actors keep their real skeleton, attachments, and shader. At sub-pixel
// scales the small rings of a boot can share vertices, but feet moving in opposite
// directions cannot. Build an index only, preserving the actual bind-space samples.
import * as THREE from 'three';
import { clearPassage } from './passing.ts';
import { skipCut } from './visibility.ts';

const steps = [.014, .028, .059, .123, .236];
const GENERAL=2;
const lods = new WeakMap<THREE.BufferGeometry, Array<THREE.BufferGeometry|undefined>>();
const surfaceIds = new WeakMap<THREE.BufferGeometry, Uint32Array>();
interface Pick {source:THREE.BufferGeometry; active:THREE.BufferGeometry; level:number; shadowLevel:number}
const picks = new WeakMap<THREE.SkinnedMesh,Pick>();
const world = new THREE.Vector3();

/** The lining, outside and trim of a coat can all lie in the same 14 mm cell.
 * Keep each sewn piece's samples separate so opposing normals and weighted
 * outside edges cannot be replaced by the lining when seen from the eye. */
function sewnSurfaces(g: THREE.BufferGeometry): Uint32Array {
  const saved = surfaceIds.get(g);
  if (saved) return saved;
  const ids = new Uint32Array(g.getAttribute('position').count);
  for (let i = 0; i < ids.length; i++) ids[i] = i;
  const find = (vertex: number) => {
    while (ids[vertex] !== vertex) {
      ids[vertex] = ids[ids[vertex]];
      vertex = ids[vertex];
    }
    return vertex;
  };
  const indices = g.index!.array;
  for (let i = 0; i < indices.length; i += 3) {
    const root = find(indices[i]);
    ids[find(indices[i + 1])] = root;
    ids[find(indices[i + 2])] = root;
  }
  for (let i = 0; i < ids.length; i++) ids[i] = find(i);
  surfaceIds.set(g, ids);
  return ids;
}

export function reducedSkin(g:THREE.BufferGeometry, cell:number, keepSurfaces=g.userData.tailored === true) {
  const {position,skinIndex:bones,skinWeight:weights} = g.attributes;
  const index = g.index;
  if (!position || !index || !bones || !weights || index.count<1200 || g.groups.length) return g;
  const n=position.count;
  const surfaces = keepSurfaces ? sewnSurfaces(g) : null;
  const clusters = new Map<number, Map<number, number>>();
  const reps = new Uint32Array(n);
  const owner = new Uint32Array(n);
  const error = new Float32Array(n);
  for (let i=0; i<n; i++) {
    const x=position.getX(i)/cell,y=position.getY(i)/cell,z=position.getZ(i)/cell;
    const a=Math.round(x),b=Math.round(y),c=Math.round(z);
    const d=(x-a)**2+(y-b)**2+(z-c)**2;
    let j=4*i;
    for(let k=j+1;k<4*i+4;k++) if(weights.array[k]>weights.array[j]) j=k;
    const id=(((bones.array[j]*4096+a)*4096+b)*4096+c);
    const surface = surfaces?.[i] ?? 0;
    let cluster = clusters.get(surface);
    if (!cluster) clusters.set(surface, cluster = new Map());
    let p=cluster.get(id);
    if(p===undefined) {
      cluster.set(id,p=i);
      reps[p]=i; error[p]=d;
    } else if(d<error[p]) {
      reps[p]=i; error[p]=d;
    }
    owner[i]=p;
  }
  // At a 14 mm footprint a distant profile can use the same position,
  // colour and bind samples without the in-between arcs or fine stitchwork.
  const street = cell >= steps[1] && !skipCut('street') ? g.userData.street : undefined;
  const profile = cell >= steps[0] && !skipCut('fine') ? g.userData.silhouette : undefined;
  const src = street ?? profile ?? index.array;
  const dst=n>65535?new Uint32Array(index.count):new Uint16Array(index.count);
  let k=0;
  for(let i=0;i<src.length;i+=3) {
    const a=reps[owner[src[i]]],b=reps[owner[src[i+1]]],c=reps[owner[src[i+2]]];
    if(a===b||b===c||c===a)continue;
    dst[k++]=a;dst[k++]=b;dst[k++]=c;
  }
  if(k<36||k>index.count*.9)return g;
  const reduced = new THREE.BufferGeometry();
  reduced.name=(g.name||'skin')+' · '+Math.round(cell*1000)+' mm';
  for(const [name,attr] of Object.entries(g.attributes))reduced.setAttribute(name,attr);
  reduced.setIndex(new THREE.BufferAttribute(dst.slice(0,k),1));
  reduced.boundingSphere=g.boundingSphere;
  reduced.boundingBox=g.boundingBox;
  return reduced;
}

function levelFor(g:THREE.BufferGeometry,level:number,shadow=false) {
  if(!level)return g;
  let set=lods.get(g);
  if(!set){
    set=[];lods.set(g,set);
    g.addEventListener('dispose',()=>{
      for(const proxy of set!)if(proxy&&proxy!==g)proxy.dispose();
      lods.delete(g);
    });
  }
  const slot = shadow ? level + steps.length : level;
  return set[slot]??=reducedSkin(g,steps[level-1],!shadow && g.userData.tailored === true);
}

// The 68 m sun atlas has 33 mm texels at 2048. The desktop shadow keeps
// the 14 mm index. The phone shadow can use 28 mm while retaining bind
// samples, motion and the exact index used by the colour pass. Farther
// along the street the phone can use one more step for a person’s shadow.
function sunDetail(mesh:THREE.SkinnedMesh) {
  if(skipCut('sunSkin'))return;
  let original:THREE.BufferAttribute|null=null;
  mesh.onBeforeShadow=(_r,_o,_c,shadow,g)=>{
    if(!g.index || !(shadow as THREE.OrthographicCamera).isOrthographicCamera) return;
    const current=picks.get(mesh);
    if(!current || current.active!==g || current.shadowLevel<=current.level) return;
    if(g.index.count<15000 && !(current.source.userData.tailored && current.shadowLevel===4)) return;
    const reduced=levelFor(current.source,current.shadowLevel,true);
    if(!reduced.index || reduced.index.count>=g.index.count) return;
    original=g.index;
    g.setIndex(reduced.index);
  };
  mesh.onAfterShadow=(_r,_o,_c,_s,g)=>{
    if(!original)return;
    g.setIndex(original);
    original=null;
  };
}

/** Pixel footprint with hysteresis on both transitions. Evaluate once before the shadow
 * and colour passes so they agree. Re-arm if the player changes outfit. */
export function crowdDetail(scene:THREE.Scene,cam:THREE.PerspectiveCamera,height:number,phone=false,focus?:THREE.Vector3,dt=0,kit?:(obj:THREE.Object3D)=>void) {
  if(skipCut('crowd'))return;
  const footprint=2*Math.tan(cam.fov*Math.PI/360)/height;
  const shadowLevel=phone?2:1;
  scene.traverseVisible(obj=>{
    kit?.(obj);
    const mesh=obj as THREE.SkinnedMesh;
    if(!mesh.isSkinnedMesh||!mesh.frustumCulled)return;
    let pick=picks.get(mesh);
    if(!pick||pick.active!==mesh.geometry){
      if(!pick)sunDetail(mesh);
      pick={source:mesh.geometry,active:mesh.geometry,level:0,shadowLevel};
      picks.set(mesh,pick);
    }
    pick.shadowLevel=shadowLevel;
    mesh.getWorldPosition(world);
    clearPassage(mesh,world,cam.position,focus,dt);
    const dist=world.distanceTo(cam.position);
    // Extra steps for the detailed people in the market. Keep faces
    // complete at conversational distance and the player at full quality.
    const tailored=pick.source.userData.tailored && !skipCut('tailor');
    const minRange=tailored?(pick.level?8.5:10):25;
    const size=dist<minRange?0:dist*footprint/Math.max(.01,mesh.matrixWorld.getMaxScaleOnAxis());
    let level=pick.level;
    while(level<steps.length&&size>steps[level]*.91) level++;
    while(level>0&&size<steps[level-1]*.77) level--;
    if(!tailored && level<=GENERAL)level=0;
    // Once the figure falls below the 28 mm image threshold, a phone
    // shadow texel spans roughly the same width as a whole costume seam.
    // Keep the same pose but omit the silhouette's internal surfaces.
    if(phone && level>=2 && !skipCut('sunSeam'))pick.shadowLevel=3;
    // Only the moving cast of a distant costume or saddled pack uses
    // this cut. Keep the rider and objects at conversation distance.
    if(phone && tailored && level>0 && !skipCut('crowdSun'))
      pick.shadowLevel = level===1 ? 3 : 4;
    if(level===pick.level)return;
    mesh.geometry=pick.active=levelFor(pick.source,level);
    pick.level=level;
  });
}
