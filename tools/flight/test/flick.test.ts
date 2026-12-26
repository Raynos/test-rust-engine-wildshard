import assert from 'node:assert/strict'; import { test } from 'node:test'; import { Flick } from '../src/flick.ts';
const W = 64, H = 16, film = (n: number, light: (x: number, y: number, i: number) => number): number => { const f = new Flick(W * H); for (let i = 0; i < n; i++) f.add(Uint8Array.from({ length: W * H * 4 }, (_, k) => (k % 4 === 3 ? 255 : light((k >> 2) % W, Math.floor((k >> 2) / W), i)))); return f.turns.reduce((s, v) => s + v, 0); };
test('a dot that lights up once and goes out again counts once', () => assert.equal(film(9, (x, y, i) => (x === 5 && y === 5 && i === 4 ? 200 : 60)), 1));
test('a dot that blinks counts at each turn', () => assert.equal(film(10, (x, y, i) => (x === 5 && y === 5 && i % 2 ? 200 : 60)), 8));
test('an edge that passes does not count', () => assert.equal(film(40, (x, _y, i) => (x < i * 1.5 ? 180 : 60)), 0));
test('a soft wave that passes does not count', () => assert.equal(film(60, (x, _y, i) => 100 + 60 * Math.sin((x - i) * 0.2)), 0));
test('less than 8 of 255 does not count', () => assert.equal(film(10, (_x, _y, i) => 60 + 7 * (i % 2)), 0));
test('a thin bright line that passes does count: one picture is too short for it', () => assert.ok(film(40, (x, _y, i) => (x === i ? 180 : 60)) > 0));
