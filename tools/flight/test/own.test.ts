import { openedIn, worldIn } from "../src/own.ts";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ownServer, proof } from "../src/own.ts";
import { takeTurn } from "../src/steps.ts";

/** A build, a world, and a stand-in for the server that serves the folders it is given, or others. */
function made(serves: { dir?: string; data?: string } = {}) {
  const at = mkdtempSync(join(tmpdir(), "flight-own-")), build = join(at, "dist"), data = join(at, "data"), server = join(at, "server");
  for (const folder of [build, data]) mkdirSync(folder);
  for (const f of ["client_bg.wasm", "client.js"]) writeFileSync(join(build, f), `mine: ${f} ${at}`);
  writeFileSync(join(data, "world.wsworld"), "the world");
  writeFileSync(server, `#!${process.execPath}
const { createServer } = require("node:http"), { readFileSync } = require("node:fs"), given = (name) => process.argv[process.argv.indexOf(name) + 1];
const dir = ${JSON.stringify(serves.dir ?? null)} ?? given("--dir"), data = ${JSON.stringify(serves.data ?? null)} ?? given("--data");
createServer((q, r) => { try { r.end(readFileSync(q.url.startsWith("/data/") ? data + q.url.slice(5) : dir + q.url)); } catch { r.writeHead(404); r.end(); } })
  .listen(Number(given("--port")), "127.0.0.1", function () { console.log("http://127.0.0.1:" + this.address().port + "/"); });
`);
  chmodSync(server, 0o755);
  return { build, data, server, worlds: ["world"], place: join(at, "running") };
}

test("our own page passes, before the line and at our turn", async () => {
  const m = made(), own = await ownServer(m);
  try { assert.equal(takeTurn(m.place), null); } finally { own.close(); }
});
test("another build, another world or none at all is refused at once", async () => {
  const other = made();
  await assert.rejects(ownServer(made({ dir: other.build })), /client_bg\.wasm is \w+, but .* somebody else's page/);
  writeFileSync(join(other.data, "world.wsworld"), "another world");
  await assert.rejects(ownServer(made({ data: other.data })), /world\.wsworld is \w+, but .* somebody else's page/);
  await assert.rejects(ownServer(made({ data: other.build })), /isn't served, so this is not our page/);
});
test("a build that changes while we wait is refused at our turn, and the place is free for the next", async () => {
  const m = made(), own = await ownServer(m);
  writeFileSync(join(m.build, "client_bg.wasm"), "a newer build");
  try {
    assert.throws(() => takeTurn(m.place), /has changed since the server was started/);
    assert.equal(existsSync(m.place), false);
  } finally { own.close(); }
  assert.equal(takeTurn(m.place), null, "a server that is closed is no longer asked");
});
test("a server that has gone meanwhile is refused", async () => {
  const m = made(), own = await ownServer(m), check = proof(own.url, [["client.js", join(m.build, "client.js")]]);
  check();
  own.close();
  await new Promise((r) => setTimeout(r, 300));
  assert.throws(check, /isn't served/);
});
test("a server that ends at once is told", async () => {
  await assert.rejects(ownServer({ ...made(), server: "/usr/bin/false" }), /ended at once \(1\)/);
});

test("the world is read from an address that ends in a scenario too", () => {
  assert.equal(worldIn("/x/dist?menu=0&world=world#corner-dive"), "world");
  assert.equal(worldIn("/x/dist?world=kinds-9&menu=0"), "kinds-9");
  assert.equal(worldIn("/x/dist?menu=0#world=no"), undefined);
  assert.equal(worldIn("/x/dist"), undefined);
});

test("an address opens a world, or zones alone", () => {
  assert.deepEqual(openedIn("/x/dist?world=world&zone=village"), ["world.wsworld"]);
  assert.deepEqual(openedIn("/x/dist?zone=village,nalati#corner-dive"), ["village.wshard", "nalati.wshard"]);
  assert.equal(openedIn("/x/dist?menu=0"), undefined);
});
