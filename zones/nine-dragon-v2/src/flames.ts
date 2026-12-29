// The fires on the rafts of the west quay's night fishers. Where they burn is what lies first in the river's own list of lamps (assets/river.json).
import { BufferAttribute, BufferGeometry, Mesh, type Group, type Texture } from 'three';
import { castsShadow, fadesOut, far, surface, throwsShade } from '@engine2/sdk';
import river from '../assets/river.json' with { type: 'json' };
import { FIRE, OVER } from '../shaders/flame.ts';
import { steam } from '../shaders/steam.ts';

const RAFTS = 3, /** m: a fire's light is reckoned from so high over its basket */ LIGHT = .5;
export function flames(into: Group, noise: Texture, near: (x: number, y: number, z: number) => boolean): number {
  const look = surface(steam, { noise }, { ownLight: true, alpha: 'blend', side: 'double' }); let n = 0;
  for (let i = 0; i < RAFTS; i++) {
    const [x, y, z] = river.slice(i * 7, i * 7 + 3) as [number, number, number]; if (!near(x, y, z)) continue; n++;
    const g = new BufferGeometry(), dots = [[0, 0], [1, 0], [1, 1], [0, 1]] as const, put = (name: string, a: readonly number[], size: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); };
    put('position', dots.flatMap(([a, b]) => [(a - .5) * .01, (b - .5) * .01, 0]), 3); put('normal', dots.flatMap(() => [0, 0, 1]), 3); put('uv', dots.flat(), 2); put('color', dots.flatMap(() => [1, 1, 1]), 3); put('aPuff', dots.flatMap(() => [FIRE, i * 3.7, 0, 0]), 4); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = far(fadesOut(new Mesh(g, look)), 'none', { thin: 128, gone: 160 }); mesh.name = `fire ${i}`; mesh.position.set(x, y - LIGHT + OVER, z); castsShadow(mesh, false); throwsShade(mesh, false); into.add(mesh);
  }
  return n;
}
