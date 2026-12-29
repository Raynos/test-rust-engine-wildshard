// A hero out of a zone's own code, and the kit's list of what the engine looks for in one.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { BOARD_BONES, HERO_MOST, heroOf, lacks, MOST_POSES, MOVEMENTS, STRIDES, tooMuch, type HeroBody, type HeroRecipe } from '../src/hero-code.ts';
import { decodeHero, encodeHero, JOINTS, poseHero, skin, type Hero } from '../src/hero.ts';
import { createZone } from '../src/own-repo.ts';

const repo = join(import.meta.dirname, '../../..'), read = (path: string): string => readFileSync(join(repo, path), 'utf8');

test('the kit knows the movements that the engine looks for, and no others', () => {
  const rust = read('crates/hero/src/play.rs'), from = rust.indexOf('fn of(hero: &Hero) -> Self {'), code = rust.slice(from, rust.indexOf('\n    }\n', from));
  assert.ok(from > 0 && code.length > 500, 'Known::of is somewhere else now');
  const names = (text: string): string[] => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]!), found = new Map<string, string>();
  // One name: `one("idle", Drive::Time, false)`. Or a list of names, each given to `one(name, ...)`.
  const single = [...code.matchAll(/\bone\("([^"]+)", Drive::(\w+), (true|false)\)/g)], lists = [...code.matchAll(/: (\[[^:;]*?\])\s*\.map\(\|names?\|[^:;]*?\bone\(name, Drive::(\w+), (true|false)\)/g)];
  for (const [, name, drive, added] of single) found.set(name!, `${drive!.toLowerCase()} ${added}`);
  for (const [, list, drive, added] of lists) for (const name of names(list!)) found.set(name, `${drive!.toLowerCase()} ${added}`);
  // Nothing in it is asked for in a way that this test doesn't read.
  assert.equal((code.match(/\bone\(/g) ?? []).length, single.length + lists.length, 'a movement is asked for in another way: teach this test');
  assert.deepEqual([...found].sort(), MOVEMENTS.map((m) => [m.name, `${m.drive} ${!!m.added}`]).sort());
  assert.deepEqual([...code.matchAll(/b\.name == "([^"]+)"/g)].map((m) => m[1]), [...BOARD_BONES]);
  assert.equal(Number(/let \(mut strides, mut many\) = \(\[0; (\d+)\], 0\)/.exec(code)?.[1]), STRIDES);
  // What the engine lends is what `wshard moves` says that it takes out of a hero who can swim.
  assert.deepEqual(MOVEMENTS.filter((m) => m.lent).map((m) => m.name).sort(), /swimmer=([\w,]+)/.exec(read('packages/sdk/src/hero-moves.ts'))![1]!.split(',').sort());
  // And the page for authors lists the same.
  const page = read('docs/hero-format.md');
  for (const m of MOVEMENTS) assert.ok(page.includes(`| \`${m.name}\` |`) && page.includes(`| ${m.what} |`), `docs/hero-format.md lacks '${m.name}'`);
});

test('the kit refuses what the engine refuses in a hero from outside', () => {
  const rust = read('crates/hero/src/strict.rs'), most = Object.fromEntries([...rust.matchAll(/\("([\w ]+)", \d+, ([\d_]+)\)/g)].map((m) => [m[1], Number(m[2]!.replaceAll('_', ''))]));
  assert.deepEqual(most, { ...HERO_MOST });
  assert.equal(Number(/const POSES: u64 = ([\d_]+);/.exec(rust)?.[1]?.replaceAll('_', '')), MOST_POSES);
});

// ---- the one that a new zone brings

const sdk = join(import.meta.dirname, '..'), at = realpathSync(mkdtempSync(join(tmpdir(), 'hero-code-'))), home = process.cwd(), log = console.log;
after(() => { process.chdir(home); rmSync(at, { recursive: true, force: true }); });
for (const f of ['.git', 'node_modules/@engine2']) mkdirSync(join(at, f), { recursive: true });
writeFileSync(join(at, 'package.json'), JSON.stringify({ dependencies: { '@engine2/sdk': 'file:sdk.tgz' } })); writeFileSync(join(at, 'sdk.tgz'), '');
symlinkSync(sdk, join(at, 'node_modules/@engine2/sdk')); symlinkSync(join(sdk, 'node_modules/three'), join(at, 'node_modules/three'));
process.chdir(at); console.log = () => {}; try { createZone('mill'); } finally { console.log = log; }
const recipe = ((await import(pathToFileURL(join(at, 'mill/heroes/mill-walker.ts')).href)) as { default: HeroRecipe }).default, made = await recipe.make(undefined, '', undefined), hero = decodeHero(encodeHero(made));
const clip = (name: string): Hero['clips'][number] => hero.clips.find((c) => c.name === name)!;

test('a new zone has a hero of its own, made without a game', () => {
  assert.equal(recipe.imports, '');
  assert.deepEqual(hero.bones.map((b) => b.joint).filter(Boolean).sort(), [...JOINTS].sort());
  assert.equal(hero.levels.length, 4); assert.ok(hero.levels.every((l, i) => l.index.length > 0 && (!i || l.index.length < hero.levels[i - 1]!.index.length)));
  assert.ok(hero.tall > 1.7 && hero.tall < 1.9, `${hero.tall} m`);
  assert.deepEqual(tooMuch(made), []);
  assert.deepEqual(lacks(made), { lent: ['glide', 'tread', 'swim', 'hover', 'dive'], without: ['second jump'] });
  assert.deepEqual(hero.clips.map((c) => [c.name, c.drive, !!c.added, c.from]), [['idle', 'time', false, 0], ['walk', 'stride', false, 0], ['run', 'stride', false, 0], ['sprint', 'stride', false, 0], ['jump', 'rise', false, undefined], ['fall', 'fall', false, 8], ['land', 'time', true, undefined]]);
  assert.deepEqual([hero.picture.width, hero.picture.height, Buffer.from(hero.picture.bytes).toString('latin1', 0, 4)], [4, 4, 'RIFF']);
  assert.ok(hero.paints.length > 3 && hero.paints.length <= 64);
});

test('its feet stay where they come down, and never go into the ground', () => {
  for (const name of ['walk', 'run', 'sprint']) {
    const c = clip(name), back = c.stride! / c.samples, shots = Array.from({ length: c.samples }, (_, i) => skin(hero.surface, poseHero(hero, c, i)).position), low = Math.min(...shots.map((p) => p.reduce((l, v, i) => (i % 3 === 1 ? Math.min(l, v) : l), Infinity)));
    assert.ok(low > -0.006, `${name}: ${low} m`);
    let slides = 0, stands = 0;
    shots.forEach((p, i) => { const q = shots[(i + 1) % shots.length]!; for (let v = 0; v < p.length; v += 3) if (p[v + 1]! < 0.002 && q[v + 1]! < 0.002) { stands++; slides = Math.max(slides, Math.abs(q[v + 2]! - p[v + 2]! + back)); } });
    assert.ok(stands > 0, `${name}: no foot ever stands`); assert.ok(slides < 0.02, `${name} slides ${slides} m`);
    // The left foot is in front as a round begins, and the right one half a round later.
    const foot = (side: string, s: number): number => { const b = hero.bones.findIndex((o) => o.name === `foot ${side}`); return new Vector3().setFromMatrixPosition(poseHero(hero, c, s)[b]!.multiply(hero.bones[b]!.inverse.clone().invert())).z; };
    assert.ok(foot('left', 0) > 0.2 && foot('left', 0) > foot('right', 0) && foot('right', c.samples / 2) > 0.2, name);
  }
});

test('a movement on top of another changes only what it moves, and the landing keeps the feet down', () => {
  const land = clip('land'), idle = clip('idle'), foot = hero.bones.findIndex((b) => b.name === 'foot left'), head = hero.bones.findIndex((b) => b.name === 'head');
  // Moments of an added clip from the middle: `poseHero` adds a clip at its start.
  const middle = { ...land, tracks: land.tracks.map((t) => ({ ...t, ...(t.turn && t.turn.length > 4 ? { turn: t.turn.slice(4 * 4) } : {}), ...(t.move && t.move.length > 3 ? { move: t.move.slice(4 * 3) } : {}) })), samples: land.samples - 4 };
  const y = (added: Hero['clips'], b: number): number => new Vector3().setFromMatrixPosition(poseHero(hero, idle, 0, added)[b]!.multiply(hero.bones[b]!.inverse.clone().invert())).y;
  assert.ok(y([], head) - y([middle], head) > 0.1); assert.ok(Math.abs(y([], foot) - y([middle], foot)) < 0.005);
});

test('what the engine could not use is refused, with what to do', () => {
  const still = Float32Array.from(made.bones.flatMap(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])), move = { name: 'idle', seconds: 1, loops: true, speed: 0, moments: [still] };
  const n = 3, body: HeroBody = {
    name: 'Post', bones: JOINTS.map((name, i) => ({ name, joint: [0, i / 10, 0], ...(i ? { parent: i - 1 } : {}) })), levels: [0, 1, 2, 3].map(() => Uint32Array.of(0, 1, 2)), moves: [move],
    corners: { position: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), normal: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), uv: new Float32Array(n * 2), bones: new Uint8Array(n * 4), weights: Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), colour: new Float32Array(n * 4).fill(0.5), stuff: new Float32Array(n * 3), kind: new Uint16Array(n) },
  };
  assert.deepEqual(heroOf(body).paints.map((p) => p.colour), [[0.25, 0.25, 0.25]]);
  const refused = (more: Partial<HeroBody>, why: RegExp): void => { assert.throws(() => heroOf({ ...body, ...more }), why); };
  refused({ bones: body.bones.map((b) => (b.name === 'hand left' ? { ...b, name: 'glove' } : b)) }, /no bone called 'hand left'/);
  refused({ levels: body.levels.slice(0, 1) }, /has 1 levels, and a hero needs four/);
  refused({ moves: [{ ...move, name: 'hop' }] }, /'hop' is none that the engine asks for, and no way of walking/);
  refused({ moves: [{ ...move, name: 'jump' }] }, /'jump' has no speed/);
  refused({ moves: [{ ...move, name: 'fall', speed: 9, from: 1 }] }, /goes round from moment 1, and it has 1/);
  refused({ moves: [move, move] }, /two movements called 'idle'/);
  refused({ moves: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ ...move, name, speed: 1 })) }, /5 ways of walking/);
  refused({ moves: [{ ...move, moments: [still.slice(12)] }] }, /and 17 bones need 204/);
  refused({ moves: [{ ...move, moments: [still.map((v) => v * 2)] }] }, /changes its size/);
  assert.match(tooMuch({ ...made, clips: Array.from({ length: 33 }, () => made.clips[0]!) }).join(' '), /33 clips, and 32 are the most/);
});
