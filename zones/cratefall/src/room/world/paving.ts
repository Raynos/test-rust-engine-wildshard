import { Rng, smooth, vnoise } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';
import { GAUGE, STORIES } from './stories.ts';

/** Dressed flags support the iron wheels. Smaller setts fill the crown and
 * shoulders. All courses share the original plane below studs and drains. */
export function layStreet(g: Geo, x0: number, z0: number, x1: number, z1: number, y: number, color: number) {
  const north = z1-z0 > x1-x0;
  const from = north ? z0 : x0, to = north ? z1 : x1;
  const center = north ? (x0+x1)/2 : (z0+z1)/2;
  const half = (north ? x1-x0 : z1-z0)*.5;
  const footway = half < 1.5, gutter = half-.59;
  const raw = new Raw(g, false), rng = new Rng(6510 + Math.round(10*(from+center)));
  const steps = Math.ceil((to-from)/1.9);

  // Each longitudinal course uses one full row of the four-row paver tile.
  // Change length and bond at the mortar, keeping the position grid shared.
  function course(left: number, right: number, cols: number, kind: 'flags' | 'setts' | 'repair', first = 0, end = steps) {
    const setts = kind === 'setts';
    raw.mat(setts ? 0xbcae9b : kind === 'repair' ? 0xa49785 : color, setts ? T.COBBLE : T.PAVER);
    const red = raw.r, green = raw.g, blue = raw.b;
    const phase = rng.next(), scale = rng.range(.44,.56)*rng.sign(), row = rng.int(0,3)*.25;
    const stride = cols+1;
    for (let j=first; j<=end; j++) {
      const along = from+(to-from)*j/steps;
      const u = along*scale+phase+.21*vnoise(along*.45,left,170);
      const drift = .22*(vnoise(along*.18,1,71)-.5);
      for (let i=0; i<=cols; i++) {
        const side = left+(right-left)*i/cols;
        const x = north ? center+side : along, z = north ? along : center+side;
        const grain = vnoise(x*.82,z*.82,96);
        // Cool stone at the foot of the clock arch and in the gutter,
        // warmer grit pressed into the tracks of passing drays.
        const jamb = (1-smooth(3.25,4.35,Math.abs(x+72.5)))*smooth(1.2,3.4,Math.abs(z));
        const wash = footway ? smooth(5.4,6.6,Math.abs(z)) : smooth(gutter-1.2,gutter,Math.abs(side));
        const wheel = Math.abs(Math.abs(side-drift)-GAUGE);
        const traffic = footway ? 0 : (1-smooth(.035,.31,wheel))*(.18+.48*grain);
        const damp = wash*(.35+.32*grain)+jamb*.36;
        const value = .66+.32*vnoise(x*.2,z*.2,25)+.37*grain;
        raw.r = red*(1-.26*damp);
        raw.g = green*(1-.11*damp-.12*traffic);
        raw.b = blue*(1-.39*traffic);
        let tx = u, tz = row+.25*i/cols;
        if (setts) {
          tx = along*.51+.23*grain;
          tz = side*.51+.16*vnoise(x,z,71);
        } else if (kind === 'repair') {
          tx = side*.67+phase;
          tz = (j-first)*1.25;
        }
        const ix = raw.v(x,y,z,0,1,0,tx,tz,value*(1-damp*.61-traffic));
        if (i && j>first) {
          if (north === (right>left)) raw.quad(ix-stride-1,ix-1,ix,ix-stride);
          else raw.quad(ix-stride-1,ix-stride,ix,ix-1);
        }
      }
    }
  }
  if (footway) {
    for (let i=0; i<4; i++) course(half*(i*.5-1),half*(i*.5-.5),1,'flags');
    return;
  }
  const inner = GAUGE-.33, outer = GAUGE+.33, lip = gutter-.45;
  course(-inner,inner,2,'setts');
  for (const s of [-1,1]) {
    course(s*inner,s*outer,3,'flags');
    // Cross-laid repairs where carts pull in at the inn, forge and armoury.
    const bays = s>0 ? [-61.7,-47] : [-49.8];
    let first = 0;
    for (const bay of bays) {
      if (north || bay<from || bay>to) continue;
      const mid = Math.round((bay-from)*steps/(to-from));
      course(s*outer,s*lip,3,'setts',first,mid-1);
      course(s*outer,s*lip,3,'repair',mid-1,mid+1);
      first = mid+1;
    }
    course(s*outer,s*lip,3,'setts',first);
    course(s*lip,s*gutter,1,'flags');
    course(s*gutter,s*half,1,'setts');
  }
}

/** The same ground map crosses the verge, kerb and paving. Its marks don't
 * require decal planes. Leave the clock face and guide studs swept clear. */
export function workMarks() {
  // Inn barrels, forge soot, oil at the armoury, well water and the sack cart.
  STORIES.stamp(-56.5,5.1,1.7,{stain:.47},19);
  STORIES.stamp(-61.75,5.3,1.5,{stain:.37},91);
  STORIES.stamp(-47.7,4.11,2.6,{scorch:.40},84);
  STORIES.stamp(-48.2,-4.2,2.3,{stain:.45},26);
  STORIES.stamp(-38.4,29.6,3.8,{stain:.42},44);
  STORIES.stamp(-36.4,-23.4,2.6,{stain:.43},54);
  // Coolant yard and the east derrick.
  STORIES.stamp(-80.3,84.2,2.3,{stain:.46},43);
  STORIES.stamp(-65.8,83.8,2.2,{stain:.46},46);
  STORIES.stamp(15.7,3.8,2.5,{stain:.51},57);
  // The loaded turn off the north road to the wheelwright's receiving door.
  STORIES.line([[-22,-50],[-22,-58],[-21.6,-61],[-20.5,-63.6],[-18.6,-65.5],[-16.5,-66.4],[-13,-66.5]]);
  STORIES.stamp(-16.3,-66.4,2.5,{wear:.95,stain:.43},48);
  STORIES.stamp(-18.3,-66.7,1.8,{stain:.39},50);
}
