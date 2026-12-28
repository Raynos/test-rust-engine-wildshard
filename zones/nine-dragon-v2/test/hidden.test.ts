// A box hides what lies in it or against it, but never the slanted strips along its own edges.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { Boxes } from '../src/hidden.ts';

const CUT = .02, S = Math.SQRT1_2, strip = [[-CUT, 0, 1], [0, 0, 1 - CUT], [0, 1, 1 - CUT]].map(([x, y, z]) => new Vector3(1 + x!, y, z)), out = new Vector3(S, 0, S);

test('a box with strips at its edges keeps them', () => {
  const whole = new Boxes(), cut = new Boxes(); whole.framed(new Matrix4(), [0, 0, 0], [1, 1, 1], 0); cut.framed(new Matrix4(), [0, 0, 0], [1, 1, 1], CUT);
  assert.equal(whole.covers(strip, out), true); assert.equal(cut.covers(strip, out), false);
});
test('and still hides what is pressed against its side, or stands in it', () => {
  const cut = new Boxes(); cut.framed(new Matrix4(), [0, 0, 0], [1, 1, 1], CUT);
  const side = [[1, .2, .2], [1, .8, .2], [1, .8, .8]].map(([x, y, z]) => new Vector3(x, y, z)), inside = [[.5, .2, .2], [.5, .8, .2], [.5, .8, .8]].map(([x, y, z]) => new Vector3(x, y, z)), to = new Vector3(-1, 0, 0);
  assert.equal(cut.covers(side, to), true); assert.equal(cut.covers(inside, to), true); assert.equal(cut.covers(side, new Vector3(1, 0, 0)), false);
});
