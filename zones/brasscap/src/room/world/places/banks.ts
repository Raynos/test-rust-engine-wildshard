// The ladders out of the Sorrow (bank-ladders.ts): two poles off a wreck, the
// rungs lashed on, a lantern at the head so that the way out shows from the
// water.
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { BANK_LADDERS } from '../bank-ladders.ts';
import type { Dresser } from '../dress.ts';
import { lanternBody } from '../props/town.ts';

const POLE: Col = 0x7a5c40;
const RUNG: Col = 0x9a7a54;
const ROPE: Col = 0xb89a68;
const LAMP = 0xffa050;

export function buildBankLadders(d: Dresser): void {
  BANK_LADDERS.forEach((l, n) => {
    const [fx, fy, fz] = l.bottom;
    const flat = Math.hypot(l.over[0], l.over[1]);
    const rise = l.y1 - l.y0;
    const len = Math.hypot(flat, rise);
    // (local: +z is into the bank, from the foot)
    d.place(fx, fz, l.yaw, (m) => {
      const at = (s: number, x: number): [number, number, number] => [x, (rise * s) / len + 0.1, (flat * s) / len - 0.12];
      for (const x of [-0.27, 0.27]) {
        m.rod(at(-0.35, x), at(len + (x < 0 ? 1.0 : 0.7), x * 0.94), 0.055, 0.045, 6, shade(POLE, 0.85 + 0.2 * hash1(n + x)), 0.03);
      }
      for (let k = 0, s = 0.25; s < len + 0.4; k++, s += 0.38) {
        const lean = (hash1(n * 13 + k) - 0.5) * 0.05;
        m.rod(at(s + lean, -0.36), at(s - lean, 0.36), 0.028, 0.028, 5, shade(RUNG, 0.8 + 0.3 * hash1(k * 3.7 + n)), 0.02);
        for (const x of [-0.27, 0.27]) m.blob(...at(s, x), 0.062, 0.05, 0.062, 5, 3, shade(ROPE, 0.75 + 0.3 * hash1(k + x)), 0);
      }
      // the lantern, on a stake beside the head
      const [hx, hy, hz] = [0.72, rise, flat + 0.35];
      const under = d.lie(fx, fz, l.yaw, fy)(hx, hz);
      m.rod([hx, Math.min(hy, under) - 0.6, hz], [hx + 0.05, hy + 1.75, hz], 0.05, 0.04, 5, POLE, 0.02);
      m.rod([hx + 0.05, hy + 1.66, hz], [hx + 0.05, hy + 1.7, hz - 0.42], 0.025, 0.02, 4, POLE, 0.02);
      // (a barn lantern like the Halt's, not the mines' caged one, which is not fetched before the first ride)
      lanternBody(m, hx + 0.05, hy + 1.32, hz - 0.4);
      d.lamps.push({ pos: m.xf(hx + 0.05, hy + 1.3, hz - 0.4), color: LAMP, radius: 9, flicker: 0.14 });
    }, fy);
  });
}
