// Smoke over the fires and smoke holes, mist at the waterfall's foot, and flames. Each is a ribbon a few points high (shaders/air.ts).
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { far, type Space, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import { vapour } from '../shaders/air.ts';

type P3 = { x: number; y: number; z: number };
interface Ribbon { foot: P3; tall: number; /** How far the top has drifted, metres. */ lean: readonly [number, number]; /** Half the width at the foot and at the top. */ wide: readonly [number, number]; colour: readonly number[] }
const ROWS = 7;

function ribbons(list: readonly Ribbon[]): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], wide: number[] = [], index: number[] = [];
  list.forEach((r, k) => {
    const own = (k * .618034 + .13) % 1, first = pos.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS;
      for (const u of [-1, 1]) {
        pos.push(r.foot.x + r.lean[0] * t ** 1.4, r.foot.y + r.tall * t, r.foot.z + r.lean[1] * t ** 1.4); nrm.push(0, 1, 0); uv.push(u, t); col.push(...r.colour);
        wide.push(r.wide[0] + (r.wide[1] - r.wide[0]) * t ** .7, own);
      }
      if (j) { const o = first + j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  });
  const g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
  put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('aWide', wide, 2); g.setIndex(index);
  return g;
}

export function vapours(zone: Zone, barrow: Space, room: any, material: (s: Shader, set?: any, look?: object) => SurfaceMaterial, tell: (g: BufferGeometry, m: Material) => void): void {
  const { props, water } = room.world, fires = props.fires as (P3 & { size: number; kind: string })[], inside = (p: P3): boolean => Math.max(Math.abs(p.x), Math.abs(p.z)) < 248;
  const put = (to: Space, name: string, list: readonly Ribbon[], set: object, look: object): void => {
    if (!list.length) return;
    const g = ribbons(list), m = material(vapour, set, { alpha: 'blend', side: 'double', ...look }), mesh = far(new Mesh(g, m), 'none'); mesh.name = name; to.add(mesh); tell(g, m);
  };
  // The wind blows east; smoke leaves on a quarter of it.
  put(zone, 'smoke', (props.smokes as P3[]).filter(inside).map((s) => ({ foot: s, tall: 6.5, lean: [3.4, .6], wide: [.16, 1.35], colour: [.36, .36, .4] })), { rise: .055, thick: .5, tall: .32 }, {});
  // Torches are lit after dark, so by day only the camp fires, the herders' fires and the forge burn.
  put(zone, 'fire', fires.filter((f) => f.kind !== 'torch' && inside(f)).map((f) => ({ foot: { x: f.x, y: f.y - .12, z: f.z }, tall: .4 + .4 * f.size, lean: [.05, 0], wide: [.36 * f.size + .08, .3 * f.size + .05], colour: [1, .5, .1] })), { rise: .9, tall: .3, flame: 1 }, { fog: false });
  put(barrow, 'torch flames', ((room.barrow as any).fires as P3[]).map((f) => ({ foot: { x: f.x, y: f.y - .08, z: f.z }, tall: .8, lean: [0, 0], wide: [.24, .2], colour: [1, .5, .1] })), { rise: .9, tall: .22, flame: 1 }, { fog: false });
  // Mist boils where the fall strikes, drifts off the pool the way the water was going, and climbs the face.
  const foot = water.fallFoot as P3, top = water.fallTop as P3, run = Math.hypot(foot.x - top.x, foot.z - top.z) || 1, ux = (foot.x - top.x) / run, uz = (foot.z - top.z) / run, mist: Ribbon[] = [];
  for (let i = 0; i < 14; i++) { const side = (i - 6.5) * .55, on = .4 + ((i * .618) % 1) * 1.8; mist.push({ foot: { x: foot.x - uz * side + ux * on, y: foot.y - .5, z: foot.z + ux * side + uz * on }, tall: 3 + ((i * .37) % 1) * 2.6, lean: [ux * 1.6, uz * 1.6], wide: [1.2, 1.95], colour: [.92, .92, .94] }); }
  put(zone, 'mist', mist, { rise: .05, thick: .7, tall: .22 }, {});
}
