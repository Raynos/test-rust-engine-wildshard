import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { band } from '../rootvault/mosaic.ts';
import { black, brass, edge, gilt, iron, ivory, patina } from './palette.ts';
import { crownSocket, socketBearing } from './sockets.ts';

/** A recessed fairlead surrounds each floor opening, leaving a path
 * through the centre for a chain of links 0.576 m across. */
function rim(b: MeshBuilder, index: number): void {
  b.cyl(0.972,1.169,0.05,24,iron,0,-0.447,0);
  b.cyl(0.831,0.942,0.043,24,black,0,-0.397,0);
  b.ring(1.012,0.031,5,24,brass,0,-0.397,0);
  band(b,0.864,0.072,-0.379,24,patina);
  const mid = detail(b,'throughMid');
  b.ring(0.69,0.062,5,20,edge,0,-0.349,0);
  b.ring(0.587,0.029,4,20,patina,0,-0.34,0);
  for (const s of SIDES) {
    b.push().rotateY(s*PI/2);
    b.cyl(0.151,0.213,0.207,8,patina,0,-0.379,0.611);
    b.cyl(0.138,0.166,0.054,8,gilt,0,-0.172,0.611);
    b.cyl(0.079,0.081,0.049,6,black,0,-0.118,0.611);
    b.pop();
  }
  mid();
  const near = detail(b,'near');
  for (let i = 0; i < 16; i++) {
    b.push().rotateY(i*PI/8);
    b.cyl(0.048,0.06,0.039,6,i%4 ? brass : ivory,0,-0.382,0.891);
    b.pop();
  }
  for (let j = -index; j <= index; j += 2) {
    for (const s of SIDES) {
      b.push().rotateY(s*PI/2 + j*0.089);
      b.box(0.103,0.027,0.343,edge,0,-0.403,1.173);
      b.box(0.041,0.037,0.298,ivory,0,-0.398,1.153);
      b.pop();
    }
  }
  near();
}

/** Y = 0 is the centreline of the last face of the block. The guide
 * sinks into the apron when the last link has run back through. */
function guide(b: MeshBuilder): void {
  b.lathe([[0.67,-0.311],[0.524,-0.21],[0.46,-0.079],[0.491,-0.025],[0.466,0],
    [0.382,0],[0.307,-0.053],[0.307,-0.344],[0.655,-0.344]], 16, brass);
  b.ring(0.451,0.03,5,16,iron,0,-0.097,0);
  b.ring(0.336,0.027,5,16,gilt,0,-0.038,0);
  const near = detail(b,'near');
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i*TAU/8);
    b.beam(V(0,-0.098,0.445),V(0,-0.31,0.67),0.071,edge);
    b.cyl(0.037,0.044,0.021,6,iron,0,-0.011,0.416);
    b.pop();
  }
  near();
}

export function crownGuides(z: Zone, k: Kit, center: Vector3): void {
  const origin = V(0,0.1,0);
  const winches = Array.from({ length:3 }, (_,i) => {
    const point = crownSocket(V(0,0,0),origin,i);
    const yaw = PI/2 - socketBearing(i);
    k.b.push().translate(point.x,point.y,point.z).rotateY(yaw);
    rim(k.b,i);
    k.b.pop();
    const node = z.piece(({b}) => guide(b));
    node.name = 'Crown guide ' + (i+1);
    node.position.copy(point).add(center);
    node.rotation.y = yaw;
    return { node, baseY:node.position.y, yaw, travel:0 };
  });
  let previous:object|undefined;
  z.ticks.push((dt,{player,rpg}) => {
    const state = rpg.core.state;
    const fresh = state !== previous;
    if (!fresh && center.distanceToSquared(player.pos) > 164 ** 2) return;
    previous = state;
    const broken = rpg.crownCheckpoint.broken;
    for (const [i,w] of winches.entries()) {
      const released = (broken & 1<<i) !== 0;
      w.travel = released ? fresh ? 1 : Math.min(1,w.travel+dt*0.762) : 0;
      const t = w.travel;
      w.node.rotation.y = w.yaw + 4.598*t*(2-t);
      w.node.position.y = w.baseY - 0.276*t**4;
    }
  });
}
