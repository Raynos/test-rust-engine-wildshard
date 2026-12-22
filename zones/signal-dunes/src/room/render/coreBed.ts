import * as THREE from 'three';
import { replaceChunk } from './air.ts';
import type { CoreMineral } from './coreMineral.ts';

// Store a compact bone-space address on the actual bedrock vertices.
// Their individual block textures keep their previous offsets. A crack
// flows across them without sliding as the elbow turns, and another limb
// can pass in front without picking up the contact pattern.
export function insetQuartz(root:THREE.Group,body:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>,gems:CoreMineral[]){
  const {material,geometry}=body;
  const position=geometry.getAttribute('position');
  const samples=new Int16Array(position.count*4);
  const p=new THREE.Vector3();
  let at=0;
  root.traverse(o=>{
    const m=o as THREE.Mesh;
    if(!m.isMesh||m.material!==material||m===body)return;
    const end=at+m.geometry.getAttribute('position').count;
    const socket=gems.findIndex(g=>g.mesh.parent===m.parent);
    if(socket>=0){
      for(let i=at;i<end;i++){
        p.fromBufferAttribute(position,i).applyMatrix4(m.matrix);
        samples[4*i]=Math.round(p.x*128);
        samples[4*i+1]=Math.round(p.y*128);
        samples[4*i+2]=Math.round(p.z*128);
        samples[4*i+3]=socket+1;
      }
    }
    at=end;
  });
  if(at!==position.count)throw Error('Sleeper rock order changed');
  geometry.setAttribute('aSocket',new THREE.BufferAttribute(samples,4));
  Object.assign(material.defaultAttributeValues,{aSocket:[0,0,0,0]});
  material.uniforms.uStoneFlash={value:1};
  material.uniforms.uSocket={value:gems.map(c=>c.bed)};
  material.uniforms.uQuartz={value:gems.map(c=>c.glow)};
  material.vertexShader=`attribute vec4 aSocket;
    varying vec4 vSocket;
  `+replaceChunk(material.vertexShader,'vWorld = wp.xyz;',`
    vWorld = wp.xyz;
    vSocket=vec4(aSocket.xyz/128.,aSocket.w);
  `);
  material.defines.LIVING_ROCK=1;
  material.fragmentShader=`uniform float uStoneFlash;
    uniform vec4 uSocket[6];
    uniform vec4 uQuartz[6];
    varying vec4 vSocket;
  `+replaceChunk(material.fragmentShader,'col *= footsteps(wp);',/* glsl */`
    if(vSocket.w>.5){
      int j=int(vSocket.w+.5)-1;
      if(j==4&&vSocket.x>0.)j=5;
      vec4 link=uSocket[j];
      vec3 seam=(vSocket.xyz-link.xyz)*link.w;
      float d2=dot(seam,seam);
      if(link.w>0.&&d2<3.6){
        vec4 pulse=uQuartz[j];
        vec2 uv=seam.xy+seam.z*vec2(.49,-.41);
        vec4 stone=texture2D(uNoiseTex,uv*.23);
        vec4 sand=texture2D(uNoiseTex,uv*1.39);
        vec2 skew=uv+(stone.ag-.5)*.23+(sand.rg-.5)*.047;
        float r=length(vec3(skew,1.18*seam.z));
        float outer=1.-smoothstep(1.12,1.79,r);
        float bed=1.-smoothstep(.44,1.04,r);
        float branches=atan(skew.y,skew.x)*1.59+.56*stone.b+.82*stone.r+.17*sand.g;
        float limit=smoothstep(.29,.66,stone.g+.19*(sand.g-.5));
        float slash=abs(fract(branches)-.5);
        float second=abs(fract(.5*branches-r*1.38+sand.b*.17+stone.a*.64)-.5);
        float vein=(1.-smoothstep(.011,.046,slash))*(.53+.47*stone.r);
        vein=max(vein,(1.-smoothstep(.008,.029,second))*smoothstep(.12,.56,stone.r)*.83);
        vein*=outer*(.24+.75*limit);
        float rise=clamp(.23+.63*pulse.z+.19*sand.b+.23*pulse.w,0.,1.);
        float occlusion=clamp(.78*bed+.94*vein*rise,0.,.92);
        vec3 ray=mix(vec3(.68,.21,.029),vec3(.022,.54,1.),min(1.,pulse.x*1.84));
        col*=1.-occlusion;
        col+=ray*pulse.y*(vein*rise*.83+bed*(.079+.34*pulse.w));
        col+=ray*pulse.x*outer*(.021+.018*Nd.y);
      }
    }
    col *= footsteps(wp);
  `);
}
