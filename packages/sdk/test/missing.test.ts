import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import type { Zone } from '../src/index.ts';
import { box, build, refuses } from './helpers.ts';

const kit = new URL('no-such/kit.glb', import.meta.url), plain = (zone: Zone): void => { zone.scene.add(box('plain')); };
/** As rooms do: a model that isn't there leaves a plain box. */
const quiet = (read: () => unknown) => async (zone: Zone): Promise<void> => { try { await read(); } catch { /* the plain one stays */ } plain(zone); };

test('a file that is not found ends the build, even if the zone went on without it', async () => {
  for (const read of [
    () => readFileSync(kit), () => readFile(kit),
    () => execFileSync('git', ['-C', import.meta.dirname, 'show', 'HEAD:no-such/kit.glb'], { stdio: ['ignore', 'pipe', 'ignore'] }),
    () => fetch('/no-such/kit.glb'), () => new THREE.FileLoader().loadAsync('file:///no-such/kit.glb'),
  ]) await refuses(quiet(read) as (zone: Zone) => void, /^1 file$/, /not found while the zone was built.*no-such\/kit\.glb/);
});

test('one that may be missing is named with its reason, and only that one', async () => {
  const open = await build(async (zone) => { zone.mayMiss('no-such/kit.glb', 'the boxes are meant'); await quiet(() => readFileSync(kit))(zone); });
  assert.ok(open.pack.losses.some((l) => l.includes('the boxes are meant')));
  await refuses(((zone: Zone) => { zone.mayMiss('kit.gl', 'half a name'); return quiet(() => readFileSync(kit))(zone); }) as (zone: Zone) => void, /1 file/, /kit\.glb/);
  await refuses((zone) => zone.mayMiss('kit.glb', ' '), /mayMiss/, /reason/);
});

test('files that are there, and reading after the build, are no concern of it', async () => {
  const before = readFileSync; await build((zone) => { readFileSync(new URL(import.meta.url)); plain(zone); });
  assert.throws(() => readFileSync(kit), /ENOENT/); assert.equal(readFileSync, before);
});
