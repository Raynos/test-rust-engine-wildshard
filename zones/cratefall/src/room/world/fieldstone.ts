import * as THREE from 'three';
import { refineScan } from '../gfx/paint-stream.ts';
import { GU } from '../gfx/material.ts';
import { loadstats } from '../core/loadstats.ts';
import { fbm, Rng } from '../core/util.ts';
import { CAMPS, ELITES } from '../data/enemies.ts';
import { OUTPOSTS } from '../data/outposts.ts';
import type { Game } from '../../cuts/types.ts';
import { loadGeometry, modelUrl } from '../gfx/models.ts';
import { FLORA_KEEPOUT, freeGround } from './flora.ts';
import { STORIES } from './stories.ts';
import { HALF, LAKE, roadDist } from './layout.ts';

type Stone = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
let surface: Stone | undefined;
let footing: Stone | undefined;
let loading: Promise<void> | undefined;

export function loadFieldstone() {
  return loading ??= (async () => {
    const url = modelUrl(new URL('models/world/fieldstone.glb', document.baseURI).href);
    const job = loadstats.begin(url, 'models', 'fieldstone');
    try {
      const { scene } = await loadGeometry(url, event => job.progress(event.loaded, event.total));
      surface = scene.getObjectByName('Fieldstone') as Stone;
      footing = scene.getObjectByName('Footing') as Stone;
      if (surface) refineScan(surface.material, url);
      job.end(!!surface && !!footing);
    } catch {
      job.end(false);
    }
  })();
}

const roadShoulder = 3.1;
function clearVerge(x: number, z: number, size: number) {
  const radius = size + 1;
  return freeGround(x, z, radius) && roadDist(x,z) > radius + roadShoulder
    && !FLORA_KEEPOUT.some(([cx,cz,r]) => Math.hypot(x-cx,z-cz) < r+radius)
    && !CAMPS.some(c => Math.hypot(x-c.x,z-c.z) < c.r+radius)
    && !ELITES.some(e => Math.hypot(x-e.x,z-e.z) < 8+radius)
    && !OUTPOSTS.some(o => Math.hypot(x-o.x,z-o.z) < o.safe+radius);
}

/** Surface outcrops and their fallen fragments share the dip of the ground.
 * Keep combat clearings, footpaths, course approaches and their sightlines open. */
