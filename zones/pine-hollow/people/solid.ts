// What is solid here. A pack lists as `colliders` only what its author called so; the cook makes solid whatever is drawn and
// stands still. The town in the crowns is of the second sort: its decks hold everybody, and the list lacks them.
import type { OpenPack } from '@engine2/sdk/life';

/** The cook's words for what holds nobody (crates/cook/src/solid.rs), as far as the town has such things. */
const SOFT = /\b(water|glass|leaf|leaves)\b/i;

export function solidOf(open: OpenPack): OpenPack {
  const p = open.pack, had = new Set(p.colliders.map((c) => c.instances)), named = new Set(p.colliders.filter((c) => c.instances === undefined).map((c) => c.mesh));
  const more = p.instances.flatMap((s, instances) => (s.kind === 'static' && s.mover === undefined && !had.has(instances) && !named.has(s.mesh) && p.meshes[s.mesh]!.name.startsWith('town ') && !SOFT.test(p.materials[s.material]!.name) ? [{ mesh: s.mesh, instances, surface: 'wood' }] : []));
  if (!more.length) throw new Error('The town in the crowns is not in this pack');
  return { ...open, pack: { ...p, colliders: [...p.colliders, ...more] }, f32: open.f32.bind(open), u32: open.u32.bind(open) };
}
