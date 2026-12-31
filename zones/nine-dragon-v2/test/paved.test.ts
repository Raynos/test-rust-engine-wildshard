import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dress } from '../src/dressed.ts';

test("Lady Sung's street is paved as far as people walk: no strip beside her house through which one sees the quay", () => {
  const { pieces } = dress((id: string) => id === 'riverside-street'), turn = 20.5 * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn), up: number[][] = [];
  for (const { geometry: g } of pieces) { const p = g.getAttribute('position').array, ix = g.index!.array; for (let i = 0; i < ix.length; i += 3) up.push([0, 1, 2].flatMap((k) => [p[ix[i + k]! * 3]!, p[ix[i + k]! * 3 + 1]!, p[ix[i + k]! * 3 + 2]!])); }
  const drawn = (x: number, z: number): boolean => up.some(([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const d = (bx! - ax!) * (cz! - az!) - (cx! - ax!) * (bz! - az!); if (d > -1e-9) return false;
    const u = ((x - ax!) * (cz! - az!) - (cx! - ax!) * (z - az!)) / d, v = ((bx! - ax!) * (z - az!) - (x - ax!) * (bz! - az!)) / d, y = ay! + u * (by! - ay!) + v * (cy! - ay!);
    return u >= 0 && v >= 0 && u + v <= 1 && y > 109.95 && y < 110.1;
  });
  for (let l = 2.6; l < 6.8; l += .2) for (let w = -5.6; w > -6.83; w -= .1) assert.ok(drawn(-93.1 + c * l - s * w, -17.6 + s * l + c * w), `nothing drawn ${l.toFixed(1)} m along, ${w.toFixed(1)} across`);
});
