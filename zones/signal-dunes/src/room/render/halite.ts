import { clamp01, mulberry32, smoothstep } from '../core/math.ts';
import { field, survey } from './relief.ts';
import type { DataTexture } from 'three';

let plates: DataTexture;

/**
 * A basin dries from the rim. The rim of each plate is highest just
 * beside the fracture. The other side crumbles into the darker seam.
 * The frost, visibility and normals share the same periodic relief.
 */
export function saltPlates() {
  if (plates) return plates;
  const n = 512, cells = 8;
  const h = new Float32Array(n*n), ice = new Float32Array(n*n);
  const r = mulberry32(75398);
  const nuclei = Array.from({length: cells*cells}, () => ({
    x: .18 + .64*r(), y: .18 + .64*r(), age: r(), pore: .43 + .46*r(),
  }));
  const roll = field(14, 14, 801), trim = field(39, 51, 781);
  const flint = field(133, 140, 647), dust = field(244, 229, 883);
  const wear = field(23, 17, 666);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j*n+i;
    const u = i/n, v = j/n;
    const grain = flint(u,v), grit = dust(u,v);
    const bend = trim(u,v), chill = roll(u,v);
    const x = cells*u + .043*chill + .023*bend + .009*grain;
    const y = cells*v + .042*roll(v,-u) + .022*trim(v,-u) + .008*grit;
    const ix = Math.floor(x), iy = Math.floor(y);
    let id = 0, best = 8, next = 8, sx = 0, sy = 0, tx = 0, ty = 0;
    for (let a = iy-1; a <= iy+1; a++) for (let b = ix-1; b <= ix+1; b++) {
      const key = (a & 7)*cells + (b & 7);
      const dx = b + nuclei[key].x - x, dy = a + nuclei[key].y - y;
      const d = dx*dx + dy*dy;
      if (d < best) {
        next = best; tx = sx; ty = sy;
        best = d; sx = dx; sy = dy; id = key;
      } else if (d < next) {
        next = d; tx = dx; ty = dy;
      }
    }
    // Project onto the common bisector. f2-f1 alone blooms at the
    // corners, and would turn two close neighbours into a wide ditch.
    const distance = (next - best) / (2*Math.sqrt((sx-tx)**2 + (sy-ty)**2));
    const plate = nuclei[id];
    const erosion = wear(u,v);
    const swell = clamp01(.66 + .32*plate.age + .46*erosion + .36*bend);
    const d = distance * (1.23 - .56*plate.age + .26*grain);
    const seam = 1 - smoothstep(.002,.024 + .018*plate.pore,d);
    const shoulder = 1 - smoothstep(.026,.137,d);
    const cusp = shoulder*smoothstep(.005,.039,d);
    const salt = .7*grain + .63*grit + (r()-.5)*.82;
    const powder = .082 + .24*shoulder;
    h[k] = (.54 + swell*.82)*cusp + .37*swell*shoulder - seam*(.45 + .55*swell)
      + .27*chill + .071*bend + salt*powder + .15*(plate.age-.5);
    ice[k] = clamp01(.45 + .17*(plate.age-.5) + .09*bend + .045*chill
      + salt*powder*.83 + .39*cusp*swell - seam*.54);
  }
  plates = survey('Glass Flats • raised salt lips and brine seams',n,h,ice,1.06);
  return plates;
}
