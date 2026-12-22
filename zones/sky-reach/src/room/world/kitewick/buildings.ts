import type { Group } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { drapes, frontage, plaster, rear, threshold, trim } from './homes.ts';
import type { Trade } from './homes.ts';
import { planeGrip } from './tools.ts';
import { blockPlane, furnish, shoe, stock } from './atelier.ts';
import { PI, P, SIDES, V, brass, beam, redwood, hemp, boards, bell, bake, ease } from './craft.ts';
import type { Pose } from './craft.ts';

/** A recessed window with a wide wooden sill, painted shutters and a lit
 * lintel. The wall plane is Z=0, the reveal faces +Z. */
function windowBay(b: MeshBuilder, w: number, h: number, trim: number, lit: boolean): void {
  b.box(w + 0.18, h + 0.2, 0.06, beam, 0, 0, 0.045);
  b.box(w - 0.14, h - 0.14, 0.03, {
    color: lit ? [0xda6230, 0xffd289] : [0x713a4b, 0xe0875a], emissive: lit ? 0.92 : 0.1, ao: [0.42, 1], kind: 4,
  }, 0, 0, 0.09);
  const casing = detail(b, 'throughMid');
  for (const s of SIDES) {
    b.box(0.1, h + 0.15, 0.2, redwood, s * (w / 2 - 0.04), 0, 0.1);
    b.box(w + 0.22, 0.115, 0.3, beam, 0, s * h / 2, 0.14);
    b.box(0.044, h - 0.08, 0.054, { color: P.oak }, s * w / 6, 0, 0.139);
    const shutter = detail(b, 'near');
    b.push().translate(s * (w / 2 + 0.08), 0, 0.2).rotateY(-s * 0.37);
    b.box(w * 0.22, h, 0.08, { color: trim, ao: [0.86, 0.64] }, s * w * 0.11, 0, 0);
    for (const d of SIDES) b.box(w * 0.24, 0.08, 0.12, redwood, s * w * 0.116, d * h * 0.34, 0.01);
    b.pop();
    shutter();
  }
  b.box(w, 0.06, 0.06, beam, 0, h * 0.12, 0.135);
  b.box(w + 0.38, 0.085, 0.52, redwood, 0, -h / 2 - 0.09, 0.2);
  casing();
}

/** Overlapping cedar shingles with edge wear. The lip at each course
 * catches the light and the raised ends of the rafters hold the roll. */
function tiles(b: MeshBuilder, length: number, depth: number, color: number, seed: number): void {
  const rng = new Rng(seed);
  const n = Math.ceil(length / 0.445);
  const step = length / n;
  b.box(length + 0.18, 0.18, depth, { color, ao: 0.6 }, length / 2, -0.095, 0);
  const tile = detail(b, 'near');
  for (let j = 0; j < n; j++) {
    const a = j * step;
    let z = -depth / 2;
    while (z < depth / 2 - 0.001) {
      const z1 = Math.min(depth / 2, z + (z === -depth / 2 && j % 2 === 0 ? 0.235 : rng.range(0.39, 0.49)));
      const x = a + step + rng.range(0.015, 0.082);
      const shade = rng.range(0.86, 1);
      b.quad(V(a, 0.026, z), V(a, 0.026, z1 - 0.006), V(x, 0.072, z1 - 0.006), V(x, 0.072, z),
        { color, ao: [shade * 0.78, shade] });
      b.quad(V(x, 0.009, z), V(x, 0.072, z), V(x, 0.072, z1 - 0.006), V(x, 0.009, z1 - 0.006),
        { color, ao: [0.48, 0.8] });
      z = z1;
    }
  }
  tile();
}

