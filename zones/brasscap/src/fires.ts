// The room's fires, each with its flames, embers and smoke, and the plume over the locomotive (shaders/puffs.ts).
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, type Vector3 } from 'three';
import { surface, type Zone } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { KINDS, fire, smoke } from '../shaders/puffs.ts';

/** How many of each are alive at once in the room, from how often it throws them and how long they live. */
const FLAMES = 21, EMBERS = 13, SMOKES = 16, PLUME = 78;
type Puffs = readonly { kind: number; count: number; life: readonly [number, number] }[];

/** Squares that all start at one point; the shader moves them. `back` is the way they are left behind. */
function puffs(of: Puffs, back: readonly [number, number, number] = [0, 0, 0]): BufferGeometry {
  const place: number[] = [], nrm: number[] = [], uv: number[] = [], own: number[] = [], index: number[] = [];
  for (const { kind, count, life } of of) for (let i = 0; i < count; i++) {
    const n = place.length / 3, part = (i * .618034) % 1, long = life[0] + (life[1] - life[0]) * ((i * .754878) % 1);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { place.push(x * .01, y * .01, 0); nrm.push(...back); uv.push(x, y); own.push(long, part, kind, i + kind * 101 + .5); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); };
  put('position', place, 3); put('normal', nrm, 3); put('uv', uv, 2); put('aPuff', own, 4); g.setIndex(index); return g;
}
const SMOKE = surface(smoke, {}, { alpha: 'blend', side: 'double', fog: false });

export function fires(zone: Zone, at: readonly Vector3[]): void {
  const here = at.filter((f) => f.x > 0 && f.x < 500 && f.z > 0 && f.z < 500);
  const flames = puffs([{ kind: KINDS.flame, count: FLAMES, life: [.35, .7] }, { kind: KINDS.ember, count: EMBERS, life: [.8, 1.8] }]), over = puffs([{ kind: KINDS.smoke, count: SMOKES, life: [1.6, 3] }]);
  for (const [name, g, look] of [['fires', flames, surface(fire, {}, { alpha: 'add', side: 'double', fog: false })], ['smoke', over, SMOKE]] as const) {
    const mesh = new InstancedMesh(g, look, here.length); mesh.name = name; here.forEach((f, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(f.x - MIDDLE, f.y - MIDDLE, f.z - MIDDLE))); zone.add(mesh);
  }
}
/** What comes out of the locomotive's stack, left behind along -z of the car it is put in. */
export function plume(): Mesh { const m = new Mesh(puffs([{ kind: KINDS.plume, count: PLUME, life: [2.4, 4.2] }], [0, 0, -1]), SMOKE); m.name = 'plume'; return m; }
