import { roadDist } from './layout.ts';
import { mulberry32 } from '../core/math.ts';
import type { Heights } from './heights.ts';

/** Broken edges of inclined beds on the two opposing Sedgemere scarps. */
export function appendTorSlate(ground: Heights, positions: number[], indices: number[]): void {
  // The two facing scarps expose the same layers across the marsh basin.
  traceBank(153,198,169,229,7391);
  traceBank(116,47,142,238,7917);

  function traceBank(footX: number, crestX: number, minZ: number, maxZ: number, seed: number): void {
    const rng = mulberry32(seed), inward = Math.sign(crestX-footX);
    // Find the outcrop at this elevation. Below the rock and on
    // the grassy approaches the same bedding plane remains buried.
    function contour(y: number, z: number): number | undefined {
      let low = footX, high = crestX;
      if (ground.h(low,z) > y || ground.h(high,z) < y) return;
      for (let i = 0; i < 12; i++) {
        const x = (low + high) / 2;
        if (ground.h(x,z) < y) low = x; else high = x;
      }
      if (roadDist(high,z) < 1.45) return;
      return inward*(ground.h(high + .65,z) - ground.h(high - .65,z)) > 1.45 ? high : undefined;
    }
    type Point = [number,number,number];
    const triangle = (a: Point,b: Point,c: Point) => {
      const first = positions.length / 3;
      positions.push(...a,...b,...c);
      if (inward > 0) indices.push(first, first+1, first+2);
      else indices.push(first, first+2, first+1);
    };
    for (const [level, grade] of [[226,.12],[235,-.08],[245,.13],[254,.09],[265,-.11],[274,-.08]]) {
      let z = minZ + rng()*7;
      while (z < maxZ) {
        const run = 6 + rng()*12, depth = .14 + rng()*.37;
        const thick = 1.5 + rng()*1.65, k = rng()*3;
        let previous: Point[] | undefined;
        for (let i = 0; i <= 6; i++) {
          const t = i/6, zz = z + run*t;
          const crest = level + grade*(zz-199) + Math.sin(zz*.18+k)*1.08 + Math.sin(zz*.39+k)*.25;
          const top = contour(crest,zz), bottom = contour(crest-thick,zz);
          if (top === undefined || bottom === undefined) { previous = undefined; continue; }
          const reach = inward * depth * (.08 + .92*Math.pow(Math.sin(t*Math.PI),.60));
          const section: Point[] = [[top+inward*.22,crest+.12,zz],[top-reach,crest-.14,zz],
            [bottom-reach*.53,crest-thick+.22,zz],[bottom+inward*.23,crest-thick-.08,zz]];
          if (previous) for (let j=0;j<3;j++) {
            triangle(previous[j],section[j+1],section[j]);
            triangle(previous[j],previous[j+1],section[j+1]);
          }
          previous = section;
        }
        z += run + 1.7 + rng()*6.5;
      }
    }
  }
}
