// Glowfen: a mangrove fen at night, with lanterns, a shrine and a raft. The world of the live zone, without its quest.
import * as THREE from 'three';
import { defineZone, surface } from '@engine2/sdk';
import { boards, caps, glows, jetty, lanterns, mangroves, materials, motes, pads, raft, shrine, water } from './parts/fen.ts';
import { FEN, SPAWN } from './parts/land.ts';
import { floor, FROM_OUTSIDE, MIST, MOON_DIRECTION, SKY, sky } from './shaders/index.ts';

export default defineZone({
  slug: 'glowfen', name: 'Glowfen', seed: 1,
  source: 'shard-glowfen@60f89a861375dd10aff9a1a766d66e6c94d73817',
}, (zone) => {
  const M = materials(), land = FEN;

  // The night: a cold moon over the shrine, a little light from the sky, and mist.
  zone.sky({ zenith: SKY.top, horizon: SKY.mid, ground: SKY.bottom, shader: surface(sky) });
  const moonAt = MOON_DIRECTION.clone().multiplyScalar(150).setY(120);
  zone.sun({ towards: moonAt, colour: '#a9c2ff', intensity: 0.55 });
  zone.ambient('#4a6fa8', '#0b1a14', 0.55);
  // The room also lights things with a picture of its sky, at 0.35. These are what a matt face gets of it, looking up and down: a sum over the whole sky.
  zone.ambient(new THREE.Color(0.0044, 0.008, 0.0232), new THREE.Color(0.0034, 0.0069, 0.0166), 1);
  // The room's mist, 120 m high, so that an eye far above the trees looks through as much of it as in the room. In the room there is nothing past
  // the border: here the neighbours sink into the same mist, and into the night sky behind it. From outside and from above things come out of it again: `outside` in the shaders.
  zone.fog({ colour: MIST.colour, density: MIST.density, height: 120, beyond: 1 });
  zone.halo('#1b2a4a');
  zone.exposure(1.15);
  zone.glow(0.9);
  zone.view([-36, 1.4, -14], 0.464, 0.045); zone.music(120);
  zone.underfoot('fen_floor');
  // The room's glow is an UnrealBloomPass at strength 0.9 and radius 0.55. The engine's own glow stands for its two narrow sizes, this for the other three.
  zone.look({ wideGlow: 1.4 });
  // The room's plain light that nothing dims. Not decided yet: only with ?looks=1.
  zone.tryLook({ shade: 'undimmed' });

  // By this name the ring of roads knows that its verges want the same mist: tools/world/src/ring.ts.
  zone.ground(FEN.height, { step: 2.5, colour: FEN.colour, material: surface(floor, {}, { name: 'land-and-verges', far: FROM_OUTSIDE.fen }), surface: 'mud' });
  zone.part('water', water);
  zone.part('mangroves', (part) => mangroves(part, M, land));
  caps(zone, M, land);
  zone.part('glows', (part) => glows(part, land));
  pads(zone, M, land);
  zone.part('jetty', (part) => jetty(part, M));
  raft(zone, M);
  zone.part('shrine', (part) => shrine(part, M));
  zone.part('lanterns', (part) => lanterns(part, M, land));
  motes(zone);
  boards(zone, M);
  zone.spawn([SPAWN.x, 1, SPAWN.z]);

  zone.loss('mist: the room\'s goes by the depth in front of the camera and ours by the distance, so at the sides of a wide picture ours is thicker');
  zone.loss('bloom: the engine\'s own two glows stand for the room\'s five blurs; what shines is raised so that they come out alike');
  zone.loss('water: the room\'s mirror goes out in one step when the eye crosses the middle to the north; here it does so over 30 m');
  zone.loss('fireflies and spores: near the edge of the picture a dot is drawn out a little, as a ball there is; the room keeps it round');
  zone.loss('raft: it leaves on a timetable (10 s wait, 45 s each way), not when someone steps on');
  zone.loss('shrine: the six lit sockets, the great flame and the lit trail only appear during the quest, so they are left out');
  zone.loss('lanterns: they are scenery; picking them up belongs to the quest');
  zone.loss('sky light: the picture of the sky that lit things became two plain colours, from above and below; its faint shine on the pads is left out');
  zone.loss('boards: six to ride on, which the room doesn\'t have');
});
