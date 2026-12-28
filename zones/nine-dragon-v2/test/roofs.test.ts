// The tiles of a temple's roof run down its slope on all four sides, though the sides are one shape that stands there turned.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { CODE, convert } from '../src/convert.ts';
import { dress } from '../src/dressed.ts';
import { leafPicture } from '../src/leaf-picture.ts';
import { SCANS } from '../shaders/scans.ts';

const ROOF = SCANS.findIndex((s) => s.id === 'roof-tiles');
test('roof tiles run down the slope, whichever way a copy looks', { timeout: 60000 }, async () => {
  const plain = new MeshBasicMaterial(), world = new Group(), all = Object.fromEntries(['stuff', 'paved', 'glow', 'leaf', 'cloth', 'awning', 'goods', 'rock'].map((k) => [k, plain])) as unknown as Parameters<typeof convert>[2];
  convert(dress((id) => id === 'dragon-gate'), world, all, await leafPicture());
  const M = new Matrix4(), n = new Vector3(), t = new Vector3(), b = new Vector3(), fall = new Vector3(), v = [0, 1, 2].map(() => new Vector3()); let along = 0, across = 0; const ways = new Set<number>();
  for (const o of world.children) {
    if (!(o instanceof InstancedMesh) || !/^thing \d+ stuff$/.test(o.name)) continue; const g = o.geometry, ix = g.index!.array, P = g.getAttribute('position'), C = g.getAttribute('aCode'), Y = g.getAttribute('aYaw');
    for (let i = 0; i < ix.length; i += 3) {
      const code = (C.getX(ix[i]!) + 4096) & 4095; if ((code & 31) !== ROOF || code & CODE.round) continue;
      for (let c = 0; c < o.count; c++) {
        o.getMatrixAt(c, M); v.forEach((q, k) => q.fromBufferAttribute(P, ix[i + k]!).applyMatrix4(M)); n.crossVectors(b.subVectors(v[1]!, v[0]!), t.subVectors(v[2]!, v[0]!)); const area = n.length() / 2; n.normalize(); if (n.y < .72 || n.y > .98) continue;
        // as shaders/things.ts lays it
        t.set(1, 0, 0).addScaledVector(n, -n.x).normalize(); b.crossVectors(n, t); const yaw = Y.getX(ix[i]!), up = b.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(t, -Math.sin(yaw)); if (code & CODE.turned) up.copy(t).multiplyScalar(Math.cos(yaw)).addScaledVector(b, Math.sin(yaw));
        fall.set(0, -1, 0).addScaledVector(n, n.y).normalize(); if (Math.abs(up.dot(fall)) > .8) along += area; else across += area; ways.add(Math.round(Math.atan2(n.x, n.z) / Math.PI * 2));
      }
    }
  }
  assert.ok(ways.size >= 3, `copies look ${ways.size} ways only: this proves nothing any more`); assert.ok(across < .02 * along, `${across.toFixed(0)} m2 lie across the slope, ${along.toFixed(0)} m2 along it`);
});
