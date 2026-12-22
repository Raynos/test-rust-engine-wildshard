import * as THREE from 'three';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';
import type { Rail } from './kitB.ts';
import { ASHLAR, BRASS, IRON, VERDIGRIS } from './millwork.ts';

/** The bright crown is the bearing surface of the same rail the board follows. */
export function grindBar(g: Geo, rail: Rail) {
  const raw = new Raw(g), segments = 12, rings: number[][] = [];
  const tangent = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  for (let j=0; j<rail.pts.length; j++) {
    const p = rail.pts[j];
    tangent.subVectors(rail.pts[Math.min(j+1,rail.pts.length-1)],rail.pts[Math.max(0,j-1)]).normalize();
    side.set(-tangent.z,0,tangent.x).normalize();
    up.crossVectors(side,tangent).normalize();
    const ring: number[] = [];
    for (let k=0; k<segments; k++) {
      const a = k*2*Math.PI/segments, t=Math.cos(a), s=Math.sin(a);
      const nx=up.x*t+side.x*s, ny=up.y*t, nz=up.z*t+side.z*s;
      raw.mat(t>.49 ? 0xc2a37b : t>-.26 ? 0x998267 : 0x675f54, T.BRASS);
      ring.push(raw.v(p.x+.077*nx,p.y+.077*ny,p.z+.077*nz,nx,ny,nz,rail.cum[j]*.55,k/segments));
    }
    rings.push(ring);
    if (j) for (let k=0;k<segments;k++) {
      const next=(k+1)%segments, prev=rings[j-1];
      raw.quad(prev[k],prev[next],ring[next],ring[k]);
    }
  }
  for(let i=1;i<segments-1;i++){
    raw.tri(rings[0][0],rings[0][i+1],rings[0][i]);
    const end=rings[rings.length-1]; raw.tri(end[0],end[i],end[i+1]);
  }
}

/** Twin cast reflectors hang from a crossarm. Each head pivots in its own iron
 * yoke, faces into the yard and tilts down toward the riding surface. */
export function parkLights(g: Geo) {
  g.box(.86,.64,.86,{at:[0,.32,0],bevel:.05,color:ASHLAR,layer:T.FREESTONE,col:'none'});
  g.cylUp(.31,.39,.13,8,{at:[0,.62,0],color:IRON,layer:T.METAL,col:'none'});
  g.cylUp(.12,.22,8.23,10,{at:[0,.73,0],color:IRON,layer:T.METAL,col:'none'});
  g.colBox(.33,9,.33,{at:[0,4.5,0]});
  for(const y of [1.0,4.8,8.83]) g.cylUp(y<2?.25:.17,y<2?.25:.17,.13,12,{at:[0,y,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
  g.box(1.52,.13,.15,{at:[0,8.98,0],color:IRON,layer:T.METAL,col:'none'});
  for(const x of [-.54,.54]) {
    g.tube([[x-.26,9.13,.08],[x-.26,8.99,0],[x+.26,8.99,0],[x+.26,9.13,.08]],.044,6,{curve:false,color:IRON,layer:T.METAL,col:'none'});
    g.cyl(.058,.058,.57,8,{at:[x,9.13,.08],rot:[0,0,Math.PI/2],color:IRON,layer:T.METAL,col:'none'});
    g.push().translate(x,9.13,.08).rotateX(.34);
    g.cyl(.225,.135,.28,14,{at:[0,0,.01],rot:[Math.PI/2,0,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
    g.cyl(.24,.24,.055,14,{at:[0,0,.16],rot:[Math.PI/2,0,0],color:BRASS,layer:T.BRASS,col:'none'});
    g.cyl(.202,.20,.016,14,{at:[0,0,.193],rot:[Math.PI/2,0,0],color:0xf7dea8,emit:1.15,col:'none'});
    g.pop();
  }
}
