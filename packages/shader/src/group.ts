// Packs a zone's shaders into groups: one group is one pipeline, so it must share fixed state.
import { LIMITS, type Compiled } from './compile.ts';

export interface Group { key: string; members: number[]; nodes: number; bytes: number; textures: number; moves: boolean }
export interface Grouping { groups: Group[]; /** What is over a limit and why. Empty means it fits. */ over: string[]; /** Fits, but worth knowing. */ notes: string[] }

/** What a pipeline fixes: shaders that differ here can't share one. */
export const stateKey = ({ info: { state: s } }: Compiled): string => `${s.alpha} ${s.side}${s.screen ? ' screen' : ''}`;

/** Largest first, each into the first group with room. The same shaders always give the same groups, in any order. */
export function groupShaders(shaders: readonly Compiled[], engineBytes = 0): Grouping {
  const over: string[] = [], notes: string[] = [], groups: Group[] = [];
  const order = shaders.map((_, i) => i).sort((a, b) => { const p = shaders[a].module, q = shaders[b].module; return q.nodes - p.nodes || q.wgsl.length - p.wgsl.length || (p.name < q.name ? -1 : 1); });
  const names = new Map<string, number>(), hashes = new Map<string, string>();
  for (const i of order) {
    const s = shaders[i], { name, nodes, wgsl, hash, textures, maxOffset } = s.module, key = stateKey(s), same = names.get(name);
    if (same !== undefined) { over.push(`Two shaders are called "${name}".`); continue; }
    names.set(name, i);
    const twin = hashes.get(hash + key); if (twin) notes.push(`"${name}" and "${twin}" are the same code: use one shader with two materials.`); else hashes.set(hash + key, name);
    for (const o of s.info.over) over.push(`"${name}": ${o}`);
    const bytes = wgsl.length;
    if (nodes > LIMITS.groupNodes) over.push(`"${name}" alone has ${nodes} steps, and a group holds ${LIMITS.groupNodes}.`);
    let g = groups.find((q) => q.key === key && q.members.length < LIMITS.groupSize && q.nodes + nodes <= LIMITS.groupNodes && q.bytes + bytes <= LIMITS.bytes);
    if (!g) groups.push((g = { key, members: [], nodes: 0, bytes: engineBytes, textures: 0, moves: false }));
    g.members.push(i); g.nodes += nodes; g.bytes += bytes; g.textures = Math.max(g.textures, textures); g.moves ||= maxOffset > 0;
  }
  const grounds = shaders.filter((s) => s.info.ground); if (grounds.length > 1) over.push(`${grounds.length} shaders are marked ground (${grounds.map((s) => s.module.name).join(', ')}), and a zone may have one.`);
  const states = [...new Set(groups.map((g) => g.key))];
  const why = () => `${states.length} kinds of fixed state (${states.map((k) => { const n = groups.filter((g) => g.key === k); return `${k}: ${n.length} ${n.length === 1 ? 'group' : 'groups'}, ${n.reduce((q, g) => q + g.nodes, 0)} steps`; }).join('; ')})`;
  if (groups.length > LIMITS.groups) over.push(`${groups.length} groups, ${LIMITS.groups} allowed: ${why()}. Shaders that differ only in numbers or pictures can be one shader with params.`);
  else if (groups.length > LIMITS.groupsAim) notes.push(`${groups.length} groups, and ${LIMITS.groupsAim} is the aim: ${why()}.`);
  return { groups, over, notes };
}
