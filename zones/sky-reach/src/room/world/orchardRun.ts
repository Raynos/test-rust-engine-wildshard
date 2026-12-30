import { Vector3 } from 'three';
import { STARTER_RAM_FLAG } from '../game/data/journey.ts';
import type { Rpg } from '../../cuts/types.ts';
import type { Player } from '../../cuts/types.ts';
import { BorrowedWind } from './borrowedWind.ts';
import type { River } from './flow.ts';
import type { Zone, ZoneCtx } from './zone.ts';

const FIRST_ARRIVAL = 'opening_orchard_ride';

/** Mapped through the rock cutting before the climb over the wharf. */
export function orchardDive() {
  return [
    new Vector3(-184, 251.8, 6), new Vector3(-183.6, 251.76, 3.4), new Vector3(-182.3, 250.53, 2.04),
    new Vector3(-180.7, 248.35, 2.7), new Vector3(-178, 247.4, 4.4),
    new Vector3(-176, 247.25, 7.0), new Vector3(-173.5, 247.45, 8.2),
    new Vector3(-172, 248.3, 11.4), new Vector3(-169.5, 251.7, 13.25), new Vector3(-165, 255.8, 14.15),
    new Vector3(-153, 260.8, 13),
  ];
}

export class OrchardRun {
  readonly start: Vector3;
  readonly yaw = Math.PI / 2;
  readonly low: readonly Vector3[];
  readonly easy: readonly Vector3[];
  readonly landing = new Vector3(-119.9, 258.12, 16.7);
  readonly recovery = new Vector3(-175, 241.9, 7.2);
  private openingEnabled = true;
  private firstRide: 'approach' | 'shoulder' | 'pass' = 'approach';
  private openingWind: River | null = null;
  private openingState: Rpg['core']['state'] | null = null;
  private readonly shoulder = new Vector3();

  constructor(zone: Zone) {
    this.start = zone.pt('orchard1', 4, 3, 0.06);
    const roof = [
      // Clear the eaves over Tam, then bank down the open slot between
      // the pump and the fruit stalls. A coasting exit misses both awnings.
      new Vector3(-138, 265.65, 13.4), new Vector3(-131, 264.4, 15.82),
      new Vector3(-125.6, 261.18, 17.43), this.landing.clone().add(new Vector3(0, 0.64, 0)),
    ];
    this.low = [
      ...orchardDive(), ...roof,
    ];
    this.easy = [
      new Vector3(-184, 253, 7.8), new Vector3(-176, 253.5, 11), new Vector3(-166, 255.4, 13),
      new Vector3(-153, 259.6, 12.5), ...roof,
    ];
    const coast = { exitSpeed: 8.5 };
    // The line from Oda reaches the launch post near z=2.5. Start the
    // climb on the grass and sweep the board around the rim, keeping the
    // deliberate dive at the lip and both landings on their original lines.
    // It starts over the bridge, 3.7 m above the feet: a stream takes whoever is on the ground in its first 12 m only, and that high it
    // takes the board and not the feet. So people walk on into the town. 0.3 m lower it lifts most of them.
    const overBridge = [new Vector3(-209.5, 253.5, 1.7), new Vector3(-204, 253.4, 2), new Vector3(-200, 253.5, 2.3), new Vector3(-196.5, 254.1, 2.5)];
    const lead = [...overBridge, new Vector3(-192.7, 251.59, 2.8), new Vector3(-187.5, 252.17, 4.97)];
    const under = zone.h.flows.addRiver('orchard_underpass', [...this.low], 2.8, 17.5, true, { ...coast, secondaryMouth: true, turnLead: 1.4 });
    const over = zone.h.flows.addRiver('orchard_overpass', [...lead, ...this.easy], 4.2, 19, true, coast);
    for (const run of [under, over]) zone.ways.add({
      id: run.id, kind: 'river', oneWay: true, needs: 'board',
      from: { place: 'orchard1', pos: this.start }, to: { place: 'kitewick', pos: this.landing },
      path: run.pts, width: run.radius, speed: run.speed,
    });
    const { x, y, z } = this.recovery;
    zone.h.physics.addBox(x, y - 0.2, z, 4.5, 0.2, 3, 0, { surface: 'wood' });
    const back = this.start.clone().add(new Vector3(-0.7, 0.08, 1.8));
    zone.ways.addFloor('orchard_recovery', 'Orchard net', this.recovery, 3.3);
    zone.recoveryVent(new Vector3(x - 2.4, y + 0.04, z), back, 5.5, 1.65, { from: 'orchard_recovery', to: 'orchard1', id: 'orchard:recovery' });
    zone.site('orchard_run', this.start, 0, this.yaw);
    zone.site('orchard_recovery', this.recovery, 0, this.yaw);
    zone.h.world.addClearing('orchard1', this.start.x, this.start.z, 4);
    zone.h.world.addClearing('kitewick', -155, 10, 11);
    zone.onBind.push(() => this.buildShoulder(zone));
    const loan = new BorrowedWind(zone.h.flows);
    zone.ticks.push((dt, ctx) => {
      loan.update(dt, ctx, this.openingEnabled);
      this.updateOpening(ctx);
    });
  }

