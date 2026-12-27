// The free windskiffs: the room's own boat, one off the shore of each island at a border and one at Anchorhold.
import { Group } from 'three';
import type { Zone } from './room/world/zone.ts';
import { windskiff } from './room/world/kitewick/windskiff.ts';

/** Where each waits: its island, and from the island's middle the way to its berth. */
const BERTHS = [
  { name: 'Windskiff • west gate', island: 'westgate', x: 4, z: 40 },
  { name: 'Windskiff • east gate', island: 'eastgate', x: -4, z: 40 },
  { name: 'Windskiff • north gate', island: 'northgate', x: 40, z: 4 },
  { name: 'Windskiff • south gate', island: 'southgate', x: 40, z: -4 },
  { name: 'Windskiff • Anchorhold', island: 'anchorhold', x: -30, z: 60 },
] as const;
export interface Berth { name: string; x: number; y: number; z: number; facing: number }

/** Five copies of one model, each looking to -z round its origin. They hover a metre above the shore, bow out to the open sky. */
export function boats(z: Zone): { berth: Berth; craft: Group }[] {
  const { node } = windskiff(z, false); node.removeFromParent(); node.rotation.y = Math.PI;
  return BERTHS.map((b) => {
    const { def } = z.isl(b.island), rim = z.rim(b.island, def.x + b.x, def.z + b.z, .98), craft = new Group(), copy = node.clone();
    copy.name = 'windskiff'; craft.name = b.name; craft.add(copy);
    return { berth: { name: b.name, x: rim.x, y: rim.y + 1, z: rim.z, facing: Math.atan2(-b.x, -b.z) }, craft };
  });
}
