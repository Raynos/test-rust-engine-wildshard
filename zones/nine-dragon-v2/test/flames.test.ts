// The rafts' fires can be laid at all: they are far from most places, so a pack for a quick look leaves them out, and a wrong number in them showed only in the whole city.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Texture } from 'three';
import { flames } from '../src/flames.ts';

test('all three rafts have their fire', () => { const into = new Group(); assert.equal(flames(into, new Texture(), () => true), 3); assert.equal(into.children.length, 3); });
