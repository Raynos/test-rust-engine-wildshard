import type { Group, Mesh } from 'three';
import { hexRgb } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { BoardPatch } from '../../game/data/journey.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone, ZoneCtx } from '../zone.ts';
import { P, PI, SIDES, V, beam, brass, ease, hemp, panel, redwood } from './craft.ts';

export const badgeColor = { orchard: 0x829633, courier: 0xdc3631, gull: 0xfff5d9 };
const indigo = 0x3f4063;
const mast = V(-4.076, 0, -4.302);

/** Ilse's fabric is wound around a cedar spindle with gold selvedge. The
 * same bolt turns up on Bartleby's rack if the shipment comes through. */
export function clothBolt(b: MeshBuilder, color: number, size = 1): void {
  b.push().scale(size).rotateZ(-PI / 2);
  b.cyl(0.143, 0.143, 1.116, 13, { color, sss: 0.27, finish: 16 }, 0, -0.558, 0);
  b.cyl(0.054, 0.054, 1.226, 10, redwood, 0, -0.613, 0);
  const close = detail(b, 'near');
  for (const s of SIDES) {
    b.cyl(0.148, 0.148, 0.037, 13, { color: P.gold, finish: 16 }, 0, 0.496 * s - 0.017, 0, true);
    b.cyl(0.146, 0.146, 0.013, 13, { color: P.ivory, finish: 16 }, 0, 0.451 * s - 0.006, 0, true);
    b.ring(0.149, 0.013, 4, 11, hemp, 0, 0.297 * s, 0);
    // A rolled cross section peeks through between spindle and rim.
    b.ring(0.092, 0.009, 4, 11, { color: P.sail }, 0, 0.558 * s, 0);
  }
  close();
  b.pop();
}

export function signalMast(k: Kit): void {
  const b = k.b;
  b.push().translate(mast.x, 0, mast.z);
  b.cyl(0.059, 0.121, 6.327, 7, redwood);
  b.cyl(0.153, 0.17, 0.377, 8, beam, 0, 1.007, 0);
  b.cyl(0.097, 0.107, 0.19, 7, brass, 0, 6.173, 0);
  b.blob(0.143, 0.159, 0.143, 0, brass, 0, 6.397, 0);
  b.box(0.669, 0.079, 0.098, beam, -0.203, 6.099, 0);
  b.cyl(0.018, 0.018, 4.858, 5, hemp, -0.427, 1.222, 0);
  b.pole(V(-0.427, 1.232, 0), V(0, 1.12, 0), 0.032, 5, hemp);
  const close = detail(b, 'near');
  b.torus(0.081, 0.024, 4, 9, brass, -0.427, 6.038, 0);
  for (let i = 0; i < 4; i++) b.cyl(0.129, 0.131, 0.052, 7, hemp, 0, 1.413 + i * 0.057, 0);
  b.pop();
  close();
}

function cargo(k: Kit): void {
  const b = k.b;
  b.push().translate(-2.28, 0.894, -4.8).rotateY(0.3);
  for (const [y, z, color] of [[0.139, -0.161, indigo], [0.139, 0.154, P.ivory], [0.39, 0, 0x4a8a8e]]) {
    b.push().translate(0, y, z);
    clothBolt(b, color);
    b.pop();
  }
  for (const s of SIDES) {
    const x = 0.331 * s;
    for (const t of SIDES) {
      const knee = V(x, 0.218, 0.307 * t);
      b.beam(V(x, -0.413, 0.482 * t), knee, 0.049, hemp);
      b.beam(knee, V(x, 0.521, t * 0.091), 0.049, hemp);
    }
    b.beam(V(x, 0.521, -0.091), V(x, 0.521, 0.091), 0.052, hemp);
  }
  b.pop();
}

/** The white pennant runs down the outer halyard during the raid.
 * A crew helped on the crossing hoists the player's own coloured patch. */
export function ferryShipment(z: Zone, ferry: Group): void {
  const load = z.piece(cargo);
  load.name = 'Ilse • three bolts for the market';
  ferry.add(load);
  const patch: number[] = [];
  const field: number[] = [];
  const flag = z.piece(({ cloth: c }) => {
    const knots = (i: number, v: number) => {
      const t = i / 18;
      const wave = Math.sin(t * 8.104 + v * 0.519) * t;
      return V(-t * 1.037 + 0.321 * wave, -0.338 * t * t + v * (0.527 - t * 0.346) + 0.072 * wave, 1.882 * t);
    };
    for (let i = 0; i < 18; i++) {
      for (let j = 0; j < 8; j++) {
        const badge = i >= 3 && i < 8 && j >= 2 && j < 6;
        const edge = i === 0 || j === 0 || j === 7;
        if (!edge) (badge ? patch : field).push(c.vertexCount);
        const a = 1 - j / 4, b = 1 - (j + 1) / 4;
        panel(c, knots(i, a), knots(i + 1, a), knots(i + 1, b), knots(i, b), edge ? P.gold : 0xfff5d9,
          i / 21, (i + 1) / 21, 0.807);
      }
    }
  });
  flag.name = 'White signal • lower for distress';
  flag.position.set(mast.x - 0.426, 5.447, mast.z);
  ferry.add(flag);
  const colors = (flag.children[0] as Mesh).geometry.getAttribute('color');
  let lastBody = -1, lastBadge = -1, raised = 1;
  const dye = (ids: number[], tint: number) => {
    const [r, g, b] = hexRgb(tint);
    for (const id of ids) for (let j = 0; j < 4; j++) colors.setXYZ(id + j, r, g, b);
    colors.needsUpdate = true;
  };
  function animate(dt: number, { rpg }: ZoneCtx) {
    const status = rpg.ferry.status;
    load.visible = status === 'waiting' || status === 'at_risk';
    const target = status === 'at_risk' || status === 'lost' ? 0 : 1;
    raised = dt === 0 ? target : Math.min(1, Math.max(0, raised + (target === 1 ? dt : -dt) * 0.849));
    const u = ease(0, 1, raised);
    flag.position.y = 1.72 + 3.727 * u;
    flag.scale.set(0.24 + u * 0.76, 0.58 + u * 0.42, 0.37 + u * 0.63);
    const rescued = rpg.flag('ferry_crew_rescued') || status === 'saved';
    const choice: BoardPatch | null = rpg.boardPatch;
    const body = raised < 0.091 ? P.red : rescued ? indigo : 0xfff5d9;
    const emblem = rescued ? choice ? badgeColor[choice] : P.sail : body;
    if (body !== lastBody) dye(field, body);
    if (emblem !== lastBadge) dye(patch, emblem);
    lastBody = body;
    lastBadge = emblem;
  }
  z.onBind.push((ctx) => animate(0, ctx));
  z.ticks.push(animate);
}