/** A roof's two planes are collidable all the way to the eaves. */
function roof(k: Kit, w: number, d: number, h: number, rise: number, color: number, yaw: number): void {
  const b = k.b, grade = Math.atan2(rise, w / 2);
  const length = Math.hypot(w / 2, rise) + 0.61;
  for (const s of SIDES) {
    // No negative scales, as they would reverse triangle winding in the batch.
    b.push().translate(0, h + rise, 0).rotateY(s === 1 ? 0 : PI).rotateZ(-grade);
    tiles(b, length, d + 1, color, Math.floor(w * 340 + d * 128 + s * 187));
    for (const f of SIDES) {
      b.box(length + 0.38, 0.24, 0.2, beam, length / 2, 0, f * (d / 2 + 0.51));
      b.box(length + 0.45, 0.08, 0.22, { color: P.sail }, length / 2, 0.11, f * (d / 2 + 0.51));
    }
    b.box(0.18, 0.22, d + 1.42, beam, length, -0.09, 0);
    b.pop();
    const p = k.world(s * (Math.cos(grade) * length / 2 - 0.044 * Math.sin(grade)),
      h + rise - length * Math.sin(grade) / 2 - 0.044 * Math.cos(grade), 0);
    k.solids.push({ x: p.x, y: p.y, z: p.z, hx: length / 2, hy: 0.105, hz: d / 2 + 0.48,
      yaw, roll: -s * grade, surface: 'wood' });
  }
  b.box(0.28, 0.29, d + 1.88, redwood, 0, h + rise + 0.08, 0);
  for (const s of SIDES) {
    b.push().rotateY(s === 1 ? 0 : PI).translate(0, h, d / 2);
    b.tri(V(-w / 2, 0, 0), V(w / 2, 0, 0), V(0, rise, 0), { color: [P.chalk, P.sail], ao: [1, 0.7] });
    b.boxOn(0.18, rise + 0.32, 0.17, redwood, 0, 0, 0.09);
    const trim = detail(b, 'throughMid');
    b.torus(0.445, 0.085, 5, 12, brass, 0, 0.79, 0.21);
    b.cyl(0.15, 0.15, 0.47, 6, brass, 0, rise, 0.82);
    trim();
    b.pop();
  }
}

/** One wide plane on the drying loft, its high wall toward the evening sun. */
function lean(k: Kit, w: number, d: number, h: number, rise: number, color: number, yaw: number): void {
  const b = k.b, grade = -Math.atan2(rise, w), length = Math.hypot(w, rise);
  for (const s of SIDES) {
    const z = s * (d / 2 - 0.06);
    b.tri(V(-w / 2, h + rise, z), V(-w / 2, h, z), V(w / 2, h, z), { color: [P.chalk, P.amber] }, true);
    b.boxOn(0.19, rise, 0.19, beam, -w / 2 + 0.07, h, z);
    b.boxOn(0.14, rise / 2, 0.16, redwood, 0, h, z);
  }
  b.boxOn(0.16, rise, d, { color: [P.chalk, P.sail] }, -w / 2 + 0.084, h, 0);
  b.push().translate(0, h + rise / 2, 0).rotateZ(grade);
  b.push().translate(-length / 2 - 0.49, 0, 0);
  tiles(b, length + 1.08, d + 1, color, 337);
  b.pop();
  for (const s of SIDES) {
    b.box(length + 1.42, 0.27, 0.24, beam, 0, -0.06, s * (d / 2 + 0.5));
    b.box(length + 1.5, 0.064, 0.257, brass, 0, 0.076, s * (d / 2 + 0.5));
    b.box(0.16, 0.3, d + 1.32, beam, s * (length / 2 + 0.53), -0.052, 0);
  }
  b.pop();
  const p = k.world(0, h + rise / 2 - 0.05, 0);
  k.solids.push({ x: p.x, y: p.y, z: p.z, hx: length / 2 + 0.52, hy: 0.12, hz: d / 2 + 0.47, yaw, roll: grade, surface: 'wood' });
}

