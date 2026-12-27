// Glowfen: a mangrove fen at night, with lanterns, a shrine and a raft. The world of the live zone, without its quest.
import * as THREE from 'three';
import { defineZone, surface } from '@engine2/sdk';
import { caps, glows, jetty, lanterns, mangroves, materials, motes, pads, raft, shrine, water } from './parts/fen.ts';
import { FEN, SPAWN } from './parts/land.ts';
import { addRoads, layRoads, roadLand } from './parts/travel.ts';
import { floor, MOON_DIRECTION, SKY, sky } from './shaders/index.ts';

export default defineZone({
  slug: 'glowfen', name: 'Glowfen', seed: 1,
  source: 'shard-glowfen@60f89a861375dd10aff9a1a766d66e6c94d73817',
}, (zone) => {
  const M = materials(), land = zone.travel ? roadLand(zone) : FEN;
  if (zone.travel) layRoads(zone);

  // The night: a cold moon over the shrine, a little light from the sky, and mist.
  zone.sky({ zenith: SKY.top, horizon: SKY.mid, ground: SKY.bottom, shader: surface(sky) });
  const moonAt = MOON_DIRECTION.clone().multiplyScalar(150).setY(120);
  zone.sun({ towards: moonAt, colour: '#a9c2ff', intensity: 0.55 });
  zone.ambient('#4a6fa8', '#0b1a14', 0.55);
  // The live zone also lights things with a picture of its sky, at 0.35. Matte things get pi times its average colour.
  zone.ambient(SKY.mid, new THREE.Color(0.04, 0.1, 0.08), 0.35 * Math.PI);
  // Travelling, the room's mist would hide the fen from its neighbours, even if it lay low between the trunks: the water would be gone.
  zone.fog({ colour: '#14243a', density: zone.travel ? 0.003 : 0.02 });
  zone.halo('#1b2a4a');
  zone.exposure(1.15);
  zone.glow(0.9);
  // The room's glow is an UnrealBloomPass at strength 0.9 and radius 0.55. The engine's own glow stands for its two narrow sizes, this for the other three.
  zone.view([-36, 1.4, -14], 0.464, 0.045); zone.music(120);
  zone.underfoot('fen_floor');
  zone.look({ wideGlow: 1.4 });
  // The room's plain light that nothing dims. Not decided yet: only with ?looks=1.
  zone.tryLook({ shade: 'undimmed' });
  const glow = zone.live('glowfen.glow', 0.2);

  // By this name the ring of roads knows that its verges want the same mist: tools/world/src/ring.ts.
  zone.ground(FEN.height, { step: 500 / 256, colour: FEN.colour, material: zone.travel ? surface(floor, {}, { name: 'land-and-verges' }) : new THREE.MeshStandardMaterial({ name: 'fen-floor', vertexColors: true, roughness: 0.95 }), surface: 'mud' });
  zone.part('water', water);
  zone.part('mangroves', (part) => mangroves(part, M, land));
  caps(zone, M, land);
  zone.part('glows', (part) => glows(part, land));
  pads(zone, M, land);
  zone.part('jetty', (part) => jetty(part, M));
  raft(zone, M);
  zone.part('shrine', (part) => shrine(part, M, zone, glow));
  zone.part('lanterns', (part) => lanterns(part, M, land));
  motes(zone);
  if (zone.travel) addRoads(zone, M);
  zone.spawn([SPAWN.x, 1, SPAWN.z]);

  if (zone.travel) zone.loss('trees: a trace of light from the caps at their feet lies on them, which the live zone doesn\'t have'); zone.loss('trees and water: the mist on them is the room\'s, but never more than 0.6 of it');
  if (zone.travel) zone.loss('land: the room\'s mist lies on it, but only the zone\'s thinner one on the jetty, the shrine, the reeds and the pads');
  zone.loss('bloom: the wide part of it is the engine\'s own for this zone; the narrow part begins at white, and in the live zone at 0.55');
  zone.loss('water: it mirrors the sky without the moon, and nothing of what stands in it');
  zone.loss('fireflies and spores: near the edge of the picture a dot is drawn out a little, as a ball there is; the live zone keeps it round');
  zone.loss('lamps: each wavers with one sine, not two, at the same speed and strength');
  zone.loss('raft: it leaves on a timetable (10 s wait, 45 s each way), not when someone steps on');
  zone.loss('shrine: the six lit sockets, the great flame and the lit trail only appear during the quest, so they are left out');
  zone.loss('lanterns: they are scenery; picking them up belongs to the quest');
  zone.loss('sky light: the picture of the sky that lit shiny things became two plain colours, from above and below');
});
