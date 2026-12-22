import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';

/** Stackable railway boxes. The same corner centres are used by the crane's lifting dogs. */
export function freightBox(g: Geo, len: number, color: number) {
  const half = len / 2, iron = 0x635d51, edge = 0x928674;
  const raw = new Raw(g);
  const plate = (w: number, h: number, d: number, x: number, y: number, z: number, tone: number) =>
    g.box(w, h, d, { at: [x, y, z], color: tone, layer: T.METAL, uvScale: .43, grad: .84, col: 'none' });

  // A continuous folded steel skin. Each valley and shoulder has its own normal.
  const count = Math.round(len / .37), pitch = (len - .2) / count;
  for (const side of [-1, 1]) {
    raw.mat(color, T.METAL);
    let z = -half + .1, x = side * 1.13;
    for (let i = 0; i < count; i++) {
      for (const [fraction, depth] of [[.24, 1.13], [.41, 1.18], [.82, 1.18], [1, 1.13]]) {
        const end = -half + .1 + (i + fraction) * pitch, face = side * depth;
        const a = side > 0 ? x : face, b = side > 0 ? face : x;
        const near = side > 0 ? z : end, far = side > 0 ? end : z;
        raw.flatQuad([a,.12,near], [a,2.48,near], [b,2.48,far], [b,.12,far], .52);
        z = end; x = face;
      }
    }
    for (const y of [.09, 2.51]) plate(.13, .14, len - .16, side * 1.13, y, 0, iron);
    for (const end of [-1, 1]) {
      plate(.15, 2.43, .15, side * 1.11, 1.3, end * (half - .09), iron);
      for (const y of [.09, 2.51]) {
        plate(.2, .18, .2, side * 1.10, y, end * (half - .10), edge);
        plate(.082, .052, .008, side * 1.10, y, end * (half + .001), 0x302c25);
      }
    }
  }
  plate(2.18, .12, len - .18, 0, 2.49, 0, color);
  plate(2.18, .1, len - .18, 0, .08, 0, iron);
  plate(2.18, 2.37, .07, 0, 1.3, -half + .09, color);
  for (const side of [-1, 1]) {
    const z = half - .06, rod = side * .38;
    plate(1.045, 2.31, .09, side * .538, 1.3, z, color);
    // Pressed rails stiffen each leaf, leaving the operating rod and hinges proud.
    for (const y of [.54,1.10,1.86]) {
      g.box(.86,.09,.055,{at:[side*.56,y,z+.044],color,layer:T.METAL,col:'none'});
    }
    for (const y of [.37, 1.3, 2.22]) {
      plate(.34, .083, .053, side * .974, y, z + .064, iron);
      plate(.064, .16, .078, side * 1.062, y, z + .077, edge);
    }
    g.cyl(.027, .027, 2.34, 6, { at:[rod, 1.30, z + .088], color:edge, layer:T.METAL, col:'none' });
    for (const y of [.23, 1.22, 2.37]) plate(.14,.075,.10,rod,y,z+.068,iron);
    plate(.28,.045,.048,rod+side*.12,.81,z+.11,edge);
    plate(.061,.10,.04,rod+side*.23,.81,z+.112,iron);
  }
  // Some wagons carry the guild lozenge. Others bear a faded reporting stripe.
  if ((color & 3) === 1 || (color & 3) === 3) {
    g.box(.17,.17,.011,{at:[-.76,1.60,half-.008],rot:[0,0,Math.PI/4],color:0xc1aa86,col:'none'});
    g.box(.090,.090,.012,{at:[-.76,1.60,half],rot:[0,0,Math.PI/4],color,col:'none'});
  } else {
    for (const [y,w] of [[1.66,.29],[1.59,.20]])
      plate(w,.035,.011,-.74,y,half-.008,0xad9b7d);
  }
}
