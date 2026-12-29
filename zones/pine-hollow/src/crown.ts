// The wooden bowl in the giant tree's crown: its floor, rim of woven boughs, knots, railings and sap lift.
import { BufferAttribute, Group, Mesh, type BufferGeometry } from 'three';
import { solid, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import { heartwoodMaterial, sapMaterial } from '../shaders/heartwood.ts';
import { askedOf, pending, texPair } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { buildHeartwood, heartwoodMaterial as asked } from './room/world/heartwood.ts';
import { rails } from './rails.ts';
import { slimmer } from './split.ts';

/** The room's wood kind (0 wood, 1 bark, 2 sap-stained, 3 fungus, 4 cut floor), shade and lamp light, packed the way the shader reads them. */
export function pack(g: BufferGeometry): void {
  const cave = g.getAttribute('aCave'), lit = g.getAttribute('aLampLit'), n = cave.count, kind = new Float32Array(n * 3), more = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = Math.floor(cave.getX(i) + 0.5); if (k >= 1 && k <= 3) kind[i * 3 + k - 1] = 1;
    more.set([cave.getY(i), lit ? (lit.getX(i) + lit.getY(i) + lit.getZ(i)) * 0.3333 : 0, k === 4 ? 1 : 0], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(kind, 3)); g.setAttribute('aHeart', new BufferAttribute(more, 3));
  g.deleteAttribute('aCave'); g.deleteAttribute('aLampLit');
}
let both: Promise<{ heart: SurfaceMaterial; sap: SurfaceMaterial }> | null = null;
/** The wood and the sap, for the crown's floor and for the hollow under it. */
export const heartMaterials = (): Promise<{ heart: SurfaceMaterial; sap: SurfaceMaterial }> => (both ??= (async () => {
  const wood = texPair('wood_rough'), bark = texPair('bark_fir'); await Promise.all(pending);
  const u = askedOf(asked())!.uniforms!, at = (k: string): number[] => (u[k].value as { toArray(): number[] }).toArray();
  const heart = heartwoodMaterial({ woodA: wood.map, woodN: wood.nra, barkA: bark.map, axis: at('uAxis') as [number, number], arena: at('uArena') as [number, number], arenaY: u.uArenaY.value as number, seed: at('uSeed') as [number, number, number] }), sap = sapMaterial();
  return { heart, sap };
})());
export async function crown(zone: Zone): Promise<number> {
  const physics = new Physics(), lamps: unknown[] = [], made = await buildHeartwood(physics as never, { add: (l: unknown[]) => lamps.push(...l) } as never, undefined, 'crown');
  const { heart, sap } = await heartMaterials();
  const floor = new Group(), group = new Group(); group.name = 'crown floor'; let triangles = 0;
  for (const o of [...made.children] as Mesh[]) {
    const key = askedOf(o.material as never)?.key, g = o.geometry; triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    if (key === 'heartwood8') { pack(g); const one = new Mesh(g, heart); one.name = g.name = `crown floor ${floor.children.length}`; floor.add(one); }
    else if (key === 'heartglow4') { g.deleteAttribute('aLampLit'); const one = new Mesh(g, sap); one.name = g.name = 'crown sap'; group.add(one); }
    else throw new Error(`the crown has a mesh of '${key}' that nothing here draws`);
  }
  const loose = slimmer([...floor.children, ...group.children] as Mesh[], 'crown floor'); group.clear();
  for (const m of loose) group.add(m.material === (heart as unknown) ? solid(m, { surface: 'wood' }) : m);
  zone.add(group); zone.add(rails(physics, 'the crown').mesh);
  return triangles;
}
