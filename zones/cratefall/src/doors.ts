// The ways into the four halls and out again, where the room has them: one touches a lift, a cage or a gate, and stands somewhere else.
import type { Zone } from '@engine2/sdk';
import { ARENA, HALL_GLAZING, LOCKS, LOCKS_OUTFALL as OUTFALL, VAULT, VAULT_PORTAL, WORKINGS, WORKINGS_MOUTH as MOUTH } from './room/world/layout.ts';
import { TITAN_YARD } from './room/world/east.ts';
import { ARRIVE, LIFT3, R1 as LOCK, R3 as DOCK } from './room/world/locks-build.ts';
import { HOIST, LIFT_X, R1 as WINDING, R3 as CROWN } from './room/world/workings-build.ts';

type Point = readonly [number, number, number];
/** The room's yaw 0 looks to +z, a door's to -z. */
const room = (yaw: number): number => yaw + Math.PI;

/** The paving before the vault's lift lies this much over the land. */
const PORCH = .62;

export function doors(winds: Zone['winds'], top: (x: number, z: number) => number): void {
  const on = (x: number, z: number): Point => [x, top(x, z), z], out = (name: string, at: Point, reach: number, to: Point, facing: number): void => winds.door(name, { at, reach, to, facing, out: true });

  { const { x, y } = VAULT, up = 16, P = VAULT_PORTAL, porch = (x: number): Point => [x, top(x, P.z) + PORCH, P.z], back = porch(P.x - 4), away = room(-Math.PI / 2);
    winds.door('the Training Vault', { at: porch(P.x + .5), reach: 4, to: [x, y, 69], facing: room(Math.PI) });
    out('the vault’s landing', [x, y, 74.5], 3, back, away); out('the examination hall’s lift', [x, y + up, -83.5], 3.2, back, away); }

  { const { x, y } = LOCKS, back: Point = [OUTFALL.x, OUTFALL.sill, OUTFALL.z + 3.2];
    winds.door('the culvert', { at: [OUTFALL.x, OUTFALL.sill, OUTFALL.z + 1.2], reach: 2.6, to: [x + ARRIVE.x, y, ARRIVE.z], facing: room(ARRIVE.yaw) });
    out('the culvert’s foot', [x + ARRIVE.x, y, LOCK.z0 + .9], 2.2, back, room(0)); out('the dock’s cage', [x + LIFT3.x, y + DOCK.floor, LIFT3.z + .7], 3, back, room(0)); }

  { const { x, y } = WORKINGS, back: Point = [LIFT_X + 2, MOUTH.y, MOUTH.z], away = room(Math.PI / 2), gallery = y + WINDING.gallery;
    winds.door('the cliff mouth', { at: [LIFT_X + .9, MOUTH.y, MOUTH.z], reach: 3.4, to: [x, y, 95], facing: room(Math.PI) });
    out('the winding room’s cage', [x, y, 96.6], 2.6, back, away); out('the Crown’s cage', [x, y + CROWN.y, 7.9], 3, back, away);
    // The hoist up to the gallery runs once its counterweight is laid, and there is nobody to lay it: it takes one up and down like the cages.
    winds.door('the hoist', { at: [x + HOIST.x, y, HOIST.z], reach: 2.2, to: [x + HOIST.x, gallery, WINDING.galleryZ - 1.6], facing: 0 });
    out('the hoist’s head', [x + HOIST.x, gallery, WINDING.galleryZ - 1.6], 2, [x + HOIST.x, y, HOIST.z + HOIST.half + 2], room(0)); }

  { const { x, y, z } = ARENA, wall = HALL_GLAZING.wall, Y = TITAN_YARD, s = Math.sin(Y.yaw), c = Math.cos(Y.yaw), far = Y.side / 2 + 7;
    winds.door('the Titan’s Arena', { at: on(Y.x - s * (Y.side / 2 - 5), Y.z - c * (Y.side / 2 - 5)), reach: 4.5, to: [x, y, z + wall + 8.5], facing: room(Math.PI) });
    out('the arena’s landing', [x, y, z + wall + 14], 3.2, on(Y.x + s * far, Y.z + c * far), room(Y.yaw)); }
}
