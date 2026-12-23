// A run may wait for hours for its turn while others go on changing the tool.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

test("whatever a command loads later is also loaded before the wait", () => {
  const text = readFileSync(join(import.meta.dirname, "..", "flight.ts"), "utf8");
  const later = new Set([...text.matchAll(/await import\("\.\/src\/([\w-]+)\.ts"\)/g)].map((m) => m[1]));
  const early = JSON.parse(text.match(/const LATER = (\[.*?\]);/)![1]) as string[];
  assert.ok(later.size > 10);
  assert.deepEqual([...later].sort(), [...early].sort());
  assert.ok(text.indexOf("LATER.map") < text.indexOf("takeTurn(running)"));
});
test("loading them does nothing by itself", async () => {
  const text = readFileSync(join(import.meta.dirname, "..", "flight.ts"), "utf8"), early = JSON.parse(text.match(/const LATER = (\[.*?\]);/)![1]) as string[];
  const before = process.getActiveResourcesInfo().length;
  await Promise.all(early.map((part) => import(`../src/${part}.ts`)));
  assert.ok(process.getActiveResourcesInfo().length <= before + 1);
});
