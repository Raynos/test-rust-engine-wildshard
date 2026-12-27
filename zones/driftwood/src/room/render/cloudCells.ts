// Written by tools/sky/bake-clouds.ts with public/tex/cumulus.webp: each cloud's rectangle in the atlas. Do not edit.

import type { CloudCell } from './cloudField.ts';

export const CLOUD_CELLS: CloudCell[] = [
  { kind: 'heap', u0: 0.03662, v0: 0.00244, u1: 0.46338, v1: 0.27881, aspect: 1.54417 },
  { kind: 'heap', u0: 0.50684, v0: 0.00244, u1: 0.99316, v1: 0.27881, aspect: 1.75972 },
  { kind: 'heap', u0: 0.06787, v0: 0.28369, u1: 0.43213, v1: 0.56006, aspect: 1.31802 },
  { kind: 'heap', u0: 0.50244, v0: 0.28369, u1: 0.99756, v1: 0.55566, aspect: 1.82047 },
  { kind: 'bank', u0: 0.04834, v0: 0.56396, u1: 0.70166, v1: 0.74854, aspect: 3.53968 },
  { kind: 'tower', u0: 0.75586, v0: 0.56494, u1: 0.99414, v1: 0.84131, aspect: 0.86219 },
  { kind: 'bank', u0: 0.05615, v0: 0.75098, u1: 0.44385, v1: 0.87402, aspect: 3.15079 },
  { kind: 'puff', u0: 0.11279, v0: 0.87598, u1: 0.38721, v1: 0.99902, aspect: 2.23016 },
  { kind: 'puff', u0: 0.5293, v0: 0.84521, u1: 0.7207, v1: 0.99854, aspect: 1.24841 },
  { kind: 'puff', u0: 0.79346, v0: 0.84521, u1: 0.95654, v1: 0.99854, aspect: 1.06369 },
];
