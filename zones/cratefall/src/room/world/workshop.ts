import type { PaintLoader } from '../gfx/paint-stream.ts';
import { cullStandards } from '../gfx/standard-cull.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../../cuts/types.ts';
import { FIELD_STANDARD, GATE, STANDARD_BRACKET_OVERHANG } from './layout.ts';

/** Cloth and hangers share a local frame at the centre of the suspension rod. */
function guildStandards(loader: PaintLoader) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const hardware: THREE.BufferGeometry[] = [];
  const guild: THREE.BufferGeometry[] = [], freight: THREE.BufferGeometry[] = [];

  function flutter(shader: THREE.WebGLProgramParametersWithUniforms) {
    shader.uniforms.uGuildTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec3 aFlutter; uniform float uGuildTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.xz += aFlutter.xy * aFlutter.z * sin(uGuildTime*1.7+position.y*1.9+position.x*.31);`);
  }

  function material(file: string) {
    const map = loader.load('tex/' + file + '.webp');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map, roughness: .97, side: THREE.DoubleSide });
    mat.onBeforeCompile = flutter;
    return mat;
  }

  function hang(x: number, y: number, z: number, yaw: number, width: number, height: number,
    emblem: 'anvil' | 'compass' | 'barley', wallDepth: number) {
    const world = new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
    const rodRadius = .045, bracketX = width/2 + STANDARD_BRACKET_OVERHANG;
    const metal = (geo: THREE.BufferGeometry) => hardware.push(geo.applyMatrix4(world));
    metal(new THREE.CylinderGeometry(rodRadius,rodRadius,width+.42,12).rotateZ(Math.PI/2));
    for (const side of [-1,1]) {
      const ax = side * bracketX;
      // Two anchored eyes retain the bar. The diagonal meets the underside
      // of the arm; the backplate spreads both loads over the masonry.
      metal(new THREE.BoxGeometry(.16,.55,.055).translate(ax,-.16,-wallDepth+.016));
      metal(new THREE.CylinderGeometry(.043,.043,wallDepth,8).rotateX(Math.PI/2).translate(ax,0,-wallDepth/2));
      metal(new THREE.TorusGeometry(.056,.022,6,12).rotateY(Math.PI/2).translate(ax,0,0));
      const foot = new THREE.Vector3(ax,-.36,-wallDepth), end = new THREE.Vector3(ax,-.025,-.12);
      const axis = end.clone().sub(foot);
      const brace = new THREE.CylinderGeometry(.021,.028,axis.length(),7);
      brace.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
      metal(brace.translate((foot.x+end.x)/2,(foot.y+end.y)/2,(foot.z+end.z)/2));
      for (const dy of [.054,-.35]) metal(new THREE.CylinderGeometry(.031,.031,.035,6)
        .rotateX(Math.PI/2).translate(ax,dy,-wallDepth+.055));
      metal(new THREE.SphereGeometry(.065,10,7).translate(side*(width/2+.18),0,0));
    }

    const isFreight = emblem === 'barley', cuts = isFreight ? 28 : 18, drops = 25;
    const positions: number[] = [], uvs: number[] = [], motion: number[] = [], indices: number[] = [];
    const sleeve = rodRadius+.007;
    function row(v: number, sleeveAngle?: number) {
      const start = positions.length/3, drop = 1-v;
      for (let i=0;i<=cuts;i++) {
        const u=i/cuts;
        let px=(u-.5)*width, py: number, pz: number;
        if (sleeveAngle !== undefined) {
          // The sleeve encircles the bar, with its front tangent sewn to the cloth.
          py=sleeve*Math.sin(sleeveAngle); pz=sleeve*Math.cos(sleeveAngle);
        } else {
          const fullness=(1-Math.exp(-6*drop))*width;
          const fold=Math.sin(5*Math.PI*u+.8*drop)+.29*Math.sin(9*Math.PI*u-2.1*drop);
          px+=.043*width*drop*drop;
          py=-height*drop-.018*width*drop*Math.cos(4*Math.PI*u);
          if (isFreight) py-=.12*width*drop**12*(1-Math.abs(2*u-1));
          pz=sleeve+fullness*(.039*fold+.018*drop);
        }
        positions.push(px,py,pz);
        const inset=.002, tx=inset+(1-2*inset)*u;
        uvs.push(isFreight ? tx : ((emblem==='compass'?1:0)+tx)/2,v);
        motion.push(Math.sin(yaw),Math.cos(yaw),sleeveAngle===undefined?.12*drop*drop:0);
        if (start && i) {
          const d=start+i, c=d-1, b=d-cuts-1, a=b-1;
          indices.push(a,c,b,b,c,d);
        }
      }
    }
    for(let j=0;j<12;j++) row(1-.02*(1-j/12),2*Math.PI*(1-j/12));
    for(let j=0;j<=drops;j++) row(1-j/drops);
    const panel=new THREE.BufferGeometry();
    panel.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    panel.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    panel.setAttribute('aFlutter',new THREE.Float32BufferAttribute(motion,3));
    panel.setIndex(indices);
    panel.computeVertexNormals();
    (isFreight?freight:guild).push(panel.applyMatrix4(world));
  }
  hang(-42.24,3.20,12.3,Math.PI/2,1.75,2.65,'anvil',.76);
  hang(-55.98,14.98,-12.2,Math.PI/2,2.4,4.05,'anvil',.44);
  hang(-68.25,14.3,0,Math.PI/2,2.2,3.8,'compass',.75);
  for (const side of [-1,1]) {
    // On the field side the open oak gates lie against the towers. The
    // adjoining wall bays carry the long standards clear of their swing.
    const f = FIELD_STANDARD;
    hang(f.rodX,f.rodY,side*f.z,Math.PI/2,f.width,f.height,'barley',f.rodX-f.wallX);
    hang(GATE.east.x-6.13,12.30,side*8,-Math.PI/2,1.78,5.12,'barley',.63);
  }
  const metal=new THREE.MeshStandardMaterial({color:0x665c48,metalness:.73,roughness:.58});
  const clothDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  clothDepth.onBeforeCompile = flutter;
  for (const [pieces,mat] of [[hardware,metal],[guild,material('foundry-standards')],[freight,material('freight-standard')]] as const) {
    const mesh=new THREE.Mesh(mergeGeometries(pieces),mat);
    if (pieces !== hardware) mesh.customDepthMaterial = clothDepth;
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    cullStandards(mesh, pieces);
    group.add(mesh);
    pieces.forEach(geo=>geo.dispose());
  }
  return {group,time};
}

export function startWorkshop(game: Game, loader: PaintLoader) {
  const {group,time}=guildStandards(loader);
  group.name='Brasswick guild standards';
  game.scene.add(group);
  game.addSystem({update(){
    group.visible=!game.interior;
    if(group.visible) time.value=game.time;
  }});
}
