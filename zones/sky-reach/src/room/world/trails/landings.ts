import type { Vector3 } from 'three';
import type { Island } from '../island.ts';
import type { Kit } from '../kit.ts';
import { V, beam, brass, redwood } from '../kitewick/craft.ts';
import { contact } from './contact.ts';

export interface BridgeFit {
  sag?: number;
  banks: [Island, Island];
  aprons?: [number, number];
}

/** Bearing heights measured across the two full-width planks. At the
 * Harrowmere end the old line goes right through the wall. A timber arch
 * there carries the deck over the lip. The Orchard approach stays level
 * until the last pylon, leaving the low road open beneath the centre. */
export function fitSpan(from: Island, to: Island, a: Vector3, c: Vector3): BridgeFit {
  const fit: BridgeFit = { banks: [from, to] };
  switch (from.def.id + '-' + to.def.id) {
    case 'westgate-orchard1':
      a.y += .21;
      break;
    case 'orchard1-kitewick':
      c.y += .337;
      fit.sag = .644;
      break;
    case 'goatfell-millstone':
      a.y += .604;
      break;
    case 'lanternwood-sunnock':
      c.y += .478;
      break;
    case 'anchorhold-harrowmere':
      a.y += 1.998;
      c.y += .362;
      fit.sag = -.604;
      break;
    case 'brackenfold-eastwatch':
      a.y += .22;
      c.y += .84;
      fit.sag = .85;
      fit.aprons = [2.6, 4.8];
      break;
    case 'eastgate-eastwatch':
      c.y += .59;
      fit.sag = .7;
      fit.aprons = [1.5, 3.7];
      break;
    case 'harrowmere-gullsrest':
      a.y += 1.04;
      fit.sag = -.72;
      break;
    case 'gullsrest-thornlea':
      a.y += .73;
      break;
  }
  return fit;
}

export function approach(k: Kit, bank: Island, start: Vector3, end: Vector3, width: number,
  verts: number[], idx: number[], apron?: number) {
  const ground = contact(bank);
  const { x, z } = bank.def;
  const axis = start.clone().sub(end).setY(0).normalize();
  const side = V(-axis.z, 0, axis.x);
  const run = apron ?? (bank.def.id === 'anchorhold' ? 5.468 : bank.def.id === 'harrowmere' ? 7.57 :
    bank.def.id === 'goatfell' ? 2.32 : 1.428);
  const out = start.clone().addScaledVector(axis, run);
  // Tuck the lower edge into the bank across the width of the lane.
  const toe = (s: number) => ground(out.x - x + s * side.x, out.z - z + s * side.z) ?? start.y;
  out.y = Math.min(toe(0), toe(-.651), toe(.651)) - .043;
  // The meadow climbs diagonally to the bridge. Catch the cross slope
  // on a level cap before the ramp. Otherwise the slow uphill drift
  // carries a traveller straight past the opening in the handrope.
  if (bank.def.id === 'harrowmere') {
    const cap = start.clone().addScaledVector(axis, 2.54);
    plankRamp(k, start, cap, axis, side, width, verts, idx);
    start = cap;
  }
  plankRamp(k, start, out, axis, side, width, verts, idx);
}

function plankRamp(k: Kit, start: Vector3, out: Vector3, axis: Vector3, side: Vector3,
  width: number, verts: number[], idx: number[]) {
  const half = width / 2 + .05;
  const at = (f: number, s: number) => start.clone().lerp(out, f).addScaledVector(side, s);
  const row = verts.length / 3;
  for (const v of [at(0, -half), at(0, half), at(1, -half), at(1, half)]) verts.push(v.x, v.y, v.z);
  idx.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);

  const b = k.b, len = start.distanceTo(out), n = Math.ceil(len / .414);
  const yaw = Math.atan2(axis.x, axis.z);
  const pitch = Math.asin((out.y - start.y) / len);
  b.push().translate(start.x, start.y, start.z).rotateY(yaw).rotateX(-pitch);
  for (let j = 0; j < n; j++) {
    const d = (j + .5) * len / n;
    b.box(width + .119, .134, len / n - .013, j % 3 ? redwood : beam, 0, -.067, d);
    for (const s of [-1, 1]) b.cyl(.032, .039, .011, 5, brass, s * (half - .231), 0, d);
  }
  for (const s of [-1, 1]) b.box(.264, .297, len, beam, s * (half - .194), -.256, len / 2);
  b.pop();
}
