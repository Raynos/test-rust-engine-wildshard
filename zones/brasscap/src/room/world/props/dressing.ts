// What stands along Main Street: where a wall meets bare dirt, on the boardwalks, at the porch ends
// and out over the walk. Everything here is a made model (art/street) in the one draw of the packs
// (field.ts); this file only says what goes where. The buildings are places/brasscap.ts.
import type { Dresser, SignStyle } from '../dress.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import { PIECES } from './packs.ts';
import type { PlaceOpts } from './field.ts';
import { WOOD } from './town.ts';
import { billsOnNail, chalkTally, drunk, trunk } from '../places/used.ts';

const E = Math.PI / 2;
const W = -Math.PI / 2;
const WEST_X = 217.4;
const EAST_X = 238.6;
/** The boardwalk's height over the ground, and how far it comes out (places/porch.ts). */
const FL = 0.34;
const DECK = 2.6;
/** The foundation stands this far out from the wall over it. */
const PLINTH = 0.05;

interface House {
  x: number;
  z: number;
  yaw: number;
  /** Along the front, and front to back. */
  w: number;
  d: number;
}
const at = (x: number, z: number, yaw: number, w: number, d: number): House => ({ x, z, yaw, w, d });
const H = {
  sheriff: at(WEST_X, 58, E, 9, 9),
  hotel: at(WEST_X, 78, E, 11, 11),
  fitch: at(WEST_X, 89.5, E, 8, 9),
  doc: at(WEST_X, 107, E, 8, 8),
  undertaker: at(WEST_X, 118.5, E, 8.5, 9),
  telegraph: at(EAST_X, 52, W, 8, 8),
  bank: at(EAST_X, 61.8, W, 9, 10),
  saloon: at(EAST_X, 75.2, W, 14, 13),
  mercantile: at(EAST_X, 98, W, 11, 11),
  assay: at(EAST_X, 109.6, W, 8, 8),
  depot: at(EAST_X, 121.6, W, 12, 10),
  livery: at(203, 110, E, 12, 14),
};

/** A thing by a house: its place in the house's own frame (x along the front, z out to the street) and its turn. */
class By {
  private d: Dresser;
  private h: House;
  constructor(
    d: Dresser,
    h: House,
  ) { this.d = d; this.h = h;}
  world(lx: number, lz: number): [number, number] {
    const { x, z, yaw } = this.h;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }
  put(name: string, lx: number, lz: number, turn = 0, o: PlaceOpts & { y?: number; s?: number } = {}): void {
    if (!PIECES.has(name)) return;
    const [x, z] = this.world(lx, lz);
    this.d.packs.place(name, x, z, this.h.yaw + turn, o.y === undefined ? undefined : this.floor() + o.y, o.s ?? 1, o);
  }
  /** On top of a thing that stands on the ground at the same spot, `up` metres over that ground. */
  atop(name: string, lx: number, lz: number, up: number, turn = 0): void {
    if (!PIECES.has(name)) return;
    const [x, z] = this.world(lx, lz);
    this.d.packs.place(name, x, z, this.h.yaw + turn, this.d.ground.heightAt(x, z) + up, 1, { bare: true });
  }
  /** Something modelled here, in the house's own frame: the floor its boardwalk stands on at y = 0. */
  model(fn: (m: MeshBuilder) => void): void {
    this.d.place(this.h.x, this.h.z, this.h.yaw, fn, this.floor());
  }
  /** On the boardwalk. */
  deck(name: string, lx: number, lz: number, turn = 0, o: PlaceOpts & { s?: number } = {}): void {
    this.put(name, lx, lz, turn, { ...o, y: FL });
  }
  /**
   * Against a side wall: `s` which side (+1 along +x), `back` how far behind the front, `out` how far
   * the thing's middle stands off the wall. It faces away from the wall.
   */
  side(name: string, s: 1 | -1, back: number, out = 0, turn = 0, o: PlaceOpts & { s?: number } = {}): void {
    this.put(name, s * (this.h.w / 2 + PLINTH + out), -back, (s * Math.PI) / 2 + turn, o);
  }
  /** Paper on the front wall, or on a side wall. */
  bill(name: string, lx: number, y: number, w: number, tilt = 0, out = 0.075): void {
    const [x, z] = this.world(lx, out);
    this.d.packs.pin(name, x, this.floor() + FL + y, z, this.h.yaw, w, tilt);
  }
  sideBill(name: string, s: 1 | -1, back: number, y: number, w: number, tilt = 0): void {
    const [x, z] = this.world(s * (this.h.w / 2 + 0.07), -back);
    this.d.packs.pin(name, x, this.floor() + y, z, this.h.yaw + (s * Math.PI) / 2, w, tilt);
  }
  /** Paper inside, on the back wall of a house with a room (places/rooms.ts), facing the street door. */
  backBill(name: string, lx: number, y: number, w: number, tilt = 0): void {
    const [x, z] = this.world(lx, 0.2 - this.h.d);
    this.d.packs.pin(name, x, this.floor() + FL + y, z, this.h.yaw, w, tilt);
  }
  /** A board hung out over the street's edge from a porch post. */
  blade(lx: number, text: string, sub: string | undefined, st: SignStyle): void {
    this.put('hung_sign', lx, DECK - 0.13, -Math.PI / 2, { y: FL + 2.1, bare: true, print: { text, sub, ...st } });
  }
  private floor(): number {
    return this.d.ground.heightAt(this.h.x, this.h.z);
  }
}

