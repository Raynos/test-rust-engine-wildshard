import { Vector3 } from 'three';
import { gustDrop } from '../player/gustDrop.ts';
import { isMillstoneRoad, KITEWICK_LANDING, KITEWICK_START, MILLSTONE_FREIGHTWAY, MILLSTONE_FREIGHTWAY_RETURN, MILLSTONE_LANDING, MILLSTONE_OUTBOUND, MILLSTONE_RECOVERY, MILLSTONE_RETURN, MILLSTONE_START } from './millstoneRoutes.ts';
import type { RoadCargo, RoadRide, WindRoads } from './windRoads.ts';
import type { Zone } from './zone.ts';

const OUT = MILLSTONE_OUTBOUND;
const BACK = MILLSTONE_RETURN;
const allCargo = ['freight', 'post'] as const;
const delivery = (id: string, cargo: RoadCargo) => `millstone:${id === BACK ? 'return' : 'outbound'}:${cargo}`;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const MILLSTONE_RECEIPTS = { town: v(-99, 252.4, -21), farm: v(-79, 257.9, -102) };
export const MILLSTONE_RACE = v(-85.2, 258.4, -99.8);
export const MILLSTONE_CACHE = v(-80.5, 258.5, -105);

export class MillstoneJob {
  private readonly fanOffset = new Vector3();
  private race: { carrier: RoadRide; elapsed: number } | null = null;
  private raceResult: 'won' | 'lost' | null = null;

  private zone: Zone;
  private roads: WindRoads;
  constructor(zone: Zone, roads: WindRoads) { this.zone = zone; this.roads = roads;}

  private get rpg() { return this.zone.ctx?.rpg; }

  get state() {
    const leg = this.roads.active?.definition.id;
    const active = leg && isMillstoneRoad(leg) ? (leg === BACK ? 'return' : 'outbound') : null;
    const ride = this.roads.rides.reduce<RoadRide | null>((latest, ride) =>
      !ride.arrived && this.rideLeg(ride) !== null ? ride : latest, null);
    return {
      unlocked: this.canTurn(OUT),
      returnUnlocked: this.canTurn(BACK),
      opened: !!this.rpg?.flag('millstone_vane'),
      vane: this.rpg?.flag('millstone_vane') === 2 ? 'return' as const : 'outbound' as const,
      active,
      outbound: this.roads.get(OUT)?.cargo ?? null,
      return: this.roads.get(BACK)?.cargo ?? null,
      freightArrived: !!this.rpg?.flag(delivery(OUT, 'freight')),
      postArrived: !!this.rpg?.flag(delivery(OUT, 'post')),
      freightReturned: !!this.rpg?.flag(delivery(BACK, 'freight')),
      postReturned: !!this.rpg?.flag(delivery(BACK, 'post')),
      cacheOpened: !!this.rpg?.flag('millstone_cache_opened'),
      race: this.race ? 'racing' as const : this.raceResult,
      raceBest: (this.rpg?.flag('millstone_race_best_ms') ?? 0) / 1000 || null,
      carrier: ride ?? null,
    };
  }

  canTurn(id: string): boolean {
    return !!this.rpg?.unlocked('threaded_line') && (id !== BACK || !!this.roads.get(OUT));
  }

  turn(id: string): boolean {
    return isMillstoneRoad(id) && this.canTurn(id) && this.roads.begin(id);
  }

  /** A Reed cut or the accessible Use prompt opens the same vane. */
  fan(origin: Vector3, direction: Vector3, range: number, arcDeg: number): boolean {
    if (this.roads.active) return false;
    const offset = this.fanOffset;
    for (const [id, start] of [[OUT, MILLSTONE_START], [BACK, KITEWICK_START]] as const) {
      offset.copy(start).sub(origin);
      if (offset.lengthSq() > range * range || offset.normalize().dot(direction) < Math.cos(arcDeg * Math.PI / 360)) continue;
      if (this.turn(id)) return true;
    }
    return false;
  }

  armed(id: string): void {
    this.rpg?.core.setFlag('millstone_vane', id === BACK ? 2 : 1);
    this.rpg?.core.toast(id === BACK
      ? 'Board into the return wind. Bear right for freight or left for the hollow and post.'
      : 'Board into the mill’s wind. Bear left for freight or right for the hollow and post.', 'info');
  }

  lost(reason: string): void {
    const rpg = this.rpg;
    if (!rpg) return;
    if (this.race) this.finishRace(false);
    if (reason === 'cancelled') return;
    rpg.core.toast(reason === 'clearance' ? 'The carrier needs more room. Trace a cleaner arc.'
      : 'The line slipped. Turn the vane to try again. Both gusts on the catch floor lead back to safety.', 'info');
  }

  private rideLeg(ride: RoadRide): string | null {
    if (isMillstoneRoad(ride.road.id)) return ride.road.id;
    if (ride.road.id === MILLSTONE_FREIGHTWAY) return OUT;
    if (ride.road.id === MILLSTONE_FREIGHTWAY_RETURN) return BACK;
    return null;
  }

  arrived(ride: RoadRide): void {
    if (this.race?.carrier === ride) this.finishRace(false);
    const id = this.rideLeg(ride);
    const rpg = this.rpg;
    if (!id || !rpg) return;
    const flag = delivery(id, ride.kind);
    if (rpg.flag(flag)) return;
    rpg.core.setFlag(flag);
    const to = id === BACK ? 'Millstone' : 'Kitewick';
    rpg.core.toast(`${ride.kind === 'post' ? 'Post' : 'Freight'} is waiting for a receipt at ${to}.`, 'discovery');
  }

