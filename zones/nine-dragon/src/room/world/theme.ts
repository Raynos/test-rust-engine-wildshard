// Per-level art direction. Ink washes are blue-grey; cinnabar and gold leaf are the only pigments;
// neon is the only saturated light.
import { rgb } from './geo.ts';
import type { RGB } from './geo.ts';

export interface Theme {
  walls: RGB[];
  plaster: RGB;
  timber: RGB;
  roof: RGB;
  cinnabar: RGB;
  gold: RGB;
  stone: RGB;
  ground: RGB;
  metal: RGB;
  dark: RGB;
  cloth: RGB[];
  foliage: RGB;
  /** neon palette, weighted */
  neon: (readonly [RGB, number])[];
  lantern: RGB;
  litFrac: number;
  /** fraction of lots that become: [tenement, shophouse, pillar] */
  mix: [number, number, number];
  /** building height range for tenements (m) */
  hRange: [number, number];
  signDensity: number;
  // atmosphere
  fog: number;
  fogDensity: number;
  sky: number;
  groundLight: number;
  key: number;
  /** sky screen: zenith, horizon, glow colours and style id */
  skyTop: number;
  skyHorizon: number;
  skyGlow: number;
  skyStyle: number;
  /** 0 = stone slabs, 1 = square tiles */
  paving: number;
}

export const NEON = {
  magenta: rgb(0xff2a7a),
  cyan: rgb(0x22e0ff),
  amber: rgb(0xffa630),
  jade: rgb(0x2dffa8),
  violet: rgb(0x9b5cff),
  red: rgb(0xff3a26),
  white: rgb(0xdff2ff),
  gold: rgb(0xffd060),
};

const base: Theme = {
  walls: [rgb(0x74849b), rgb(0x5d6d84), rgb(0x8793a6), rgb(0x4d5b72), rgb(0x969fad), rgb(0x66768a), rgb(0x8a8f96)],
  plaster: rgb(0xb9bdbf),
  timber: rgb(0x4a2f2a),
  roof: rgb(0x2c3648),
  cinnabar: rgb(0xb5382a),
  gold: rgb(0xd0a850),
  stone: rgb(0x8b97a8),
  ground: rgb(0x3d4960),
  metal: rgb(0x4a5568),
  dark: rgb(0x1a2130),
  cloth: [rgb(0xb5382a), rgb(0x2f4a78), rgb(0xc9b48a), rgb(0x3b6b66), rgb(0x8a8f9a)],
  foliage: rgb(0x2f4f55),
  neon: [[NEON.magenta, 3], [NEON.cyan, 3], [NEON.amber, 2.5], [NEON.red, 2], [NEON.jade, 1.2], [NEON.violet, 1], [NEON.white, 0.6]],
  lantern: rgb(0xff5a2c),
  litFrac: 0.3,
  mix: [0.62, 0.3, 0.08],
  hRange: [10, 46],
  signDensity: 1,
  fog: 0x2c3c60,
  fogDensity: 0.0062,
  sky: 0x53698f,
  groundLight: 0x1b2338,
  key: 0x7f9ac6,
  skyTop: 0x0a1634,
  skyHorizon: 0x3a568a,
  skyGlow: 0xe0a888,
  skyStyle: 0,
  paving: 0,
};

const T = (o: Partial<Theme>): Theme => ({ ...base, ...o });

