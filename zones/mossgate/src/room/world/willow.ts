import * as THREE from 'three';
import type { Geo } from '../art/geo.ts';
import { leafShelf } from './crown.ts';
import { mulberry32 } from '../core/math.ts';

// A willow blade has a folded upper face and a narrow, silver-green underside.
// Its base sits at the local origin. Each placement follows a pendant shoot.
function bladeGeometry(): THREE.BufferGeometry {
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 0.30, -0.29, -0.13, 0.36, -0.25, 0,
    0.30, -0.29, 0.13, 0.45, -1, 0.035, 0.31, -0.33, 0,
  ], 3));
  blade.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4, 0, 1, 5, 0, 5, 3, 1, 4, 5, 4, 3, 5]);
  blade.computeVertexNormals();
  return blade;
}
const blade = bladeGeometry();
// A four-faced compound leaf holds its width after the individual folds
// become subpixel at the tree field's 73 metre distance switch.
const distantBlade = new THREE.BufferGeometry();
distantBlade.setAttribute('position', new THREE.Float32BufferAttribute([
  0, 0, 0, 0.34, -0.33, -0.16, 0.37, -0.26, 0.16, 0.45, -1, 0.035,
], 3));
distantBlade.setIndex([0,2,1, 1,2,3, 0,1,3, 0,3,2]);
distantBlade.computeVertexNormals();
type Node = [number, number, number, number];

export function willowBoughs(g: Geo, seed: number, near: boolean): void {
  const random = mulberry32(seed * 11 + 71);
  const count = 10;
  for (let i = 0; i < count; i++) {
    const heading = i * Math.PI * 2 / count + (random() - 0.5) * 0.37;
    const reach = 1.65 + random() * 0.98;
    const high = 4.15 + random() * 0.72;
    const drop = 1.52 + random() * 1.48;
    const bend = (random() - 0.5) * 0.63;
    if (!near && (i === 3 || i === 8)) continue;
    const pigment = i % 3 === 0 ? 0x829b42 : 0x587b3c;
    g.push().move(0.20, 0, 0).rot(0, heading, 0);
    g.sweep([[0.32,3.53,0,0.105], [reach*0.52,high,0,0.087],
      [reach*0.86,high+0.12,bend*0.36,0.064], [reach,high-0.19,bend,0.045]],
      4, { color: 0x584a35, colorTop: 0x807447, sway: [0.12,0.24] });
    // Leaf masses follow the outer turn of each bough. The pendant shoots
    // emerge from their shaded undersides at two different lengths.
    if (near || i % 3 === 0) {
      g.push().move(reach-0.19, high-0.09, bend).rot(0,0,-0.61).scale(1.18,1,0.78);
      leafShelf(g,0,0,0,0.77,0.65,0.18*i,seed+i,0x385e44,0xa6b758,false,[0.25,0.30]);
      g.pop();
    }
    for (const side of [-1, 1]) {
      const start = high - 0.17;
      const length = drop * (side === 1 ? 1 : 0.68);
      const spread = side * 0.38;
      const shoot: Node[] = [[reach,start,bend,0.051], [reach+0.22,start-length*0.23,bend+spread*0.64,0.042],
        [reach+0.33,start-length*0.65,bend+spread,0.028], [reach+0.24,start-length,bend+spread*0.90,0.008]];
      g.sweep(shoot, 3, {color:0x6c783d,colorTop:0x68653c,sway:[0.63,0.25]});
      const leaves = near ? 9 : (side === 1 ? 5 : 4);
      for (let k = 0; k < leaves; k++) {
        const t = (k + 0.18) / leaves;
        const span = t < 0.23 ? 0 : t < 0.65 ? 1 : 2;
        const lower = shoot[span], upper = shoot[span+1];
        const fraction = (start-length*t-lower[1])/(upper[1]-lower[1]);
        const x = lower[0]+(upper[0]-lower[0])*fraction;
        const z = lower[2]+(upper[2]-lower[2])*fraction;
        const direction = (k % 2 === 0 ? -1 : 1) * (0.69 + 0.38*Math.sin(i+k));
        const size = (near ? 0.86 : 0.94) * (1-0.38*t);
        g.push().move(x,start-length*t,z).rot(0,direction,0.13*(1-t)).scale(size,size*0.80,size*(near ? 1.35 : 1.63));
        const wind = 0.25+0.38*t;
        g.add(near ? blade : distantBlade,{color:pigment,colorTop:0xb3bd61,sway:[wind+0.05,wind]});
        g.pop();
      }
    }
    g.pop();
  }
}
