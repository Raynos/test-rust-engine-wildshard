import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Zone } from '../zone.ts';
import { contact } from './contact.ts';
import { roads } from './routes.ts';
import { pavement } from './stones.ts';

export function layRoads(zone: Zone): void {
  for (const [id, paths] of Object.entries(roads)) {
    if (!paths?.some(path => path.cart)) continue;
    const island = zone.isl(id), { x, z, seed } = island.def;
    const b = zone.kit(id).at(x, 0, z).b;
    const ground = contact(island);
    const rng = new Rng(seed * 5791 + 149);
    const close = detail(b, 'near');
    pavement(b, ground, rng, id);
    close();
  }
}
