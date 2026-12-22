import { CatmullRomCurve3, Vector3 } from 'three';
import { bus } from '../../../cuts/events.ts';
import { audio } from '../../../cuts/audio.ts';
import { dampAngle } from '../../util/noise.ts';
import { makeMerchantBalloon } from '../../world/kitewick/merchant.ts';
import type { Zone, ZoneCtx } from '../../world/zone.ts';

type Port = 'kitewick' | 'windfall';
type Phase = 'away' | 'arriving' | 'berthed' | 'crossing' | 'leaving';

interface Berth {
  id: Port;
  basket: Vector3;
  shore: Vector3;
  yaw: number;
}



const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The trader, talk point and solid basket travel on one mover between two markets. */
export function installMerchantVoyage(zone: Zone): void {
  const { node, plat, base } = makeMerchantBalloon(zone);
  const { sites, physics, world } = zone.h;
  const berthed = (id: Port, basket: Vector3, yaw: number): Berth => {
    const front = v(Math.sin(yaw), 0, Math.cos(yaw));
    const shore = basket.clone().addScaledVector(front, 5.15);
    const half = basket.clone().addScaledVector(front, 3.36);
    const island = zone.isl(id);
    shore.y = (island.topY(shore.x, shore.z) ?? basket.y) + 0.07;
    const atLip = island.topY(half.x, half.z) ?? basket.y;
    basket.y = Math.max(basket.y + 0.16, atLip + 0.12);
    world.addClearing(id, basket.x, basket.z, 7.2);
    world.addClearing(id, shore.x, shore.z, 4.3);
    sites.set(`merchant_berth_${id}`, shore);
    return { id, basket, shore, yaw };
  };
  const home = berthed('kitewick', base.clone(), 0.5);
  const lookout = berthed('windfall', zone.pt('windfall', 15, -23), 0.1);
  const meeting = sites.set('merchant_current_berth', home.shore);
  const deck = sites.set('merchant_balloon', v(0, 0.34, -0.13), { radius: 5, halfHeight: 4, anchor: node, platform: plat });
  const lip = sites.set('merchant_basket_lip', v(0, 0.06, 3.15), { anchor: node, platform: plat });
  sites.set('merchant_bartleby_post', v(-1.8, 0.08, -1.25), { anchor: node, platform: plat });
  zone.ways.addMover(deck.id, 'Merchant Balloon', deck, undefined, [lip.pos]);
  zone.npcs.add('bartleby', v(0, 0.06, -1.1), 0, node);
  sites.addInteractable({
    id: 'merchant_balloon', kind: 'object', pos: v(0, 0.1, 3.15), anchor: node,
    name: 'The Merchant Balloon', verb: 'Visit', radius: 0.15, markerY: 1.8,
  });

  let phase: Phase = 'away';
  let berth = home;
  let time = 0;
  let path: CatmullRomCurve3 | null = null;
  let duration = 1;
  let previousState: ZoneCtx['rpg']['core']['state'] | undefined;
  const hidden = base.clone().setY(physics.cloudY - 16);
  const direction = new Vector3();

  for (const stop of [home, lookout]) zone.ways.add({
    id: `merchant:${stop.id}`, kind: 'rope', noun: 'Basket gangway',
    from: { place: stop.id, pos: stop.shore }, to: { place: deck.id, pos: lip.pos },
    open: () => phase === 'berthed' && berth === stop,
  });

  function set(next: Phase): void {
    phase = next;
    time = 0;
    meeting.pos.copy(berth.shore);
    bus.emit('merchantVoyage', { phase, berth: berth.id });
  }

  function tuckAway(dt: number): void {
    node.visible = false;
    node.position.copy(hidden);
    plat.sync(dt, false);
    path = null;
    set('away');
  }

  function drift(stop: Berth, comingIn: boolean): Vector3[] {
    const { basket, yaw } = stop;
    const out = v(-Math.sin(yaw), 0, -Math.cos(yaw));
    const far = basket.clone().addScaledVector(out, 19).add(v(0, 52, 0));
    const fly = basket.clone().addScaledVector(out, 10).add(v(0, 27, 0));
    const near = basket.clone().addScaledVector(out, 3).add(v(0, 7.5, 0));
    return comingIn ? [far, fly, near, basket] : [basket, near, fly, far];
  }

  const crossing = [home.basket, v(-66, 282, 69), v(-50, 289, 112), v(35, 291, 125), v(99, 306, 111),
    v(102, 329, 38), v(84, 334, -28), v(61, 326, -65), lookout.basket.clone().add(v(0, 24, -10)), lookout.basket];
  for (const points of [crossing, drift(home, true), drift(lookout, true)]) {
    world.clearFlyingRocks(new CatmullRomCurve3(points).getSpacedPoints(48), 8);
  }

  function transit(next: Phase, points: Vector3[], seconds: number): void {
    path = new CatmullRomCurve3(points);
    duration = seconds;
    node.visible = true;
    set(next);
  }

  function cross(): void {
    const from = berth;
    berth = from === home ? lookout : home;
    transit('crossing', from === home ? crossing : [...crossing].reverse(), 28);
    audio.play('ferry_horn', { pos: node.position, power: 0.42 });
  }

  tuckAway(1 / 60);
  physics.onBeforeStep((dt: number) => {
    const ctx = zone.ctx;
    if (!ctx) return;
    const { rpg, player } = ctx;
    if (previousState !== rpg.core.state) {
      previousState = rpg.core.state;
      tuckAway(dt);
    }
    const open = rpg.happenings.isActive('merchant_balloon');
    time += dt;
    if (phase === 'away' && open) {
      berth = player.pos.distanceToSquared(home.basket) <= player.pos.distanceToSquared(lookout.basket) ? home : lookout;
      node.rotation.y = berth.yaw;
      const approach = drift(berth, true);
      node.position.copy(approach[0]);
      plat.sync(dt, false);
      transit('arriving', approach, 9);
    } else if (phase === 'berthed') {
      const boarding = player.platform === plat || player.pos.distanceToSquared(lip.pos) < 7 ** 2;
      const inShop = rpg.dialog.current?.npcId === 'bartleby';
      if (!open && !boarding && !inShop) transit('leaving', drift(berth, false), 8);
      else if (open && time > 37 && !inShop && !(boarding && player.platform !== plat)) cross();
    }
    if (!path) return;
    const u = Math.min(1, time / duration);
    const along = u * u * (3 - 2 * u);
    path.getPointAt(along, node.position);
    if (phase === 'crossing') {
      path.getTangentAt(along, direction);
      const flightYaw = Math.atan2(direction.x, direction.z);
      node.rotation.y = dampAngle(node.rotation.y, u < 0.83 ? flightYaw : berth.yaw, 2.4, dt);
    }
    if (u >= 1) {
      if (phase === 'leaving') {
        tuckAway(dt);
        return;
      }
      node.position.copy(berth.basket);
      node.rotation.y = berth.yaw;
      path = null;
      set('berthed');
    }
    plat.sync(dt);
  });
}
