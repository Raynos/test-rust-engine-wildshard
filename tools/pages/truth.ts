// Is the loading screen's number true? A first visit with an empty store and a second one from the disk, with every request written down beside it.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/truth.ts <built page> <shard files> <folder> [computer|phone]
//   PACKED=<folder>   keeps the packed files there for the next run, which takes a minute less
//
// Every byte that went out before one was in has to be in the number "Needed to play", off by 1 % at most, and the second visit may load
// almost nothing and has to say that all is here. PLAY is pressed at once. Pictures of the screen and what it said go into the folder. It needs
// the graphics card, so it is started through `tools/flight/turn.ts`. The server counts the bytes of the plain files, as our own server sends them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { noWayOut, stayInside } from '../flight/src/inside.ts';
import { serve } from './line.ts';

const [page, data, out, size = 'computer'] = process.argv.slice(2) as [string, string, string, string?];
if (!page || !data || !out) throw new Error('Usage: truth.ts <built page> <shard files> <folder> [computer|phone]');
const MOST_OFF = 0.01, LIMIT_S = Number(process.env.LIMIT_S ?? 150), MBIT = Number(process.env.MBIT ?? 200), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), phone = size === 'phone', work = mkdtempSync(join(tmpdir(), 'truth-')), packed = process.env.PACKED ?? work;
/** What the screen says, ten times a second: the time, whether one is in, the numbers behind the text, and the text. */
const WATCH = `Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); window.looks = []; setInterval(() => {
  const s = window.loadingScreen?.progress?.() ?? {}, text = (n) => document.querySelector('#loading [data-el=' + n + ']')?.textContent ?? "";
  looks.push([Date.now(), document.getElementById("menu")?.dataset.mode ?? "", s.got ?? 0, s.total ?? 0, text("bytes"), text("whole"), text("now")]);
}, 100)`;
type Look = [at: number, mode: string, got: number, total: number, bytes: string, whole: string, now: string];

mkdirSync(out, { recursive: true });
const site = await serve(page, data, packed);
let bad = 0;
try {
  site.line(MBIT, 50);
  const how = phone ? { ...noWayOut(), viewport: { width: 402, height: 714 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE, ignoreHTTPSErrors: true }
    : { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), site.trust], viewport: { width: 1496, height: 940 }, deviceScaleFactor: 2 };
  const context = await pw[phone ? 'webkit' : 'chromium'].launchPersistentContext(join(work, 'profile'), { headless: true, ...how });
  await context.addInitScript(WATCH);
  for (const visit of [1, 2]) {
    const p = await context.newPage(), looks: Look[] = [], name = join(out, `${size}-${visit}`), from = site.asked.length, began = Date.now();
    const errors: string[] = [];
    p.on('pageerror', (e: Error) => errors.push(e.message.slice(0, 300)));
    void p.goto(site.url, { waitUntil: 'commit' }).catch((e: Error) => errors.push(e.message));
    const look = async () => { looks.push(...(await Promise.race([p.evaluate('window.looks?.splice(0) ?? []').catch(() => []), sleep(3000).then(() => [])]) as Look[])); return looks.at(-1); };
    // The first visit loads the page twice, so the button is only there for good in a page with shared memory.
    const PLAY = 'self.crossOriginIsolated && document.getElementById("menu")?.dataset.mode !== "waiting" && !!document.querySelector("#menu .play:not(:disabled)")?.checkVisibility()';
    for (const end = Date.now() + 40_000; Date.now() < end && (await look())?.[1] !== 'waiting' && looks.at(-1)?.[1] !== 'flying'; await sleep(100)) {
      if (await p.evaluate(PLAY).catch(() => false)) await p.locator('#menu .play')[phone ? 'tap' : 'click']({ timeout: 2000 }).catch(() => {});
    }
    let shots = 0, last: Look | undefined;
    for (const end = began + LIMIT_S * 1000; Date.now() < end && last?.[1] !== 'flying'; await sleep(100)) {
      last = await look();
      if (last?.[1] !== 'waiting' || !last[5] || (last[3] ? last[2] / last[3] : 0) < [0, 0.35, 0.8, 9][shots]!) continue;
      await p.screenshot({ path: `${name}-${++shots}.png`, fullPage: false }).catch(() => {});
      if (shots === 2) await p.evaluate('document.querySelector("#loading .away").scrollIntoView({ block: "center" })').then(() => p.screenshot({ path: `${name}-below.png` })).then(() => p.evaluate('document.getElementById("loading").scrollTo(0, 0)')).catch(() => {});
    }
    const isIn = looks.find((l) => l[1] === 'flying'), at = isIn?.[0] ?? Date.now(), before = site.asked.slice(from).filter((a) => a.at <= at);
    const came = before.reduce((sum, a) => sum + a.end - a.start, 0) / 1e6, waits = looks.filter((l) => l[0] < at && l[4]), end = waits.at(-1), totals = waits.filter((l) => l[3]).map((l) => l[3] / 1e6);
    const said = (end?.[2] ?? 0) / 1e6, total = (end?.[3] ?? 0) / 1e6, off = visit === 1 ? Math.abs(total - came) / came : (total - said) / Math.max(1, total);
    writeFileSync(`${name}.txt`, looks.filter((l, i) => !i || l[4] !== looks[i - 1]![4]).map((l) => `${((l[0] - began) / 1000).toFixed(1)} s  ${l.slice(1).join(' | ')}`).join('\n'));
    writeFileSync(`${name}-asked.json`, JSON.stringify({ began, in: at, asked: site.asked.slice(from) }));
    const wrong = !isIn ? `one wasn't in after ${LIMIT_S} s` : errors.length ? errors.join('; ') : off > MOST_OFF ? 'the number is off by more than 1 %' : visit === 2 && came > total * 0.02 ? 'the second visit loaded too much again' : '';
    if (wrong) bad++;
    console.log(`${wrong ? `WRONG: ${wrong}` : 'ok'}  ${size}, visit ${visit}: in after ${((at - began) / 1000).toFixed(1)} s. ${came.toFixed(1)} MB went out before that in ${before.length} requests, the screen said ${said.toFixed(1)} of ${total.toFixed(1)} MB (${(off * 100).toFixed(2)} % off): "${end?.[4] ?? ''}"`);
    console.log(`     its total began at ${totals[0]?.toFixed(1)} and ended at ${totals.at(-1)?.toFixed(1)} MB. "${end?.[5] ?? ''}"`);
    await sleep(3000);
    await p.close();
  }
  await Promise.race([context.close(), sleep(5000)]);
} finally {
  site.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