  private pending(id: string): RoadCargo[] {
    const rpg = this.rpg;
    return allCargo.filter((cargo) => rpg?.flag(delivery(id, cargo)) && !rpg.flag(`${delivery(id, cargo)}:signed`));
  }

  private sign(id: string): void {
    const rpg = this.rpg;
    if (!rpg) return;
    for (const cargo of this.pending(id)) {
      rpg.core.setFlag(`${delivery(id, cargo)}:signed`);
      rpg.core.addMarks(cargo === 'freight' ? 12 : 8);
      rpg.core.toast(cargo === 'freight' ? 'Freight receipt signed. 12 marks.' : 'Post receipt signed. 8 marks.', 'reward');
    }
    if (id === BACK && rpg.flag(`${delivery(BACK, 'post')}:signed`) && !rpg.flag('millstone_cache_opened')) {
      rpg.core.toast('The post includes a key to the high cache, just beyond the farm landing.', 'discovery');
    }
  }

  private get canRace(): boolean { return this.canTurn(OUT) && !!this.roads.get(OUT) && !this.roads.active && !this.race; }

  startRace(): boolean {
    if (!this.canRace) return false;
    const carrier = this.roads.sendFreight(OUT);
    if (!carrier) return false;
    this.raceResult = null;
    this.race = { carrier, elapsed: 0 };
    this.roads.begin(OUT);
    this.rpg?.core.toast('Race the carrier to Kitewick. Take the hollow and reach the town lip first.', 'quest');
    return true;
  }

  traceWoven(id: string, cargo: RoadCargo): void {
    if (id !== OUT || !this.race) return;
    this.finishRace(cargo === 'post');
  }

  private finishRace(won: boolean): void {
    const race = this.race;
    if (!race) return;
    this.race = null;
    this.raceResult = won ? 'won' : 'lost';
    const rpg = this.rpg;
    if (!rpg) return;
    if (!won) {
      rpg.core.toast('The carrier wins this time. Try the hollow on a rematch.', 'info');
      return;
    }
    const milliseconds = Math.max(1, Math.round(race.elapsed * 1000));
    const best = rpg.flag('millstone_race_best_ms');
    if (!best) rpg.core.addMarks(10);
    if (!best || milliseconds < best) rpg.core.setFlag('millstone_race_best_ms', milliseconds);
    rpg.core.toast(`You beat the carrier in ${(milliseconds / 1000).toFixed(1)} seconds.`, 'reward');
  }

  update(dt: number): void {
    if (this.race) this.race.elapsed += dt;
  }

  reset(): void {
    this.race = null;
    this.raceResult = null;
  }

  build(): void {
    const { zone } = this;
    for (const [id, pos, leg, name] of [
      ['millstone_receipt', MILLSTONE_RECEIPTS.town, OUT, 'Kitewick landing'],
      ['millstone_home_receipt', MILLSTONE_RECEIPTS.farm, BACK, 'Millstone landing'],
    ] as const) {
      zone.site(id, pos, 0, 0);
      zone.h.sites.addInteractable({ id, pos, name, kind: 'object', verb: 'Sign receipt', radius: 3.6,
        canUse: () => this.pending(leg).length > 0, onUse: () => this.sign(leg) });
    }
    zone.site('millstone_race', MILLSTONE_RACE, 0, 0);
    zone.h.sites.addInteractable({ id: 'millstone_race', pos: MILLSTONE_RACE, name: 'Millstone carrier race', kind: 'object',
      verb: 'Race the carrier', radius: 2.8,
      canUse: () => this.canRace, onUse: () => this.startRace() });
    zone.site('millstone_high_cache', MILLSTONE_CACHE, 0, 0);
    zone.h.sites.addInteractable({ id: 'millstone_high_cache', pos: MILLSTONE_CACHE, name: 'Miller’s high cache', kind: 'chest',
      verb: 'Open the cache', radius: 2.6,
      canUse: () => !!this.rpg?.flag(`${delivery(BACK, 'post')}:signed`) && !this.rpg.flag('millstone_cache_opened'),
      onUse: () => {
        const rpg = this.rpg;
        if (!rpg || rpg.flag('millstone_cache_opened') || !rpg.flag(`${delivery(BACK, 'post')}:signed`)) return;
        rpg.core.setFlag('millstone_cache_opened');
        rpg.core.addMarks(18);
        rpg.core.toast('The miller left 18 marks in the high cache.', 'reward');
      } });
    this.buildRecovery();
  }

  private buildRecovery(): void {
    const { zone } = this;
    const { floor, halfWidth, halfLength, farmMouth, townMouth } = MILLSTONE_RECOVERY;
    const id = 'millstone_recovery';
    zone.site(id, floor, 0, 0);
    zone.ways.addFloor(id, 'Millstone catch floor', floor, halfWidth);
    zone.h.physics.addBox(floor.x, floor.y - 0.2, floor.z, halfWidth, 0.2, halfLength, 0, { surface: 'wood' });
    for (const [mouth, to, place, bend] of [
      [farmMouth, MILLSTONE_LANDING, 'millstone', v(-112, 265, -84)],
      [townMouth, KITEWICK_LANDING, 'kitewick', v(-113, 261, -44)],
    ] as const) {
      const height = 5;
      zone.recoveryVent(mouth, to, height, 2.8, { from: id, to: place, id: `${id}:${place}`, bend });
      const path = Array.from({ length: 17 }, (_, i) => gustDrop(new Vector3(), mouth, to, bend, height, i / 16));
      zone.h.world.clearFlyingRocks(path, 2.5);
    }
    zone.h.world.clearFlyingRocks([floor.clone().add(v(0, 4, 0)), floor], 6.2);
  }
}
