import { margin } from './margin.ts';
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector4 } from 'three';
import { withShared } from '../../render/shared.ts';
import type { Island } from '../island.ts';
import type { Zone } from '../zone.ts';
import { fragmentShader, vertexShader } from './surface.ts';

export const waterLevel = { windfall: 269.38, lowmere: 59.25 };
// In the jetty's frame, with local +Z looking out to the lake.
export const skiff = { x: -1.97, z: 5.74, halfLength: 2.21, halfBeam: .853, deck: .257 };
const wadingDepth = 0.18;

/** Keep just the bowl and its shore. Each interpolated depth is taken
 * from the same triangle as the landscape visible through the water. */
function contours(land: Island, x: number, y: number, z: number, radius: number): BufferGeometry {
  const pts = land.colliderVerts, faces = land.colliderIndices;
  const position: number[] = [], bed: number[] = [], indices: number[] = [];
  const map = new Map<number,number>();
  function vertex(i: number): number {
    const have = map.get(i);
    if (have !== undefined) return have;
    map.set(i,bed.length);
    position.push(pts[i],y,pts[i+2]);
    return bed.push(y-pts[i+1])-1;
  }
  const inside = (i: number) => (pts[i]-x)**2 + (pts[i+2]-z)**2 < radius**2;
  for (let i=0; i<faces.length; i+=3) {
    const a = faces[i]*3, b = faces[i+1]*3, c = faces[i+2]*3;
    if (!inside(a) && !inside(b) && !inside(c)) continue;
    const min = Math.min(pts[a+1],pts[b+1],pts[c+1]);
    if (min < y-7 || min > y+0.11) continue;
    indices.push(vertex(a),vertex(b),vertex(c));
  }
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(position),3))
    .setAttribute('depth', new BufferAttribute(new Float32Array(bed),1))
    .setIndex(indices);
}

export function lake(z: Zone, id: keyof typeof waterLevel, jetty?: { x:number; z:number; yaw:number }): void {
  const land = z.isl(id);
  const pd = land.def.ponds![0];
  const x = land.def.x+pd.x, y = waterLevel[id], zz = land.def.z+pd.z;
  const radius = pd.r+2;
  const basin = new Vector4(x,zz,pd.r,y);
  const pier = jetty ? new Vector4(jetty.x,jetty.z,Math.sin(jetty.yaw),Math.cos(jetty.yaw)) : new Vector4(0,0,0,0);
  const dory = new Vector4(skiff.x,skiff.z,skiff.halfBeam,skiff.halfLength);
  const wake = new Vector4(0,0,0,0);
  const rings = Array.from({length:6}, () => new Vector4(0,0,2,0));
  const count = { value: 0 };
  const surface = new Mesh(contours(land,x,y,zz,radius),new ShaderMaterial({
    uniforms: withShared({
      uBasin:{value:basin}, uWake:{value:wake}, uRings:{value:rings}, uRingCount:count,
      uPier:{value:pier}, uSkiff:{value:dory},
    }),
    vertexShader, fragmentShader, transparent:true, depthWrite:true,
  }));
  surface.name = land.def.name + ' • shallows';
  surface.matrixAutoUpdate = false;
  surface.renderOrder = -2;
  z.h.scene.add(surface);
  margin(z.kit(id),surface.geometry,basin,pier);

  // A rider can run out the momentum of the Kite Run here. Bury the edge
  // beneath the dry bank so entering and leaving never costs a jump.
  // Close the volume through the bed so a save made on the old floor
  // settles above it. A lone surface could leave room for a player below.
  const top = y-wadingDepth;
  const floor = [x,top,zz, x,top-5,zz], faces: number[] = [];
  for (let i=0; i<24; i++) {
    const a = i*Math.PI/12;
    const px = x+Math.cos(a)*radius, pz = zz+Math.sin(a)*radius;
    floor.push(px,top,pz, px,top-5,pz);
    const j = 2+i*2, k = 2+((i+1)%24)*2;
    faces.push(0,k,j, 1,j+1,k+1, j,k,k+1, j,k+1,j+1);
  }
  z.h.physics.addTrimesh(new Float32Array(floor),new Uint32Array(faces),{
    surface:'water',recoverFloorContact:true,
  });

  let cadence = 0;
  z.ticks.push((dt,{player})=>{
    const p = player.pos;
    const board = player.mode==='board';
    const skim = p.y-y;
    const touches = skim > -0.31 && skim < (board ? .81 : .028)
      && (p.x-x)**2+(p.z-zz)**2 < radius*radius;
    if (touches) {
      const speed = Math.hypot(player.vel.x,player.vel.z);
      const denom = Math.max(.01,speed);
      const strength = Math.min(1,speed/13);
      const contact = board ? Math.min(1,(.81-skim)*3) : Math.min(1,(.028-skim)*7);
      wake.set(player.vel.x/denom,player.vel.z/denom,board?strength*contact:0,board?0:contact);
      const hit = board ? p : player.footfall;
      cadence = board ? cadence - dt*(speed < .22 ? .82 : 9.5) : 0;
      if (hit && cadence <= 0) {
        const ring = rings.pop()!;
        rings.unshift(ring.set(hit.x,hit.z,0,contact*(.17+.94*strength)));
        count.value = Math.min(count.value+1,rings.length);
        if (board) cadence = 1;
      }
    } else {
      cadence = 0;
      wake.set(0,0,0,0);
    }
    for (let i=count.value-1; i>=0; i--) if ((rings[i].z+=dt)>1.46) count.value--;
  });
}
