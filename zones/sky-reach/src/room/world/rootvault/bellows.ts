import type { Vector3 } from 'three';
import { audio } from '../../../cuts/audio.ts';
import { COL } from '../../../cuts/fx.ts';
import { detail } from '../artDistance.ts';
import { updraftVisual } from '../skyways.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { brass, cool, gold, jade, steel } from './palette.ts';
import type { Player } from '../../../cuts/types.ts';
import { PI, V } from '../kitewick/craft.ts';
import { heartAngle } from './roots.ts';

const ports = Array.from({ length: 8 }, (_, i) => {
  // The west mouth faces down the Keel Current, clear of the lift cables.
  const a = i === 3 ? PI - .13 : (heartAngle(i) + heartAngle(i + 1)) / 2;
  return { x: Math.cos(a), z: Math.sin(a) };
});

/** The sweep carries you off a 17 m disc. Round the nearest root from
 * outside, then come down between its neighbours on the tiled inner ring. */
export function rebound(player: Player, center: Vector3): number | null {
  if (!player.thrownByBoss || player.mode === 'vehicle' || player.mode === 'cutscene') return null;
  const dx = player.pos.x - center.x, dz = player.pos.z - center.z;
  const dy = player.pos.y - center.y;
  const r = Math.hypot(dx, dz);
  if (dy > 6 || dy < -3 || r < 17.25 || r > 23) return null;
  let index = 0, best = -Infinity;
  for (let i = 0; i < ports.length; i++) {
    const dot = ports[i].x * dx + ports[i].z * dz;
    if (dot > best) { best = dot; index = i; }
  }
  const { x, z } = ports[index];
  // Park inside the mouth of the west current. A second tap or an
  // ordinary jump at the gate still takes the rider to Fisher's Cove.
  const landing = index === 3 ? 7.3 : 10.8;
  const to = V(center.x + x * landing, center.y + .06, center.z + z * landing);
  const bend = V(center.x + x * 20.8, center.y, center.z + z * 20.8);
  player.returnOnGust(to, 5.7, 1.31, bend);
  return index;
}

/** Flared pipes draw from the same blue band as the shaft below.
 * All eight are part of the masonry batch. One moving wind serves the
 * whole circumference, out of the draw list whenever it isn't playing. */
export function keelBellows(z: Zone, kit: Kit, center: Vector3): void {
  const mouths = ports.map(({ x, z: dz }) => {
    const mouth = center.clone().add(V(18.95 * x, -1.46, 18.95 * dz));
    const b = kit.at(mouth.x, mouth.y, mouth.z, Math.atan2(x, dz)).b;
    b.lathe([[.61,-3.7],[.81,-2.84],[.84,-1.6],[1.12,-.86],[1.66,-.3],
      [1.76,-.16],[1.68,.012],[1.47,.08],[1.36,-.15],[.74,-1.03],[.59,-1.54]], 16, jade);
    b.ring(1.63,.115,5,16,brass,0,-.013,0);
    b.ring(1.37,.052,4,16,cool,0,-.16,0);
    b.cyl(.705,.62,.156,12,cool,0,-1.227,0);
    b.cyl(.928,.905,.24,12,gold,0,-1.79,0);
    b.pole(V(0,-3.45,0),V(0,-3.97,-4.6),.68,9,steel,1.09);
    b.cyl(.877,.834,.27,12,gold,0,-3.13,0);
    for (const side of [-1, 1]) {
      b.beam(V(.65*side,-2.42,0),V(1.36*side,-.83,-3.7),.21,brass);
      b.beam(V(1.23*side,-.56,-.3),V(2.64*side,-.31,-3.97),.24,steel);
    }
    const done = detail(b,'throughMid');
    for (let j=0;j<12;j++) {
      b.push().rotateY(j*PI/6);
      b.pole(V(0,-2.93,.778),V(0,-1.44,.85),.073,5,brass);
      b.pole(V(0,-1.44,.85),V(0,-.2,1.63),.084,5,brass,.061);
      b.box(.16,.148,.216,j%3 ? gold : cool,0,.04,1.63);
      b.pop();
    }
    done();
    return mouth;
  });
  const air = updraftVisual(z.h.scene, 0, 0, 0, 9, 2.3, 15, 36);
  air.mesh.name = 'Keel bellows';
  air.mesh.visible = false;
  const pitches = [.75, .843, .944, 1, 1.125, 1.26, 1.415, 1.5];
  let left = 0;
  let note = 0;
  z.ticks.push((dt, { player, fx }) => {
    if (left > 0) {
      const old = left;
      left = Math.max(0, left - dt);
      air.mesh.visible = left > 0;
      air.mat.uniforms.uOn.value = Math.min(1, left * 2.2);
      if (left < .19 && old >= .19 && player.launched) {
        audio.play('bell_toll', { pos: player.pos, pitch: note * 1.5, volume: .36 });
        fx.ring(player.pos, .18, 2.83, .43, COL.cyan, .38);
      }
    }
    if (!player.thrownByBoss || center.distanceToSquared(player.pos) > 24 ** 2) return;
    const slot = rebound(player, center);
    if (slot === null) return;
    left = 1.38;
    note = pitches[slot];
    const mouth = mouths[slot];
    air.mesh.position.copy(mouth);
    air.mesh.visible = true;
    air.mat.uniforms.uOn.value = 1;
    audio.play('bell_toll', { pos: mouth, pitch: note, volume: .67 });
    fx.ring(mouth, .36, 4.7, .61, COL.cyan, .51);
    fx.burst(player.pos, 29, COL.cyan, 7, .061, .87, -4);
  });
}
