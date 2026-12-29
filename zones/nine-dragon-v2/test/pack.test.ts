// What the SDK refuses shows here in seconds, and not after minutes of a whole pack: two districts with every kind of thing in them, worn by the real shaders with tiny pictures. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { defineZone, pixels, surface, type Shader } from '@engine2/sdk';
import { faultsOf, runZone } from '../../../packages/sdk/src/run.ts';
import * as things from '../shaders/things.ts';
import { convert } from '../src/convert.ts';
import { dress } from '../src/dressed.ts';
import { leafPicture } from '../src/leaf-picture.ts';
import { room } from '../src/room.ts';

/** `red-door` has every skin of the room, `night-market` its lined paving */
const TWO = ['red-door', 'night-market'], KINDS = ['stuff', 'paved', 'glow', 'leaf', 'cloth', 'awning', 'goods', 'rock'] as const;
const small = pixels(new Uint8Array(8 * 8 * 4).fill(128), 8, 8, { srgb: false, name: 'small' });
const worn = (name: string, s: Shader, side: 'front' | 'double' = 'front') => { const m = surface(s, Object.fromEntries(s.textures.map((t) => [t, small])), { ownLight: true, side }); m.name = name; return m; };

test('two districts with every kind of thing go through the SDK', { timeout: 60000 }, async () => {
  for (const id of TWO) assert.ok(Object.keys(room.districts).some((k) => k.split('/').at(-2) === id), `the room has no district ${id} any more`);
  const materials = { stuff: worn('stuff', things.stuff), paved: worn('paved', things.paved), glow: worn('glow', things.lantern), leaf: worn('leaf', things.leaf, 'double'), cloth: worn('cloth', things.cloth, 'double'), awning: worn('awning', things.awning, 'double'), goods: worn('goods', things.cloth), rock: worn('rock', things.rock) };
  const leaves = await leafPicture(), dressed = dress((id) => TWO.includes(id)), world = new Group(); world.name = 'world'; convert(dressed, world, materials, leaves);
  const built = await runZone(defineZone({ slug: 'nine-small', name: 'Small', seed: 9, budget: { groups: 9, steps: 1350, why: 'as the city' } }, (zone) => { zone.add(world); }));
  const there = new Set(world.children.flatMap((o) => KINDS.filter((k) => (o as unknown as { material?: { name: string } }).material?.name === k)));
  assert.deepEqual(KINDS.filter((k) => !there.has(k)), [], 'these kinds are not in the two districts any more: take others');
  for (const way of ['once ', 'little ', 'thing ', 'small ']) assert.ok(world.children.some((o) => o.name.startsWith(way)), `nothing here is put down as '${way.trim()}'`);
  assert.deepEqual(faultsOf(built), []);
});
