import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { PI } from '../kitewick/craft.ts';
import { brass, edge, iron } from './palette.ts';
import type { ChainEyes } from './towers.ts';

/** Each short section carries equal-length links in alternating planes.
 * Sample the catenary by arc length so the steep sections don't part. */
function length(b: MeshBuilder, start: Vector3, end: Vector3, drop: number): void {
  const point = (u: number) => {
    const p = start.clone().lerp(end, u);
    p.y -= Math.sin(PI*u)*drop;
    return p;
  };
  const n = 24;
  const arc = [0];
  let previous = start;
  for (let i = 1; i <= n; i++) {
    const p = point(i/n);
    arc.push(arc[i-1]+p.distanceTo(previous));
    previous = p;
  }
  const count = Math.max(1, 2*Math.ceil((arc[n]/0.853-1)/2)+1);
  const pitch = arc[n]/count;
  const near = detail(b,'near');
  let section = 1;
  previous = start;
  for (let i = 0; i < count; i++) {
    const u = (i+1)*pitch;
    while (section < n && arc[section] < u) section++;
    const d = (u - arc[section-1])/(arc[section]-arc[section-1]);
    const p = point((section-1+d)/n);
    const v = p.clone().sub(previous);
    const a = Math.atan2(v.x,v.z), h = Math.atan2(v.y,Math.hypot(v.x,v.z));
    const at = p.clone().lerp(previous,0.5);
    b.push().translate(at.x,at.y,at.z).rotateY(a).rotateX(-h).rotateZ(i*PI/2 + 0.05*Math.sin(i*0.423));
    b.scale(1,1,(pitch+0.24)/0.592).rotateX(PI/2);
    b.torus(0.293,0.074,4,10,i % 5 === 2 ? edge : iron);
    b.pop();
    previous = p;
  }
  near();
  const distant = detail(b,'beyondNear');
  for (let i = 0; i < 9; i++) b.beam(point(i/9),point((i+1)/9),0.233,i%4 ? iron : brass);
  distant();
}

/** A gap in the ring lets the Gale Road reach the south lip. The north
 * span is diverted over the rear cap of the Windheart, out of the lane. */
export function spanCrown(b:MeshBuilder, eyes:ChainEyes[], rear:Vector3): void {
  for(let i = 0; i < eyes.length; i++){
    const left = eyes[i].next;
    const right = eyes[(i+1)%eyes.length].prev;
    if (i===7) {
      length(b,left,rear,0.841);
      length(b,rear,right,1.294);
    } else if (i===2) {
      for (const a of [left,right]) {
        const end = a.clone();
        end.y -= 2.931;
        length(b,a,end,0);
        b.blob(0.226,0.368,0.226,0,brass,end.x,end.y,end.z);
      }
    } else length(b,left,right,i%3===1 ? 2.184 : 2.734);
  }
}