const GOLD: SignStyle = { bg: '#2c2420', ink: '#e8c060', border: '#b8893a' };
const CREAM: SignStyle = { bg: '#e0d2ae', ink: '#4a1c14', border: '#4a1c14' };
const DARKRED: SignStyle = { bg: '#6a1f18', ink: '#f3e2b5', border: '#e9d3a0' };
const TEAL: SignStyle = { bg: '#24484a', ink: '#f0e2bc', border: '#d8c48c' };

export function dressMainStreet(d: Dresser): void {
  const by = Object.fromEntries(Object.entries(H).map(([k, h]) => [k, new By(d, h)])) as Record<keyof typeof H, By>;
  // ------------------------------------------------ the sides, front to back
  // (west row: +1 is north. East row: +1 is south. The footings and the blown sand along a wall are the
  // building's own, places/frontier.ts: these stand in front of them.)
  by.sheriff.side('firewood', -1, 2.4, 0.26);
  by.sheriff.side('barrel_water', -1, 0.62, 0.42);
  by.sheriff.side('wheel_lean', -1, 5.6, 0.28);
  by.sheriff.side('sage', -1, 8.4, 0.5);
  by.sheriff.side('sage', 1, 6.6, 0.45, 1.3);
  by.sheriff.side('weeds', 1, 0.5, 0.25);

  by.hotel.side('barrel_water', 1, 0.6, 0.42);
  // (between the barrel and the tub, and no gap a walker could drop into)
  by.hotel.side('crate_label', 1, 1.56, 0.3, 0.05, { print: 'job-soap' });
  by.hotel.side('tub', 1, 2.6, 0.5);
  by.hotel.side('milk_can', 1, 3.7, 0.28, 0.4);
  by.hotel.side('milk_can', 1, 4.12, 0.34, 1.8);
  by.hotel.side('ladder', 1, 6.2);
  by.hotel.side('crate_low', 1, 7.9, 0.4, 0.1, { print: 'st-peaches' });
  by.hotel.side('weeds', 1, 9.6, 0.25, 2);

  by.fitch.side('wheel_lean', -1, 4.1, 0.3);
  by.fitch.side('sage', -1, 6.4, 0.5, 0.7);
  by.fitch.side('weeds', -1, 0.4, 0.2);
  by.fitch.side('weeds', 1, 1.2, 0.2);

  by.doc.side('barrel_water', 1, 0.6, 0.42);
  by.doc.side('firewood', 1, 3.0, 0.26);
  by.doc.side('sage', 1, 5.4, 0.48, 2.0);

  by.undertaker.side('lumber', -1, 3.2, 0.42);
  by.undertaker.side('shovel', -1, 1.2);
  by.undertaker.side('shovel', -1, 1.58, 0, 0.1);
  by.undertaker.side('weeds', -1, 6.2, 0.25, 1);
  by.undertaker.side('sage', -1, 8.4, 0.5);

  by.telegraph.side('sage', -1, 5.4, 0.48, 0.4);
  by.telegraph.side('barrel_water', -1, 0.6, 0.42);
  by.telegraph.side('coil', -1, 1.7, 0.4);

  by.saloon.side('barrel', 1, 1.0, 0.42, 0, { print: 'st-flour' });
  by.saloon.side('barrel', 1, 1.8, 0.44, 2, { tint: 0.86 });
  by.saloon.side('crate', 1, 2.9, 0.5, 0.1, { s: 0.74, print: 'st-fragile' });
  by.saloon.side('crate_open', 1, 4.0, 0.42, -0.1);
  by.saloon.side('weeds', 1, 6.2, 0.25, 1);
  by.saloon.side('firewood', 1, 8.8, 0.26);
  by.saloon.side('sage', 1, 11.2, 0.5, 1);

  by.mercantile.side('barrow', -1, 2.4, 0.55, Math.PI / 2 + 0.12);
  // (hard up against the crate: with 0.7 m between them a runner sliding along the wall dropped in and stopped)
  by.mercantile.side('sacks', -1, 5.24, 0.66);
  by.mercantile.side('crate', -1, 6.2, 0.5, 0.2, { s: 0.8, print: 'st-merc' });
  by.mercantile.side('crate_low', -1, 7.4, 0.38, -0.06, { print: 'st-nails' });
  by.mercantile.side('sage', -1, 9.6, 0.48, 2.2);
  by.mercantile.side('weeds', -1, 0.5, 0.2);

  by.depot.side('lumber', 1, 2.4, 0.44);
  by.depot.side('crate', 1, 5.0, 0.52, 0, { s: 0.9, print: 'st-rail' });
  by.depot.side('barrel', 1, 6.0, 0.42, 0, { print: 'st-nails' });
  by.depot.side('sage', 1, 8.2, 0.48, 0.6);

  by.livery.side('wheel_lean', 1, 2.2, 0.3);
  by.livery.side('barrow', 1, 4.4, 0.6, Math.PI / 2 - 0.2);
  by.livery.side('ladder', 1, 6.6);
  by.livery.side('sage', 1, 12, 0.5, 0.3);
  by.livery.side('wheel_broken', -1, 4.6, 1.0, 0.7);
  by.livery.side('sage', -1, 7.5, 0.5, 1.2);
  by.livery.put('sacks', -4.2, 0.62, 0);
  by.livery.put('barrel_water', 4.6, 0.5);
  by.livery.put('shovel', 3.7, 0.02);
  // tack out of the barn: a saddle on its rack along the front, the bridle and a collar by the doors
  by.livery.put('saddle_rack', 4.95, 1.95, Math.PI / 2);
  by.livery.atop('saddle', 4.95, 1.95, 1.04, Math.PI / 2);
  by.livery.put('bridle', -3.35, 0.03, 0, { y: 1.95, bare: true });
  by.livery.put('horse_collar', -3.95, 0.03, 0, { y: 1.98, bare: true });
  by.livery.put('pitchfork', 3.05, 0.03, 0.05);
  by.livery.put('crate_low', -5.2, 0.5, 0.04);
  by.livery.atop('horse_blankets', -5.2, 0.5, 0.5, -0.08);
  by.livery.put('weeds', 5.7, 0.2);
  by.livery.put('weeds', -5.6, 0.25, 1);

  // ------------------------------------------------ on the walks
  // what a front has out: against the wall, clear of its door (the doors are in the middle)
  by.hotel.deck('broom', 1.5, 0.02);
  by.mercantile.deck('sack_open', 1.72, 0.34, 0.2);
  by.mercantile.deck('sack', 2.2, 0.32, -0.15, { print: 'st-flour' });
  by.mercantile.deck('sack', 2.72, 0.3, 0.2, { print: 'st-coffee', s: 0.92 });
  by.mercantile.deck('keg', 2.36, 0.72, 0.4);
  by.mercantile.deck('broom', -1.5, 0.02, 0.1);
  // what Quint sells: two crates with their labels to the street, tins stood up on one, seed against the wall
  by.mercantile.deck('crate_label', -2.95, 0.3, 0.06, { print: 'job-peaches' });
  by.mercantile.put('tins', -2.95, 0.3, 0.02, { y: FL + 0.4, bare: true });
  by.mercantile.deck('crate_label', -3.72, 0.31, -0.08, { print: 'job-coffee' });
  by.mercantile.deck('seed_rack', 3.35, 0.02);
  by.assay.deck('pick', -1.2, 0.02);
  by.assay.deck('shovel', -1.65, 0.02, 0.1);
  by.assay.deck('crate_low', 2.9, 0.4, 0.1, { print: 'st-mine' });
  by.assay.deck('keg', 2.2, 0.36, 1);
  by.depot.deck('milk_can', -2.5, 0.3, 0.6);
  by.depot.deck('milk_can', -2.1, 0.34, 2.2);
  by.depot.deck('coil', 1.9, 0.62, 0.8);
  // (between the doors and the window stands the trunk that did not make the noon wagon: below)
  by.depot.model((m) => {
    trunk(m, 2.86, FL, 0.42, 0.06);
    // the freight checked in: chalked on the board by the door as it was carried past, the bills on their nail
    chalkTally(m, 1.93, FL + 1.98, 0.011, 23, 1.1, 2);
    billsOnNail(m, 1.76, FL + 1.5, 0.045, 12, 5);
    // and on the sill what the clerk had his hands round
    drunk(m, 4.1, FL + 0.84, 0.11, WOOD.dark, 0.8, true);
  });
  by.undertaker.deck('broom', 1.1, 0.02);
  by.bank.deck('barrel', 3.9, 0.45, 1.4, { s: 0.8, tint: 0.8 });

  // ------------------------------------------------ where a walk ends, and along its edge
  const fronts: (keyof typeof H)[] = ['sheriff', 'hotel', 'fitch', 'doc', 'undertaker', 'telegraph', 'bank', 'saloon', 'mercantile', 'assay', 'depot'];
  fronts.forEach((k, i) => {
    const h = H[k];
    for (const s of [1, -1] as const) {
      const j = i * 2 + (s > 0 ? 1 : 0);
      const lx = s * (h.w / 2 + 0.5);
      // what has seeded or blown in against the end of the walk
      if (j % 3 === 0) by[k].put('weeds', lx + s * 0.18, 2.3, j, { bare: true });
      if (j % 5 === 1) by[k].put('sage', lx + s * 0.55, 0.9, j);
      if (j % 7 === 2) by[k].put('tumbleweed', lx + s * 0.42, 1.7, j);
      // and along its front, clear of the step
      if (j % 2 === 0) by[k].put('weeds', s * (h.w * 0.34 + 0.4), DECK + 0.04, j, { bare: true, s: 0.8 });
    }
  });

  // ------------------------------------------------ boards hung out over the edge of the walk
  const corner = (h: House, s: 1 | -1) => s * (h.w / 2 - 0.14);
  by.sheriff.blade(corner(H.sheriff, -1), 'Jail', undefined, GOLD);
  by.hotel.blade(corner(H.hotel, 1), 'Baths', 'Hot 25¢', TEAL);
  // (Fitch has no board out: a rifle as long as a man, on a post of its own past the edge of the porch roof)
  by.fitch.put('rifle_sign', -3.1, DECK + 0.62, -Math.PI / 2);
  by.doc.blade(corner(H.doc, 1), 'Doctor', 'Teeth pulled', CREAM);
  by.telegraph.blade(corner(H.telegraph, 1), 'Wires', 'Sent day & night', GOLD);
  by.saloon.blade(corner(H.saloon, -1), 'Whiskey', 'Beer · Faro', DARKRED);
  by.mercantile.blade(corner(H.mercantile, -1), 'Store', 'Flour · Nails · Hats', TEAL);
  by.assay.blade(corner(H.assay, 1), 'Assay', 'Honest scales', GOLD);

  // ------------------------------------------------ paper
  // (between the door's casing and the shutters, where there are shutters)
  by.sheriff.bill('bill-notice', 0.93, 1.5, 0.32, 0.02);
  by.sheriff.bill('wanted-hale', -0.94, 1.5, 0.36, -0.03);
  by.saloon.bill('job-dance', 1.5, 1.55, 0.44, 0.02);
  by.saloon.bill('job-snake-oil', -1.55, 1.48, 0.38, -0.03);
  by.telegraph.bill('bill-stage', 1.05, 1.5, 0.42, -0.02);
  by.telegraph.bill('news', -1.05, 1.5, 0.36, 0.02);
  // A second copy on the stand just south of the wanted board.
  d.place(221.2, 68.4, E, m => {
    for (const x of [-0.32, 0.32]) m.box(x, 0.86, 0, 0.075, 1.72, 0.1, WOOD.dark, 0);
    m.box(0, 1.31, 0.065, 0.8, 0.91, 0.06, WOOD.raw, 0);
    m.box(0, 0.87, 0.13, 0.86, 0.07, 0.21, WOOD.dark, 0);
    m.box(0, 1.77, 0.06, 0.91, 0.08, 0.3, WOOD.dark, 0);
  });
  d.packs.pin('news', 221.31, d.ground.heightAt(221.2, 68.4) + 1.32, 68.4, E, 0.56, 0);
  by.mercantile.bill('job-cattle-sale', -2.0, 1.56, 0.4, 0.03);
  by.assay.bill('bill-men', 1.05, 1.5, 0.42, 0.02);
  by.assay.bill('bill-land', -1.05, 1.52, 0.34, -0.04);
  by.depot.bill('job-timetable', 5.55, 1.5, 0.42, 0.01);
  by.livery.bill('job-horse-liniment', -2.6, 1.36, 0.38, 0.03);
  by.sheriff.sideBill('wanted-marshal', -1, 1.5, 1.95, 0.44, 0.03);
  by.sheriff.sideBill('scrap', -1, 2.1, 2.1, 0.26, -0.06);
  by.mercantile.sideBill('wanted-malone', -1, 1.2, 1.9, 0.42, -0.03);
  by.mercantile.sideBill('job-travelling-show', -1, 1.78, 1.88, 0.44, 0.04);
  by.fitch.sideBill('job-theatre', -1, 1.3, 1.92, 0.42, 0.02);
  by.saloon.sideBill('wanted-voss', 1, 0.75, 1.95, 0.42, -0.02);
  // trades that have no shop of their own here
  by.hotel.sideBill('job-barber', 1, 1.5, 1.98, 0.48, -0.02);
  by.doc.sideBill('job-bootmaker', 1, 1.1, 1.95, 0.48, 0.03);
  by.doc.bill('job-tooth-powder', 1.02, 1.5, 0.3, -0.02);
  by.telegraph.sideBill('job-photographer', -1, 1.1, 1.95, 0.46, 0.02);
  // the month, by the clock the town sets itself by
  by.telegraph.backBill('job-calendar', 2.62, 1.66, 0.34, 0.01);
}

