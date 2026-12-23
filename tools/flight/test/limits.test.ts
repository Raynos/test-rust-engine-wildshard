import assert from "node:assert/strict";
import { test } from "node:test";
import { atWork, type Fill, heldBy } from "../src/limits.ts";
import { fills } from "../src/ride.ts";

const fill = (detail: number, full: Fill["full"], copies = 1): Fill => ({ t: 0, detail, copies, full });
test("the fullest limit is at work, but only while detail gives way", () => {
  assert.equal(atWork(fill(1, { pages: 0.99 })), null);
  assert.equal(atWork(fill(0.8, { pages: 0.95, triangles: 0.9 })), "pages");
  assert.equal(atWork(fill(0.8, { pages: 0.9, triangles: 0.97 })), "triangles");
  assert.equal(atWork(fill(1, { clusters: 0.9 }, 0.6)), "clusters");
  assert.equal(atWork(fill(0.8, { pages: 0.7, triangles: 0.5 })), null);
  assert.equal(atWork(fill(0.8, { pages: null })), null);
});
test("the card's lists never push the land below 0.6, so a pool did", () => {
  assert.equal(atWork(fill(0.43, { pages: 0.9, triangles: 1.05 })), "pages");
  assert.equal(atWork(fill(0.43, { pages: 0.5, triangles: 1.05 })), null);
});
test("the streamer's own count of the card's lists is a limit of its own", () => {
  assert.equal(atWork(fill(0.8, { pages: 0.75, triangles: 0.7, view: 1.36 })), "view");
  assert.equal(atWork(fill(0.43, { pages: 0.7, view: 1.36 })), null);
});
test("a part of the ride names what held it longest, or what did before it", () => {
  const h = heldBy([fill(0.7, { pages: 0.95 }), fill(0.7, { pages: 0.96 }), fill(0.7, { triangles: 0.95 }), fill(0.7, { pages: 0.5 })]);
  assert.deepEqual([h.by, h.share, h.after, h.last, h.most.pages], ["pages", 0.5, 0.25, "triangles", 0.96]);
  const low = [fill(0.43, { pages: 0.6 })];
  assert.deepEqual([heldBy(low, "pages").by, heldBy(low, "pages").after, heldBy(low).by], ["pages", 1, null]);
  assert.equal(heldBy([fill(1, { pages: 0.6 })], "pages").by, null);
});
test("shares are taken against the room that the streamer steers by", () => {
  const row = { t: 1, detail: 0.5, copy_detail: 0.6, "full.pages": 0.95, clusters_looked_at: 147_944, "brain.view_tris_most": 33_973_860, triangles_most: 13_500_416 } as unknown as Parameters<typeof fills>[0][number];
  const [f] = fills([row], [{ t: 0.5, triangles: 4_814_407 }, { t: 2, triangles: 9e6 }]);
  // The page itself said 0.418 for the fuller of the two lists in this view.
  assert.ok(Math.abs(f.full.clusters! - 0.418) < 0.001 && Math.abs(f.full.triangles! - 0.396) < 0.001);
  assert.equal(fills([{ ...row, clusters_looked_at: null } as typeof row], [])[0].full.clusters, null);
});