export function house(k: Kit, x: number, z: number, yaw: number, w: number, d: number, h: number, color: number, rise: number,
  trade: Trade, shape: 'gable' | 'cross' | 'shed' = 'gable'): void {
  k.at(x, 0, z, yaw);
  const b = k.b;
  b.boxOn(w - 0.23, h, d - 0.23, plaster(trade));
  k.solid(0, h / 2, 0, w / 2, h / 2, d / 2);
  const floors = h > 5 ? 2 : 1;
  for (const s of SIDES) {
    const eaves = detail(b, 'throughMid');
    for (const t of SIDES) {
      b.boxOn(0.27, h + 0.05, 0.27, beam, s * (w / 2 - 0.1), 0, t * (d / 2 - 0.1));
      b.beam(V(s * (w / 2 - 0.11), h - 1.15, t * d / 2), V(s * (w / 2 + 0.34), h - 0.08, t * (d / 2 + 0.24)), 0.15, beam);
    }
    eaves();
    b.push().rotateY(s === 1 ? 0 : PI).translate(0, 0, d / 2 - 0.11);
    b.box(w, 0.34, 0.22, redwood, 0, 0.2, 0);
    if (s === 1) frontage(b, trade, w, h, rise);
    else rear(b, trade, w, h, rise);
    for (let j = 0; j < floors; j++) {
      const y = h * j / floors;
      b.box(w + 0.12, 0.26, 0.26, beam, 0, h * (j + 1) / floors - 0.13, 0);
      if (trade === 'fans' && s === 1 && j === 1) continue;
      for (const t of SIDES) {
        if (j === 0 && t === -1 && s === 1) {
          b.push().translate(-w * 0.22, 0, 0);
          b.boxOn(1.49, 2.44, 0.24, beam);
          const door = detail(b, 'throughMid');
          for (let q = 0; q < 7; q++) b.boxOn(0.171, 2.22, 0.075, { color: trim(trade), grain: 'y', ao: [0.53, 1] }, (q - 3) * 0.18, 0, 0.15);
          b.sphere(0.082, 6, 4, brass, 0.43, 1.1, 0.21);
          door();
          threshold(b, trade);
          b.pop();
        } else {
          b.push().translate(t * w * 0.216, y + h * 0.52 / floors, 0);
          const width = Math.min(w * .247, 1.5);
          windowBay(b, width, 1.39, trim(trade), s * t < 0 || j > 0 || trade === 'post');
          drapes(b, width, 1.39, trade, .45 + .27 * s * t);
          b.pop();
        }
      }
      b.boxOn(0.18, h / floors, 0.21, redwood, 0, y, 0);
    }
    b.pop();
    b.push().rotateY(s * PI / 2).translate(0, 0, w / 2 - 0.11);
    for (let j = 0; j < floors; j++) {
      const head = h * (j + 1) / floors;
      b.box(d, 0.22, 0.25, beam, 0, head - 0.13, 0);
      b.push().translate(0, head - h * 0.48 / floors, 0);
      const width = Math.min(d * .38, 1.6);
      windowBay(b, width, 1.44, trim(trade), s === 1);
      drapes(b, width, 1.44, trade, j ? .79 : .293);
      b.pop();
      const bracing = detail(b, 'throughMid');
      for (const t of SIDES) b.beam(V(t * (d / 2 - 0.1), head - 1.42, 0.07), V(t * 0.79, head, 0.07), 0.12, beam);
      bracing();
    }
    b.pop();
  }
  const lamp = detail(b, 'near');
  k.lantern(-0.32, 2.24, d / 2 + 0.44, 1.23);
  b.beam(V(-0.32, 2.58, d / 2 - 0.07), V(-0.32, 2.58, d / 2 + 0.54), 0.062, beam);
  lamp();
  if (shape === 'cross') {
    k.at(x, 0, z, yaw + PI / 2);
    roof(k, d, w, h, rise, color, yaw + PI / 2);
  } else if (shape === 'shed') lean(k, w, d, h, rise, color, yaw);
  else roof(k, w, d, h, rise, color, yaw);
}

function glyph(b: MeshBuilder, letter: 'T' | 'A' | 'M'): void {
  const stroke = (x: number, y: number, tx: number, ty: number) => {
    const l = Math.hypot(tx - x, ty - y);
    b.push().translate((x + tx) / 2, (y + ty) / 2, 0).rotateZ(Math.atan2(ty - y, tx - x));
    b.box(l + 0.09, 0.16, 0.085, { color: [P.sail, P.ivory] });
    b.pop();
  };
  if (letter === 'T') {
    stroke(-0.42, 1, 0.42, 1);
    stroke(0, 0, 0, 1);
  } else if (letter === 'A') {
    for (const s of SIDES) stroke(s * 0.4, 0, 0, 1);
    stroke(-0.24, 0.41, 0.24, 0.41);
  } else {
    for (const s of SIDES) {
      stroke(s * 0.39, 0, s * 0.39, 1);
      stroke(s * 0.39, 1, 0, 0.38);
    }
  }
}

/** A board-shaped hanging shop sign. */
function nameBoard(b: MeshBuilder): void {
  b.box(2.65, 0.92, 0.15, beam);
  for (const s of SIDES) {
    b.pole(V(s * 1.06, 0.36, 0), V(s * 1.06, 0.85, 0), 0.037, 6, hemp);
    b.push().translate(s * 1.3, 0, 0).rotateX(PI / 2);
    b.cyl(0.46, 0.46, 0.15, 10, redwood, 0, -0.075, 0);
    b.pop();
    b.torus(0.21, 0.039, 5, 10, brass, s * 1.35, 0, 0.095);
    b.box(2.72, 0.066, 0.18, brass, 0, s * 0.44, 0);
  }
  b.push().translate(-0.65, -0.32, 0.1).scale(0.63);
  glyph(b, 'T');
  b.translate(1, 0, 0);
  glyph(b, 'A');
  b.translate(1.06, 0, 0);
  glyph(b, 'M');
  b.pop();
}

