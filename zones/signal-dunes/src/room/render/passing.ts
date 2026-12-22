import { Vector3 } from 'three';
import type { Material, Mesh, SkinnedMesh } from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { replaceChunk } from './air.ts';
import { skipCut } from './visibility.ts';

// A passer is one silhouette, including their clothes, cargo and tools.
// Never put the mask on the hero, the player's saddle or a combat target.
type Passage = { pack:boolean; amount:{ value:number } };
const passing = new WeakMap<SkinnedMesh, Passage>();
const focus={value:new Vector3()};

function stipple(material:Material, source:Material, mask:Passage) {
  const compile=source.onBeforeCompile, key=source.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+':passer';
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(source,shader,renderer);
    shader.uniforms.uPasser=mask.amount;
    shader.uniforms.uCourier=focus;
    // All surfaces use the same screen-space rank. Nested layers of skin,
    // pack cloth and the back of the saddle cannot accumulate opacity.
    shader.fragmentShader='uniform float uPasser;\nuniform vec3 uCourier;\n'+replaceChunk(shader.fragmentShader,
      '#include <opaque_fragment>', /* glsl */ `
        #ifdef USE_FOG
        if(uPasser > 0.) {
          vec3 arm=uCourier-cameraPosition, ray=vAtmoWorld-cameraPosition;
          float t=dot(arm,ray)/max(.01,dot(arm,arm));
          vec3 off=ray-t*arm;
          off.y*=.62;
          // Leave the far shoulder, high lamp and hooves readable outside
          // the player's outline. Open the centre gradually as they pass.
          float r=.18+.80*clamp(t,0.,1.);
          float edge=smoothstep(.37*r,r,length(off));
          float rank=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(rank < uPasser*(1.-.84*edge)) discard;
        }
        #endif
        #include <opaque_fragment>`);
  };
}

/** Body materials are unique. The hand pieces can share a workshop
 * material with the whole market, so give each wearer their own binding. */
export function registerPasser(body:SkinnedMesh, pack=false) {
  if(skipCut('passing') || Array.isArray(body.material))return;
  const mask={pack,amount:{value:0}};
  passing.set(body,mask);
  stipple(body.material,body.material,mask);
  if(pack)return;
  const copies=new Map<Material,Material>();
  function own(source:Material) {
    let mat=copies.get(source);
    if(!mat){
      mat=source.clone();
      stipple(mat,source,mask);
      copies.set(source,mat);
    }
    return mat;
  }
  body.traverse(obj=>{
    const mesh=obj as Mesh;
    if(!mesh.isMesh || mesh===body)return;
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(own):own(mesh.material);
  });
  if(copies.size)body.material.addEventListener('dispose',()=>{
    for(const m of copies.values())m.dispose();
    copies.clear();
  });
}

/** Closest approach to a finite eye-to-chest segment. Do not erase
 * someone on the other side of the traveler, or one floor above. */
export function crossing(eye:Vector3, feet:Vector3, x:number,y:number,z:number, radius:number){
  const dx=feet.x-eye.x,dy=feet.y+1.22-eye.y,dz=feet.z-eye.z;
  const len=dx*dx+dy*dy+dz*dz;
  if(len<.4 || len>400)return 0;
  x-=eye.x; y-=eye.y; z-=eye.z;
  const t=(x*dx+y*dy+z*dz)/len;
  const distance=Math.sqrt(len);
  // An eye inside the back of a coat needs to see through the front.
  if(t*distance < -radius || (t-1)*distance > radius)return 0;
  const u=clamp(t,0,1);
  const r2=(x-dx*u)**2+(y-dy*u)**2+(z-dz*u)**2;
  const cover=1-smoothstep((radius*.84)**2,(radius+.36)**2,r2);
  return cover*(1-smoothstep(0,radius,(t-1)*distance));
}

export function clearPassage(body:SkinnedMesh, world:Vector3, eye:Vector3, feet:Vector3|undefined, dt:number){
  const mask=passing.get(body);
  if(!mask)return;
  if(!feet){mask.amount.value=0;return;}
  let target=0;
  if(world.distanceToSquared(eye)<23*23) {
    focus.value.set(feet.x,feet.y+1.22,feet.z);
    const {x,y,z}=world;
    if(mask.pack){
      const m=body.matrixWorld.elements;
      target=Math.max(
        crossing(eye,feet,x,y+1.55,z,.94),
        crossing(eye,feet,x+m[8]*.66,y+1.29,z+m[10]*.66,.68),
        crossing(eye,feet,x-m[8]*1.29,y+2.10,z-m[10]*1.29,.58));
    } else {
      target=Math.max(crossing(eye,feet,x,y+1.53,z,.54),crossing(eye,feet,x,y+.96,z,.52));
    }
  }
  const previous=mask.amount.value;
  const step=Math.max(0,dt)/.15;
  return mask.amount.value=previous+clamp(target*.96-previous,-step,step);
}
