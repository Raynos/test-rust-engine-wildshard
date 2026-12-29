// Gives a mesh of the room one of our own materials, by what its material asked the room's renderer for.
import { BufferAttribute, Texture, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial } from 'three';
import type { SurfaceMaterial } from '@engine2/sdk';
import { rockMaterial } from '../shaders/cover.ts';
import { kitMaterial } from '../shaders/kit.ts';
import { lamplitMaterial } from '../shaders/mines.ts';
import { glassMaterial, roofMaterial, sailMaterial } from '../shaders/sites.ts';
import { moonwellMaterial } from '../shaders/town.ts';
import type { Pixels } from './cuts/browser.ts';
import { askedOf, texPair } from './cuts/gfx.ts';

/** A small twin of a picture, for what is small itself. */
const halves = new Map<Texture, Texture>();
export function halved(t: Texture): Texture {
  let small = halves.get(t); if (small) return small;
  const { data, width, height } = t.image as Pixels, w = width >> 1, h = height >> 1, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { const i = (y * 2 * width + x * 2) * 4 + c; out[(y * w + x) * 4 + c] = (data[i] + data[i + 4] + data[i + width * 4] + data[i + width * 4 + 4] + 2) >> 2; }
  small = new Texture(); small.name = `${t.name} half`; small.image = { data: out, width: w, height: h }; small.colorSpace = t.colorSpace; small.wrapS = t.wrapS; small.wrapT = t.wrapT; small.needsUpdate = true;
  halves.set(t, small); return small;
}

/** Silverbough's bleached planks: the room paints that picture once for its boards and once more for its poles. */
let bleached: Texture | null = null;

const done = new Map<Material, Material | SurfaceMaterial>();
/** Every mesh under `root` that is still in the room's materials. Wait for `pending` first, or the pictures are empty. */
export function convert(meshes: Mesh[]): void {
  const missing = new Map<string, string>();
  for (const mesh of meshes) {
    const m = mesh.material as MeshStandardMaterial;
    if (!done.has(m)) { const ours = to(m); if (!ours) { const a = askedOf(m); missing.set(`${a?.key || m.name || m.customProgramCacheKey?.().slice(0, 40) || m.type}${m.map ? ` with '${m.map.name}'` : ''}`, mesh.name || mesh.parent?.name || '?'); continue; } done.set(m, ours); }
    mesh.material = done.get(m) as Material;
    const g = mesh.geometry as BufferGeometry;
    if ((askedOf(m)?.nra || m.map) && !g.getAttribute('aLampLit')) g.setAttribute('aLampLit', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
    mesh.userData = {};
  }
  if (missing.size) throw new Error(`no material of ours stands yet for these of the room's; add them to src/convert.ts: ${[...missing].map(([k, on]) => `${k} (on ${on})`).join(', ')}`);
}
function to(m: MeshStandardMaterial): Material | SurfaceMaterial | null {
  const asked = askedOf(m), key = asked?.key ?? '';
  if (key.startsWith('rock') && asked?.fragmentColor) {
    const said = /^rock(?:[a-z]*)([\d.]+?)(0\.\d+)$/i.exec(key); if (!said) throw new Error(`can't read the granite's settings from '${key}'`);
    const rock = texPair('rock_mossy'); return rockMaterial(rock.map, rock.nra, texPair('ground_moss').map, Number(said[1]), Number(said[2]));
  }
  if (key === 'shakes') return roofMaterial(m.map!, m.normalMap!);
  if (key === 'leafSilk') return sailMaterial();
  if (m.customProgramCacheKey?.() === 'ph:glass3') return glassMaterial();
  if (asked?.nra && (key === 'spar' || (key === 'wood_pale' && m.map!.name !== 'wood_pale_a'))) { bleached ??= m.map!; m.map = bleached; }
  // The camps' few pale benches: the town's planks are the same picture, bleached, so this one would be stored whole for them alone.
  if (asked?.nra && !asked.fragmentPars) return kitMaterial(`${key} ${m.color.getHexString()}`, { map: m.map!.name === 'wood_pale_a' ? halved(halved(m.map!)) : m.map!, nra: m.normalMap!, tint: m.color, rough: m.roughness, metal: m.metalness, keep: key.endsWith(':grey') ? 0.28 : 1 }, /^wood_(pale|planks)/.test(key));
  if (key === 'kitmoonwater2') return moonwellMaterial();
  // The engine paints a plain material on the points, its picture as well. A sign has ten points, and a painted page four: they need a shader that reads the picture. Cloth and rope
  // take it too, for in shade the engine leaves a plain material hardly any light.
  if (m.map && (!asked || /^kit(rope|cloth|sign)/.test(key)) && !asked?.fragmentPars && !asked?.fragmentColor && !asked?.fragmentEnd && !Object.hasOwn(m, 'onBeforeCompile'))
    return lamplitMaterial({ name: key ? `${key} ${m.color.getHexString()}` : `page '${m.map.name}'`, map: m.map, pictured: true, tint: m.color, shine: m.emissive, repeat: [m.map.repeat.x, m.map.repeat.y], rough: m.roughness, metal: m.metalness, double: m.side === 2, lettered: key.startsWith('kitsign') });
  // A plain colour, lit or shining, needs no shader of ours.
  if (!m.map && !asked?.fragmentPars && !asked?.fragmentColor && !asked?.fragmentEnd && !Object.hasOwn(m, 'onBeforeCompile')) return m;
  return null;
}
