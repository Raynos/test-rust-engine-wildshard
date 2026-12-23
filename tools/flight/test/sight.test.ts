import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** A pack with one wall, 40 m wide and 20 m high, that stands across the way at z = 50 and faces +z. */
function wall(): Buffer {
  const pos = new Float32Array([-20, 0, 50, 20, 0, 50, 20, 20, 50, -20, 20, 50]), idx = new Uint32Array([0, 1, 2, 0, 2, 3]), xf = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const bin = Buffer.concat([pos, idx, xf].map((a) => Buffer.from(a.buffer)));
  const pack = { materials: [{}], meshes: [{ name: "wall", pos: { at: 0, n: 4 }, idx: { at: 48, n: 6 } }], instances: [{ mesh: 0, material: 0, mover: -1, xf: { at: 72, n: 1 } }] };
  const json = Buffer.from(JSON.stringify(pack)), head = Buffer.alloc(16); head.writeUInt32LE(json.length, 8);
  return Buffer.concat([head, json, Buffer.alloc(Math.ceil((16 + json.length) / 16) * 16 - 16 - json.length), bin]);
}
test("a line of sight says what it meets in a pack, and that it's open where nothing stands", () => {
  const folder = mkdtempSync(join(tmpdir(), "sight-")), file = join(folder, "wall.wspack");
  const see = (...args: string[]) => { const r = spawnSync(process.execPath, [join(import.meta.dirname, "..", "sight.mjs"), file, ...args], { encoding: "utf8" }); return { code: r.status, text: r.stdout }; };
  try {
    writeFileSync(file, wall());
    const met = see("--at", "0,5,0", "--eye", "0,5,100"), over = see("--at", "0,30,0", "--eye", "0,30,100"), back = see("--at", "0,5,100", "--eye", "0,5,0"), world = see("--cell", "1,0", "--at", "562.5,5,0", "--eye", "562.5,5,100");
    assert.match(met.text, /meets wall at 0\.0 5\.0 50\.0/); assert.equal(met.code, 0);
    assert.match(over.text, /OPEN/); assert.equal(over.code, 2);
    assert.match(back.text, /OPEN[^]*back of wall/, "a wall shows nothing from behind");
    assert.match(world.text, /meets wall/, "the world's metres are turned into the zone's");
    assert.equal(see().code, 1);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
