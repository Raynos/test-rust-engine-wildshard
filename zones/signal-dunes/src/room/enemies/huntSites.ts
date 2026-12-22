// Fixed pieces a hunt is played against. Part of the ordinary world before a
// bounty is accepted, still useful once the quarry has gone.
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import { G } from '../core/g.ts';
import { addStaticGeometry } from '../core/physics.ts';
import { droversPack } from '../world/dressing/scrape.ts';
import { loomPanel } from '../world/dressing/shelter.ts';
import { Area, DUST, M, S, boulder, curve, tubeGeo } from '../world/dressing/kit.ts';
import { socketBrow } from '../world/dressing/fossil.ts';
import { PAL } from '../world/dressing/furniture.ts';
import { GATES, SHADES, postSpacing, registerTrestles } from '../world/trestles.ts';
import { wide } from '../../wide.ts';
import { stageDeck } from '../world/dressing/redStandard.ts';

export const TONGUE = { x: -64, z: 203 };
export const RIBS = [
  { x: -206, z: -199.5, yaw: 0.17, h: 6.8, r: 1.14 },
  { x: -210, z: -212, yaw: Math.PI - 0.45, h: 4.8, r: 0.96 },
  { x: -198.5, z: -208.5, yaw: Math.PI + 0.72, h: 8.2, r: 1.34 },
];
export const SALT_PILLARS = [
  { x: 118, z: 91, h: 4.6, r: 1.04 },
  { x: 127, z: 79, h: 3.5, r: 0.86 },
  { x: 109, z: 80, h: 5.6, r: 1.28 },
];
export const EYE = { x: -182, z: -166.5, h: 5.6 };

export { GATES, SHADES };
const built = new WeakSet<Object3D>();
const registered = new WeakSet<object>();
type Post = typeof SHADES[number];

export function addHuntGrips() {
  const g = G.grapplePoints;
  if (!g || registered.has(g)) return;
  registered.add(g);
  g.add(EYE.x, G.terrain.heightAt(EYE.x, EYE.z) + EYE.h + 0.14, EYE.z - 0.52, 'eye', 'skull_eye');
  for (const p of [...SHADES, ...GATES]) {
    g.add(p.x - Math.sin(p.yaw) * 0.73, G.terrain.heightAt(p.x, p.z) + p.h + 0.16,
      p.z - Math.cos(p.yaw) * 0.73, 'stage', GATES.includes(p) ? 'pass' : 'rim_shade').popUp=.31;
  }
}

/** Worn slabs dipping together. The shelf and its stepping stone use the actual rock mesh. */
function tongue(a: Area) {
  const { x, z } = TONGUE;
  const y = a.h(x, z);
  const add = (seed: number, dx: number, dz: number, h: number, sx: number, sz: number) => {
    const g = boulder(seed, 7, 5.8).clone();
    const p = g.getAttribute('position');
    const b = g.boundingBox!;
    const halfX = (b.max.x - b.min.x) / 2, halfZ = (b.max.z - b.min.z) / 2;
    // Keep the high split faces walkable, without a flat, rectangular lid.
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i) / halfX, vz = p.getZ(i) / halfZ;
      const vy = p.getY(i) / b.max.y;
      p.setXYZ(i, vx * sx, Math.min(vy * 1.5, 0.96 + vx * 0.042 + vz * 0.024 + vy * 0.04) * h, vz * sz);
    }
    g.computeVertexNormals();
    a.rocks.add(g, M(x + dx, y - 0.18, z + dz, 0.11), true, 0.17);
    g.dispose();
  };
  add(3, 0, 0, 1.08, 2.58, 1.64);
  add(4, -1.8, -0.62, 0.78, 1.2, 1.3);
  add(6, 2.35, 0.36, 0.63, 1.04, 0.88);
  for (let i = 0; i < 13; i++) {
    const angle = a.rng() * 6.28;
    a.rocks.rock(x + Math.cos(angle) * 3.3, z + Math.sin(angle) * 2.3, 0.12 + a.rng() * 0.24, i, { sy: 0.58 });
  }
}

