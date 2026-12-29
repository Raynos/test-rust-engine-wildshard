import { PaintLoader } from '../gfx/paint-stream.ts';
import { meadowMesh } from '../gfx/meadow.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../../cuts/types.ts';
import { startCrawlerTracks } from './crawler-tracks.ts';
import { placeFieldstone } from './fieldstone.ts';
import { startWorkshop } from './workshop.ts';
import { roadDist, TOWN } from './layout.ts';
import { Rng, smooth, vnoise } from '../core/util.ts';

/** Crossed botanical cards at the fountain's damp edge and in islands of field grass. */
function meadow(game:Game, load:PaintLoader) {
  const atlas=load.load('tex/highland-herbs.webp');
  atlas.colorSpace=THREE.SRGBColorSpace;
  atlas.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map:atlas,alphaTest:0.38,side:THREE.DoubleSide,
    roughness:0.97,vertexColors:true});
  const wind={value:0};
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uHerbTime=wind;
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float uHerbTime;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        transformed.x += 0.027*uv.y*uv.y*sin(position.x*2.4+position.z+uHerbTime*1.5);`);
  };
  const rng=new Rng(7705);
  const stands: THREE.BufferGeometry[] = [];
  function stand(stems:Array<[number,number,number,number,number]>){
    const positions:number[]=[],uv:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
    for(const [x,y,z,size,species] of stems) {
      const yaw=rng.range(0,Math.PI), w=size*rng.range(0.52,0.66), hue=rng.range(0.75,1);
      for(let face=0;face<2;face++){
        const a=yaw+face*Math.PI/2,dx=w*Math.cos(a),dz=w*Math.sin(a),first=positions.length/3;
        positions.push(x-dx,y,z-dz,x+dx,y,z+dz,x+dx,y+size,z+dz,x-dx,y+size,z-dz);
        uv.push(species/3,0,(species+1)/3,0,(species+1)/3,1,species/3,1);
        for(let j=0;j<4;j++){
          normals.push(0,1,0);
          const value=hue*(j<2?0.53:0.96);
          colors.push(value,value,value*0.97);
        }
        indices.push(first,first+2,first+1,first,first+3,first+2);
      }
    }
    if(!indices.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    stands.push(g);
  }
  const court:Array<[number,number,number,number,number]>=[];
  for(const [angle,radius,spread] of [[0.22,5.44,0.30],[1.28,5.43,0.39],[2.78,5.43,0.40],
      [4.34,5.43,0.28],[5.41,5.44,0.36],[0.62,15.92,0.11],[5.68,15.94,0.13]]) {
    for(let i=0;i<18;i++){
      const a=angle+rng.range(-spread,spread), r=radius+rng.range(-0.25,0.28);
      court.push([TOWN.plazaX+r*Math.cos(a),0.068,r*Math.sin(a),rng.range(0.24,0.61),rng.int(0,2)]);
    }
  }
  stand(court);
  for(let x0=22;x0<88;x0+=16) for(let z0=-40;z0<40;z0+=16){
    const stems:Array<[number,number,number,number,number]>=[];
    for(let island=0;island<8;island++){
      const cx=x0+rng.range(0,16),cz=z0+rng.range(0,16),species=rng.int(0,2);
      for(let j=0;j<8;j++){
        const x=cx+rng.range(-1.9,1.9),z=cz+rng.range(-1.4,1.4);
        if(game.terrain.grassAt(x,z)<0.18 || roadDist(x,z)<2.7)continue;
        stems.push([x,game.terrain.h(x,z)-0.018,z,rng.range(0.29,0.79),species]);
      }
    }
    stand(stems);
  }
  // Drier stands around the survey benches. The grass map already contains
  // clearings for the pads, dial, road and existing camps.
  for(let x0=130;x0<233;x0+=24) for(let z0=97;z0<237;z0+=24){
    const stems:Array<[number,number,number,number,number]>=[];
    for(let island=0;island<18;island++){
      const cx=x0+rng.range(0,21), cz=z0+rng.range(0,21);
      if(game.terrain.grassAt(cx,cz)<.34 || game.terrain.slope(cx,cz)>.18)continue;
      const species=rng.chance(.7)?2:1;
      for(let j=0;j<12;j++){
        const x=cx+rng.range(-2,2), z=cz+rng.range(-1.4,1.4);
        if(game.terrain.grassAt(x,z)<.27 || roadDist(x,z)<2)continue;
        stems.push([x,game.terrain.h(x,z)-.025,z,rng.range(.23,.56),species]);
      }
    }
    stand(stems);
  }
  const patch = meadowMesh(stands, mat);
  game.scene.add(patch);
  game.addSystem({update(){wind.value=game.time;patch.visible=!game.interior;}});
}

/** The highland dressing of the zone. (The far range itself is real ground: `vista/ranges.ts`.) */
export function startHighland(game:Game){
  const load=new PaintLoader();
  meadow(game,load);
  placeFieldstone(game);
  startCrawlerTracks(game);
  startWorkshop(game,load);
  // Maintain a single world-space grain across all the original clock inlays.
  const flags=load.load('tex/highland-flags.webp');
  flags.colorSpace=THREE.SRGBColorSpace;
  flags.wrapS=flags.wrapT=THREE.RepeatWrapping;
  flags.anisotropy=8;
  const paving=new THREE.MeshStandardMaterial({map:flags,bumpMap:flags,bumpScale:0.065,
    roughness:0.93,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  // The square takes the weather like the paving under it: wet, glossy, puddled and mirroring
  // (gfx/lighting.ts), and shaded by the ground contact map. Without this it stayed bone dry in rain.
  paving.onBeforeCompile=shader=>{shader.fragmentShader='#define YARD_GAO\n'+shader.fragmentShader;};
  const courses=[[5.21,7.30],[7.75,12.0],[12.45,TOWN.plazaR-0.7]];
  const slabs=courses.map(([inner,outer])=>{
    // Sample a swept middle and two damp margins on the existing flat rings.
    // The cooler stain deepens towards the fountain and follows the dial rims.
    const geo=new THREE.RingGeometry(inner,outer,96,3).rotateX(-Math.PI/2);
    const pos=geo.getAttribute('position'), uv=geo.getAttribute('uv');
    const tones:number[]=[];
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i), z=pos.getZ(i), d=Math.hypot(x,z);
      const grit=vnoise(x*.63,z*.63,71);
      const fleck=vnoise(x*.36,z*.36,15)-.5;
      const damp=(1-smooth(0,1.25,Math.min(d-inner,outer-d)))*(.12+.38*grit);
      const k=1.12+.38*fleck-damp-.2*(1-smooth(5,7,d));
      tones.push(k*(1-.25*damp),k,k*(1+.21*damp));
      uv.setXY(i,x/3.5+.17*fleck,z/3.5+.04*(vnoise(x*.31,z*.4,87)-.5));
    }
    geo.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
    return geo;
  });
  const square=new THREE.Mesh(mergeGeometries(slabs),paving);
  slabs.forEach(s=>s.dispose());
  square.position.set(TOWN.plazaX,0.056,TOWN.plazaZ);
  square.receiveShadow=true;
  game.scene.add(square);
  const stone=load.load('tex/highland-tracery.webp');
  stone.colorSpace=THREE.SRGBColorSpace;
  stone.anisotropy=4;
  const carved=new THREE.MeshStandardMaterial({map:stone,bumpMap:stone,bumpScale:0.07,roughness:0.94,color:0xe4dece});
  const panels:THREE.BufferGeometry[]=[];
  function windows(x:number,y:number,z:number,width:number,height:number,bays:number,yaw:number){
    for(let i=0;i<bays;i++) {
      const offset=(i+0.5-bays/2)*width;
      const bay=new THREE.PlaneGeometry(width,height);
      bay.rotateY(yaw).translate(x+offset*Math.cos(yaw),y,z-offset*Math.sin(yaw));
      panels.push(bay);
    }
  }
  // The window recesses are carved into real, buttressed stone masses with pitched roofs.
  windows(-56.4,13.3,-12.2,3.08,5.3,2,Math.PI/2);
  windows(-62.6,13.3,-8.98,3.08,5.3,4,0);
  windows(-48.0,11.35,8.60,2.8,3.8,3,Math.PI);
  windows(-43.77,11.35,11.4,2.74,3.8,2,Math.PI/2);
  const facade=new THREE.Mesh(mergeGeometries(panels),carved);
  panels.forEach(g=>g.dispose());
  facade.receiveShadow=true;
  game.scene.add(facade);
  game.addSystem({update(){
    square.visible=facade.visible=!game.interior;
  }});
}
