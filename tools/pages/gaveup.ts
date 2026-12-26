// Once the page has given up for good, does it leave the server alone?
//
//   node tools/pages/gaveup.ts <built page> <shard files> [seconds]
//
// Chrome without a window draws on the processor, which allows only small buffers, so the page can't open the world and has to say so. Whatever was on its way at that
// moment may still come. After that nothing may be asked for, and "Try again" has to begin anew. No graphics card is needed.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { serve } from './line.ts';

const [page, data, seconds = '60'] = process.argv.slice(2);
if (!page || !data) throw new Error('Usage: gaveup.ts <built page> <shard files> [seconds]');
/** What may still come of what was under way. */
const MOST_MB = 2, MOST_REQUESTS = 3;
const work = mkdtempSync(join(tmpdir(), 'gaveup-')), site = await serve(page, data, work), wrong: string[] = [];
site.line(200, 30);
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--mute-audio', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', site.trust] });
const sent = () => ({ requests: site.asked.length, mb: site.asked.reduce((sum, a) => sum + a.sent, 0) / 1e6 });
const until = async (what: string, ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await chrome.evaluate(what, 20_000).catch(() => false)) return true; return false; };
try {
  await chrome.goto(`${site.url}?menu=0&world=world&overlay=0&pools=small`);
  if (!await until("!!document.querySelector('.fault')", 120_000)) wrong.push('the page never gave up, so this says nothing');
  else {
    const at = sent();
    await sleep(Number(seconds) * 1000);
    const end = sent(), more = end.requests - at.requests, mb = end.mb - at.mb;
    console.log(`given up after ${at.requests} requests and ${at.mb.toFixed(1)} MB; in the ${seconds} s after it ${more} requests and ${mb.toFixed(1)} MB`);
    if (more > MOST_REQUESTS || mb > MOST_MB) wrong.push(`it went on loading: ${more} requests and ${mb.toFixed(1)} MB`);
    // The next page may take all from the browser's store and give up again at once. So the old one gets a mark, and the new one has none.
    await chrome.evaluate("window.old = true; [...document.querySelectorAll('.fault button')].find((b) => /Try again/.test(b.textContent)).click(); 1").catch(() => 0);
    const from = Date.now(), began = await until('!window.old && !!window.engine2', 30_000);
    console.log(began ? `"Try again" began a new page after ${((Date.now() - from) / 1000).toFixed(1)} s` : 'no new page');
    if (!began) wrong.push('"Try again" began nothing');
  }
} finally {
  await chrome.close();
  site.close();
  rmSync(work, { recursive: true, force: true });
}
for (const w of wrong) console.log('WRONG:', w);
process.exit(wrong.length ? 1 : 0);
