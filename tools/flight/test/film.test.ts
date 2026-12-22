import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openFilm } from "../src/film.ts";

test("a film has every picture, and one that can't be written says so", async () => {
  const folder = mkdtempSync(join(tmpdir(), "film-"));
  try {
    const file = join(folder, "a.mp4"), film = openFilm(file, 64, 48, 30);
    for (let i = 0; i < 20; i++) await film.add({ width: 64, height: 48, rgba: new Uint8Array(64 * 48 * 4).fill(i * 10) });
    assert.match(await film.end(), /^film of 20 pictures/);
    const r = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames,r_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8" });
    assert.equal(r.stdout.trim(), "30/1,20");
    const none = openFilm(join(folder, "no", "such", "a.mp4"), 64, 48, 30);
    await none.add({ width: 64, height: 48, rgba: new Uint8Array(64 * 48 * 4) });
    assert.match(await none.end(), /^NO FILM/);
    const other = openFilm(join(folder, "b.mp4"), 64, 48, 30);
    await assert.rejects(other.add({ width: 32, height: 48, rgba: new Uint8Array(0) }), /in a film of 64x48/);
    other.stop();   // or it waits for pictures for ever
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
