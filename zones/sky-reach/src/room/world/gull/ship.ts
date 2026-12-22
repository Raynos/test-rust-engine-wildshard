import type { Object3D, Vector3 } from 'three';
import { lineCoil, hammock, winch, gangwayRail, belay, grating } from './waist.ts';
import { carronade, DECK_GUNS, ROW, roundShot, powder } from './battery.ts';
import { spars } from './spars.ts';
import { detail } from '../artDistance.ts';
import { sternCastle } from './castle.ts';
import { prow } from './prow.ts';
import { forecastle } from './forecastle.ts';
import { body, halfW } from './body.ts';
import { C } from '../kit.ts';
import type { Kit } from '../kit.ts';
import { V } from '../kitewick/craft.ts';
import { floor, ramp, PLANKS } from './deck.ts';
import { castingRoom } from './casting.ts';
import { foundry } from './foundry.ts';
import { liftChambers } from './lift.ts';
import { galleries, rails } from './frames.ts';
import { hatchFrame } from './louvers.ts';
import { louverRing } from './vent.ts';
import { yardCatch } from './yard.ts';
import type { Zone } from '../zone.ts';

const HULL: [number, number] = [0x4c3246, 0x9a5c50];
/** Deck heights, stern to bow. */
export const HOLD_Y = -11;
export const GUN_Y = -5.5;
export const MAIN_Y = 0;
export const RIG_Y = 13;

const RISERS = [
  { width: 19, z: -8.2, bottom: GUN_Y },
  { width: 26.5, z: -30.2, bottom: HOLD_Y },
];
const localFoot = V(0, 0, 0);

/** The character controller sweeps the rider's movement, not the ship's.
 * Between steps a drifting bulkhead can overtake a falling rider. Resolve
 * that small overlap on the exposed face before the next sweep. A rider
 * on the ramp itself is already above this band. */
export function clearGullRisers(hull: Object3D, feet: Vector3, radius: number): void {
  if (feet.y > hull.position.y || feet.y < hull.position.y + HOLD_Y - .3 ||
      feet.distanceToSquared(hull.position) > 40 * 40) return;
  const at = hull.worldToLocal(localFoot.copy(feet));
  for (const { width, z, bottom } of RISERS) {
    const clear = z - .25 - radius - .02;
    if (at.y < bottom - .3 || at.y > bottom + 5.5 - .72 ||
        Math.abs(at.x) > width / 2 || at.z <= clear || at.z > z + .25) continue;
    at.z = clear;
    feet.copy(hull.localToWorld(at));
    return;
  }
}

/**
 * The jump stage each side of the main deck: where it stands along her, how high (just over the
 * gunwale), and how far it runs out over the side.
 */
export const STAGE_Z0 = 10.03;
export const STAGE_Z1 = 12.3;
const STAGE_X0 = 7;
export const STAGE_TOP = MAIN_Y + 1.32;
export const STAGE_OUT = 13.2;

/**
 * The jump stage on side `s`: a gangway up the inside of the bulwark to a staging that runs out
 * over the side. It is how you leave her on a board. (Built as wide as her other gangways: the
 * character controller will not start up a ramp barely wider than she is.)
 */
function jumpStage(k: Kit, s: number): void {
  const b = k.b;
  const wood: [number, number] = [0x7a5040, 0xb07850];
  const zc = (STAGE_Z0 + STAGE_Z1) / 2;
  const d = STAGE_Z1 - STAGE_Z0;
  const xin = s * STAGE_X0;
  const xout = s * STAGE_OUT;
  const len = STAGE_OUT - STAGE_X0;
  // up from the deck, at the pitch of the stairs between her decks
  ramp(k, s * 8.1, 2.2, STAGE_Z0 - 1.8, MAIN_Y, STAGE_Z0, STAGE_TOP);
  // the staging: planks laid athwart, a frame under them, trestle legs inboard
  const n = 6;
  for (let i = 0; i < n; i++) {
    b.box(len, 0.12, d / n - 0.04, { color: PLANKS[(i * 3 + 1) % PLANKS.length], ao: 0.95, jitter: 0.06 }, (xin + xout) / 2, STAGE_TOP - 0.06, STAGE_Z0 + (i + 0.5) * (d / n));
  }
  for (const zz of [STAGE_Z0 + 0.12, STAGE_Z1 - 0.12]) b.box(len, 0.2, 0.2, { color: wood }, (xin + xout) / 2, STAGE_TOP - 0.22, zz);
  for (let x = STAGE_X0 + 0.5; x < STAGE_OUT; x += 1.4) b.box(0.2, 0.16, d, { color: [0x5e3a30, 0x8a5a44] }, s * x, STAGE_TOP - 0.2, zc);
  for (const zz of [STAGE_Z0 + 0.14, STAGE_Z1 - 0.14]) b.box(0.2, STAGE_TOP - 0.3, 0.2, { color: wood, ao: [0.7, 1] }, s * (STAGE_X0 + 0.14), (STAGE_TOP - 0.3) / 2, zz);
  b.box(0.16, 0.22, d + 0.08, { color: [0xd8a23a, 0xffe090], kind: 7 }, s * (STAGE_OUT - 0.04), STAGE_TOP - 0.07, zc);
  k.walk.box(len, 0.3, d, { color: 0 }, (xin + xout) / 2, STAGE_TOP - 0.15, zc);
  // braces from the hull under it; iron stanchions and a rope along its forward edge
  for (const zz of [STAGE_Z0 + 0.3, STAGE_Z1 - 0.3]) {
    b.beam(V(s * 9.9, STAGE_TOP - 2.4, zz), V(s * (STAGE_OUT - 0.7), STAGE_TOP - 0.3, zz), 0.16, { color: wood });
  }
  gangwayRail(k, s, STAGE_TOP, STAGE_Z1 - 0.1, STAGE_OUT - 0.12, d);
}