function blank(b: MeshBuilder, color: number): void {
  const profile = [[-1.17, 0.11, 0.15], [-0.99, 0.018, 0.28], [-0.63, 0, 0.33], [0.68, 0, 0.32],
    [1.02, 0.085, 0.26], [1.26, 0.22, 0.055]];
  for (let i = 1; i < profile.length; i++) {
    const [x, y, r] = profile[i - 1], [x1, y1, r1] = profile[i];
    b.quad(V(x, y, r), V(x1, y1, r1), V(x1, y1, -r1), V(x, y, -r), { color: i % 2 ? color : P.sail }, true);
    for (const s of SIDES) {
      b.beam(V(x, y - 0.03, r * s), V(x1, y1 - 0.03, r1 * s), 0.064, brass);
      b.beam(V(x, y + 0.004, r * s * 0.66), V(x1, y1 + 0.004, r1 * s * 0.66), 0.042, redwood);
    }
  }
}

function workshop(k: Kit): void {
  const b = k.b;
  // The short and long legs pair up at the vice under the heavy end of the table.
  const z = 1.38;
  furnish(k, z);
  b.box(3.68, 0.16, 0.98, redwood, 0, 0.84, z);
  b.box(3.74, 0.09, 1.02, { color: 0xda9560, grain: true }, 0, 0.939, z);
  for (const s of SIDES) {
    for (const d of SIDES) b.boxOn(0.17, 0.8, 0.17, beam, s * 1.55, 0, z + d * 0.34);
    b.box(3.23, 0.13, 0.12, redwood, 0, 0.24, z + s * 0.34);
    b.box(0.33, 0.26, 0.22, brass, s * 1.55, 0.85, z + 0.45);
  }
  k.solid(0, 0.49, z, 1.82, 0.49, 0.48);
  b.push().translate(0, 0.984, z);
  stock(b);
  b.pop();
  // Even at a steep angle the shavings have a rolled edge and their own shadow.
  const rng = new Rng(1902);
  for (let i = 0; i < 16; i++) {
    const x = rng.range(-1.48, 1.48);
    const onTable = i < 6;
    const edge = [-0.4, 0.45, -0.42, -0.4, -0.44, 0.467];
    b.push().translate(x, (onTable ? 0.99 : 0) + 0.04, z + (onTable ? edge[i] : rng.range(0.52, 0.93))).rotateY(rng.range(0, 5));
    for (let j = 0; j < 8; j++) {
      const a = PI * j / 4;
      const f = (a: number, z: number) => V(0.045 * Math.sin(a), 0.039 * Math.cos(a), z + a * 0.012);
      b.quad(f(a, 0), f(a + PI / 4, 0), f(a + PI / 4, 0.052), f(a, 0.052), { color: P.ivory }, true);
    }
    b.pop();
  }
  // A dipping row of board moulds on the slatted wall.
  for (let j = 0; j < 5; j++) {
    const x = -2.86 + j * 1.37, y = 1.54 + (j % 2) * 0.38;
    b.box(0.16, 2.97, 0.11, redwood, x, 1.77, -3.923);
    for (const lift of [-0.72, 0.81]) {
      b.box(0.134, 0.109, 0.44, beam, x, y + lift, -3.753);
      b.box(0.51, 0.12, 0.14, brass, x, y + lift, -3.626);
    }
    b.push().translate(x, y, -3.53).rotateZ(1.47).rotateX(PI / 2);
    blank(b, [P.red, P.sail, P.plum, P.green, P.cedar][j]);
    shoe(b, j);
    b.pop();
  }
  b.box(7.1, 0.16, 0.49, beam, 0, 0.33, -3.6);
  b.box(7.1, 0.12, 0.3, beam, 0, 3.21, -3.74);
}

