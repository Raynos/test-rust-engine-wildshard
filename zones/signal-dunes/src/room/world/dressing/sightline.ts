import * as THREE from 'three';

// Near cover shares one screen pattern across props and living leaves.
// Distant reeds, depth and the reflected image keep their full outline.
export const avoid = { value: new THREE.Vector4() };
export function markSightline(enabled:boolean, at:THREE.Vector3|undefined) {
  if(!enabled||!at){avoid.value.w=0;return;}
  avoid.value.set(at.x,at.y+1.22,at.z,1);
}

export const openSight=/* glsl */`
    vec3 arm=uSightline.xyz-cameraPosition;
    float lensSq=dot(arm,arm);
    vec3 delta=wp-cameraPosition;
    float u=dot(delta,arm)/max(.01,lensSq);
    if(uSightline.w>0. && u>0. && u<1.08 && lensSq<400.) {
      float radius=mix(.48,1.23,u);
      float offset=length(delta-arm*u);
      float keep=smoothstep(radius*.61,radius,offset);
      float fade=(1.-keep)*(1.-smoothstep(.97,1.08,u));
      float rank=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(rank<fade)discard;
    }`;
