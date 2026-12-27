// The walls, windows and light of the three houses that were held (held-rooms.ts builds what is in them). In a file
// that imports nothing, because rooms.ts needs them the moment it is read, and held-rooms.ts needs rooms.ts.
import type { RoomDef } from './rooms.ts';

export const HOTEL: Omit<RoomDef, 'build'> = {
  wall: 0xc4c4a6, dado: 0x2f6656, trim: 0x6a3a22, curtain: 0xb4c8dc, floor: 0x83593c, ceiling: 0x8a6a4c, beams: 0x5e3826, rail: 1.0, boards: 'clap', sides: 'all', open: [-4.6, -7.7],
  back: [{ x: -3.4, y: 4.9, w: 1.1, h: 1.2 }, { x: 3.0, y: 4.9, w: 1.1, h: 1.2 }],
  way: 0.4,
  flue: [2.5, -5.75],
  fill: [0.8, 0.62],
  worn: { curtain: undefined, wall: 0x8a8470, dado: 0x5c4a3c, trim: 0x54443a, floor: 0x73604c, ceiling: 0x6e5e4c, fill: [0.42, 0.42] },
  mending: { curtain: undefined, wall: 0x9c967a, dado: 0x66483a, floor: 0x7a5c44, fill: [0.7, 0.56] },
};

export const BANK: Omit<RoomDef, 'build'> = {
  wall: 0xc2b79a, dado: 0x2f5270, trim: 0x5a3220, curtain: 0x2f6656, floor: 0x7a5a42, ceiling: 0x9a8a70, beams: 0x5a3826, rail: 1.05, boards: 'clap', sides: 'all',
  way: -0.8,
  flue: [4.02, -5.98],
  fill: [0.74, 0.5],
  worn: { curtain: undefined, wall: 0x8c8572, dado: 0x4e504c, trim: 0x4e4036, floor: 0x6a5a4a, ceiling: 0x786c5a, fill: [0.4, 0.36] },
  mending: { curtain: undefined, wall: 0x9a927c, trim: 0x54382a, floor: 0x72584a, fill: [0.44, 0.44] },
};

export const ASSAY: Omit<RoomDef, 'build'> = {
  wall: 0xa89468, dado: 0x5e4630, trim: 0x2f5a44, floor: 0x6a5038, ceiling: 0x7a6044, rail: 1.0, boards: 'batten', sides: 'all',
  way: 1.2,
  flue: [-2.95, -7.05],
  fill: [0.7, 0.46],
  worn: { wall: 0x7e7460, dado: 0x4e4438, trim: 0x46504a, floor: 0x5e5244, ceiling: 0x5e5444, fill: [0.42, 0.36] },
  mending: { wall: 0x948460, trim: 0x3a5648, fill: [0.66, 0.44] },
};
