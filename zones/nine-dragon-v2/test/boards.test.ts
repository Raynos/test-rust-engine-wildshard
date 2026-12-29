// The tall signs keep their word from afar, where a shape has only its corners' colours. Run with: pnpm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Group, MeshBasicMaterial, type Mesh } from 'three';
import { FAR } from '../shaders/boards.ts';
import { boards, inkOf, type Boards } from '../src/boards.ts';

const file = JSON.parse(readFileSync(new URL('../assets/boards.json', import.meta.url), 'utf8')) as Boards;

test('every letter of a tall sign that burns has ink of its own from afar, and a short sign costs nothing more', () => {
  const tall = file.signs.filter(([, , , , l, h, , , style, on]) => on && style !== 2 && Math.max(l, h) >= 8), neon = tall.filter((s) => s[8] === 0).length; let ink = 0;
  for (const s of tall) { const [first, many] = file.words[s[11]]!; for (let i = 0; i < many; i++) { const n = inkOf(first + i).length; assert.ok(n > 2, `letter ${first + i} is empty`); ink += n; } }
  const all = new Group(); boards(all, new MeshBasicMaterial()); const faces = { ink: 0, rim: 0, board: 0 };
  for (const m of all.children as Mesh[]) { const how = m.geometry.getAttribute('aHow'); for (let i = 0; i < how.count; i += 6) faces[how.getX(i) & FAR.ink ? 'ink' : how.getX(i) & FAR.rim ? 'rim' : 'board']++; }
  assert.deepEqual(faces, { ink: ink * 2, rim: neon * 8, board: file.signs.length * 6 });
});
