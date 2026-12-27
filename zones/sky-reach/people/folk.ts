// That game's own world, set going with nobody playing: who lives in the Reach stands where it has them, works the shifts it
// gives them, and the market on Kitewick goes its round.
import type { Mesh, Vector3 as V3 } from 'three';
import type { Held } from './body.ts';

export const imports = `
export { Scene, Vector3, Matrix4, Group } from 'three';
export { buildWorld } from './src/game/buildWorld';
export { Physics } from './src/core/physics';
export { Flows } from './src/world/flow';
export { Sites } from './src/world/sites';
export { ZONE } from './src/world/layout';
export { createRpg } from './src/game/rpg';
export { memoryStorage } from './src/game/rpg/save';
export { ReachTravel } from './src/game/director/reachTravel';
export { NPCS } from './src/game/data/npcs';
export { DIALOG } from './src/game/data/dialog';
export { Neighbour } from './src/world/kitewick/neighbour';
export { Customer, shops, inbound, outbound, flight, day } from './src/world/kitewick/round';
export { ease } from './src/world/kitewick/craft';
export { Breakfast } from './src/world/kitewick/breakfast';
export { PlumGame } from './src/world/kitewick/plums';
export { marketGoods } from './src/world/kitewick/handGoods';
export { detailPlate } from './src/render/detail';
`;
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;

/** Where somebody is at a moment, in the zone's own metres. */
export interface Spot { x: number; y: number; z: number; yaw: number }
export interface Someone {
  id: string; name: string; title: string; kind: 'resident' | 'market';
  /** Their body in that game, with its bones. */
  man: any; held: Held[]; shapes: Mesh[];
  spot(): Spot;
}
/** That game's roads run at y 250, and the zone's at 0. */
export const ROAD = 250;