/**
 * The bounty board outside the sheriff's: five wanted posters, the names and prices those of the
 * board's own bounties (src/game/data/quests.ts), and what else a town pins up.
 */
export function bountyBoard(d: Dresser, x: number, z: number, yaw: number): void {
  const gy = d.ground.heightAt(x, z);
  if (d.packs.ready) d.packs.place('notice_board', x, z, yaw, undefined, 1, { solid: false });
  else
    d.place(x, z, yaw, (m: MeshBuilder) => {
      for (const sx of [-0.98, 0.98]) m.box(sx, 1.2, 0, 0.12, 2.4, 0.12, WOOD.dark, 0);
      m.box(0, 1.48, 0.03, 2.1, 1.35, 0.03, shade(mixCol(WOOD.raw, WOOD.grey, 0.4), 0.9), 0);
      m.taper(0, 2.5, 0, 2.5, 0.2, 0.6, 0.98, 0.2, 0x5a4334, 0);
    });
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const pin = (n: string, lx: number, y: number, w: number, tilt: number, out = 0.056): void => d.packs.pin(n, x + lx * c + out * s, gy + y, z - lx * s + out * c, yaw, w, tilt);
  pin('wanted-jim', -0.7, 1.82, 0.47, 0.03);
  pin('wanted-kate', -0.12, 1.8, 0.47, -0.035);
  pin('wanted-deacon', 0.62, 1.82, 0.49, 0.02);
  pin('wanted-ezra', -0.52, 1.15, 0.48, -0.03);
  pin('wanted-hale', 0.3, 1.16, 0.46, 0.035);
  pin('bill-notice', 0.79, 1.16, 0.32, -0.05);
  pin('scrap', -0.9, 1.26, 0.2, 0.07);
  pin('scrap', 0.25, 1.98, 0.2, -0.1, 0.053);
  d.place(x, z, yaw, (m: MeshBuilder) => d.sign(m, 'Wanted', 0, 2.33, 0.078, 1.5, 0.165, { bg: '#3a2418' }));
}
