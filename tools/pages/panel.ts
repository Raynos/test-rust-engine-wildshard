// Pictures go on whatever the page sends to the drawing worker. Safari hands on null for a picture that was sent while the page was
// hidden, and on 27 December that froze an iPhone for good: the worker threw, and never drew again. With the real engine on the card.
//   PLAYWRIGHT=... [WEBKIT=...] node tools/pages/panel.ts <site> <data> chrome|safari
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve } from './line.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const [site, data, engine] = process.argv.slice(2), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!site || !data || !['chrome', 'safari'].includes(engine!)) throw new Error('Usage: panel.ts <site> <data> chrome|safari');
const work = temporary('panel-'), safari = engine === 'safari', pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const s = await serve(site, data, work);
for (let said = ''; ;) { const b = takeTurn(process.env.TURN ?? join(import.meta.dirname, '../../out/flight/running'), undefined, 'picture'); if (!b) break; if (b.other !== said) console.log(`waiting for ${said = b.other}`); await sleep(2000); }
const ctx = await pw[safari ? 'webkit' : 'chromium'].launchPersistentContext(mkdtempSync(join(work, 'profile-')), { headless: true, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  ...(safari ? { ...noWayOut(), ...(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {}) } : { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), s.trust] }) });
let bad = 0;
try {
  await ctx.addInitScript(`{ const real = window.fetch, W = window.Worker; window.workers = [];
    window.fetch = (to, how) => String(to?.url ?? to).includes('workers.dev') ? Promise.reject(new Error('a test')) : real.call(window, to, how);
    window.Worker = class extends W { constructor(...all) { super(...all); workers.push(this); } }; }`);
  const p = ctx.pages()[0] ?? await ctx.newPage(), said: string[] = [], ask = (what: string) => p.evaluate(what).catch(() => null);
  p.on('pageerror', (e: any) => said.push(String(e).slice(0, 200)));
  p.on('console', (m: any) => { if (m.type() === 'error') said.push(m.text().slice(0, 200)); });
  await p.goto(`${s.url}?low=1&menu=0`, { waitUntil: 'commit' });
  const until = async (what: string, ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await ask(`!!(${what})`)) return true; return false; };
  if (!await until('window.engine2?.canFly?.()', 240_000)) throw new Error(`nobody could fly; ${said.join(' | ')}`);
  const frames = 'window.loadingScreen.counts().frames';
  // Closed before it is sent it can't go at all, so this one is closed on its way by being empty.
  for (const [what, send] of [['null for a picture', '{ panel: null, edge: 0 }'], ['something else for a picture', '{ panel: { width: 4, height: 4 }, edge: 0 }'], ['nothing that it knows', '{ hello: 1 }'], ['null', 'null'], ['no numbers', '{ mode: 0, id: 7 }']]) {
    const before = said.length;
    await ask(`workers[0].postMessage(${send}), 0`);
    await sleep(500);
    const from = Number(await ask(frames)), on = await until(`${frames} > ${from + 5}`, 15_000), red = !on || said.length > before;
    bad += Number(red);
    console.log(`${red ? 'RED  ' : 'GREEN'} ${engine}, ${what}: ${on ? 'the pictures go on' : 'no picture any more'}${said.length > before ? `; ${said.slice(before).join(' | ')}` : ''}`);
    if (!on) break;
  }
} finally { await ctx.close().catch(() => {}); s.close(); rmSync(work, { recursive: true, force: true, maxRetries: 3 }); }
process.exit(Number(bad > 0));