/** Everybody who has a place of their own there. */
export class Reach {
  readonly people: Someone[] = []; readonly #room: Room; readonly zone: any; readonly #travel: any; readonly #far: V3; readonly #eye: V3; readonly #at: V3;
  private constructor(room: Room, zone: any, travel: any) {
    this.#room = room; this.zone = zone; this.#travel = travel; [this.#far, this.#eye, this.#at] = [new room.Vector3(), new room.Vector3(), new room.Vector3()];
    for (const a of zone.npcs.actors.values()) {
      const def = room.NPCS[a.id], held: Held[] = a.staff ? [{ mesh: a.staff, there: () => true }] : [];
      this.people.push({ id: a.id, name: def.name, title: def.title, kind: 'resident', man: a.man, held, shapes: held.map((h) => h.mesh), spot: () => { a.node.updateWorldMatrix(true, false); const p = this.#at.setFromMatrixPosition(a.node.matrixWorld); return { x: p.x, y: p.y - ROAD, z: p.z, yaw: a.yaw }; } });
    }
  }
  static async open(room: Room): Promise<Reach> {
    const physics = await room.Physics.create(room.ZONE.cloudY), sites = new room.Sites(), { zone } = room.buildWorld({ scene: new room.Scene(), physics, sites, flows: new room.Flows(), grassDensity: 0 });
    // Nobody has done anything for anybody yet, and no quest calls anyone away from their work.
    const rpg = room.createRpg({ storage: room.memoryStorage(), rng: () => 0.5, now: () => 0, autoload: false });
    return new Reach(room, zone, new room.ReachTravel(rpg, sites, physics));
  }
  /** What stands on something that moves, or isn't there: that game's own name for it. */
  carrier(id: string): string | undefined { const p = this.zone.npcs.actors.get(id).node.parent; return p?.type === 'Scene' || p === this.zone.kitewick.node ? undefined : p.name || p.type; }
  /** One step of everybody's day. Whoever is `spoken` to stands before a player and says `line`. */
  step(dt: number, only: ReadonlySet<string>, spoken = '', line = ''): void {
    const { npcs, kitewick } = this.zone, all = npcs.actors as Map<string, any>;
    // The town lies at its wharf; of its own time only the clock goes on, by which they work at their benches.
    kitewick.age += dt; if (!spoken) this.#travel.update(dt, 'moored'); npcs.placeResidents(this.#travel);
    for (const id of only) {
      const a = all.get(id)!; a.node.getWorldPosition(this.#at);
      if (spoken) { this.#far.set(Math.sin(a.home), 0, Math.cos(a.home)).multiplyScalar(2.2).add(this.#at); this.#eye.set(Math.sin(a.home), 0, Math.cos(a.home)).multiplyScalar(4).add(this.#at); this.#eye.y += 1.7; }
      else { this.#far.copy(this.#at); this.#far.x += 40; this.#eye.copy(this.#at); this.#eye.x += 2; this.#eye.z += 3; }
      // Each is seen from close by, and only they.
      npcs.actors = { get: (k: string) => all.get(k), values: () => [a] };
      npcs.update(dt, this.#far, this.#eye, spoken || null, line);
    }
    npcs.actors = all;
  }
}

/** The four counters, those who shop there, breakfast for the west gate, and two children with a plum. After that game's `marketDay.ts`. */
export class Market {
  readonly people: Someone[] = []; time = 0;
  readonly #room: Room; readonly #zone: any; readonly #parent: any; readonly #folk: any[]; readonly #stock: any; readonly #goods: Mesh[]; readonly #routes: any[]; readonly #kitchen: any; readonly #plum: any; readonly #far: V3; readonly #eye: V3;
  constructor(room: Room, zone: any) {
    this.#room = room; this.#zone = zone; this.#parent = new room.Group(); zone.kitewick.node.add(this.#parent); this.#far = new room.Vector3(400, 0, 400); this.#eye = new room.Vector3();
    const rpg = { core: { state: {} }, flag: () => 0, dialog: {} }, g = { rpg, zone, sites: { addInteractable: () => ({}) }, hud: { root: { classList: { toggle() {} } } }, player: { mode: 'foot' }, director: {} };
    const stock = this.#stock = room.marketGoods(); this.#folk = Array.from({ length: 12 }, (_, i) => new room.Neighbour(i, this.#parent)); const before = this.#parent.children.length;
    this.#kitchen = new room.Breakfast(this.#parent, stock); this.#plum = new room.PlumGame(g, this.#parent, stock, this.#folk); const [tray, ball] = [this.#parent.children[before], this.#parent.children[before + 1]];
    this.#goods = Array.from({ length: 4 }, (_, i) => { const m = stock.item(i); this.#parent.add(m); return m; }); this.#routes = room.shops.map((_: unknown, i: number) => new room.Customer(i));
    const shape = (n: number): Mesh => stock.item(n), is = (m: Mesh, n: number): Held => { const of = shape(n).geometry; return { mesh: m, there: () => m.visible && m.geometry === of }; };
    this.#folk.forEach((f, i) => {
      const mine = i >= 4 && i < 8 ? [0, 1, 2, 3].map((n) => is(this.#goods[i - 4]!, n)) : i === 8 ? [{ mesh: ball, there: () => true }] : i === 10 ? [is(tray, 4), is(tray, 5)] : [], shapes = i >= 4 && i < 8 ? [0, 1, 2, 3].map(shape) : i === 8 ? [ball] : i === 10 ? [shape(4), shape(5)] : [];
      this.people.push({ id: f.body.look.id, name: f.name, title: i < 4 ? room.shops[i].name : '', kind: 'market', man: f.body, held: mine, shapes, spot: () => { const p = f.root.getWorldPosition(new room.Vector3()); return { x: p.x, y: p.y - ROAD, z: p.z, yaw: f.root.rotation.y }; } });
    });
  }
  /** Seconds of the round at which somebody is served at their first counter, or serves the first. */
  begins(i: number): number { const c = new this.#room.Customer(i < 4 ? 0 : i - 4); for (let t = 66; ; t += 0.05) { c.sample(t); if (c.index === (i < 4 ? i : 0) && c.age > 1.4 && c.age < 1.6) return t; } }
  #near(p: V3): V3 { return this.#eye.copy(p).add({ x: 1, y: 1.6, z: 3.5 } as V3); }
  step(dt: number, line: (j: number, visit: number) => readonly [string, string]): void {
    const { ease, shops } = this.#room, { sin, PI, abs } = Math, wind = 0, folk = this.#folk, serving = new Map<number, any>(); this.time += dt; this.#zone.time = this.time; const t = this.time;
    this.#parent.updateWorldMatrix(true, false);
    for (const c of this.#routes) { c.sample(t); if (c.walk === 0) serving.set(c.index, c); }
    for (let j = 0; j < 4; j++) {
      const seller = folk[j], call = serving.get(j), a = call?.age ?? -2, shop = shops[j], s = shop.z / 6, says = call && a >= 3.51 && a < 6.74 ? line(j, call.visit)[1] : '';
      let free = 1; for (const c of this.#routes) { if (c.index === j) free *= ease(0, 0.15, c.walk); if ((c.index + 1) % 4 === j) free *= ease(0.3, 1.53, c.until); }
      const drift = free * sin(0.75 * t + seller.seed), watch = free * 0.48 * sin(0.9 * t + seller.seed), focus = ease(3.22, 3.57, a) * (1 - ease(5.53, 5.88, a)), lean = ease(3.57, 4.08, a) * (1 - ease(4.11, 4.78, a)), glance = call ? sin(ease(2.21, 3.73, a) * PI) + sin(ease(5.11, 6.3, a) * PI) : 0;
      seller.pos.set(shop.x + 0.37 * drift, 0.229, shop.z + s * (1.09 - 0.062 * lean)); seller.show(dt, this.#near(seller.pos), this.#far, (s > 0 ? PI : 0) + watch + 0.238 * lean, 0.37 * abs(drift), says, focus, lean, glance, wind);
    }
    for (const c of this.#routes) {
      const buyer = folk[c.id + 4], shop = folk[c.index], a = c.age, says = c.walk === 0 && a > 0.38 && a < 3.27 ? line(c.index, c.visit)[0] : '', glance = sin(ease(2.47, 3.74, a) * PI) + sin(ease(4.91, 6.19, a) * PI), reach = ease(5.46, 5.89, a) * (1 - ease(6.09, 6.38, a)) * 0.62, weight = 1 - ease(2.78, 3.1, a) + ease(5.73, 5.96, a);
      buyer.pos.copy(c.here); buyer.show(dt, this.#near(buyer.pos), this.#far, c.yaw, c.speed, says, weight, reach, glance, wind); this.#pass(buyer, shop, this.#goods[c.id]!, c);
    }
    const quiet = { offer() {} }, [teg, , adit, cress] = [folk[8], folk[9], folk[10], folk[11]];
    this.#plum.pose(dt, wind, this.#eye.set(-15.14, 1.7, 7), this.#far, quiet); void teg;
    this.#kitchen.pose(t, dt, wind, this.#eye.copy(adit.pos).add(cress.pos).multiplyScalar(0.5).add({ x: 1.5, y: 2.2, z: 0 } as V3), this.#far, quiet, adit, cress);
  }
  /** The new hand comes underneath before the old one lets go. */
  #pass(buyer: any, seller: any, item: Mesh, c: any): void {
    const { ease, inbound, outbound, flight, shops } = this.#room, { sin, PI, min, max } = Math, j = c.index, a = c.age, first = a < 4.13, t = a - (first ? inbound : outbound), u = min(1, max(0, t / flight)), side = first ? -1 : 1, gives = first ? buyer : seller, gets = first ? seller : buyer;
    const hand = ease(-0.62, -0.13, t) * (1 - ease(0.08, 0.54, t)), lift = ease(-0.233, 0.051, t), yields = ease(0.41, 0.705, t) * (1 - ease(0.932, 1.2, t)), reach = ease(0.11, 0.59, t) * (1 - ease(0.91, 1.49, t)), packing = ease(3.86, 4.11, a) * (1 - ease(4.147, 4.62, a)), y = 1.154 + 0.036 * sin(a * 8) * min(1, c.speed);
    const start = gives.palm(0.218 * side, y + hand * (0.23 * lift - 0.056 * sin(lift * PI)) - 0.081 * packing, 0.328 + 0.154 * hand), goal = gets.palm(-0.218 * side, y + 0.261 * reach - 0.104 * yields - 0.061 * packing, 0.324 + 0.128 * reach), goods = first ? (j + 3) % 4 : j;
    this.#stock.change(item, goods); item.visible = packing < 0.985; item.scale.setScalar(1 - 0.9 * packing);
    const pitch = goods === 1 ? 1.4 : goods === 3 ? 0.51 : PI * 2; item.rotation.set(-0.08 + (pitch >= 2 ? pitch * u : pitch * sin(u * PI)), 0.24 + 2.6 * sin(u * PI), goods === 3 ? sin(u * PI) * 0.2 : u * PI * 2); item.position.lerpVectors(start, goal, u); item.position.y += 4 * u * (1 - u) * (shops[j].h - 0.445);
    gives.hold(start, side > 0, first ? 1 - ease(0.054, 0.4, t) : ease(-1.27, -0.78, t) * (1 - ease(0.061, 0.45, t))); gets.hold(goal, side < 0, ease(0.152, 0.612, t));
  }
}
