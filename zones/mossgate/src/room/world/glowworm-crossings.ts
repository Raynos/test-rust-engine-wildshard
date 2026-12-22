// Two already-solid pieces of dripstone mark the footpaths to the air shaft
// and chasm. Their bases and dimensions come from the cave scatter.
import type { PropSet } from '../art/kit.ts';

export type CrossingStone = 'swing' | 'vent';

export function crossingAt(x: number, z: number): CrossingStone | undefined {
  if (Math.abs(x - 93) < 0.8 && Math.abs(z + 125) < 0.8) return 'swing';
  if (Math.abs(x - 186.7) < 0.8 && Math.abs(z + 87.7) < 0.8) return 'vent';
}

export function crossingStone(ps: PropSet, kind: CrossingStone, h: number, w: number): void {
  const stone = ps.stone;
  if (kind === 'swing') {
    // The water-worn nose is an inclined slab. Its cleaner shoulders show
    // through the dark crust on the foot; an old oak root grips the split.
    stone.loft(
      [
        [-0.32, w * 1.25, w * 0.9, 0, 0],
        [h * 0.12, w * 1.18, w * 0.87, 0, 0.03],
        [h * 0.4, w * 0.82, w * 0.58, -w * 0.1, 0.04],
        [h * 0.66, w * 0.62, w * 0.45, -w * 0.22, 0.02],
        [h * 0.77, w * 0.4, w * 0.32, -w * 0.4, 0.08],
        [h * 0.81, w * 0.12, w * 0.2, -w * 0.48, 0.09],
      ],
      7,
      { color: 0x334862, colorTop: 0x91a8ba, flat: true, plain: true },
    );
    const root = { color: 0x654734, colorTop: 0xc49468 };
    ps.wood.sweep(
      [
        [w * 1.62, -0.23, w * 0.44, 0.13],
        [w * 0.94, h * 0.13, w * 0.49, 0.28],
        [w * 0.56, h * 0.32, w * 0.55, 0.34],
        [w * 0.3, h * 0.54, w * 0.45, 0.3],
        [-w * 0.04, h * 0.71, w * 0.33, 0.2],
        [-w * 0.36, h * 0.78, w * 0.15, 0.105],
        [-w * 0.53, h * 0.74, 0.03, 0.045],
      ],
      8,
      root,
      0.69,
    );
    ps.wood.sweep(
      [
        [w * 0.58, h * 0.31, w * 0.54, 0.22],
        [w * 0.7, h * 0.18, w * 0.76, 0.17],
        [w * 0.64, h * 0.07, w * 1.15, 0.12],
        [w * 0.15, -0.18, w * 1.56, 0.04],
      ],
      6,
      root,
      0.62,
    );
    return;
  }

  // Air has scoured a hollow between two tilted blades of the same bed.
  // They grow from one foot and taper at different heights.
  stone.loft(
    [
      [-0.36, w * 1.2, w * 0.91, 0, 0],
      [h * 0.12, w * 1.14, w * 0.88, 0.03, 0],
      [h * 0.28, w * 0.74, w * 0.64, w * 0.13, 0],
      [h * 0.32, w * 0.52, w * 0.45, w * 0.2, 0],
    ],
    8,
    { color: 0x485472, colorTop: 0x8794b3, flat: true, plain: true },
  );
  for (const side of [-1, 1]) {
    stone.sweep(
      [
        [side * w * 0.48, h * 0.13, 0, w * 0.58],
        [side * w * 0.64, h * 0.31, w * 0.04, w * 0.49],
        [side * w * 0.67, h * 0.48, w * 0.14, w * 0.35],
        [side * w * 0.5, h * 0.61, w * 0.19, w * (side < 0 ? 0.31 : 0.4)],
        [
          side < 0 ? -w * 0.04 : w * 0.42,
          h * (side < 0 ? 0.69 : 0.79),
          w * 0.25,
          w * (side < 0 ? 0.25 : 0.33),
        ],
        [
          side < 0 ? w * 0.48 : w * 0.18,
          h * (side < 0 ? 0.72 : 0.93),
          w * 0.32,
          w * (side < 0 ? 0.18 : 0.23),
        ],
        [side < 0 ? w * 0.53 : -w * 0.21, h * (side < 0 ? 0.71 : 1.0), w * 0.35, w * 0.11],
      ],
      7,
      {
        color: side < 0 ? 0x526686 : 0x606887,
        colorTop: side < 0 ? 0xa3aec6 : 0xb3a4bf,
        flat: true,
        plain: true,
      },
      0.64,
    );
  }
}
