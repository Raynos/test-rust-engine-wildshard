// Smoke from the chimneys. The film throws soft puffs; here each chimney has one upright ribbon that turns to face you (shaders/index.ts).
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { fadesOut, far, throwsShade, type Zone } from '@engine2/sdk';
import { smokeMaterial } from '../shaders/index.ts';

const ROWS = 12, TALL = 9.5, WIND = [0.9, -0.42] as const;

export function smoke(zone: Zone, mouths: readonly (readonly [number, number, number])[]): void {
  const material = smokeMaterial();
  mouths.forEach(([x, y, z], i) => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], puff: number[] = [], index: number[] = [], own = (i * 0.618034 + 0.13) % 1, strong = 0.75 + 0.5 * ((i * 0.37) % 1);
    for (let j = 0; j <= ROWS; j++) {
      // It rises ever slower, and the wind takes it ever faster.
      const t = j / ROWS, on = 5.6 * t ** 1.7, up = TALL * (1.25 * t - 0.25 * t * t);
      for (const u of [-1, 1]) { pos.push(WIND[0] * on, up, WIND[1] * on); nrm.push(0, 1, 0); uv.push(u, t); col.push(strong, strong, strong); puff.push(0.2 + 1.15 * t ** 0.8, own); }
      if (j) { const o = j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
    put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('puff', puff, 2); g.setIndex(index); g.name = `smoke ${i}`;
    // At rest a ribbon is a line, so it fades out before the engine changes from shader to paint.
    const mesh = far(throwsShade(fadesOut(new Mesh(g, material)), false), 'none', { gone: 230, thin: 180, from: 'own middle' }); mesh.position.set(x, y, z); mesh.name = `smoke ${i}`; zone.add(mesh);
  });
}
