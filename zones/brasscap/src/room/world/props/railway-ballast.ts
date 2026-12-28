import { shade } from '../../chars/build.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { trackFrame } from '../rail.ts';

/** The two beds at Brasscap Halt. The main line bends away from the
 * straight siding. Keep the top of the stone just below the tie tops.
 * The shoulders die into the ground before the drop into the wash. */
export function haltBallast(m: MeshBuilder, s: number, floor: (x: number, z: number) => number) {
  const rng = new Rng(4819);
  const base = trackFrame(s);
  const stone = [0x756963, 0x8b8280, 0x897767, 0x5a565b, 0x706572];

  // A broken cap with a low, buried edge. The chips have no bottoms.
  function chip(x: number, y: number, z: number, r: number) {
    const c = rng.pick(stone);
    const a = m.vert(x - r, y - 0.038, z - r * 0.47, c);
    const b = m.vert(x - r * 0.39, y - 0.038, z + r * 0.84, shade(c, 0.7));
    const d = m.vert(x + r, y - 0.038, z + r * 0.27, c);
    const e = m.vert(x + r * 0.35, y - 0.038, z - r * 0.69, shade(c, 0.75));
    const t = m.vert(x + r * rng.range(-0.4, 0.4), Math.min(-0.141, y + r * rng.range(0.17, 0.32)), z, shade(c, 1.14));
    m.tri(a, b, t).tri(b, d, t).tri(d, e, t).tri(e, a, t);
  }

  m.grainPush(3);
  for (const spur of [false, true]) {
    const n = spur ? 34 : 54;
    let prev: number[] = [];
    for (let i = 0; i <= n; i++) {
      const run = (i - n / 2) * 0.6;
      const f = trackFrame(s + run);
      const dx = f.x - base.x, dz = f.z - base.z;
      const x = spur ? 0 : dx * base.tz - dz * base.tx - 5.8;
      const z = spur ? run - 1.2 : dx * base.tx + dz * base.tz - 1.6;
      const turn = spur ? 0 : f.yaw - base.yaw;
      const at = (u: number, v: number): [number, number] => [
        x + u * Math.cos(turn) + v * Math.sin(turn),
        z - u * Math.sin(turn) + v * Math.cos(turn),
      ];
      const top = spur ? -0.218 : f.y - base.y - 0.18;
      const row: number[] = [];
      for (const u of [-2, -1.68, -1.28, -0.46, 0.46, 1.28, 1.68, 2]) {
        const outer = Math.abs(u) > 1.8;
        const [a, b] = at(u + rng.range(-0.12, 0.12), rng.range(-0.16, 0.16));
        const h = Math.min(top, floor(a, b));
        // No gravel carried in mid-air by the open timber trestle.
        const shoulder = Math.abs(u) === 1.68;
        const grade = spur ? Math.min(top, h + 0.29) : top;
        const y = outer || !i || i === n ? h - 0.048
          : shoulder ? grade + (h - grade) * rng.range(0.32, 0.74) : grade - rng.range(0, 0.024);
        row.push(m.vert(a, y, b, shade(outer ? 0xb58360 : rng.pick(stone), rng.range(0.5, 0.98))));
      }
      if (i) for (let j = 1; j < row.length; j++)
        m.quadI(prev[j - 1]!, row[j - 1]!, row[j]!, prev[j]!);
      prev = row;
      if (!i || i === n) continue;
      for (const sign of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const u = k === 0 ? rng.range(0.04, 1.12) : rng.range(1.24, 1.99);
          const [a, b] = at(sign * u, rng.range(-0.29, 0.29));
          const h = floor(a, b);
          if (h < -0.68 || h > -0.21) continue;
          const grade = spur ? Math.min(top, h + 0.29) : top;
          const y = grade + Math.max(0, (u - 1.28) / 0.72) * (h - grade);
          chip(a, y - 0.009, b, rng.range(0.066, k ? 0.191 : 0.091));
        }
      }
    }
  }
  m.grainPop();
}