/** A heap of plunder: coin, a chest, a few things that catch the light. */
function dressGull(k: Kit): void {
  const b = k.b;
  galleries(k);

  const surface = detail(b, 'throughMid');
  // ── main deck ──
  grating(k, 0, MAIN_Y, 15.5, 4.4, 4.4);
  grating(k, 0, MAIN_Y, 0.2, 3.4, 2.6);
  winch(k);
  lineCoil(k, 3.2, MAIN_Y, 41, 0.6);
  lineCoil(k, -7.6, MAIN_Y, 22, 0.55);
  lineCoil(k, -4.37, MAIN_Y, 40.65, 0.5);
  lineCoil(k, -2.6, MAIN_Y, -5.4, 0.55);
  // rail lanterns on short iron posts
  for (const s of [-1, 1]) {
    for (const zz of [-4, 16.5, 24, 38]) {
      const x = s * (halfW(zz) - 0.35);
      b.cyl(0.06, 0.08, 1.9, 5, { color: C.iron, kind: 7 }, x, MAIN_Y + 1.15, zz);
      b.beam(V(x, MAIN_Y + 3.0, zz), V(x - s * 0.7, MAIN_Y + 3.0, zz), 0.07, { color: C.iron, kind: 7 });
      k.lantern(x - s * 0.7, MAIN_Y + 2.8, zz, 1.5);
    }
    belay(b, s);
    const shot = detail(b, 'near');
    roundShot(k, s * 6.6, MAIN_Y, 15.4);
    roundShot(k, s * 5.539, MAIN_Y, 37.5);
    shot();
  }
  surface();
  // Beyond the approach, the hull and hatch roof conceal the aisles.
  const stores = detail(b, 'near');
  // more cargo lashed down
  k.at(7, MAIN_Y, 30.5, 0.2).crate(1.1).crate(0.8, 0.1, 1.1, 0.1, 0.5).barrel(-1.1, 0, 0.3);
  k.at(-6.8, MAIN_Y, -1.5, 1.3).crate(1.0).sack(0.9, 0, 0.5, 1.1).sack(0.7, 0.35, 0.3, 1.0);
  k.at(0, 0, 0, 0);

  // ── gun deck ──
  for (const s of [-1, 1]) {
    k.at(0, 0, 0, 0);
    for (const zz of [-23.8, -19.2, -14.8]) roundShot(k, s * 5.9, GUN_Y, zz);
    k.at(s * 11.2, GUN_Y, -27, s * 0.3).barrel().barrel(0.9, 0, 0.3).barrel(0.4, 0.95, 0.15, 0.85).crate(0.9, -0.3, 0, 1.4, 0.3);
    k.at(0, 0, 0, 0);
    powder(k, s);
    hammock(k, s);
  }
  k.at(0, 0, 0, 0);
  grating(k, 0, GUN_Y, -26.2, 3, 2.2);
  lineCoil(k, 4.2, GUN_Y, -28.4, 0.5);

  // ── the hold: cargo down the aisles under the gallery, plunder by the forge ──
  for (const s of [-1, 1]) {
    k.at(s * 11.4, HOLD_Y, -40, s * 0.2).crate(1.4).crate(1.1, 0.1, 1.4, 0.1, 0.4).crate(1.0, 1.5, 0, 0.3, 0.2).barrel(-1.3, 0, 0.6).sack(0.3, 0, 1.6, 1.2);
    k.at(s * 11.3, HOLD_Y, -46.5, -s * 0.3).barrel().barrel(0.9, 0, 0.2).barrel(0.45, 0.95, 0.1, 0.85).crate(1.2, 0.2, 0, 1.6, 0.6).crate(0.9, 0.3, 1.2, 1.6, 0.2);
    k.at(s * 11.5, HOLD_Y, -52.5, s * 0.5).crate(1.5).crate(1.2, 0.1, 1.5, 0.2, 0.7).sack(-1.2, 0, 0.4, 1.3).sack(-1.0, 0, -0.6, 1.1);
    k.at(0, 0, 0, 0);
    k.solid(s * 11.6, HOLD_Y + 1, -46, 1.4, 1.2, 8, 'wood');
    // an iron cage or two: the Gull takes prisoners (and goats)
    b.box(1.8, 0.14, 1.8, { color: C.iron, kind: 7 }, s * 11.6, HOLD_Y + 0.07, -34.4);
    b.box(1.8, 0.14, 1.8, { color: C.iron, kind: 7 }, s * 11.6, HOLD_Y + 2.0, -34.4);
    for (let i = 0; i < 5; i++) for (const e of [-0.85, 0.85]) {
      b.box(0.07, 2, 0.07, { color: [0x4a3c48, 0x8a7480], kind: 7 }, s * 11.6 - 0.85 + i * 0.425, HOLD_Y + 1, -34.4 + e);
      b.box(0.07, 2, 0.07, { color: [0x4a3c48, 0x8a7480], kind: 7 }, s * 11.6 + e, HOLD_Y + 1, -34.4 - 0.85 + i * 0.425);
    }
  }
  louverRing(k);
  stores();
  hatchFrame(k);
  const house = detail(b, 'near');
  foundry(k);
  castingRoom(k);
  house();
  sternCastle(k);
}

