import { Vector3 } from 'three';
import type { River, Flows } from './flow.ts';
import type { ZoneCtx } from './zone.ts';

/** The ram's grass, the far lip and the run-up to the first bridge. */
export function offersBorrowedWind(p: Vector3): boolean {
  return p.x >= -224 && p.x <= -201 && p.y >= 247 && p.y <= 255 && Math.abs(p.z) <= 21;
}

/** Brisa lends you her line, too. The ram can pull the fight to either
 * side of the grove. Meet the rider there and join the real Orchard wind
 * above the bridge. A jump off the island is still a deliberate jump. */
export class BorrowedWind {
  private ready = false;
  private reed: River | null = null;
  private time = 0;
  private landing = 0;
  private state: ZoneCtx['rpg']['core']['state'] | null = null;

  private readonly flows: Flows;
  constructor(flows: Flows) { this.flows = flows;}

  private release(): void {
    if (this.reed) this.flows.removeRiver(this.reed);
    this.reed = null;
  }

  update(dt: number, { player, rpg }: ZoneCtx, enabled: boolean): void {
    if (!enabled || !player.alive || this.state !== rpg.core.state) {
      this.release();
      this.state = rpg.core.state;
      this.ready = false;
      this.landing = 0;
      if (!enabled || !player.alive) return;
    }
    const p = player.pos;
    if (this.reed) {
      this.time += dt;
      if (player.mode !== 'board' || p.x >= -191.7 || this.time > 5 ||
          (this.time > .14 && player.currentRiver !== 'orchard_reed')) this.release();
    }
    // Give a released stick a real stop, even if the reach flag fired on
    // the approach. Holding forward, carving or tapping boost rides on.
    if (this.landing <= 0 && !rpg.flag('opening_kitewick') && rpg.flag('starter_ram') &&
        (player.currentRiver === 'orchard_overpass' || player.currentRiver === 'orchard_underpass')) this.landing = 5;
    if (this.landing > 0) {
      this.landing -= dt;
      if (player.mode !== 'board' || p.y < 244 || p.x > -110 ||
          (player.platform?.id === 'kitewick_deck' && player.holdBoardOnDeck(.16))) this.landing = 0;
    }
    if (player.frozen || rpg.flag('opening_kitewick') || !rpg.flag('starter_ram') || !player.canBoard || player.launched ||
        !offersBorrowedWind(p)) {
      this.ready = false;
      return;
    }
    if (player.mode === 'foot' && player.grounded) {
      this.ready = true;
      return;
    }
    if (!this.ready) return;
    if (player.mode === 'foot') {
      if (player.vel.y > 1) this.ready = false;
      if (player.vel.y > -5) return;
      // Catch a missed step while the lip is still at eye level.
      if (!player.mountBoard()) return;
    }
    this.ready = false;
    if (player.mode !== 'board' || player.boardHold) return;

    const at = p.clone();
    at.y += .47;
    const bridge = new Vector3(-201.8, 254.1, 2.36);
    if (at.distanceToSquared(bridge) < 25) bridge.x = -197;
    const approach = bridge.clone().sub(at).setY(0).normalize();
    const lead = at.clone().addScaledVector(approach, -8);
    const crest = at.clone().lerp(bridge, .51);
    crest.y = Math.max(crest.y, 254.6);
    this.release();
    this.reed = this.flows.addRiver('orchard_reed', [
      lead, at, crest, bridge, new Vector3(-194, 252.52, 2.66), new Vector3(-188, 252.3, 4.51),
    ], 4.65, 14, true, { turnLead: 1.55 });
    this.time = 0;
    this.landing = 11;
  }
}
