// Gives a mesh of the room one of our own materials, by what its material asked the room's renderer for.
import { BufferAttribute, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial } from 'three';
import type { SurfaceMaterial } from '@engine2/sdk';
import { rockMaterial } from '../shaders/cover.ts';
import { kitMaterial } from '../shaders/kit.ts';
import { moonwellMaterial } from '../shaders/town.ts';
import { askedOf, texPair } from './cuts/gfx.ts';

const done = new Map<Material, Material | SurfaceMaterial>();
/** Every mesh under `root` that is still in the room's materials. Wait for `pending` first, or the pictures are empty. */
export function convert(meshes: Mesh[]): void {
  for (const mesh of meshes) {
    const m = mesh.material as MeshStandardMaterial;
    if (!done.has(m)) done.set(m, to(m));
    mesh.material = done.get(m) as Material;
    const g = mesh.geometry as BufferGeometry;
    if (askedOf(m)?.nra && !g.getAttribute('aLampLit')) g.setAttribute('aLampLit', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
    mesh.userData = {};
  }
}
function to(m: MeshStandardMaterial): Material | SurfaceMaterial {
  const asked = askedOf(m), key = asked?.key ?? '';
  if (key.startsWith('rock')) {
    const said = /^rock(?:[a-z]*)([\d.]+?)(0\.\d+)$/i.exec(key); if (!said) throw new Error(`can't read the granite's settings from '${key}'`);
    const rock = texPair('rock_mossy'); return rockMaterial(rock.map, rock.nra, texPair('ground_moss').map, Number(said[1]), Number(said[2]));
  }
  if (asked?.nra && !asked.fragmentPars) return kitMaterial(`${key} ${m.color.getHexString()}`, { map: m.map!, nra: m.normalMap!, tint: m.color, rough: m.roughness, metal: m.metalness, keep: key.endsWith(':grey') ? 0.28 : 1 });
  if (key === 'kitmoonwater2') return moonwellMaterial();
  // A plain colour, lit or shining, needs no shader of ours, and neither do the kit's rope, cloth and signs.
  if ((!m.map || /^kit(rope|cloth|sign)/.test(key)) && !asked?.fragmentPars && !asked?.fragmentColor && !asked?.fragmentEnd && !Object.hasOwn(m, 'onBeforeCompile')) return m;
  throw new Error(`no material of ours stands for the room's '${key || m.name || m.type}' yet; add it to src/convert.ts`);
}
