// Smoke from the chimneys. The film throws 46 soft puffs from each, which rise, swell and drift off with the wind. Here one ribbon follows the way that they take
// (hub/modules/life at shard-showcase@65485a9eae81), as wide as they get, and turns to face you (shaders/index.ts).
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { fadesOut, far, throwsShade, type Zone } from '@engine2/sdk';
import { smokeMaterial } from '../shaders/index.ts';

const ROWS = 16, SECONDS = 13;
/** How far a puff has gone with the wind after so many seconds. */
const drift = (age: number): number => { const t = Math.min(1, age / 10); return (0.1 + 0.62 * t * t * (3 - 2 * t)) * age; };

/** `mouths`: where each chimney ends, and which house it is. */
export function smoke(zone: Zone, mouths: readonly (readonly [number, number, number, number])[]): void {
  const material = smokeMaterial();
  for (const [x, y, z, i] of mouths) {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], puff: number[] = [], index: number[] = [], own = (i * 0.618034 + 0.13) % 1, strong = 0.6 + 0.6 * ((i * 0.37) % 1);
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS, age = SECONDS * t, on = drift(age), up = 0.95 * age - 0.02 * age * age;
      // Half as wide as a puff of the mean size and a little of what they swing. The engine moves no point further than 2 m.
      for (const u of [-1, 1]) { pos.push(0.9 * on, up, -0.42 * on); nrm.push(0, 1, 0); uv.push(u, t); col.push(strong, strong, strong); puff.push(Math.min(1.75, 0.16 + 0.155 * age * 1.05), own); }
      if (j) { const o = j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
    put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('puff', puff, 2); g.setIndex(index); g.name = `smoke ${i}`;
    // At rest a ribbon is a line, so it fades out before the engine changes from shader to paint.
    const mesh = far(throwsShade(fadesOut(new Mesh(g, material)), false), 'none', { gone: 230, thin: 180, from: 'own middle' }); mesh.position.set(x, y, z); mesh.name = `smoke ${i}`; zone.add(mesh);
  }
}
