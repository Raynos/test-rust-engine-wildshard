import * as THREE from 'three';
import type { Game } from '../../cuts/types.ts';
import { Rng, fbm } from '../core/util.ts';
import { freeGround } from './flora.ts';
import { ridgeAt } from './layout.ts';

/** Pine stands follow the traversable terrain's shelves. Gate openings keep their sightlines. */
export function plantQuarry(game: Game, loader: THREE.TextureLoader) {
  const random = new Rng(70241);
  const trees: THREE.Matrix4[][] = [[], []];
  const node = new THREE.Object3D();
  for (let z0 = -89; z0 <= 89; z0 += 3.9) for (let x0 = 15; x0 <= 130; x0 += 3.9) {
    const x = x0 + random.range(-1.5, 1.5), z = z0 + random.range(-1.5, 1.5);
    const ridge = ridgeAt(x,z);
    if (ridge < 1.4 || !freeGround(x,z,3.4) || game.terrain.slope(x,z) > 0.57) continue;
    const cover = fbm(x*0.045,z*0.045,3,117);
    if (random.next() > Math.max(0.05,(cover-0.29)*2.7)) continue;
    const species = random.chance(0.65) ? 1 : 0;
    const h = random.range(4.5,10.3) * (0.90+cover*0.24);
    node.position.set(x,game.terrain.h(x,z)-0.38,z);
    node.rotation.set(0,random.range(0,Math.PI),0);
    node.scale.set(h*(species?0.56:0.72),h,h*(species?0.56:0.72));
    node.updateMatrix();
    trees[species].push(node.matrix.clone());
  }
  // Small, wind-exposed pines mark shelves on the eastern sandstone rim.
  // Leave the toe open for the drone camps. Each trunk stands on terrain.
  for(let z0=101;z0<238;z0+=3.4) for(let x0=237;x0<249;x0+=3.3){
    const x=x0+random.range(-1.1,1.1), z=z0+random.range(-1.1,1.1);
    const slope=game.terrain.slope(x,z);
    if(slope>.28 || !freeGround(x,z,1.3) || fbm(x*.043,z*.071,2,905)<.43)continue;
    const h=random.range(2.5,5.8)*(1-slope);
    node.position.set(x,game.terrain.h(x,z)-.15,z);
    node.rotation.set(0,random.range(0,Math.PI),0);
    node.scale.set(.53*h,h,.53*h);
    node.updateMatrix();
    trees[1].push(node.matrix.clone());
  }
  const atlas = loader.load('tex/quarry-pines.webp');
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({map:atlas,alphaTest:0.43,side:THREE.DoubleSide,roughness:1});
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const group = new THREE.Group();
  group.name = 'Quarry pine stands';
  for (const [species,placements] of trees.entries()) {
    const pos:number[]=[], normals:number[]=[], uv:number[]=[], indices:number[]=[];
    for(let j=0;j<3;j++) {
      const angle=j*Math.PI/3, dx=Math.cos(angle)*0.5, dz=Math.sin(angle)*0.5;
      const v=pos.length/3;
      pos.push(-dx,0,-dz,dx,0,dz,dx,1,dz,-dx,1,-dz);
      for(let k=0;k<4;k++) normals.push(0,1,0);
      const u=species/2;
      uv.push(u,0,u+0.5,0,u+0.5,1,u,1);
      indices.push(v,v+1,v+2,v,v+2,v+3);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    const grove=new THREE.InstancedMesh(geo,material,placements.length);
    placements.forEach((m,i)=>grove.setMatrixAt(i,m));
    grove.receiveShadow=true;
    group.add(grove);
  }
  game.scene.add(group);
  game.addSystem({update(){group.visible=!game.interior;}});
}
