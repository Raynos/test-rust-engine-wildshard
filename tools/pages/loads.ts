// How often does the online page load itself? Once more after the first visit, for shared memory, and
// never a third time. The menu and isolate.js once undid each other's address and reloaded for ever.
//
//   node tools/pages/loads.ts [web folder]
//
// Serves web/ as GitHub Pages does (like.ts), with a stand-in for the engine, so it needs no build, no
// world and no graphics card. Each address is opened in a new Chrome, like a first visit, then again.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WATCH_MS = 7000;
/** What is opened, and what the address should say in the end. */
const ADDRESSES = [['', ''], ['?world=world', ''], ['?world=all', ''], ['?world=81-four&menu=1', '?menu=1'], ['?menu=1', '?menu=1']] as const;

const here = dirname(fileURLToPath(import.meta.url)), work = mkdtempSync(join(tmpdir(), 'loads-'));
const site = join(work, 'site'), data = join(work, 'data');
mkdirSync(data);
cpSync(process.argv[2] ?? join(here, '../../web'), site, { recursive: true });
writeFileSync(join(site, 'client.js'), 'export default async () => {};\nexport const page_main = () => { window.engine2 = { state: () => "loading", overlay() {} }; };\n');
writeFileSync(join(site, 'client_bg.wasm'), '');
writeFileSync(join(site, 'worker.js'), 'postMessage({ here: true });\n');
/** A port that nobody uses just now. */
const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
const server = spawn(process.execPath, [join(here, 'like.ts'), String(port), site, data], { stdio: ['ignore', 'pipe', 'inherit'] });
let bad = 0;
try {
  await new Promise<void>((up, no) => { server.stdout.once('data', () => up()); server.once('exit', () => no(new Error('like.ts did not start'))); });
  for (const [address, end] of ADDRESSES) {
    const chrome = await Chrome.start({ headed: false, width: 1280, height: 800, flags: ['--disable-gpu'] });
    try {
      // Like a person's browser, or there is no menu. Each load of the page counts itself.
      await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        if (self === top) sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? 0) + 1));` });
      for (const [visit, most] of [['first visit', 2], ['next visit', 1]] as const) {
        // A page that loads itself for ever may never finish loading, nor answer: that is a result too.
        void chrome.goto(`http://127.0.0.1:${port}/${address}`).catch(() => {});
        await sleep(WATCH_MS);
        const ask = () => chrome.evaluate<[number, string, boolean, boolean]>(`[Number(sessionStorage.getItem('loads')), location.search, crossOriginIsolated, !!document.getElementById('menu')]`, 2000).catch(() => null);
        let answer = null;
        for (let i = 0; i < 5 && !answer; i++) answer = await ask();
        if (!answer) {
          bad++;
          console.log(`WRONG ${address || '(plain)'}, ${visit}: the page doesn't answer, so it probably loads itself for ever`);
          break;
        }
        const [loads, search, isolated, menu] = answer;
        const ok = loads >= 1 && loads <= most && search === end && isolated && menu;
        if (!ok) bad++;
        console.log(`${ok ? 'ok   ' : 'WRONG'} ${address || '(plain)'}, ${visit}: ${loads} of at most ${most} loads, address then "${search}"${isolated ? '' : ', no shared memory'}${menu ? '' : ', no menu'}`);
        if (!ok) break;                          // it may still be loading itself
        await chrome.evaluate(`sessionStorage.setItem('loads', '0')`);
      }
    } finally { await chrome.close(); }
  }
} finally {
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
console.log(bad ? `${bad} wrong` : 'All right: no address loads the page more than twice.');
process.exit(bad ? 1 : 0);
