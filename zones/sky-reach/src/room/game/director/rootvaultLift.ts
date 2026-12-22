import { Group, Vector3 } from 'three';
import { bus } from '../../../cuts/events.ts';
import { smoothstep } from '../../util/noise.ts';
import { dressLift } from '../../world/rootvault/lift.ts';
import type { Zone, ZoneCtx } from '../../world/zone.ts';

type LiftPhase = 'bottom' | 'rising' | 'top' | 'descending';

/** A return cage through the clear side of the Rootvault shaft. */
export function installRootvaultLift(zone: Zone): void {
  const { sites, physics, scene, world } = zone.h;
  const heart = sites.pos('rootvault_heart')!;
  const bottom = heart.clone().add(new Vector3(-13.42, 0.19, 7.75));
  const exit = zone.pt('anchorhold', -26, 4, 0.05);
  const shore = sites.set('rootvault_lift_exit', exit);
  const direction = exit.clone().sub(bottom).setY(0).normalize();
  const yaw = Math.atan2(direction.x, direction.z);
  const near = bottom.clone().addScaledVector(direction, 1.08);
  let height = exit.y;
  const island = zone.isl('anchorhold');
  const approach = Math.hypot(near.x - exit.x, near.z - exit.z);
  for (let distance = 0; distance < approach; distance += 0.5) {
    const x = near.x + direction.x * distance;
    const z = near.z + direction.z * distance;
    const floor = island.topY(x, z);
    if (floor !== null) height = Math.max(height, floor);
  }
  const top = bottom.clone().setY(height + 0.12);
  const far = exit.clone().addScaledVector(direction, 0.4).setY(top.y);
  near.y = top.y;
  const gangway = near.clone().lerp(far, 0.5);
  sites.set('rootvault_lift_gangway', gangway, { yaw });
  physics.addBox(gangway.x, gangway.y - 0.12, gangway.z, 1.22, 0.12, near.distanceTo(far) / 2, yaw, { surface: 'wood' });
  world.addClearing('anchorhold', exit.x, exit.z, 4);

  const node = new Group();
  node.name = 'Rootvault return cage';
  node.position.copy(bottom);
  node.rotation.y = yaw;
  scene.add(node);
  const platform = physics.addPlatformBoxes('rootvault_lift_car', node, [
    { x: 0, y: -0.13, z: 0, hx: 1.12, hy: 0.13, hz: 1.16, yaw: 0 },
    { x: -1.1, y: 0.43, z: 0, hx: 0.07, hy: 0.43, hz: 1.16, yaw: 0 },
    { x: 1.1, y: 0.43, z: 0, hx: 0.07, hy: 0.43, hz: 1.16, yaw: 0 },
  ]);

  let phase: LiftPhase = 'bottom';
  let elapsed = 0;
  let state: ZoneCtx['rpg']['core']['state'] | undefined;
  const open = () => {
    const rpg = zone.ctx?.rpg;
    if (!rpg) return false;
    if (rpg.flag('rootvault_lift_open')) return true;
    // An early fall can leave a rider below the gallery brakes, even though the Heart is safe.
    const quest = rpg.quests.progress('mq05');
    const step = quest && rpg.quests.currentStep(quest)?.id;
    return !rpg.quests.isComplete('mq05') && step !== 'keelwarden' && step !== 'chime';
  };
  dressLift(zone, node, top, near, far, open);
  const duration = (top.y - bottom.y) / 10;
  sites.set('rootvault_lift_car', new Vector3(), { anchor: node, platform });
  sites.set('rootvault_lift', bottom);
  sites.addInteractable({
    id: 'rootvault_lift', kind: 'object', pos: new Vector3(), anchor: node, radius: 2.3,
    name: 'Rootvault Return Lift', verb: 'Ride',
    canUse: () => phase === 'bottom' && open() && zone.ctx?.player.platform === platform,
    onUse: () => { phase = 'rising'; elapsed = 0; },
  });
  zone.ways.add({
    id: 'rootvault_return_lift', kind: 'mover', noun: 'Return lift', oneWay: true, speed: 10,
    from: { place: 'rootvault_heart', pos: bottom }, to: { place: 'anchorhold', pos: shore.pos },
    path: [bottom, top, shore.pos], open,
  });

  physics.onBeforeStep((dt: number) => {
    const ctx = zone.ctx;
    if (!ctx) return;
    if (state !== ctx.rpg.core.state) {
      state = ctx.rpg.core.state;
      phase = 'bottom';
      elapsed = 0;
      node.position.copy(bottom);
      platform.sync(dt, false);
      return;
    }
    if (phase === 'bottom') return;
    if (phase === 'top') {
      if (ctx.player.platform === platform) elapsed = 0;
      else if ((elapsed += dt) >= 6) { phase = 'descending'; elapsed = 0; }
      return;
    }
    const rising = phase === 'rising';
    const progress = Math.min(1, (elapsed += dt) / duration);
    const distance = smoothstep(0, 1, progress);
    node.position.lerpVectors(bottom, top, rising ? distance : 1 - distance);
    platform.sync(dt);
    if (progress === 1) {
      phase = rising ? 'top' : 'bottom';
      elapsed = 0;
      if (rising) bus.emit('campaignTransit', { id: 'rootvault_lift', from: bottom.clone(), to: top.clone() });
    }
  });
}
