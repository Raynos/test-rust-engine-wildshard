import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Zone } from '../src/author.ts';

const zone = (): Zone => new Zone('meadow', 1, 'full');

test('a zone that says nothing of itself says that', () => {
  assert.equal(zone().traits.text(), 'traits 1\n');
});

test('a look becomes lines of text, and what is only a trial says so', () => {
  const z = zone();
  z.look({ shade: 'sky', sunShadows: true, crowns: .8, evenGlow: true, wideGlow: 1.4 });
  z.tryLook({ frame: { dark: .118, from: .3 } });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shade 2', 'shadows 1', 'crowns 0.8', 'even 1', 'wide 1.4', 'trial frame 0.118 0.3']);
});

test('numbers that mean nothing stop the build', () => {
  assert.throws(() => zone().look({ crowns: 1 }), /crowns is 1/);
  assert.throws(() => zone().look({ back: 1 }), /undimmed/);
  assert.throws(() => zone().look({ frame: { dark: NaN, from: 0 } }), /frame.dark is NaN/);
  assert.throws(() => zone().look({ shade: 'none' as 'sky' }), /choose one of undimmed, sky/);
  const z = zone(); z.look({ back: .5 });
  assert.throws(() => z.look({ evenGlow: true }), /said twice/);
});