  setOpeningArrival(active: boolean): void {
    this.openingEnabled = active;
    this.firstRide = 'approach';
    if (this.openingWind) this.openingWind.active = false;
  }

  private buildShoulder(zone: Zone): void {
    const ram = zone.h.sites.pos('westgate_duel');
    if (!ram || this.openingWind) return;
    this.shoulder.copy(ram).add(new Vector3(-5, -0.38, 4.27));
    const ground = zone.h.physics.groundY(this.shoulder.x, this.shoulder.z, this.shoulder.y + 2, 5);
    if (ground === null) return;
    this.shoulder.y = ground + 0.06;
    zone.h.sites.set('orchard_shoulder_landing', this.shoulder);
    const to = this.shoulder.clone().add(new Vector3(0, 0.59, 0));
    const path = [
      to.clone().add(new Vector3(-7.7, 4.15, 0.65)),
      to.clone().add(new Vector3(-5.65, 3.47, 1.55)),
      to.clone().add(new Vector3(-3.5, 1.62, 0.98)),
      to.clone().add(new Vector3(-1.25, 0.44, 0.64)),
      to,
    ];
    const wind = zone.h.flows.addRiver('orchard_shoulder', path, 3.8, 14, false, { draft: true, exitSpeed: 5.8, exitFade: 1.5 });
    this.openingWind = wind;
    zone.ways.add({
      id: wind.id, kind: 'river', noun: 'Wind to the west shoulder', needs: 'board', oneWay: true,
      from: { place: 'orchard1', pos: this.start }, to: { place: 'kitewick', pos: this.shoulder },
      path: [...this.easy.slice(0, 2), ...wind.pts], width: wind.radius, speed: wind.speed, open: () => wind.active,
    });
  }

  private updateOpening({ player, rpg }: ZoneCtx): void {
    const wind = this.openingWind;
    if (!wind) return;
    if (this.openingState !== rpg.core.state) {
      this.openingState = rpg.core.state;
      this.firstRide = 'approach';
    }
    const quest = rpg.quests.progress('mq01');
    const pending = quest && rpg.quests.currentStep(quest)?.id === 'goats' && !rpg.flag(STARTER_RAM_FLAG) && !rpg.flag(FIRST_ARRIVAL);
    if (!this.openingEnabled || !pending || !player.alive) {
      wind.active = false;
      return;
    }
    const { x, y, z } = player.pos;
    const current = player.currentRiver;
    const onOrchard = current === 'orchard_overpass' || current === 'orchard_underpass';
    const ahead = onOrchard && x > this.start.x + 2 && x < this.shoulder.x - 4;
    if (current === wind.id) this.firstRide = 'shoulder';
    if (x > this.start.x + 8 && x < this.shoulder.x - 3 && (ahead || current === wind.id) &&
        (player.climbingOnBoard || player.boostT > 0)) this.firstRide = 'pass';

    if (this.firstRide === 'shoulder' && Math.hypot(x - this.shoulder.x, z - this.shoulder.z) < 0.98 &&
        y >= this.shoulder.y - 0.25 && y < this.shoulder.y + 0.9) {
      player.holdBoardOnGround();
      rpg.flagEvent(FIRST_ARRIVAL);
    } else if (this.firstRide !== 'approach' && x > this.shoulder.x + 4 && y > this.shoulder.y - 3) {
      rpg.flagEvent(FIRST_ARRIVAL);
    } else if (x < this.start.x || y < this.shoulder.y - 7.5) {
      this.firstRide = 'approach';
    }
    wind.active = !rpg.flag(FIRST_ARRIVAL) && this.firstRide !== 'pass' && (ahead || this.firstRide === 'shoulder');
  }

  reset(player: Player): void {
    player.resetRide(this.start, this.yaw);
    if (player.canBoard) {
      player.toggleBoard();
      player.boardHold = true;
    }
  }
}
