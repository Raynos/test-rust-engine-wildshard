/** Broken salt flutes at the pasture, white travertine below the lake,
 * coloured glass around the chimes. Each fan grows out of a crack in
 * the existing wall. Its heads are buried and its ends hang free. */
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { detail } from './artDistance.ts';
import { V } from './growth.ts';
import type { Island } from './island.ts';
import { cliffPoint } from './scarps.ts';
import { strike } from './geology.ts';

type Vein = {
  crust: number; side: number; face: number; cut: number;
  // Compass starts on +X and turns toward +Z. Depth starts at the foot of the cliff.
  runs: [degrees: number, depth: number, count: number, metres: number][];
};
const deposits: Record<string,Vein> = {
  goatfell: {
    crust: 0x784939, side: 0xa67759, face: 0xe3b373, cut: 0xffe8b8,
    runs: [[34,.23,8,15],[112,.33,5,12],[154,.36,7,20],[222,.42,6,18],[297,.12,4,10]],
  },
  windfall: {
    crust: 0x565457, side: 0x578c87, face: 0xb0dfc2, cut: 0xe9edc2,
    runs: [[61,.22,9,26],[121,.45,5,16],[177,.24,9,22],[207,.43,5,23],[248,.11,7,24],[318,.12,7,19]],
  },
  shrine_ember: {
    crust: 0x7b3940, side: 0xab4541, face: 0xf37a3c, cut: 0xffc968,
    runs: [[90,.2,4,10],[161,.15,6,15],[217,.36,6,16],[319,.22,5,9]],
  },
  shrine_echo: {
    crust: 0x635070, side: 0x966485, face: 0xe899a1, cut: 0xffdfad,
    runs: [[12,.23,6,12],[150,.18,4,10],[249,.3,5,11]],
  },
  shrine_gale: {
    crust: 0x42525c, side: 0x4b8179, face: 0x78c0a3, cut: 0xe9f4c3,
    runs: [[38,.11,6,13],[179,.25,5,12],[293,.28,5,12]],
  },
};

export function cliffMinerals(b: MeshBuilder, island: Island) {
  const d = island.def;
  const vein = deposits[d.id];
  if (!vein) return;
  const wall = { ...island.flank, pos: island.colliderVerts };
  const { segments, foot } = wall;
  const lake = d.biome === 'lake';
  const salt = d.id === 'goatfell';
  const blade = d.id === 'shrine_gale';
  const fork = d.id === 'shrine_echo';
  const sides = salt ? 6 : blade ? 4 : 5;
  const r = new Rng(d.seed * 2149 + 111);
  for (const [degrees, depth, count, length] of vein.runs) {
    const a = degrees * Math.PI / 180;
    const start = island.angleTo(d.x + Math.cos(a), d.z + Math.sin(a)) * segments / (2 * Math.PI);
    const level = foot + depth * (wall.rings.length - foot - 1);
    const centre = cliffPoint(wall, start, level);
    const dip = strike(centre.x,centre.z);
    const inclination = lake ? -.08 : r.range(-.34,.29);
    const width = lake ? 1.21 : salt ? 2.07 : 1.52;
    for (let i = 0; i < count; i++) {
      const u = i / (count-1);
      const s = start + (i - (count-1)*.5) * width * .78 + r.range(-.16,.16);
      const p = cliffPoint(wall,s,level + r.range(-.59,.58));
      const out = V(p.x-d.x,0,p.z-d.z).normalize();
      const side = V(out.z,0,-out.x);
      const radius = width * (salt ? r.range(.88,1.27) : r.range(.61,1.32));
      const h = length * (.57 + .43 * Math.sin(Math.PI*u)) * r.range(.63,1.29);
      // Salt breaks away in blocks. Echoes occur in a pair and the
      // long blades under Gales all bend in the same wind.
      const lean = salt ? inclination*.53 : blade ? .42 : fork ? (i%2 ? .18 : -.18) :
        inclination + (u - .5) * (lake ? .2 : .67) + r.range(-.07,.07);
      const split = r.range(.019,.049);
      const root = p.clone().addScaledVector(out,-.67 * radius);
      root.y += (strike(p.x,p.z) - dip) * .41;
      function cut(t: number, size: number, yJitter: number) {
        const m = root.clone().addScaledVector(side, h * lean * t * (blade ? t : 1))
          .addScaledVector(out, radius * (Math.sin(t * Math.PI) * .59 + t * 1.62));
        m.y -= h*t;
        return corners.map(([x,z,y]) => m.clone().addScaledVector(side, x * size * radius)
          .addScaledVector(out, z * size * radius).setY(m.y + h * y * yJitter));
      }
      const phase = r.range(-.61,.49);
      const corners = Array.from({length:sides},(_,k) => {
        const q = k * 2*Math.PI/sides + phase;
        return [Math.cos(q) * r.range(.78,1.2), Math.sin(q) * (blade ? .37 : .76), r.range(-1,1)];
      });
      const last = salt ? r.range(.53,.72) : r.range(.52,.79);
      const rings = salt
        ? [cut(0,.89,.026),cut(.18,1.04,.03),cut(.33,.94,.04),cut(.37,.97,.04),
           cut(last,1.08,.076),cut(last+.041,.72,.076),cut(last+.072,.91,.076),
           cut(.89,.86,.075),cut(1,.46+split*4,.082)]
        : [cut(0,.7,.031),cut(.24,1,.095),cut(last-split,.76,.047),
           cut(last,.731,.047),cut(1,lake ? r.range(.12,.28) : r.range(.26,.57),.084)];
      for (let j = 0; j < sides; j++) {
        const k = (j+1)%sides;
        const colour = r.chance(.43) ? vein.face : vein.side;
        const veinEdge = r.chance(.7) ? vein.face : colour;
        const tones = salt
          ? [vein.crust,colour,vein.side,vein.cut,veinEdge,vein.crust,vein.side,colour,vein.cut]
          : [vein.crust,colour,veinEdge,vein.cut,colour];
        for (let l = 0; l < rings.length-1; l++) {
          const upper = rings[l], lower = rings[l+1];
          b.quad(upper[j],upper[k],lower[k],lower[j],{
            color: [tones[l+1],!salt && l === 3 ? veinEdge : tones[l]], kind: KIND.rock, ao: l===0 ? [.93,.32] : .97,
            sss: l>=2 ? .34 : .04,
          });
        }
      }
      for (let j = 1; j < sides-1; j++) {
        const bottom = rings[rings.length-1];
        b.tri(bottom[0],bottom[j],bottom[j+1],{color:vein.side,kind:KIND.rock});
        b.tri(rings[0][0],rings[0][j+1],rings[0][j],{color:vein.crust,kind:KIND.rock});
      }
      // A second, broken sliver where the column has spalled.
      if (!salt && i % 2 === 0) {
        const end = detail(b,'throughMid');
        const toe = rings[2][1].clone().addScaledVector(out,.56*radius).addScaledVector(side,-radius);
        toe.y += .093 * h;
        b.pole(rings[1][1],toe,radius*.34,4,{color:[vein.cut,vein.side],kind:KIND.rock},.04);
        end();
      }
    }
  }
}
