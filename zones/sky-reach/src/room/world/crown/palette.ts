import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';

export const brass: Paint = { color: [0xa15531,0xf3ad50], kind: KIND.metal };
export const gilt: Paint = { color: [0xc8893f,0xffdf93], kind: KIND.metal };
export const edge: Paint = { color: [0x845136,0xcb8649], kind: KIND.metal };
export const iron: Paint = { color: [0x1d2034,0x35405a], kind: KIND.metal };
export const black: Paint = { color: [0x161629,0x2b2940], kind: KIND.metal };
export const patina: Paint = { color: [0x223546,0x426e70], kind: KIND.metal };
export const sea: Paint = { color: [0x356361,0x5a9383], kind: KIND.metal };
export const ivory: Paint = { color: [0xb7a197,0xf0dfbf], finish:26 };
export const sky: Paint = { color: [0x377687,0x8be5e2], kind: KIND.glow, emissive:0.791 };
export const clear: Paint = { color:[0x71efeb,0xc6fff8], kind:KIND.glow, emissive:1.127 };
export const sun: Paint = { color:[0xe58231,0xffdc78], kind:KIND.glow, emissive:1.24 };
export const coal: Paint = { color: [0x231b36,0x4f4764], kind: KIND.rock, ao:[0.586,0.997] };
export const slate: Paint = { color: [0x514963,0x888199], kind: KIND.rock, ao:[0.619,0.956], jitter:0.034 };
export const chalk: Paint = { color: [0x876c7c,0xc8b5ac], kind: KIND.rock, ao:[0.685,0.967], jitter:0.027 };
