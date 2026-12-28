// Movements that one hero has and every hero shall have, in one small file: `moves.wshero`. For each teacher it holds a body of the joints that
// all heroes share, with the clips and no surface to speak of. The engine fits them to whoever lacks them (crates/hero/src/learn.rs), so no hero
// file is made again for them.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { decodeHero, encodeHero, poseHero, type Hero, type HeroBone } from './hero.ts';
import { blank, clipOf, writeWebp, type Shot } from './hero-kit.ts';

/** Every bone from the one that it hangs on. */
const apart = (world: readonly Matrix4[], parents: readonly number[]): (Shot[number] & { scale: Vector3 })[] => world.map((m, i) => {
  const move = new Vector3(), turn = new Quaternion(), scale = new Vector3(), up = parents[i]!;
  (up < 0 ? m.clone() : world[up]!.clone().invert().multiply(m)).decompose(move, turn, scale);
  return { move, turn, scale };
});

/** A hero's joints alone, with some of the clips. */
export function teacher(hero: Hero, names: readonly string[]): Hero {
  const kept = hero.bones.flatMap((b, i) => (b.joint ? [i] : [])), stands = kept.map((i) => hero.bones[i]!.inverse.clone().invert());
  // The nearest joint above. What lies between them, such as a second spine, is in their places.
  const parents = kept.map((i) => { let up = hero.bones[i]!.parent; while (up >= 0 && !kept.includes(up)) up = hero.bones[up]!.parent; return kept.indexOf(up); });
  const bones: HeroBone[] = apart(stands, parents).map((b, k) => ({ ...b, name: hero.bones[kept[k]!]!.name, joint: hero.bones[kept[k]!]!.joint, parent: parents[k]!, inverse: hero.bones[kept[k]!]!.inverse }));
  const clips = names.map((name) => {
    const clip = hero.clips.find((c) => c.name === name);
    if (!clip) throw new Error(`${hero.name} has no clip '${name}'.\n  Fix: make that hero again, or leave the name out`);
    if (clip.added) throw new Error(`${hero.name}'s clip '${name}' goes on top of another pose, which only fits its own hero.\n  Fix: leave the name out`);
    const { tracks: _, samples, ...shape } = clip;
    const shots = Array.from({ length: samples }, (_s, s) => { const at = poseHero(hero, clip, s); return apart(kept.map((i, k) => at[i]!.clone().multiply(stands[k]!)), parents); });
    return clipOf(shape, shots, bones);
  });
  const surface = blank(3);
  for (let i = 0; i < 3; i++) { surface.position.set([i * 0.01, 0, 0], i * 3); surface.normal[i * 3 + 1] = 1; surface.weights[i * 4] = 1; }
  return {
    name: hero.name, tall: hero.tall, bones, clips, surface, paints: [{ name: 'none', colour: [1, 1, 1] }], levels: [{ index: Uint32Array.of(0, 1, 2), error: 0 }],
    picture: writeWebp({ width: 1, height: 1, data: new Uint8Array(4).fill(255) }, 50),
  };
}

/** The whole file, out of the finished heroes in a folder. `teachers`: whose clips, such as `name=swim,tread,dive,hover,glide`. */
export function movesOf(folder: string, teachers: readonly string[]): { file: Buffer; heroes: Hero[] } {
  if (!teachers.length) throw new Error('Nobody is named who teaches the others.\n  Fix: name a hero and the clips: wshard moves out/heroes swimmer=swim,tread,dive,hover,glide');
  const heroes = teachers.map((t) => {
    const [name, clips] = [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1).split(',').filter(Boolean)];
    const from = join(folder, `${name}.wshero`);
    if (!existsSync(from)) throw new Error(`There is no ${from}, whose clips everybody learns.\n  Fix: make it with wshard hero ${name}`);
    return teacher(decodeHero(readFileSync(from)), clips);
  });
  return { file: Buffer.concat(heroes.map(encodeHero)), heroes };
}
