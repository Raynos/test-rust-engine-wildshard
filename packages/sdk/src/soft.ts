// What people go through only because of a word in its material's name. The cook guesses so for water, glass, smoke and leaves, which most authors never
// speak of: a wall of "waterfall rock" would let everybody through. What an author says counts before any word, so the hand-in asks for it.
import type { OpenPack } from './read.ts';

/** The same words as in crates/cook/src/solid.rs, `NO_WORDS`. */
export const SOFT_WORDS: readonly string[] = ['glass', 'water', 'river', 'waterfall', 'foam', 'fire', 'flame', 'smoke', 'steam', 'mist', 'fog', 'cloud', 'clouds', 'leaf', 'leaves', 'foliage'];

export interface Soft { material: string; word: string; meshes: string[]; copies: number; /** Its author said `solid(object)`, and that counts. */ said: boolean }

/** By material: all that is whole to look at, stands still, and has such a word in its name, unless its author said `solid(object, false)`. A tree
 *  that is marked solid still has soft leaves: that is about its trunk. */
export function softByName({ pack: p }: OpenPack): Soft[] {
  const marked = new Set(p.colliders.flatMap((c) => (c.instances === undefined ? [] : [c.instances]))), all = new Map<string, Soft>();
  p.instances.forEach((g, i) => {
    const m = p.materials[g.material]!, word = m.name.toLowerCase().split(/[^a-z]+/).find((w) => SOFT_WORDS.includes(w));
    if (!word || g.solid === false || g.mover !== undefined || g.kind === 'plant' || m.screen || m.alpha === 'blend' || m.alpha === 'add') return;
    if (g.kind === 'tree' && marked.has(i)) return;
    const said = marked.has(i), key = `${said} ${m.name}`, mesh = p.meshes[g.mesh]!.name || 'something without a name';
    const one = all.get(key) ?? all.set(key, { material: m.name, word, meshes: [], copies: 0, said }).get(key)!;
    one.copies += g.xf.n;
    if (!one.meshes.includes(mesh)) one.meshes.push(mesh);
  });
  return [...all.values()].sort((a, b) => b.copies - a.copies);
}

/** One sentence for each that nobody has said anything about. */
export function softNotes(open: OpenPack): string[] {
  return softByName(open).filter((s) => !s.said).map((s) => {
    const who = s.meshes.slice(0, 3).join(', ') + (s.meshes.length > 3 ? ` and ${s.meshes.length - 3} more` : '');
    return `people go through ${who}, only since the material is called '${s.material}' and '${s.word}' is in that name. Say which it is: solid(object) holds them, solid(object, false) lets them through`;
  });
}
