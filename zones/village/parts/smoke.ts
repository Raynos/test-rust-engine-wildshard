// Smoke from the chimneys. The film throws 46 soft puffs from each, which rise, swell and drift off with the wind. Here one thin tube follows the way that they take
// (hub/modules/life at shard-showcase@65485a9eae81). Near by the shader lays it flat, as wide as the puffs get, and turns it to face you (shaders/index.ts). Where shaders end, at 60 to
// 240 m by the screen, the engine paints the tube as it stands: so it has a shape of its own at rest, and an even opacity for each of its three pieces. From above and in flight it is all there is.
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { far, throwsShade, type Zone } from '@engine2/sdk';
import { smokeMaterial } from '../shaders/index.ts';

const ROWS = 16, SIDES = 8, SECONDS = 13;
/** From which row to which a piece goes, and how much of what is behind it the paint hides. The film's smoke is thick at the mouth and gone after 13 seconds. */
const PIECES = [[0, 5, 0.5], [5, 10, 0.34], [10, 16, 0.17]] as const;
/** How far a puff has gone with the wind after so many seconds. */
const drift = (age: number): number => { const t = Math.min(1, age / 10); return (0.1 + 0.62 * t * t * (3 - 2 * t)) * age; };
/** The way it goes there, as `village_smoke_way` in the shader has it, and two directions across it. */
function across(age: number): [number[], number[]] {
  const q = Math.min(age * 0.1, 1), blown = 0.1 + 0.62 * q * q * (3 - 2 * q) + 0.372 * q * (1 - q) * age * 0.1, on = [0.9 * blown, 0.95 - 0.04 * age, -0.42 * blown], l = Math.hypot(...on), [x, y, z] = on.map((v) => v / l);
  const k = Math.hypot(y, z), a = [0, z / k, -y / k];
  return [a, [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]]];
}

/** `mouths`: where each chimney ends, and which house it is. */
export function smoke(zone: Zone, mouths: readonly (readonly [number, number, number, number])[]): void {
  const material = smokeMaterial();
  for (const [x, y, z, i] of mouths) {
    const own = (i * 0.618034 + 0.13) % 1, strong = 0.6 + 0.6 * ((i * 0.37) % 1);
    PIECES.forEach(([from, to, hides], piece) => {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], puff: number[] = [], index: number[] = [];
      for (let j = from; j <= to; j++) {
        const t = j / ROWS, age = SECONDS * t, on = drift(age), up = 0.95 * age - 0.02 * age * age, [a, b] = across(age);
        // Half as wide as a puff of the mean size and a little of what they swing. The engine moves no point further than 2 m. At rest it is as wide as one sees of that, and ends in a tip.
        const wide = Math.min(1.75, 0.16 + 0.155 * age * 1.05), late = Math.max(0, (t - 0.5) / 0.5), rest = wide * 0.62 * (1 - 0.9 * late * late);
        for (let k = 0; k <= SIDES; k++) {
          const turn = (k / SIDES) * 2 * Math.PI, out = a.map((v, n) => v * Math.cos(turn) + b[n] * Math.sin(turn));
          pos.push(0.9 * on + out[0] * rest, up + out[1] * rest, -0.42 * on + out[2] * rest); nrm.push(...out); uv.push(k / SIDES, t); col.push(strong, strong, strong); puff.push(wide, own, rest);
          if (j > from && k) { const o = (j - from) * (SIDES + 1) + k, u = o - SIDES - 1; index.push(u - 1, u, o - 1, u, o, o - 1); }
        }
      }
      const g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
      put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('puff', puff, 3); g.setIndex(index); g.name = `smoke ${i} ${piece}`;
      const mesh = far(throwsShade(new Mesh(g, material), false), 'none', { gone: 600, thin: 480 }); mesh.name = g.name;
      zone.scatter(g.name, mesh, 1, (at) => { at.position.set(x, y, z); at.alpha = hides * strong; });
    });
  }
}
