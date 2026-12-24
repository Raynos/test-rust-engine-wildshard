import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// naga lets && stand beside || without brackets. Chrome doesn't, and drew nothing where the Dunes' Undercroft has its walls.
test('a shader that Chrome refuses stops the build and names its line', { skip: existsSync(chrome) ? false : 'there is no Chrome here' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wshard-refused-'));
  try {
    const zone = join(dir, 'yard'), three = import.meta.resolve('three'); mkdirSync(zone); writeFileSync(join(dir, 'pnpm-workspace.yaml'), '');
    const build = (test: string) => {
      writeFileSync(join(zone, 'zone.ts'), `
import * as THREE from '${three}'; import { defineZone, surface, wgsl } from '${src}index.ts';
const paint = wgsl({ name: 'yard_paint', code: \`fn surface_yard_paint(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var o: Surface; o.color = vec3f(0.5); o.alpha = 1.0; o.nrm = p.nrm; o.rough = 1.0; let k = i32(p.pos.x);
  if (${test}) { o.color = vec3f(0.1); }
  return o;
}\` });
export default defineZone({ slug: 'yard' }, (zone) => { zone.scene.add(new THREE.Mesh(new THREE.BoxGeometry(), surface(paint, {}, { name: 'paint' }))); });`);
      const r = spawnSync(process.execPath, [join(src, 'cli.ts'), 'build', zone, '--no-cook'], { cwd: dir, encoding: 'utf8' }); return { status: r.status, text: r.stdout + r.stderr };
    };
    let r = build('k == 4 || (k >= 16 && k <= 28)'); assert.equal(r.status, 0, r.text); assert.match(r.text, /Chrome takes them all/);
    r = build('k == 4 || k >= 16 && k <= 28'); assert.equal(r.status, 1, r.text); assert.match(r.text, /yard_paint: .*requires parenthesis\n\s+if \(k == 4/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
