// Wind from the Erg crosses two pools. Each bank has its own reflected view.

import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { U, ATMO_PARS } from '../../render/atmosphere.ts';
import { attachReflection, mirrorMargin } from './poolReflection.ts';
import { FootWaves, coupleWaves } from './footWaves.ts';

const VERT = /* glsl */ `
attribute float aDepth;
varying vec4 vClip;
varying vec3 vW;
varying float vDepth;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vDepth = aDepth;
  vClip = projectionMatrix * viewMatrix * wp;
  gl_Position = vClip;
}`;

const FRAG = /* glsl */ `
precision highp float;
${ATMO_PARS}
uniform sampler2D uNoiseTex;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform sampler2D uReflection;
uniform mat4 projectionMatrix;
uniform float uReach;
uniform float uTread;
uniform vec3 uBasin;
uniform sampler2D uWave;
varying vec4 vClip;
varying vec3 vW;
varying float vDepth;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec2 uv = vW.xz;
  float d=max(0.,vDepth);
  if(d<=.001)discard;
  // Four directions crossing the fetch. Work only with derivatives here,
  // so the true plane still meets the stair and the bank in the same place.
  float wind=.48+.59*uWind.y+uWind.w*.68;
  float t=uTime*(.78+.24*wind);
  vec2 windward=normalize(uWind.xz),along=vec2(-windward.y,windward.x);
  vec2 p=vec2(dot(uv,windward),dot(uv,along));
  vec3 n1=texture2D(uNoiseTex,p*.089-vec2(.024,.009)*t).rgb;
  vec3 n2=texture2D(uNoiseTex,p*.32+vec2(-.033,.027)*t).rgb;
  vec3 n3=texture2D(uNoiseTex,uv*.971+vec2(-.055,.021)*t).rgb;
  float near=1.-smoothstep(.034,.22,max(fwidth(p.x),fwidth(p.y)));
  vec2 q=p+.32*(n1.rg-.5)+.106*(n2.gb-.5);
  vec2 grad=vec2(1.,.12)*sin(dot(q,vec2(5.6,.672))-3.25*t)*.019
    +vec2(.854,-.52)*sin(dot(q,vec2(10.9,-6.64))-5.43*t)*.016
    +vec2(.83,.55)*sin(dot(q,vec2(18.65,12.32))-7.62*t)*.012
    +vec2(.38,.92)*sin(dot(q,vec2(15.73,38.07))-10.41*t)*.008*near;
  grad+=(n2.rb-.5)*.044+(n3.gr-.5)*.036*near;
  vec2 slope=(grad.x*windward+grad.y*along)*wind*smoothstep(0.,.29,d);
  float spume=0.;
  if(uTread>.5){
    vec2 basin=(uv-uBasin.xy)*uBasin.z;
    vec4 wave=texture2D(uWave,basin);
    slope+=(wave.rg*255.-128.)*(.38/127.);
    spume=wave.b*wave.b*(.86+.46*n2.b)+wave.a*.19;
  }
  vec3 N=normalize(vec3(slope.x,1.,slope.y));
  float ndv=max(dot(N,V),0.);
  float fres=.045+.88*pow(1.-ndv,4.4);
  vec3 R=reflect(-V,N);
  float tsh=objectShadow(vW,vec3(0.,1.,0.));
  vec3 sky=mix(uSkyHorizon,uSkyZenith,pow(clamp(abs(R.y),0.,1.),.43))*.79;
  // The mirrored clip coordinate is exact on the flat surface. A tilted
  // normal pulls a small slice of an adjacent column toward the eye.
  vec2 base=.5+${(.5*mirrorMargin).toFixed(4)}*vClip.xy/vClip.w;
  vec3 ray=mat3(viewMatrix)*vec3(-V.x,V.y,-V.z);
  vec3 refl=mat3(viewMatrix)*R;
  vec2 dif=(refl-ray).xy;
  vec2 offset=vec2(projectionMatrix[0].x,projectionMatrix[1].y)*vec2(dif.x*.16,dif.y*.23);
  vec2 st=base+clamp(offset,vec2(-.076),vec2(.076));
  vec4 shore=texture2D(uReflection,st);
  float cover=shore.a*uReach;
  vec3 reflection=sky*(1.-cover)+shore.rgb*uReach;
  float sd=max(dot(R,uSunDir),0.);
  float glitter=pow(sd,4200.)*24.+pow(sd,220.)*.085;
  vec3 beam=uSunColor*glitter*tsh*(1.-cover);
  vec3 light=uAmbSky*.78+uSunColor*max(.045,uSunDir.y)*tsh*.77;
  // A cool transmission tail, with short-lived bright filaments on the bed.
  float path=d*(1.+.97*smoothstep(.49,1.15,d));
  vec3 trans=exp(-vec3(2.46,1.04,1.18)*path/max(.72,ndv));
  float fold=abs(.5-mix(n3.b,n2.r,.49));
  float ca=(1.-smoothstep(.015,.071,fold))*smoothstep(.37,.66,n1.r)*tsh;
  vec3 bed=uShallow*light*(.6+1.07*n3.r+.35*n2.b)+uSunColor*ca*.113;
  vec3 body=mix(uDeep*light*1.28,bed,trans);
  vec3 col=mix(body,reflection,fres)+beam;
  float froth=smoothstep(.48,.85,n3.g*.68+n2.r*.23+spume*.61)*min(1.,spume);
  col=mix(col,light*vec3(.87,.99,.95),froth);
  float edge=smoothstep(0.,.048,d);
  float alpha=mix(1.-exp(-d*3.8),1.,fres)*edge;
  col = atmoFog(col, vW);
  gl_FragColor = vec4(col, alpha);
}`;



/** A pool surface centred at (cx, cz), water level `y`, reaching out to radius `r` (clipped by the bank). */
export function makeWater(cx: number, cz: number, r: number, y: number, shallow = 0x3fa39a, deep = 0x0d3b46) {
  const rings = 12, seg = 36;
  const pos: number[] = [cx, y, cz], dep: number[] = [y - G.terrain.heightAt(cx, cz)], idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const rr = (i / rings) * r;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      pos.push(x, y, z);
      dep.push(y - G.terrain.heightAt(x, z));
    }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let i = 1; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = 1 + (i - 1) * seg + j, b = 1 + (i - 1) * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const waves=new FootWaves(cx,cz,r,y,G.terrain);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: true,
    uniforms: {
      ...U, uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) },
      uReach: { value: 0 }, uReflection: { value: null },
      uWave: { value:waves.map }, uTread: { value:0 }, uBasin: { value:waves.rect },
    },
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'water';
  mesh.renderOrder = 2;
  mesh.matrixAutoUpdate = false;
  const reflect=(...source:THREE.Object3D[])=>attachReflection(mesh,source,cx,cz,y,r);
  coupleWaves(waves,mat.uniforms.uTread);
  return Object.assign(mesh,{reflect,waves});
}