export function tam(parent: Group, k: Kit): Pose {
  const b = k.b;
  k.at(-15, 0, -7);
  const height = 4.8, width = 8, depth = 8, offset = -0.87;
  // The work loft doubles as an arrival deck. The wide open east bay
  // admits sunlight from the horizon once the side blind reefs.
  b.push().translate(0, height, offset);
  boards(b, width, depth, 1916, true, 0.3);
  b.pop();
  k.solid(0, height - 0.16, offset, 4, 0.16, 4);
  b.box(7.96, 4.5, 0.22, { color: [0xad6241, 0xf1b778], ao: [0.65, 1] }, 0, 2.25, -4.1);
  b.box(0.23, 4.5, 6.98, beam, -3.85, 2.25, -0.66);
  k.solid(0, 2.25, -4.1, 4, 2.25, 0.11);
  k.solid(-3.85, 2.25, -0.66, 0.115, 2.25, 3.49);
  const siding = detail(b, 'near');
  for (let j = 0; j < 21; j++) {
    b.push().translate(-3.7, j * 0.21, -0.66).rotateZ(0.14);
    b.boxOn(0.065, 0.202, 6.9, { color: j % 3 ? P.cedar : 0xad6040, ao: [0.99, 0.63] });
    b.pop();
    b.box(7.78, 0.035, 0.05, { color: P.oak }, 0, j * 0.21, -3.965);
  }
  siding();
  for (const s of SIDES) {
    // The street meets the counter diagonally from Maren's stall. Set the
    // east support back behind Tam and cantilever the roof over the street.
    // There is no post for an arriving board to snag or a blind wall beside
    // the counter when someone looks down from the square.
    for (const z of [-4.06, s > 0 ? -0.66 : 2.73]) {
      b.boxOn(0.33, 4.61, 0.33, beam, 3.75 * s, 0, z);
      b.boxOn(0.38, 0.24, 0.38, brass, 3.75 * s, 0.57, z);
      b.beam(V(3.75 * s, 3, z), V(2.53 * s, 4.44, z), 0.21, redwood);
      if (s === 1) k.solid(3.75, 2.3, z, 0.16, 2.3, 0.16);
    }
    if (s < 0) {
      b.box(1.53, 3.99, 0.22, { color: [P.cedar, P.chalk] }, -3.06, 2, 2.7);
      k.solid(-3.06, 2, 2.7, 0.765, 2, 0.11);
      b.push().translate(-3.06, 1.88, 2.82);
      windowBay(b, 1.17, 1.59, P.red, true);
      b.pop();
      b.boxOn(0.23, 4.36, 0.36, redwood, -2.26, 0, 2.8);
      b.beam(V(-2.26, 2.35, 2.81), V(-1.23, 3.52, 2.81), 0.17, brass);
    } else {
      b.beam(V(3.75, 2.37, -0.66), V(3.75, 4.33, 2.84), 0.29, beam);
      b.beam(V(3.75, 2.37, -0.66), V(2.79, 4.33, 1.72), 0.18, redwood);
      for (const end of SIDES) {
        b.box(0.39, 0.16, 0.39, brass, 3.75, 2.34 + end * 0.21, -0.66);
        b.pole(V(3.67, 4.32, 1.31 + end * .85), V(3.67, 3.6, 1.31 + end * .85), .021, 6, hemp);
      }
      b.push().translate(3.67, 3.58, 1.31).rotateY(-PI * .5).rotateX(PI * .45);
      blank(b, P.red);
      b.pop();
    }
    b.box(0.24, 0.51, 8.18, beam, s * 3.87, 4.38, offset);
    b.box(8.14, 0.47, 0.29, redwood, 0, 4.35, offset + s * 3.89);
    b.box(8.23, 0.13, 0.3, brass, 0, 4.66, offset + s * 3.89);
    k.lantern(2.14 * s, 3.11, 3.22, 1.47);
    b.pole(V(2.14 * s, 3.30, 3.22), V(2.14 * s, 4.2, 3.22), 0.05, 5, hemp);
  }
  for (let j = -2; j <= 2; j++) b.box(0.18, 0.38, 8.1, beam, j * 1.21, 4.42, offset);
  b.box(7.44, 0.35, 0.33, beam, 0, 3.54, 2.76);
  const room = detail(b, 'near');
  b.push().translate(0, 3.77, 3.27);
  nameBoard(b);
  b.pop();
  workshop(k);
  room();
  const tool = new Kit();
  blockPlane(tool.b);
  const plane = bake(parent, tool, 'Tam • block plane', false);
  const bellKit = new Kit();
  bell(bellKit.b, 0, -0.4, 0, 0.46);
  const shopBell = bake(parent, bellKit, 'Tam • door chime');
  shopBell.position.set(-13.23, 3.41, -4);
  return (time, f, wind) => {
    planeGrip(time, f, plane.position);
    plane.position.x += 0.12;
    plane.position.y -= 0.14;
    plane.rotation.z = PI * 2 * ease(0.52, 0.63, f);
    shopBell.rotation.z = wind * 0.075 * Math.sin(time * 3.42) + Math.sin(f * PI) * Math.sin(time * 8) * 0.58;
  };
}
