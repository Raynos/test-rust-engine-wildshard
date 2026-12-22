import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';

export const oxblood: Paint = { color: [0x62404a, 0xa2553b], grain: true, ao: [0.659, 0.983] };
export const cedar: Paint = { color: [0x9a5843, 0xe5965d], grain: true };
export const moss: Paint = { color: [0x235159, 0x419683], grain: true };
export const steel: Paint = { color: [0x231e37, 0x5c4e66], kind: KIND.metal };
export const gold: Paint = { color: [0xab5933, 0xf8b659], kind: KIND.metal };
export const brass: Paint = { color: [0xb87747, 0xffda89], kind: KIND.metal };
export const jade: Paint = { color: [0x1b414f, 0x33686c], kind: KIND.metal };
export const stone: Paint = { color: [0x735667, 0xba8978], kind: KIND.rock, ao: [0.659, 0.936] };
export const basalt: Paint = { color: [0x382a45, 0x635375], kind: KIND.rock, ao: [0.684, 0.942] };
export const chalk: Paint = { color: [0xb98067, 0xebbd8e], kind: KIND.rock, ao: [0.699, 0.937] };
export const bark: Paint = { color: [0x573244, 0xa65b3c], grain: true, ao: [0.673, 0.948] };
export const cool: Paint = { color: [0x348caa, 0x99f4ef], kind: KIND.glow, emissive: 0.933 };
export const warm: Paint = { color: [0xe6772c, 0xffdc76], kind: KIND.glow, emissive: 1.294 };
