// A made-up job for card.test.ts: asks for the place, says when it begins and ends, and does nothing in between.
//   node job.mjs <steps.ts, new or old> <place> <picture|timing|true|false|silent> <log> <ms it takes> <ms between two askings> [asking time]
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
const [steps, file, said, log, takes, every, since] = process.argv.slice(2), { takeTurn } = await import(steps);
const kind = { true: true, false: false, silent: undefined }[said] ?? (said === "silent" ? undefined : said), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (what) => appendFileSync(log, `${Date.now()} ${process.pid} ${what}\n`);
if (since) { mkdirSync(`${file}.line`, { recursive: true }); writeFileSync(`${file}.line/${process.pid}`, `${since} job`); }
note("asks");
while (takeTurn(file, undefined, kind)) await wait(Number(every));
note("begins");
await wait(Number(takes));
note("ends");
process.exit(0);
