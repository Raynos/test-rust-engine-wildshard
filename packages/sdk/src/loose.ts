// Things that somebody can push over: crates, barrels. Which ones they are goes into a small text file of its own beside the zone's, `name.loose`, so a
// zone needn't be cooked again for it. What the lines mean is said at `Loose::read` in crates/physics/src/tumble.rs.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { ZoneError } from './errors.ts';
import type { Pack, Ref } from './pack.ts';

/** `box` slides and falls over, `drum` stands on its round bottom and rolls once it lies. */
export interface LooseOptions { shape: 'box' | 'drum'; kg: number }
export interface LooseRule extends LooseOptions { like: RegExp }

/** The shapes that `rules` name, each with all of its copies. Nothing if there are none. */
export function looseText(rules: readonly LooseRule[], pack: Pack, f32: (ref: Ref, per: number) => Float32Array): string | undefined {
  const lines = ['loose 1'], round = (v: number): string => `${+v.toFixed(5) || 0}`;
  for (const rule of rules) {
    const what = `loose(${rule.like}, ...)`, before = lines.length;
    if (!(rule.kg > 0)) throw new ZoneError(what, `it weighs ${rule.kg} kg`, 'give a weight above 0');
    for (const g of pack.instances) {
      const m = pack.meshes[g.mesh]!;
      if (!rule.like.test(m.name)) continue;
      if ((g.mover ?? -1) >= 0) throw new ZoneError(what, `'${m.name}' hangs on a mover`, 'name only things that stand still');
      const pos = f32(m.pos, 3), low = new Vector3(Infinity, Infinity, Infinity), high = low.clone().negate(), p = new Vector3();
      for (let k = 0; k < pos.length; k += 3) { p.fromArray(pos, k); low.min(p); high.max(p); }
      const half = high.clone().sub(low).multiplyScalar(.5), middle = high.add(low).multiplyScalar(.5), name = m.name.trim().replace(/\s+/g, '-') || 'thing';
      const size = rule.shape === 'box' ? half.toArray() : [(half.x + half.z) / 2, half.y];
      lines.push([rule.shape, name, ...[...size, ...middle.toArray(), rule.kg].map(round)].join(' '));
      const xf = f32(g.xf, 12), at = new Vector3(), turn = new Quaternion(), scale = new Vector3();
      for (let k = 0; k < xf.length; k += 12) {
        const [a, b, c, d, e, f, h, j, l, n, o, q] = xf.subarray(k, k + 12) as unknown as [number, number, number, number, number, number, number, number, number, number, number, number];
        new Matrix4().set(a, b, c, d, e, f, h, j, l, n, o, q, 0, 0, 0, 1).decompose(at, turn, scale);
        if (Math.max(...scale.toArray()) - Math.min(...scale.toArray()) > .02 * scale.x) throw new ZoneError(what, `copy ${k / 12} of '${m.name}' is stretched`, 'leave it out, or make it a shape of its own');
        lines.push(`at ${[...at.toArray(), ...turn.toArray(), scale.x].map(round).join(' ')}`);
      }
    }
    if (lines.length === before) throw new ZoneError(what, 'no shape has such a name', 'look at `wshard inspect` for the names');
  }
  return lines.length > 1 ? `${lines.join('\n')}\n` : undefined;
}
