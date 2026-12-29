// The lamps that lie in the streets' damp paving (tools/lines.ts). Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import lines from '../assets/lines.json' with { type: 'json' };
import { dress } from '../src/dressed.ts';

test('every damp district but the Night Market has its lamps, and the paving of four of them lies in its box', { timeout: 60000 }, () => {
  const by = new Map(lines.districts.map((d) => [d.district, d])); let next = 0;
  for (const d of lines.districts) { assert.equal(d.first, next, d.district); assert.ok(d.many > 0 && d.many <= 16, `${d.district} has ${d.many} lamps`); next += d.many; }
  assert.equal(lines.lamps.length, next * 8);
  for (const p of dress((id) => ['red-door', 'riverside', 'hum-street', 'black-streets'].includes(id)).pieces) {
    if (!p.damp || p.places || p.district === 'night-market') continue; const box = by.get(p.district)?.box; assert.ok(box, `${p.district} keeps its paving damp and has no lamps in it: run tools/lines.ts`);
    p.geometry.computeBoundingBox(); const { min, max } = p.geometry.boundingBox!; for (const [e, k] of (['x', 'y', 'z'] as const).entries()) assert.ok(min[k] >= box[e]! - .02 && max[k] <= box[e + 3]! + .02, `${p.name} reaches out of ${p.district}'s box along ${k}: ${min[k]} to ${max[k]}, ${box[e]} to ${box[e + 3]}`);
  }
});
