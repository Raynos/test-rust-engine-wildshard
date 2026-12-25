// Does a visit get over a line that is gone for five seconds, just when the first step on foot is taken?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/broke.ts <built page> <shard files> [chrome|safari] [--turn <file>]
//
// One first visit in each engine: it flies early and presses F. When the first one asks for what a zone says of winds and
// water, be it the feet or the inhabitants, the line breaks: what is on its way ends, and whoever asks in the next five seconds gets an
// error at once. After that all small files that were asked for have to come, somebody has to live there, the map has to be there, and one walks.
// It needs the real graphics card, so it stands in the shared line (out/flight/running).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { takeTurn } from '../flight/src/steps.ts';
import { serve } from './line.ts';
import { madeOf, named } from './names.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { turn: { type: 'string' }, mbit: { type: 'string', default: '50' }, seconds: { type: 'string', default: '5' } } });
const ENGINES = [['chrome', 'chromium'], ['safari', 'webkit']] as const;
const only = positionals.find((w) => ENGINES.some(([n]) => n === w)), [page, data] = positionals.filter((w) => w !== only);
if (!page || !data) throw new Error('Usage: broke.ts <built page> <shard files> [chrome|safari]');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, 'out/broke'), work = mkdtempSync(join(tmpdir(), 'broke-'));
mkdirSync(out, { recursive: true });
/** Seconds after the line is back within which all has to be there, and what the feet ask for: the inhabitants begin
 *  20 s after the player, and ask for the same files themselves. */
const SOON = 45, FEET = 9, SMALL = /\.(walk|wsways)$/;

async function visit(name: string, engine: string): Promise<string[]> {
  const wrong: string[] = [], site = await serve(page!, data!, work);
  site.line(Number(o.mbit), 50);
  const began = site.breaks((n) => n.endsWith('.walk'), Number(o.seconds));
  const context = await pw[engine].launchPersistentContext(mkdtempSync(join(work, 'profile-')), { headless: true, viewport: { width: 1280, height: 720 }, ...(name === 'chrome'
    ? { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', site.trust] } : { ignoreHTTPSErrors: true }) });
  try {
    await context.addInitScript("Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });");
    const p = await context.newPage();
    // While the line is gone Safari calls each request that fails an error of the page.
    p.on('pageerror', (e: Error) => { if (!began() || Date.now() > began() + (Number(o.seconds) + 1) * 1000) wrong.push(`an error: ${e.message.slice(0, 200)}`); });
    p.on('console', (m: any) => { if (/Nobody lives|panicked/.test(m.text())) wrong.push(`the page says: ${m.text().slice(0, 200)}`); });
    const read = (what: string) => Promise.race([p.evaluate(what).catch(() => null), sleep(2000).then(() => null)]);
    const until = async (seconds: number, what: string) => {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) if (await read(what)) return true;
      return false;
    };
    void p.goto(site.url).catch(() => {});
    if (!(await until(120, "(() => { const b = document.querySelector('#menu .early'); return !!b && !b.disabled && b.checkVisibility(); })()"))) return [...wrong, 'one can\'t fly 120 s later'];
    await p.locator('#menu .early').click({ timeout: 5000 });
    if (!(await until(20, "document.getElementById('menu').dataset.mode === 'flying'"))) return [...wrong, 'it was pressed, and nobody flies'];
    await p.keyboard.press('KeyF', { delay: 90 });
    for (const end = Date.now() + 60_000; !began() && Date.now() < end; ) await sleep(200);
    if (!began()) return [...wrong, 'nobody asked for the winds'];
    const here = (n: string) => site.asked.find((a) => a.name === n && a.at > began() && a.status === 200 && !a.cut);
    const lives = async () => Number(await read('/"bots":(\\d+)/.exec(JSON.stringify(window.engine2.results(true)))?.[1] ?? 0'));
    /** Those that somebody has asked for, some for the feet and some for the inhabitants. */
    const small = () => [...new Set(site.asked.map((a) => a.name).filter((n) => SMALL.test(n)))], all = () => small().some((n) => n.endsWith('.wsways')) && small().every(here);
    let people = 0;
    for (const end = began() + (Number(o.seconds) + SOON) * 1000; Date.now() < end && !(all() && people > 0); await sleep(300)) people = await lives();
    const came = small().map((n) => [n, here(n)] as const), late = (at: number) => `${((at - began()) / 1000).toFixed(1)} s`;
    console.log(`      ${name}: ${site.asked.filter((a) => a.status === 0).length} requests broke; ${came.map(([n, a]) => `${n.slice(5)} ${a ? `after ${late(a.at)}` : 'never'}`).join(', ')}; ${people} people near`);
    for (const [n, a] of came) if (a && !n.endsWith('.wsways') && a.at > began() + (Number(o.seconds) + FEET) * 1000) wrong.push(`the feet gave up ${n}: it came after ${late(a.at)}`);
    if (!came.some(([n]) => n.endsWith('.wsways'))) wrong.push('nobody asked for the ways');
    for (const [n, a] of came) if (!a) wrong.push(`${n} never came: asked for ${site.asked.filter((r) => r.name === n).length} times`);
    if (!people) wrong.push(`nobody lives there ${SOON} s after the line is back`);
    if (!(await until(20, "'map' in document.body.dataset"))) wrong.push('the map never came');
    if (!(await until(20, 'window.engine2.place().walking && !window.engine2.progress().solidWaits'))) wrong.push('one doesn\'t get to walk');
    await p.screenshot({ path: join(out, `${name}.png`), timeout: 10_000 }).catch(() => {});
  } finally {
    await Promise.race([context.close(), sleep(10_000)]);
    site.close();
  }
  return wrong;
}

let bad = 0;
try {
  for (let said = ''; ;) {
    const before = takeTurn(o.turn ?? join(root, 'out/flight/running'));
    if (!before) break;
    if (before.other !== said) console.log(`waiting for ${said = before.other}`);
    await sleep(2000);
  }
  for (const [name, engine] of ENGINES) {
    if (only && only !== name) continue;
    const wrong = await visit(name, engine).catch((e) => [`broke off: ${String(e.message).slice(0, 400)}`]);
    console.log(wrong.length ? `WRONG ${name}${wrong.map((w) => `\n        ${w}`).join('')}` : `ok    ${name}: all came when the line was back`);
    bad += wrong.length ? 1 : 0;
  }
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