function ribs(a: Area) {
  for (const { x, z, yaw, h, r } of RIBS) {
    const y = a.h(x, z);
    const spine = curve([[0, -1.1, 0], [-0.28, h * 0.29, 0], [0.65, h * 0.76, 0.12],
      [h * 0.42, h, 0.2], [h * 0.71, h * 0.93, -0.13]], 14);
    const g = tubeGeo(spine, t => r * (1.2 - 0.88 * t) * (1 + 0.12 * Math.cos(9 * t)), 9, { caps: true, flat: 0.8 });
    const m = M(x, y, z, yaw);
    a.props.add(g, m, { color: 0x897462, color2: 0xdfd0b3, surf: S.BONE, ground: y, ao: 0.3, tint: 0.048 });
    addStaticGeometry(g, m);
    // Dark ridged sockets and splinters where the answer has worn away the ivory.
    for (let i = 0; i < 5; i++) {
      const t = i * 1.7;
      const px = x + Math.sin(t) * r, pz = z + Math.cos(t) * r;
      a.props.cyl(px, a.h(px, pz) - 0.45, pz, 0.09, 0.37, 0.6 + a.rng() * 1.24, {
        rx: Math.cos(t) * 0.29, rz: -Math.sin(t) * 0.29,
        surf: S.BONE, color: 0x63584a, color2: 0xd7c8b1, ground: y, seg: 5,
      });
    }
  }
}

function socket(a: Area) {
  const b = a.props, { x, z, h } = EYE;
  const y = a.h(x, z);
  const arch: Vector3[] = [];
  for (const side of [-1, 1]) {
    const bone = curve([[side * 4.7, -1.4, -0.8], [side * 3.4, h - 1.3, -0.44],
      [side * 3.25, h + 2.45, -0.13], [side * 2.2, h + 4.3, 0], [0, h + 4.8, 0.3]], 13);
    const g = tubeGeo(bone, t => 1.36 - 0.75 * t, 9, { caps: true });
    const m = M(x, y, z);
    arch.push(...(side===-1 ? bone : bone.slice(0,-1).reverse()));
    addStaticGeometry(g, m);
    g.dispose();
  }
  const shell = socketBrow(arch);
  b.add(shell, M(x,y,z), { surf:S.BONE, ground:y, ao:.48, shadowLevel:0 });
  shell.dispose();
  // A split landing board bound across the opening under the lash ring.
  for(let k=-2;k<=2;k++)b.box(x,y+h-.54,z+k*.42,6.36+.13*Math.cos(k*2.8),.54,.411,
    {color:0x5d3f33,color2:k%2?0xb2835e:0x966e51,surf:S.WOOD,taper:.018});
  b.box(x,y+h-.84,z,6.01,.32,1.74,{color:0x342222,color2:0x83533c,surf:S.WOOD});
  for(const side of [-1,1]){
    for(const k of [-1,0,1])b.box(x+side*(2.12+k*.155),y+h-.9,z,.13,.94,2.18,
      {color:k?0x874028:0x382429,color2:k?0xcc8a47:0x664137,surf:S.CLOTH,rz:k*.1});
    const truss=curve([[x+side*3.45,y+h-2.33,z+.44],[x+side*2.82,y+h-1.44,z-.02],
      [x+side*1.2,y+h-.63,z-.54]],6);
    b.add(tubeGeo(truss,t=>.2-.082*t,7,{caps:true}),null,{color:0x5b3936,color2:0x88674d,surf:S.WOOD});
  }
  a.solid(x, y + h - 0.4, z, 2.94, 0.4, 1.02);
  for (let k = -2; k <= 2; k++) b.box(x + k * 0.156, y + h - 0.87, z, 0.126, 0.92, 2.23,
    { color: 0x6e3621, color2: 0xf0b352, surf: S.CLOTH, rz: k * 0.04 });
  // The same double loop points out the landing from both sides.
  for(const side of [-1,1]){
    for(let i=-1;i<=1;i+=2){
      const loop=Array.from({length:21},(_,j)=>{
        const a=Math.PI*j/10;
        return new Vector3(x+side*2.16+.074*i+.083*Math.sin(a),
          y+h-.404+.57*Math.cos(a), z+1.172*Math.sin(a));
      });
      b.add(tubeGeo(loop,.044,6),null,{color:0x45241d,color2:0xac682b,surf:S.WOOD,ground:null});
    }
    const at=(u:number,v:number):[number,number,number]=>{
      const wave=Math.sin(u*12+v*2.2)*(.036+.063*v);
      const split=Math.max(0,1-2*Math.abs(u-.5));
      const fray=v**7*(.51*split+.102*Math.sin(22.5*u));
      return [x+.93*(u-.5)*(1-.17*v)+.41*v*v,
        y+h+.04-2.85*v+.28*u*v+fray,
        z+side*(1.15+wave+.38*v*v+.078*Math.sin(v*6))];
    };
    const flag=loomPanel(16,20,at);
    b.add(flag,null,{double:true,surf:S.FLY,color:0xf39127,dye:0xab301d,ground:null,
      sway:(_x,Y)=>.15*Math.max(0,y+h-Y),shadowLevel:1});
    flag.dispose();
  }
  const loop=Array.from({length:29},(_,j)=>{
    const a=Math.PI*j/14;
    return new Vector3(x+.28*Math.cos(a),y+h+.125+.282*Math.sin(a),z-.52);
  });
  b.add(tubeGeo(loop,.058,7),null,{color:0x7c4117,color2:0xffc453,surf:S.METAL,ground:null});
}

