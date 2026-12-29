import * as THREE from 'three';
import { exhaustOpening } from './titan-exhaust.ts';
import type { Geo } from '../gfx/geo.ts';
import { MIRROR_LAYER } from '../gfx/mirror.ts';
import { T } from '../gfx/textures.ts';
import { ARENA, HALL_GLAZING } from './layout.ts';

const { halfWidth, spring, sill, bays, wall, roof } = HALL_GLAZING;

function arch(radius:number, foot:number): Array<[number,number]> {
  const points: Array<[number,number]> = [[-radius,foot],[radius,foot]];
  for(let i=0;i<=16;i++){
    const a=i*Math.PI/16;
    points.push([radius*Math.cos(a),spring+radius*Math.sin(a)]);
  }
  return points;
}

/** The wall, reveal and glazing bead have concentric openings. The sheet stops projectiles. */
export function windowWall(g:Geo, width:number, exhaust:boolean) {
  const wallFace: Array<[number,number]> = [[-width/2,0],[width/2,0],[width/2,roof],[-width/2,roof]];
  const holes = [arch(halfWidth+.16,sill-.14)];
  if (exhaust) holes.push(exhaustOpening());
  g.extrude(wallFace,4,{at:[0,0,2],holes,color:0xb4a997,layer:T.BRICK,grad:.65,uvScale:.20});
  g.colBox(width,roof,4,{at:[0,roof/2,2]});
  g.extrude(arch(halfWidth+.30,sill-.23),.33,{at:[0,0,.65],holes:[arch(halfWidth,sill)],color:0x6a6556,layer:T.METAL});
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const h=(spring-sill)/4;
      g.box(.52,h-.035,1.28,{at:[side*(halfWidth+.30),sill+(i+.5)*h,.17],color:i%2?0xa59a86:0xb4aa95,layer:T.FREESTONE,uvScale:.52,bevel:.025});
    }
  }
}

/** Also used at shader warm-up, without starting the panorama request. */
export function hallGlassMaterial() {
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{uHorizon:{value:null},uReady:{value:0},uCentre:{value:new THREE.Vector3(ARENA.x,ARENA.y,ARENA.z)}},
    vertexShader:`
      varying vec3 vWorld;
      varying vec2 vPane;
      void main(){
        vPane=position.xy;
        vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
        vWorld=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`
      varying vec3 vWorld;
      varying vec2 vPane;
      uniform sampler2D uHorizon;
      uniform vec3 uCentre;
      uniform float uReady;
      void main(){
        vec3 eye=cameraPosition-uCentre, ray=normalize(vWorld-cameraPosition);
        // The upper casing opens above the surrounding pit. Intersect the far rim before
        // sampling its photograph, so opposite sides of the floor see different elevations.
        float rr=max(dot(ray.xz,ray.xz),.0001), b=dot(eye.xz,ray.xz);
        float t=(sqrt(max(0.,b*b+rr*(155.*155.-dot(eye.xz,eye.xz))))-b)/rr;
        vec3 rim=eye+ray*t-vec3(0.,57.,0.);
        float ripple=sin(vPane.x*7.6+vPane.y*.63)*sin(vPane.y*2.1);
        vec2 uv=vec2(.5+atan(rim.x,rim.z)/6.2831853,
          (atan(rim.y,length(rim.xz))+.349066)/1.919862);
        uv+=vec2(.0006,.0008)*ripple;
        vec3 exterior=texture2D(uHorizon,uv).rgb;
        float low=1.-smoothstep(${sill.toFixed(2)},${(sill+1.6).toFixed(2)},vPane.y);
        float edge=1.-smoothstep(.0,.28,${halfWidth.toFixed(2)}-abs(vPane.x));
        float dust=.075+.11*low+.10*edge+.022*ripple;
        vec3 glass=mix(exterior*2.20,vec3(.54,.57,.54),dust);
        gl_FragColor=vec4(mix(vec3(.7,.83,.93),glass,uReady),1.);
      }`,
  });
}

/** The panes look into the quarry surrounding the upper drum. The far ridge stays continuous
 * across bays, while the deep sill and lead bars show parallax as the player crosses the hall. */
export function hallGlazing() {
  const shape=new THREE.Shape(arch(halfWidth+.02,sill-.02).map(([x,y])=>new THREE.Vector2(x,y)));
  const plane=new THREE.ShapeGeometry(shape);
  const material=hallGlassMaterial();
  const glazing=new THREE.InstancedMesh(plane,material,bays-1);
  glazing.name='Test hall quarry windows';
  glazing.layers.enable(MIRROR_LAYER);
  const m=new THREE.Matrix4();
  for(let bay=1;bay<bays;bay++){
    const yaw=bay*2*Math.PI/bays, r=wall+.66;
    m.makeRotationY(yaw).setPosition(ARENA.x+Math.sin(yaw)*r,ARENA.y,ARENA.z+Math.cos(yaw)*r);
    glazing.setMatrixAt(bay-1,m);
  }
  // The quarry view streams on first entry, once for all thirty-one panes.
  new THREE.TextureLoader().load('tex/titan-yard-horizon.webp',tex=>{
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=THREE.RepeatWrapping;
    material.uniforms.uHorizon.value=tex;
    material.uniforms.uReady.value=1;
  });
  return glazing;
}