export function placeFieldstone(game: Game) {
  if (!surface || !footing) return;
  const rng = new Rng(832090), object = new THREE.Object3D();
  const near = surface.geometry, far = footing.geometry;
  const rock = surface.material;
  if (rock.map) rock.map.anisotropy = 4;
  rock.color.setRGB(1.22,1.25,1.27);
  // Lime bleaches the fractured faces. Map lichen in metres across the tilted
  // bedding so neither the colonies nor their size repeat with the UV atlas.
  rock.onBeforeCompile = shader => {
    shader.uniforms.uStoneNoise = GU.uNoise;
    const varyings = 'varying vec3 vBedPosition; varying float vBedTop;\n';
    shader.vertexShader = varyings + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vBedPosition = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
      vBedTop = inverseTransformDirection(transformedNormal,viewMatrix).y;`);
    shader.fragmentShader = varyings + 'uniform sampler2D uStoneNoise;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 stone = diffuseColor.rgb;
      float value = dot(stone,vec3(.23,.62,.15));
      vec2 plane = vBedPosition.xz + vec2(.47,-.31)*vBedPosition.y;
      vec4 colonies = texture2D(uStoneNoise,plane*.63);
      vec4 grain = texture2D(uStoneNoise,plane*2.7);
      float exposed = smoothstep(.06,.76,vBedTop);
      float crust = smoothstep(.67,.76,colonies.g+.25*(grain.r-.5)+.12*exposed);
      float chalk = mix(1.04,1.33,exposed);
      vec3 limestone = mix(vec3(value),stone,.23)*vec3(1.03,1.045,1.06)*chalk;
      vec3 lichen = mix(vec3(.27,.235,.112),vec3(.40,.277,.095),grain.g)*(.56+2.0*value);
      diffuseColor.rgb = mix(limestone,lichen,crust*(.20+.65*exposed));`);
  };
  const beds = new THREE.Group();
  beds.name = 'Highland fieldstone';
  const cells = new Map<number, THREE.Matrix4[]>();
  const normal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const qSpin = new THREE.Quaternion();
  function place(x: number, z: number, scale: number, direction: number) {
    const ground = game.terrain.h(x,z);
    if (!clearVerge(x,z,scale) || game.terrain.slope(x,z) > .13) return;
    if (ground < LAKE.level + .35 && Math.hypot(x-LAKE.x,z-LAKE.z)<LAKE.r+15) return;
    game.terrain.normal(x,z,normal);
    object.quaternion.setFromUnitVectors(up, normal).multiply(qSpin.setFromAxisAngle(up,direction));
    object.scale.set(scale*rng.range(.88,1.18),scale*rng.range(.57,.89),scale);
    object.position.set(x,ground-.29*object.scale.y,z);
    object.updateMatrix();
    STORIES.thinGrass?.(x,z,.81*scale,.04);
    const key = Math.floor((x+HALF)/40) + 16*Math.floor((z+HALF)/40);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(object.matrix.clone());
  }
  for (let z=-HALF+12; z<HALF-12; z+=19) for (let x=-HALF+12; x<HALF-12; x+=19) {
    const cx=x+rng.range(-6,6), cz=z+rng.range(-6,6);
    if (fbm(cx*.021,cz*.021,3,621)<.50 || !clearVerge(cx,cz,1.4)) continue;
    const size=rng.range(.42,1.45), direction=1.1+.55*Math.sin(cx*.015+cz*.025);
    place(cx,cz,size,direction);
    for (let i=0;i<3;i++) {
      const offset=rng.range(1.2,3.5)*size, a=direction+rng.range(-1.5,1.5);
      place(cx+offset*Math.cos(a),cz+offset*Math.sin(a),size*rng.range(.16,.48),a);
    }
  }
  // A shallow bed emerges on the east bank of the worn freight trace.
  // Lower fragments run out toward the road and keep the fork approach open.
  for (const [x,z,size] of [[51.20,14.90,1.52],[52.20,14.58,1.04],[53.33,14.35,.59],
    [53.70,14.07,.32],[51.43,16.03,.44],[52.42,15.65,.26],[51.08,16.54,.66],[51.56,16.66,.37],
    [51.15,17.06,.25],[51.52,17.02,.19],[51.82,16.72,.18]]) {
    place(x,z,size,.87);
  }
  // Render and collide the same registered shapes. Each occupied cell has one broad-phase
  // entry and two instanced levels of detail, regardless of how many fragments it contains.
  const p = far.getAttribute('position'), index = far.index!, v = new THREE.Vector3();
  for (const instances of cells.values()) {
    const lod = new THREE.LOD();
    for (const matrix of instances) lod.position.add(v.setFromMatrixPosition(matrix));
    lod.position.divideScalar(instances.length);
    const shift = new THREE.Matrix4().makeTranslation(-lod.position.x,-lod.position.y,-lod.position.z);
    const local = new THREE.Matrix4();
    for (const [geo, distance] of [[near,0],[far,47]] as const) {
      const mesh = new THREE.InstancedMesh(geo,rock,instances.length);
      for (let i=0;i<instances.length;i++) mesh.setMatrixAt(i,local.multiplyMatrices(shift,instances[i]));
      mesh.castShadow = distance===0; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      lod.addLevel(mesh,distance,.12);
    }
    const verts = new Float32Array(instances.length*p.count*3);
    const triangles = new Uint32Array(instances.length*index.count);
    instances.forEach((matrix,i) => {
      for (let j=0;j<p.count;j++) v.fromBufferAttribute(p,j).applyMatrix4(matrix).toArray(verts,(i*p.count+j)*3);
      for (let j=0;j<index.count;j++) triangles[i*index.count+j]=i*p.count+index.getX(j);
    });
    game.physics.addTrimesh(verts,triangles);
    beds.add(lod);
  }
  game.scene.add(beds);
  game.addSystem({update(){beds.visible=!game.interior;}});
}
