// The steam over the Night Market's pots (the room: src/districts/night-market/steam.ts).
import { BufferAttribute, BufferGeometry, Mesh, type Group, type Texture } from 'three';
import { castsShadow, fadesOut, far, surface, throwsShade } from '@engine2/sdk';
import { PUFFS, RISES, steam } from '../shaders/steam.ts';
import { room } from './room.ts';

interface Lamp { at: readonly number[]; colour: readonly number[]; power: number; reach: number }
/** where the market's own metres begin */
const LIES = [-3.5, 226, 89] as const;
/** whiter than its lamps, and a third of them: before lit shops nobody saw it in their own yellow */
const white = (c: number): number => .55 + c * .45;

export function steams(into: Group, noise: Texture, lamps: readonly Lamp[], near: (x: number, y: number, z: number) => boolean): number {
  const lit = lamps.map((l) => ({ ...l, power: l.power * .3, colour: l.colour.map(white) })), pots = (room.POTS as { at: readonly number[]; much: number }[]).map(({ at, much }) => ({ at: at.map((v, i) => v + LIES[i]!), much })).filter(({ at }) => near(at[0]!, at[1]!, at[2]!)); if (!pots.length) return 0;
  const light = pots.map(({ at, much }) => [0, .8].map((up) => (room.litBy as (l: typeof lit, at: number[]) => number[])(lit, [at[0]!, at[1]! + up * (RISES[0] + RISES[1] * much), at[2]!]))), most = Math.max(...light.flat(2)), half = (v: number): number => Math.sqrt(v / most);
  const look = surface(steam, { noise, most }, { ownLight: true, alpha: 'blend', side: 'double' });
  // (each pot by itself: a mesh leaves by its own place, and steam behind steam is drawn first)
  pots.forEach(({ at, much }, i) => {
    const [low, high] = light[i]!.map((l) => l.map(half)) as [number[], number[]], place: number[] = [], nrm: number[] = [], uv: number[] = [], colour: number[] = [], own: number[] = [], index: number[] = [];
    for (let k = 0; k < PUFFS; k++) { const n = place.length / 3; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { place.push(.125 + (x - .5) * .01, (RISES[0] + RISES[1] * much) / 2 + (y - .5) * .01, 0); nrm.push(0, 0, 1); uv.push(x, y); colour.push(low[0]!, low[1]!, low[2]!); own.push(k + much * .5, high[0]!, high[1]!, high[2]!); } index.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); }; put('position', place, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', colour, 3); put('aPuff', own, 4); g.setIndex(index);
    const mesh = far(fadesOut(new Mesh(g, look)), 'none', { thin: 88, gone: 110 }); mesh.name = `steam ${i}`; mesh.position.set(at[0]!, at[1]!, at[2]!); castsShadow(mesh, false); throwsShade(mesh, false); into.add(mesh);
  });
  return pots.length;
}
