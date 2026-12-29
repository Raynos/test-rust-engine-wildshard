import { T } from '../../gfx/textures.ts';
import type { Ctx } from './kit.ts';

const metal = { color: 0x3b4946, layer: T.METAL, col: false };
const patina = { color: 0x387878, layer: T.METAL, col: false };
const brass = { color: 0xc48342, layer: T.BRASS, col: false };
const voidIron = { color: 0x131d26, layer: T.FLAT, col: false };

/** High outlets set into the flood bank. The plates bear on the hillside
 * above the machine camp. Keep the turning apron and the lower bank clear. */
export function tideGates(c: Ctx) {
  for (const [x,z,r] of [[23,231,.8],[35.2,230.7,1.26],[38.85,230.7,1.26],[58,231.6,1],[73,230.6,.9]]) {
    const g = c.game.chunks.solid(x,z);
    const start = g.idx.length, y = c.h(x,z);
    const tilt = Math.atan2(2, c.h(x,z+1)-c.h(x,z-1));
    const cross = Math.atan2(c.h(x+1,z)-c.h(x-1,z),2);
    g.push().translate(x,y,z).rotateZ(cross).rotateX(tilt).scale(r);
    // In this frame the opening points along local -Z and up the bank.
    g.cyl(1.16,1.08,.68,12,{...metal,at:[0,0,.18],rot:[Math.PI/2,0,0]});
    g.cyl(.92,.92,.06,16,{...voidIron,at:[0,0,-.17],rot:[Math.PI/2,0,0]});
    g.torus(.96,.117,5,16,{...patina,at:[0,0,-.214]});
    g.torus(1.1,.043,4,16,{...brass,at:[0,0,-.18]});
    for (let i = -3; i <= 3; ++i) {
      const dx = i*.232;
      g.box(.067, 2*Math.sqrt(.88*.88-dx*dx), .067, {...patina,at:[dx,0,-.238]});
    }
    g.box(1.86,.078,.062,{...metal,at:[0,0,-.272]});
    for (let i=0; i<8; ++i) {
      const a = (i+.5)*Math.PI/4;
      g.ico(.065,0,{...brass,at:[.964*Math.cos(a),.964*Math.sin(a),-.32],flat:true});
    }
    g.pop();
    c.info.tris += (g.idx.length-start)/3;
  }
}
