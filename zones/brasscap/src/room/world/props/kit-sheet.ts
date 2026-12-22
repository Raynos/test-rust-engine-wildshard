// The country kit stood in rows for looking at (`?kit`): every instanced kind
// three times over, then the things that are modelled afresh each time, a few
// of each. See scatter.ts, which clears the ground for it.
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { roadEdge } from '../roads.ts';
import { balancedRock, barrelCactus, bedColour, cairn, cholla, log, pricklyPear, rock, saguaro, snag, steerSkull, stump } from './nature.ts';

/**
 * Where the sheet stands: the first flat of open mesa with no road across it
 * and the sun on it. Left on `window.__kit` for the camera.
 */
export function findKitGround(g: { heightAt(x: number, z: number): number }): { x: number; z: number } {
  const sx = -0.8 / Math.hypot(0.8, 0.45);
  const sz = 0.45 / Math.hypot(0.8, 0.45);
  const sunlit = (x: number, z: number): boolean => {
    const y = g.heightAt(x, z) + 1;
    for (let dist = 6; dist < 500; dist += 6) if (g.heightAt(x + sx * dist, z + sz * dist) > y + dist * 0.256) return false;
    return true;
  };
  for (let z = 40; z < 460; z += 10) {
    for (let x = 60; x < 460; x += 10) {
      const y = g.heightAt(x, z);
      if (y < 240 || y > 262) continue;
      let ok = true;
      for (let dz = -18; dz <= 18 && ok; dz += 4) {
        for (let dx = -32; dx <= 32 && ok; dx += 4) {
          if (Math.abs(g.heightAt(x + dx, z + dz) - y) > 2.6 || roadEdge(x + dx, z + dz) < 2) ok = false;
          else if ((dx + 32) % 16 === 0 && (dz + 18) % 12 === 0 && !sunlit(x + dx, z + dz)) ok = false;
        }
      }
      if (!ok) continue;
      (globalThis as unknown as { __kit: unknown }).__kit = { x, z };
      return { x, z };
    }
  }
  (globalThis as unknown as { __kit: unknown }).__kit = { x: 335, z: 66 };
  return { x: 335, z: 66 };
}

export function layKit(d: Dresser, cx: number, cz: number): void {
  const g = d.ground;
  const rng = new Rng(7);
  const small = ['grass_a', 'grass_b', 'grass_c', 'bunch', 'stones', 'stone', 'sage_a', 'sage_b', 'sage_c', 'yucca', 'agave', 'ocotillo', 'tumble', 'reeds'];
  small.forEach((name, i) => {
    for (let k = 0; k < 3; k++) {
      const x = cx - 30 + i * 4.4;
      const z = cz + 10 + k * 2.4;
      const tint: [number, number, number] = name === 'stones' || name === 'stone' ? bedColour(250 - k * 60) : [1, 1, 1];
      d.put(name, x, g.heightAt(x, z), z, k * 2.1, 0.8 + k * 0.3, tint);
    }
  });
  const trees = ['juniper_a', 'juniper_b', 'juniper_c', 'mesquite_a', 'mesquite_b', 'willow_a', 'willow_b', 'cottonwood_a', 'cottonwood_b', 'cottonwood_c'];
  trees.forEach((name, i) => {
    const x = cx - 30 + i * 6.8;
    const z = cz - 14;
    d.put(name, x, g.heightAt(x, z), z, i * 1.3, 1);
  });
  let i = 0;
  const stand = (fn: (m: Parameters<Parameters<Dresser['place']>[3]>[0], y: number) => void, gap = 4): void => {
    const x = cx - 31 + i * 0.85;
    const z = cz - 1;
    d.place(x, z, i * 0.9, fn);
    i += gap;
  };
  for (const h of [2.4, 4.2, 5.6, 7.8]) stand((m) => saguaro(m, rng, h));
  stand((m) => pricklyPear(m, rng, 1));
  stand((m) => pricklyPear(m, rng, 1.4));
  stand((m) => barrelCactus(m, rng, 0.8), 3);
  stand((m) => cholla(m, rng, 1.4), 3);
  stand((m) => snag(m, rng, 3.4));
  stand((m) => snag(m, rng, 4.4));
  stand((m) => log(m, rng, 2.6));
  stand((m) => stump(m, rng, 0.5), 3);
  stand((m, y) => rock(m, rng, 1.0, 1.3, 0.9, bedColour(y), { style: 'boulder', seam: 0xdcb08a }));
  stand((m, y) => rock(m, rng, 0.9, 1.0, 0.8, bedColour(y - 100), { style: 'block' }));
  stand((m, y) => rock(m, rng, 1.5, 0.5, 1.1, bedColour(y - 3), { style: 'slab' }));
  stand((m) => rock(m, rng, 0.6, 0.5, 0.5, [0.3, 0.22, 0.2], { style: 'cobble' }), 3);
  stand((m) => rock(m, rng, 0.3, 0.3, 0.3, bedColour(200), { cheap: true }), 2);
  stand((m, y) => cairn(m, rng, 1.4, bedColour(y)), 3);
  stand((m, y) => balancedRock(m, rng, 4.6, y), 5);
  stand((m) => steerSkull(m), 2);
}
