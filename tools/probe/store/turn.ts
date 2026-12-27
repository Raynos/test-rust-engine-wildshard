// `node turn.ts command arguments..`: waits for the one place at the graphics card, then runs the command.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { takeTurn } from "../../flight/src/steps.ts";

const place = join(import.meta.dirname, "../../../out/flight/running"), from = Date.now();
for (let other = takeTurn(place, undefined, "timing"); other; other = takeTurn(place, undefined, "timing")) {
  if (Date.now() - from > 45 * 60e3) { console.log("no place:", other.other); process.exit(75); }
  await new Promise((r) => setTimeout(r, 1000));
}
process.exit(spawnSync(process.argv[2], process.argv.slice(3), { stdio: "inherit" }).status ?? 1);
