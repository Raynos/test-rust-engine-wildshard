import { TAU } from '../../core/util.ts';
import type { Rng } from '../../core/util.ts';
import { Geo } from '../../gfx/geo.ts';
import { worldMat } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import type { Game } from '../../../cuts/types.ts';
import type { FieldSave } from '../../../cuts/types.ts';
import { Raw } from '../props.ts';
import type { Ctx } from './kit.ts';

type Point = [number, number, number];
const cast = { color: 0x424447, layer: T.METAL, col: 'none' } as const;
const rim = { color: 0xcc9853, layer: T.BRASS, col: 'none' } as const;
const enamel = { color: 0x126a69, layer: T.METAL, col: 'none', emit: .14 } as const;

// A back entrance sits on walkable ground. Fit the flange to the grade so
// a player setting a charge can still put both boots on the hillside.
function footing(game: Game, x: number, z: number) {
  const h = (u: number, v: number) => game.terrain.h(x + u, z + v);
  const dx = (h(.85,0) - h(-.85,0)) / 1.7, dz = (h(0,.85) - h(0,-.85)) / 1.7;
  let y = h(0,0);
  for (let i = 0; i < 16; i++) {
    const u = .82 * Math.cos(i * TAU / 16), v = .82 * Math.sin(i * TAU / 16);
    y = Math.max(y, h(u,v) - u*dx - v*dz);
  }
  return { y: y + .018, pitch: -Math.atan(dz), roll: Math.atan(dx / Math.hypot(1,dz)) };
}

/** Cut through a cast cable conduit. The two blue eyes and brass tabs
 * show through the broken grate until the charge seats the cover. */
export function backBurrow(c: Ctx, x: number, z: number, r: Rng) {
  const yaw = r.range(0, TAU), wear = r.int(0, 7), pose = footing(c.game, x, z);
  c.paint(x,z,2.65,{grass:0, dirt:.93, gravel:.26, color:0x715136, k:.7});
  c.put(x,z,0,g => {
    g.push().rotateX(pose.pitch).rotateZ(pose.roll).rotateY(yaw);
    const raw = new Raw(g);
    const point = (i:number, d:number, y:number):Point => [d*Math.sin(i*TAU/24),y,d*Math.cos(i*TAU/24)];
    for (let i=0; i<24; i++) {
      const j=i+1, ring=(a:number,ay:number,b:number,by:number) =>
        raw.flatQuad(point(i,a,ay),point(i,b,by),point(j,b,by),point(j,a,ay));
      const rough = (t:number) => point(t,1.61 + .19*Math.cos((t+wear)*5*TAU/24),-.25);
      raw.mat(0x0c1013,T.FLAT);
      raw.flatTri([0,0,0],point(i,.57,0),point(j,.57,0));
      raw.mat(0x252428,T.METAL); ring(.57,0,.60,.051);
      raw.mat(i%3===0 ? 0xad7040 : 0x684831,T.METAL); ring(.60,.051,.66,.075);
      raw.mat(i%4<2 ? 0xc39554 : 0x42444a,T.METAL); ring(.66,.075,.82,.075);
      raw.mat(0x48311b,T.METAL); ring(.82,.075,.88,.018);
      raw.mat(i%3 ? 0x785333 : 0x886349,T.DIRT);
      raw.flatQuad(point(i,.88,.018),rough(i),rough(j),point(j,.88,.018));
      if (i%3===0) {
        const at=point(i+.5,.739,.082);
        g.cyl(.038,.041,.023,6,{...cast,at});
      }
    }
    for (const side of [-1,1]) {
      for (let i=0; i<3; i++) {
        const lx=(i-1)*.275, length=i===1 ? .119 : side<0 ? .248 : .173;
        g.box(.072,.043,length,{...cast,at:[lx,.032,side*((i===1 ? .61 : .56)-length/2)]});
      }
      g.box(.082,.019,.085,{at:[side*.095,.018,-.044],color:0x72dbf5,emit:2.5,col:'none'});
    }
    // Keep the draw order of the old five gnawed boards in the field kit.
    for (let i=0;i<5;i++) {
      const a=i*TAU/5 + r.range(-.1,.1), len=r.range(.5,.9);
      g.push().rotateY(a);
      g.box(.15,.042,len,{at:[0,-.038,1.15],rot:[-r.range(-.5,-.1),0,r.range(-.3,.3)],
        color:0x997147,layer:T.PLANKS,col:'none'});
      g.pop();
    }
    g.pop();
  },pose.y-c.h(x,z));
}

function cover() {
  const g = new Geo();
  g.cyl(.618,.626,.054,24,{...cast,at:[0,.053,0]});
  g.cyl(.536,.559,.018,24,{...enamel,at:[0,.084,0]});
  for (const s of [-1,1]) {
    g.box(.92,.031,.094,{...rim,at:[0,.109+s*.002,0],rot:[0,s*.72,0]});
    for (const k of [-1,1]) g.cyl(.033,.041,.036,6,{...cast,at:[s*.293,.119,k*.257]});
  }
  g.cyl(.147,.16,.041,8,{...rim,at:[0,.12,0]});
  g.cyl(.078,.081,.02,6,{...cast,at:[0,.14,0]});
  return g.mesh(worldMat(),false);
}

/** The plate follows the field ledger, including out-of-order seals and
 * old turn-ins. Never create quest state in response to drawing a prop. */
export class BurrowLids {
  private readonly lids;
  private model?: ReturnType<typeof cover>;
  private game: Game;
  constructor(game: Game, pts: [number, number][]) { this.game = game;
    this.lids = pts.map(([x, z]) => ({ x, z, ...footing(game, x, z), mesh: null as ReturnType<typeof cover> | null }));
  }

  update() {
    const g = this.game, p = g.player.pos, d = g.state.d, quest = d.quests.b1_lid;
    if (!quest && !this.model) return;
    const points = (d as typeof d & { field?: FieldSave }).field?.pts?.['b1_lid:0'];
    const count = quest?.prog[0] ?? 0;
    for (let i = 0; i < this.lids.length; i++) {
      const lid = this.lids[i];
      const order = Array.isArray(points) ? points.indexOf(i) : -1;
      const closed = quest && (quest.state !== 'active' || count >= this.lids.length || order >= 0 && order < count);
      const show = !!closed && !g.interior && (lid.x - p.x) ** 2 + (lid.z - p.z) ** 2 < 48 ** 2;
      if (show && !lid.mesh) {
        const m = lid.mesh = this.model ? this.model.clone() : (this.model = cover());
        m.name = 'Sealed burrow ' + (i + 1);
        m.position.set(lid.x, lid.y, lid.z);
        m.rotation.set(lid.pitch, 0, lid.roll, 'XZY');
        g.scene.add(m);
      }
      if (lid.mesh) lid.mesh.visible = show;
    }
  }
}