export function buildGull(z: Zone) {
  return z.mover('cinder_gull', (k) => {
    const b = k.b;
    // ── the hull ──
    body(k);
    liftChambers(k);

    // ── decks ──
    floor(k, -13, 13, -62, -30, HOLD_Y, true);
    floor(k, -9.5, 9.5, -24, -8, GUN_Y, true);
    floor(k, -13, 13, -30, -24, GUN_Y, true);
    floor(k, -9.5, 9.5, -8, 44, MAIN_Y);
    // risers where one deck drops to the next
    for (const { width, z, bottom } of RISERS) {
      b.box(width, 5.5, .5, { color: HULL, jitter: .04 }, 0, bottom + 2.75, z);
      k.walk.box(width, 5.5, .5, { color: 0 }, 0, bottom + 2.75, z);
    }
    // stairs down, deck to deck
    ramp(k, 0, 4.6, -8, MAIN_Y, -15.5, GUN_Y, true);
    ramp(k, 0, 4.6, -30, GUN_Y, -37.5, HOLD_Y, true);
    // bulwarks
    rails(k, halfW, -62, -30, HOLD_Y);
    rails(k, halfW, -30, -24, GUN_Y);
    rails(k, halfW, -24, -8, GUN_Y);
    rails(k, halfW, -8, 30, MAIN_Y);
    rails(k, halfW, 30, 42, MAIN_Y);
    rails(k, halfW, 42, 53, MAIN_Y);

    // ── masts, sails, and the kite deck slung between the foremasts ──
    spars(k);
    forecastle(k);
    // two gangways down from the kite deck to the main deck, one each side
    ramp(k, -5.2, 2.4, 20, RIG_Y, -3, MAIN_Y);
    ramp(k, 5.2, 2.4, 20, RIG_Y, -3, MAIN_Y);

    yardCatch(k);

    // the jump stages, one each side of the main deck
    for (const s of [-1, 1]) jumpStage(k, s);

    prow(k);

    const wares = detail(b, 'near');
    // ── things on the decks ──
    for (const s of [-1, 1]) {
      for (const zz of ROW) carronade(k, s, GUN_Y, zz);
      for (const zz of DECK_GUNS) carronade(k, s, MAIN_Y, zz);
    }
    k.at(-6.4, MAIN_Y, 40, 0.4).crate(1).crate(0.8, 1.1, 0, 0.3, 0.3).barrel(-0.4, 0, 1.2);
    k.at(6.2, MAIN_Y, -5.6, 1.2).barrel().barrel(0.9, 0, 0.2, 0.85).crate(0.7, 0.2, 0, -1.0, 0.5);
    k.at(-7.2, GUN_Y, -9.6, 0).barrel().barrel(0.85, 0, 0.3).barrel(0.4, 0.95, 0.15, 0.8);
    k.at(10.4, HOLD_Y, -33, 0.3).crate(1.3).crate(1.0, 1.4, 0, 0.2, 0.5).crate(0.9, 0.3, 1.3, 0.3, 0.2).sack(-1.2, 0, 0.6, 1.2);
    k.at(-10.4, HOLD_Y, -34, -0.4).crate(1.2).crate(1.0, -1.3, 0, 0.5, 0.2).barrel(0.3, 0, 1.4).barrel(1.2, 0, 1.0, 0.9);
    k.at(-10.8, HOLD_Y, -56, 0.8).crate(1.1).crate(0.9, 0.2, 1.1, 0.2, 0.4);
    k.at(0, 0, 0, 0);
    wares();
    dressGull(k);
    k.solid(0, HOLD_Y + 0.5, -57, 0.9, 0.5, 0.9);
  }, 'wood');
}
