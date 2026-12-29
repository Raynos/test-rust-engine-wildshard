// The five rooms that were always open, as the town mends: a thin layer over each at every stage, drawn with the
// room and only then. Nothing in it can be bumped into, so no way is narrower for it and no save wakes inside it.
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { WHOLE } from '../../game/data/town-stages.ts';
import type { Stage } from '../../game/data/town-stages.ts';
import type { Dresser } from '../dress.ts';
import { flowerBox } from '../props/bunting.ts';
import { baulk, slab } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';
import { past } from '../../../cuts/soft.ts';
import { put } from './furniture.ts';
import { FLAGS, blownIn, lot, paintPot, shavings, streamer } from './held-rooms.ts';
import { ROOMS, THICK, curtains, flip, settleLight } from './rooms.ts';
import type { Glow, HollowSpec, RoomCtx } from './rooms.ts';

interface Look {
  /** What it hangs at its windows once it can. */
  curtain: Col;
  /** What it is being painted with. */
  paint: Col;
  /** Where the flags go across when the house is full: how high, and how far in. */
  flags: readonly (readonly [y: number, z: number])[];
}
export const LOOKS: Partial<Record<HollowSpec['kind'], Look>> = {
  saloon: { curtain: 0x8a2f34, paint: 0x3f7a5e, flags: [[3.5, -3.3], [4.6, -6.6]] },
  sheriff: { curtain: 0x3f6288, paint: 0x3f6288, flags: [[3.42, -2.6]] },
  guns: { curtain: 0x66784c, paint: 0x4c6a48, flags: [[3.36, -2.9]] },
  store: { curtain: 0x3f7a86, paint: 0x3f7a86, flags: [[3.4, -2.6], [3.4, -5.0]] },
  telegraph: { curtain: 0xc09a48, paint: 0x2f5a6a, flags: [[3.36, -2.4]] },
};

/** `glows`: where the room's own lamps are (rooms.ts `hollow`), so what is hung here takes the same light. */
export function oldRoom(d: Dresser, s: HollowSpec, glows: readonly Glow[]): void {
  const look = LOOKS[s.kind];
  if (!look) return;
  if (!WHOLE.has('old')) {
    for (const stage of [1, 2, 3, 4] as const) d.staged(`rooms-${stage}`, () => {});
    return;
  }
  const { w, dep, h, fl, x, z, yaw, gy } = s;
  const c = { d, hx: w / 2 - THICK, zb: -dep + THICK, zf: -THICK, fl, top: h - 0.07 };
  const windows = s.front.filter((o) => !s.doors.includes(o) && o.y0 < 2).map(flip);
  const way = s.doors[0]!;
  for (const stage of [1, 2, 3, 4] as const satisfies readonly Stage[]) d.staged(`rooms-${stage}`, () => d.room(`room:${s.kind}:over:${stage}`, 14, x, z, yaw, gy, (m) => {
    const days: Glow[] = [];
    // ---- the front wall, seen from inside
    m.push().translate(0, 0, c.zf).rotate(0, Math.PI, 0);
    windows.forEach((o, i) => {
      const wide = o.x1 - o.x0;
      if (stage === 1) {
        // the glass went when the riders came by, and boards are what there is
        for (const [k, t] of [0.2, 0.52].entries()) {
          m.push().translate((o.x0 + o.x1) / 2, o.y0 + (o.y1 - o.y0) * t, 0.075).rotate(0, 0, (k ? -0.07 : 0.05) * (i ? 1 : -1));
          slab(m, 0, 0, 0, wide + 0.34, 0.2, 0.03, shade(WOOD.grey, 0.8 + 0.15 * hash1(i + k * 3)), 'xXyYZ', 0.2);
          m.pop();
        }
      } else if (stage >= 3) {
        curtains(m, o, look.curtain, i + s.seed);
        days.push({ x: -(o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2, z: -0.6, r: 2.4, k: 0.7 });
        if (o.y0 > fl + 0.5) flowerBox(m, (o.x0 + o.x1) / 2, o.y0 - 0.32, 0.02, wide * 0.8, i + s.seed);
      }
    });
    m.pop();
    // ---- the floor by the door, clear of the way in to look at and nothing to trip on
    if (stage === 1) {
      for (const sx of [-1, 1]) blownIn(m, sx * (way.x1 + 0.5), fl, c.zf, Math.PI, 1.5, 0.8, 3 + sx);
      for (let i = 0; i < 4; i++) {
        m.push().translate((hash1(i * 5 + s.seed) - 0.5) * 2.6, fl + 0.012, -0.9 - 1.4 * hash1(i * 3 + 1)).rotate(-Math.PI / 2, 0, i * 1.9);
        lot(m, 0, 0, 0);
        m.pop();
      }
    } else if (stage === 2) {
      // new boards let into the floor, and what is left of putting them there
      m.grainPush(1, 0, 0, 1);
      for (let i = 0; i < 4; i++) {
        const l = 0.9 + 0.7 * hash1(i * 7 + s.seed);
        slab(m, -0.3 + i * 0.205, fl + 0.004, -1.5 - 0.35 * hash1(i + 2), 0.195, 0.008, l, shade(0xb8854e, 0.9 + 0.2 * hash1(i * 3)), 'xXYzZ');
      }
      m.grainPop();
      shavings(m, 0.9, fl, -1.4, 4);
      const px = c.hx - 0.3;
      paintPot(m, px, fl, -0.35, look.paint);
      paintPot(m, px - 0.27, fl, -0.3, 0xd8ccac, false);
      // a ladder stood in the corner, flat to the wall
      put(m, c.hx - 0.06, fl, -0.62, -Math.PI / 2, () => {
        for (const k of [-0.2, 0.2]) baulk(m, [k, 0, 0.05], [k * 0.9, 2.5, 0], 0.045, 0.06, WOOD.raw, { caps: 2, seed: 3 });
        for (let i = 0; i < 8; i++) slab(m, 0, 0.25 + i * 0.29, 0.05 - 0.05 * (i / 8), 0.38, 0.03, 0.035, WOOD.tan, 'yYzZ');
      });
    } else if (stage === 4) for (const [y, fz] of look.flags) {
      const hang = (): void => streamer(m, [-c.hx, y, fz], [s.kind === 'sheriff' ? 2.3 : c.hx, y, fz], 0.28, FLAGS);
      if (s.kind === 'saloon' && y > 4) past(m, hang); else hang();   // (ours: it hangs at head height over the stair, and nobody came up)
    }
    settleLight(m, { ...c, m } as unknown as RoomCtx, glows, days, ROOMS[s.kind]);
  }), 'none');
}