function pillars(a: Area) {
  for (const { x, z, h, r } of SALT_PILLARS) {
    const y = a.h(x, z);
    const base = { surf: S.GLASS, color: 0x4c716c, color2: 0xecf4e4, ground: y, tint: 0.06 };
    a.props.cyl(x, y - 0.48, z, r * 0.86, r * 1.1, h + 0.48, { ...base, seg: 6 });
    a.post(x, y - 0.4, z, h + 0.4, r * 0.95);
    a.props.cyl(x, y + h - 0.015, z, r * 0.23, r * 0.86, 0.49 * r, { ...base, seg: 6, color: 0xc7ddc9 });
    for (let i = 0; i < 9; i++) {
      const turn = i * 2.4, lip = r * (0.7 + 0.25 * a.rng());
      const size = r * (0.11 + a.rng() * 0.21);
      const px = x + lip * Math.sin(turn), pz = z + lip * Math.cos(turn);
      const len = 0.95 + h * (i % 3 ? 0.3 : 0.58) * a.rng();
      a.props.cyl(px, y - 0.46, pz, size * 0.68, size, len, {
        ...base, color: i % 2 ? 0x8ca993 : 0x698f86, seg: 6, ry: turn,
        rx: Math.cos(turn) * 0.12, rz: -Math.sin(turn) * 0.12,
      });
    }
  }
}

/** Shelter with a climbable roof. The Red Road leaves a ten metre clear lane. */
function shade(a: Area, p: Post) {
  const b = a.props, { x, z, yaw, h } = p;
  const y = a.h(x, z);
  registerTrestles(G.physics,x,y,z,yaw,h);
  b.frame(x, y, z, yaw, () => {
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const i = side * postSpacing.halfWidth, j = end * postSpacing.halfDepth;
        b.cyl(i, -1.3, j, 0.113, 0.18, h + 1.7, { seg: 7, surf: S.WOOD, ground: y, color: PAL.woodDark, color2: PAL.wood });
        a.post(x + i * Math.cos(yaw) + j * Math.sin(yaw), y - 1.3, z - i * Math.sin(yaw) + j * Math.cos(yaw), h + 1.7, 0.15);
      }
      b.beam(side * 1.63, h - 1.22, -0.92, side * 1.63, h - 0.23, 0.38, 0.15, { color: PAL.wood, surf: S.WOOD });
      b.beam(-1.9, h - 0.26, side * 0.92, 1.9, h - 0.26, side * 0.92, 0.19, { color: PAL.woodDark, surf: S.WOOD });
    }
    stageDeck(b,h,a.rng,GATES.includes(p));
  });
  a.solid(x, y + h - 0.13, z, 1.97, 0.13, 1.31, yaw);
}

export function buildHuntSites(parent: Object3D) {
  addHuntGrips();
  if (built.has(parent)) return;
  built.add(parent);
  const erg = new Area('hunts:erg', 712, DUST.sand, 'tan');
  tongue(erg);
  erg.finish(parent);
  const scrape = new Area('hunts:scrape', 719, DUST.sand);
  droversPack(scrape);
  scrape.finish(parent);
  const grave = new Area('hunts:grave', 713, DUST.ash);
  ribs(grave);
  socket(grave);
  grave.finish(parent);
  const glass = new Area('hunts:salt', 714, DUST.salt);
  pillars(glass);
  glass.finish(parent);
  const hold = new Area('hunts:gate', 715, DUST.red);
  for (const p of [...SHADES, ...(wide.on ? [] : GATES)]) shade(hold, p); // the raiders' two stages would stand in a 12 m road
  hold.finish(parent);
}
