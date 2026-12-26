import assert from "node:assert/strict";
import { test } from "node:test";
import { apart } from "../first.ts";

const files = (o: Record<string, number>) => new Map(Object.entries(o));

test("the same visit is right, and so is half a percent in one file", () => {
  assert.equal(apart(files({ a: 1000, b: 10 }), files({ a: 1000, b: 10 })).wrong, false);
  assert.equal(apart(files({ a: 1000, b: 1000 }), files({ a: 1005, b: 1000 })).wrong, false);
});

test("a file that only one of them loads is wrong, however small", () => {
  const d = apart(files({ a: 1_000_000 }), files({ a: 1_000_000, "far.wshard": 100 }));
  assert.equal(d.wrong, true);
  assert.equal(d.files.length, 1);
});

test("many files that are each a little larger are wrong together", () => {
  assert.equal(apart(files({ a: 1000, b: 1000 }), files({ a: 1009, b: 1009 })).wrong, true);
});
