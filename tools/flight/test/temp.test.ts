import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const temp = join(import.meta.dirname, "../src/temp.ts");
/** What a program does once it has a folder with something in it, and which folder that was. */
async function after(does: string, signal?: NodeJS.Signals): Promise<string> {
  const p = spawn(process.execPath, ["--input-type=module", "-e", `import { temporary } from ${JSON.stringify(temp)}; import { writeFileSync } from "node:fs"; const f = temporary("temp-test-"); writeFileSync(f + "/x", "x"); console.log(f); ${does}`], { stdio: ["ignore", "pipe", "ignore"] });
  const gone = new Promise<void>((r) => p.on("exit", () => r())), folder = await new Promise<string>((r) => p.stdout.once("data", (d) => r(String(d).trim())));
  assert.match(folder, /temp-test-/);
  if (signal) { assert.ok(existsSync(join(folder, "x"))); p.kill(signal); }
  await gone;
  return folder;
}

for (const [how, does, signal] of [["ends", ""], ["throws", "throw new Error('no');"], ["exits in the middle", "try { process.exit(3); } finally {}"], ["is told to stop", "setInterval(() => {}, 1000);", "SIGTERM"], ["is stopped by hand", "setInterval(() => {}, 1000);", "SIGINT"]] as const)
  test(`a program's folder is gone when it ${how}`, async () => { assert.ok(!existsSync(await after(does, signal))); });
