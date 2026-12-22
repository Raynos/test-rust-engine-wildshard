import assert from "node:assert/strict";
import { test } from "node:test";
import { moves } from "../src/ride.ts";

test("how detail moves: how far, how often, and how often it turns back", () => {
  const still = moves([1, 1, 1], 1);
  assert.ok(still.changes === 0 && still.turns === 0 && still.lowest === 1);
  const m = moves([1, 0.5, 0.5, 0.25, 0.5, 1], 2);
  assert.ok(m.lowest === 0.25 && m.highest === 1 && m.changes === 2 && m.turns === 0.5 && m.doublings === 2);
});
