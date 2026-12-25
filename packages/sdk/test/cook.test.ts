// Without a cook, `wshard build` says how to get one, and finds it where that command puts it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));

test('a build without a cook names the command that makes one, and then uses it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wshard-cook-'));
  try {
    const zone = join(dir, 'yard'); mkdirSync(zone); writeFileSync(join(dir, 'pnpm-workspace.yaml'), '');
    writeFileSync(join(zone, 'zone.ts'), `
import * as THREE from '${import.meta.resolve('three')}'; import { defineZone } from '${src}index.ts';
export default defineZone({ slug: 'yard' }, (zone) => { zone.scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); });`);
    const { WSHARD_COOK: _, ...env } = process.env;
    const run = () => { const r = spawnSync(process.execPath, [join(src, 'cli.ts'), 'build', zone], { cwd: dir, encoding: 'utf8', env: { ...env, WSHARD_SHADERS: 'off' } }); return { status: r.status, text: r.stdout + r.stderr }; };
    let r = run(); assert.equal(r.status, 0, r.text);
    const crate = r.text.match(/^  not cooked: there is no cook yet\. .*: cargo build --release -p (\S+)$/m)?.[1];
    assert.ok(crate, r.text);
    assert.match(readFileSync(new URL(`../../../crates/${crate}/Cargo.toml`, import.meta.url), 'utf8'), /^name = "cook"$/m, 'the command names a crate of ours');
    // Where cargo puts what that command makes.
    const made = join(dir, 'target', 'release'); mkdirSync(made, { recursive: true });
    writeFileSync(join(made, 'cook'), '#!/bin/sh\necho "cooked $1 to $2"\n', { mode: 0o755 });
    r = run(); assert.equal(r.status, 0, r.text); assert.doesNotMatch(r.text, /not cooked/); assert.match(r.text, /^cooked \S+yard\.wspack to \S+yard\.wshard$/m);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
