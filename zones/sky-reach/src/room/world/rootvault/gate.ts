import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, V, hemp, stay } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { basalt, brass, chalk, cool, gold, jade, oxblood, stone } from './palette.ts';
import { lodestar } from './stonework.ts';

/** Outer drum at the surface. The broken coping is low in places, so a
 * lining of darker inset masonry meets the open side of the well. */
export function parapet(b: MeshBuilder, height: number, sector: number): void {
  const y = height * 0.5 + 0.33;
  b.boxOn(0.785, y + 0.987, 5.542, basalt, 0, -1.119, 0);
  const mid = detail(b, 'throughMid');
  const width = 5.582 / 4;
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * width;
    const chip = (i + 5*sector) % 7 === 3;
    b.boxOn(0.91, y + 0.386, width - 0.018, i % 3 ? stone : basalt, 0, -0.509, z);
    if (!chip) b.boxOn(0.973, 0.166, width - 0.036, chalk, 0, y - 0.135, z);
    else b.boxOn(0.814, 0.057, width - 0.071, jade, 0, y - 0.131, z);
  }
  b.box(0.891, 0.043, 5.491, brass, 0, y - 0.237, 0);
  mid();
  const fine = detail(b, 'near');
  b.box(0.941, 0.084, 5.491, jade, 0, y - 0.214, 0);
  b.box(0.954, 0.034, 5.507, brass, 0, y - 0.214, 0);
  for (const s of SIDES) {
    b.push().translate(s*0.464, y - 0.503, 0).rotateY(s*PI/2);
    for (let i = 0; i < 4; i++) {
      b.push().translate((i - 1.5)*width, 0, 0).rotateZ(PI/4);
      b.box(0.244, 0.244, 0.045, basalt);
      b.box(0.139, 0.139, 0.068, sector % 5 === 1 && i === 0 ? cool : gold);
      b.pop();
    }
    b.pop();
  }
  fine();
}

export function vaultSign(k: Kit): void {
  const b = k.b;
  b.push().rotateY(PI);
  b.box(3.341, 0.682, 0.218, oxblood, 0, 6.316, 0);
  b.box(3.216, 0.593, 0.237, jade, 0, 6.317, 0);
  const mid = detail(b, 'throughMid');
  for (const s of SIDES) {
    const x = s*1.316;
    b.pole(V(x, 6.562, 0), V(s*1.57, 8.347, 0), 0.046, 6, hemp);
    b.torus(0.114, 0.037, 4, 7, gold, x, 6.667, 0);
    b.box(3.571, 0.093, 0.278, gold, 0, 6.315 + s*0.377, 0);
    b.push().rotateY(s > 0 ? 0 : PI).translate(0, 6.305, 0.126);
    caption(b, 'ROOTVAULT', 0.347, 2.386, {color:0xffe7b5});
    b.pop();
    k.lantern(-s*1.452, 5.506, 0, 1.176, 0x91ebdc);
    b.pole(V(s*1.452, 5.562, 0), V(s*1.452, 5.99, 0), 0.034, 6, jade);
    stay(b, V(1.66*s, 6.66, 0), V(2.44*s, 7.151, 0.623), 0.205, 0.035, hemp, 5);
    b.box(0.139, 0.692, 0.296, brass, s*1.452, 6.316, 0);
  }
  mid();
  const close = detail(b, 'near');
  for (const s of SIDES) for (const side of SIDES) {
    b.push().translate(side*1.452, 6.31, 0.149*s).rotateY(s < 0 ? PI : 0);
    lodestar(b, 0.204);
    b.pop();
  }
  close();
  b.pop();
}
