// The room's fires, each with its flames, embers and smoke, and the plume over the locomotive (shaders/puffs.ts).
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, type Vector3 } from 'three';
import { surface, type Zone } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { THROWS, fire, middle, smoke } from '../shaders/puffs.ts';

/** A row of squares for each kind, one for every step of the longest life, built where its puff will be. */
function puffs(...kinds: (keyof typeof THROWS)[]): BufferGeometry {
  const place: number[] = [], nrm: number[] = [], uv: number[] = [], own: number[] = [], index: number[] = [];
  for (const { kind, every, many, life } of kinds.map((k) => THROWS[k])) for (let step = 0; step * every < life[1]; step++) for (let one = 0; one < many; one++) {
    const n = place.length / 3, [up, behind] = middle(kind, (step + .5) * every);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { place.push(x * .01, up + y * .01, -behind); nrm.push(0, 0, kind === 3 ? -1 : 0); uv.push(x, y); own.push(kind, step, one, 0); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); };
  put('position', place, 3); put('normal', nrm, 3); put('uv', uv, 2); put('aPuff', own, 4); g.setIndex(index); return g;
}
const SMOKE = surface(smoke, {}, { alpha: 'blend', side: 'double', fog: false });

export function fires(zone: Zone, at: readonly Vector3[]): void {
  const here = at.filter((f) => f.x > 0 && f.x < 500 && f.z > 0 && f.z < 500);
  for (const [name, g, look] of [['fires', puffs('flame', 'ember'), surface(fire, {}, { alpha: 'add', side: 'double', fog: false })], ['smoke', puffs('smoke'), SMOKE]] as const) {
    const mesh = new InstancedMesh(g, look, here.length); mesh.name = name; here.forEach((f, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(f.x - MIDDLE, f.y - MIDDLE, f.z - MIDDLE))); zone.add(mesh);
  }
}
/** What comes out of the locomotive's stack, left behind along -z of the car it is put in. */
export function plume(): Mesh { const m = new Mesh(puffs('plume'), SMOKE); m.name = 'plume'; return m; }