export const THEMES: Record<number, Theme> = {
  1: T({ // The Sump: black water, oil lamps, rot
    walls: [rgb(0x3c4654), rgb(0x2f3946), rgb(0x4a5360), rgb(0x39424a), rgb(0x55584f)],
    ground: rgb(0x3d4650), stone: rgb(0x566070), litFrac: 0.16, mix: [0.55, 0.35, 0.1], hRange: [8, 30],
    neon: [[NEON.jade, 3], [NEON.amber, 3], [NEON.red, 2], [NEON.cyan, 1]],
    fog: 0x1e2e38, fogDensity: 0.009, sky: 0x4e6e7c, groundLight: 0x18262e, key: 0x55868c,
    skyTop: 0x05090c, skyHorizon: 0x10202a, skyGlow: 0x1f5a4c, skyStyle: 4, signDensity: 0.55,
  }),
  2: T({ // Rust Foundry: furnace orange under soot
    walls: [rgb(0x5a4a44), rgb(0x4a3f3c), rgb(0x6a5a50), rgb(0x3e3a3e), rgb(0x75604e)],
    ground: rgb(0x4a4446), stone: rgb(0x6a6466), metal: rgb(0x5a4a40), litFrac: 0.2, mix: [0.6, 0.12, 0.28], hRange: [12, 50],
    neon: [[NEON.amber, 4], [NEON.red, 3], [NEON.gold, 2], [NEON.cyan, 0.8]],
    fog: 0x3a2a26, fogDensity: 0.0095, sky: 0x8a6048, groundLight: 0x2a1614, key: 0xc07848,
    skyTop: 0x120a08, skyHorizon: 0x3a1c10, skyGlow: 0xff7a30, skyStyle: 3, signDensity: 0.6, paving: 1,
  }),
  3: T({ // Ghost Alleys: dead panels, joss paper, sickly jade
    walls: [rgb(0x4d5a5e), rgb(0x3f4c52), rgb(0x5d686a), rgb(0x364248), rgb(0x6a6f68)],
    ground: rgb(0x48545a), litFrac: 0.14, mix: [0.6, 0.34, 0.06], hRange: [9, 40],
    neon: [[NEON.jade, 4], [NEON.red, 2.5], [NEON.violet, 1.5], [NEON.white, 0.8]],
    fog: 0x24383a, fogDensity: 0.0105, sky: 0x4a7068, groundLight: 0x101c1e, key: 0x4f8478,
    skyTop: 0x060c0e, skyHorizon: 0x163028, skyGlow: 0x2dffa8, skyStyle: 2, lantern: rgb(0xe8f0e0), signDensity: 0.7,
  }),
  4: T({ // Lantern Market: the loudest neon in the stack
    litFrac: 0.42, mix: [0.66, 0.26, 0.08], hRange: [10, 44],
    neon: [[NEON.magenta, 4], [NEON.amber, 3.5], [NEON.cyan, 3], [NEON.red, 2.5], [NEON.violet, 2], [NEON.jade, 1.5]],
    fog: 0x3c3a66, fogDensity: 0.0075, sky: 0x7a78b0, groundLight: 0x241c3c, key: 0x8a86c8,
    skyTop: 0x140f30, skyHorizon: 0x4a3a78, skyGlow: 0xff7ab0, skyStyle: 1, signDensity: 1.5,
  }),
  5: T({}),
  6: T({ // Teahouse Terraces: warm dusk, more timber and roofs
    walls: [rgb(0x8a8f9a), rgb(0x77808f), rgb(0x9a9a98), rgb(0x66707f), rgb(0xa39f94)],
    litFrac: 0.38, mix: [0.42, 0.52, 0.06], hRange: [9, 36],
    neon: [[NEON.amber, 4], [NEON.red, 2.5], [NEON.gold, 2.5], [NEON.cyan, 1.5], [NEON.magenta, 1.2]],
    fog: 0x5a5a78, fogDensity: 0.0066, sky: 0xa894a8, groundLight: 0x2c2838, key: 0xd0a890,
    skyTop: 0x2a2a58, skyHorizon: 0xb07a78, skyGlow: 0xffc890, skyStyle: 5, signDensity: 0.9,
  }),
  7: T({ // Rail City: steel, cyan signals, pale dawn screens
    walls: [rgb(0x6a7888), rgb(0x56667a), rgb(0x7f8c9c), rgb(0x485868), rgb(0x8c98a4)],
    metal: rgb(0x55657a), litFrac: 0.3, mix: [0.6, 0.12, 0.28], hRange: [14, 50],
    neon: [[NEON.cyan, 4.5], [NEON.white, 2], [NEON.amber, 2], [NEON.magenta, 1.5], [NEON.red, 1.2]],
    fog: 0x466478, fogDensity: 0.0068, sky: 0x86a8c0, groundLight: 0x1e2c3c, key: 0x9cc0d8,
    skyTop: 0x1a3048, skyHorizon: 0x7aa6bc, skyGlow: 0xc8f0ff, skyStyle: 6, signDensity: 1.0, paving: 1,
  }),
  8: T({ // Cloud Pavilions: clean, pale, rich
    walls: [rgb(0x9aa6b6), rgb(0xaab4c0), rgb(0x8896a8), rgb(0xb8bec6), rgb(0x7c8a9e)],
    plaster: rgb(0xd0d4d6), stone: rgb(0xb0b8c4), ground: rgb(0x8490a2), litFrac: 0.3, mix: [0.38, 0.5, 0.12], hRange: [8, 40],
    neon: [[NEON.white, 3], [NEON.cyan, 3], [NEON.violet, 2.5], [NEON.gold, 2], [NEON.magenta, 1]],
    fog: 0x5a6a98, fogDensity: 0.006, sky: 0x98a8d8, groundLight: 0x28304c, key: 0xb0bce8,
    skyTop: 0x0c1238, skyHorizon: 0x4a58a0, skyGlow: 0xb0a0ff, skyStyle: 7, signDensity: 0.6, paving: 1,
  }),
  9: T({ // The Crown: storm-lit antenna forest under real sky
    walls: [rgb(0x566070), rgb(0x48525f), rgb(0x66707c), rgb(0x3c4652), rgb(0x747a82)],
    ground: rgb(0x525c6a), litFrac: 0.18, mix: [0.5, 0.2, 0.3], hRange: [6, 30],
    neon: [[NEON.red, 4], [NEON.cyan, 2.5], [NEON.white, 2], [NEON.violet, 1.5]],
    fog: 0x34405a, fogDensity: 0.0085, sky: 0x6878a0, groundLight: 0x161c2c, key: 0x8090c0,
    skyTop: 0x0a0e1c, skyHorizon: 0x3a4666, skyGlow: 0x9ab0ff, skyStyle: 8, signDensity: 0.5,
  }),
};
