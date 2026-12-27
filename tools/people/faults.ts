// What the player sees and how it heals when the line goes, the server starts again, another release comes, or pictures stop coming: with the real
// engine in a Chrome without a window, and a real server on this computer that this stops and starts. docs/network.md has the whole list.
//
//   PAGE=<built page> DATA=<the zones' files> SERVER=<target/release/server> TURN=<file that says who has the graphics card> node tools/people/faults.ts [step,step]
//
// OLD=1 is for a page without `web/states.js`: then only the healing is timed, which is the break check. OUT=<folder> keeps a picture of each step.
// NOT VALID at the end (exit 4) says that the page never flew: then the run says nothing.
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';

const { PAGE, DATA, SERVER, TURN, OUT } = process.env as Record<string, string>, OLD = !!process.env.OLD;
const STEPS = ['slept', 'restart', 'cut', 'hide', 'release', 'dumb', 'noframes', 'nopictures', 'throws'], steps = process.argv[2]?.split(',') ?? STEPS;
if (!PAGE || !DATA || !SERVER || !TURN) throw new Error('PAGE, DATA, SERVER and TURN are needed');
if (!heldByParent(TURN)) for (let said = ''; ;) { const o = takeTurn(TURN); if (!o) break; if (o.other !== said) console.log('waiting for', (said = o.other).slice(0, 60)); await sleep(1000); }
const t0 = Date.now(), say = (...a: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
if (OUT) mkdirSync(OUT, { recursive: true });

/** The page as it is, but its drawing worker can be broken from outside. Each `breaks` says how. */
const site = join(temporary('faults-'), 'site');
cpSync(PAGE, site, { recursive: true });
const worker = join(site, 'worker.js');
writeFileSync(worker, `{
  let how = "";
  const next = self.requestAnimationFrame?.bind(self);
  if (next) self.requestAnimationFrame = (draw) => next((at) => {
    if (how === "noframes") return;                          // the browser forgets it
    if (how === "throws") { how = ""; throw new Error("broken on purpose"); }
    draw(how === "nopictures" ? 1 : at);                     // the frames' clock has gone back, so none is ever due
  });
  if (next && self.name !== "live") new BroadcastChannel("faults.ts").onmessage = ({ data }) => { how = data; if (how === "dumb") for (;;); };
}\n${readFileSync(worker, 'utf8')}`);

const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
let server: ChildProcess | null = null;
const start = async () => {
  server = spawn(SERVER, ['--dir', site, '--data', DATA, '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((up) => server!.stdout!.once('data', () => up()));
};
const stop = async (how: NodeJS.Signals) => { const s = server!; server = null; const gone = new Promise((g) => s.once('exit', g)); s.kill(how); await gone; };
process.on('exit', () => server?.kill('SIGKILL'));
const people = () => fetch(`http://127.0.0.1:${port}/live/stats`).then((r) => r.json() as Promise<{ people: number }>).then((s) => s.people, () => -1);

let bad = 0;
const is = (what: string, good: boolean, more: unknown = '') => { if (!good) bad++; say(good ? 'ok   ' : 'WRONG', what, more); };
await start();
const chrome = await Chrome.start({ headed: false, width: 960, height: 600, flags: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const seen: string[] = [];
const line = () => chrome.evaluate<string>('document.querySelector("#states[data-shown]")?.innerText.replace(/\\s+/g, " ").trim() ?? ""').catch(() => '');
/** Waits, and keeps every line that the player reads meanwhile. */
const until = async (good: () => Promise<boolean>, most: number) => {
  const from = Date.now();
  while (Date.now() - from < most) {
    const text = await line();
    if (text && seen.at(-1) !== text) seen.push(text);
    if (await good().catch(() => false)) return (Date.now() - from) / 1000;
    await sleep(100);
  }
  return null;
};
const drawn = () => chrome.evaluate<number>('window.engine2?.progress().frames ?? 0');
const place = () => chrome.evaluate<{ x: number; y: number; z: number; cell: number[]; heading: number; walking: boolean } | null>('window.engine2?.place()');
const photo = async (name: string) => { if (OUT) writeFileSync(join(OUT, `${name}.png`), Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
const said = (what: RegExp) => OLD || seen.some((l) => what.test(l));
const FLIES = async () => await chrome.evaluate<boolean>('window.menu?.mode() === "flying" && window.engine2?.canFly()') && await drawn() > 60;
/** It pretends that nobody sees the page. The timers and the line go on, so a line that is cut meanwhile is one that a phone has cut. */
const HIDE = (on: boolean) => `(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => ${on} }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => ${on} ? "hidden" : "visible" }); document.dispatchEvent(new Event("visibilitychange")); return 1; })()`;
const fps = 'fps=60';

try {
  await chrome.goto(`http://127.0.0.1:${port}/?menu=1&${fps}`);
  await until(() => chrome.evaluate<boolean>('!!window.menu && window.engine2?.canFly()'), 120_000);
  await chrome.evaluate('window.menu.fly(); 1', undefined, true);
  if (await until(FLIES, 60_000) === null || await until(async () => await people() === 1, 20_000) === null) { say('NOT VALID: the page never flew, or never came to the server'); process.exitCode = 4; throw null; }
  await sleep(3000);

  if (steps.includes('slept')) {
    // As an iPhone does it: behind another program the drawing worker falls asleep for good, and the page comes back without it.
    // The second time it lives on for a second and hangs only then, as in a call to the card that never comes back.
    for (const time of [1, 2, 3]) {
      seen.length = 0;
      await chrome.evaluate('window.before = 1; window.menu.goTo("village", [0, 0, 0, 60, 14, -40, 1.2, -0.2]).then(() => 1)', 40_000);
      await sleep(2500);
      const was = (await place())!;
      await chrome.evaluate(HIDE(true));
      const hang = () => chrome.evaluate('new BroadcastChannel("faults.ts").postMessage("dumb"); 1');
      if (time !== 2) await hang();
      await sleep(3000);
      await chrome.evaluate(HIDE(false));
      if (time === 2) { await sleep(1000); await hang(); }
      const s = await until(async () => !(await chrome.evaluate<boolean>('!!window.before')), time < 3 ? 15_000 : 9_000);
      if (time === 3) {
        await photo('stuck');
        is('the third time in five minutes: no new load, but a line with a button', s === null && said(/stands still.*didn.t help.*load again/i), seen.join(' | '));
        await chrome.evaluate('sessionStorage.removeItem("engine2.again"); sessionStorage.removeItem("engine2.still"); document.querySelector("#states button").click(); 1');
        await sleep(3000);
      } else is(`never woke after a return (${time}): loaded again after 5 s in view`, s !== null && s > 4.5 && s < 7, `${s} s`);
      if (time === 1) { await sleep(300); await photo('wakes'); }
      const back = await until(FLIES, 60_000), at = await place(), healed = await chrome.evaluate<{ how: string; seconds: number } | null>('window.states?.healed() ?? null').catch(() => null);
      const off = at ? Math.hypot(at.x + at.cell[0]! * 562.5 - was.x - was.cell[0]! * 562.5, at.y - was.y, at.z + at.cell[1]! * 562.5 - was.z - was.cell[1]! * 562.5) : Infinity;
      is('  and one goes on where one was', back !== null && off < 3 && Math.abs(at!.heading - was.heading) < 0.1, `${off.toFixed(1)} m off, flying ${back} s after the new load; the page itself says ${JSON.stringify(healed)}`);
      if (time < 3) is('  and it says why', said(/one moment.*put the game to sleep/i), seen.join(' | '));
      await sleep(3000);
    }
    await until(async () => await people() === 1, 20_000);
  }
  if (steps.includes('restart')) {
    seen.length = 0;
    await stop('SIGTERM');
    await until(async () => false, 4000);
    await photo('restart');
    await start();
    const s = await until(async () => await people() === 1, 40_000);
    is('the server starts again: back by itself within 6 s', s !== null && s < 6, `${s} s; said: ${seen.join(' | ')}`);
    is('and it says so', said(/server restarts/i));
    await until(async () => false, 1500);
    is('and that it is back', said(/reconnected/i), seen.at(-1));
  }
  if (steps.includes('cut')) {
    await sleep(3000);
    seen.length = 0;
    await stop('SIGKILL');
    await until(async () => false, 12_000);
    await photo('cut');
    is('a cut line: it says so, and when it is tried again', said(/connection lost.*next try in \d+ s/i), seen.join(' | '));
    await start();
    const s = await until(async () => await people() === 1, 40_000);
    is('it comes back by itself', s !== null, `${s} s`);
  }
  if (steps.includes('hide')) {
    await sleep(3000);
    seen.length = 0;
    // Long enough for waits of up to half a minute.
    await chrome.evaluate(`window.before = 1; ${HIDE(true)}`);
    await stop('SIGKILL');
    await sleep(45_000);
    await start();
    await sleep(300);
    const before = await people();
    await chrome.evaluate(HIDE(false));
    const s = await until(async () => await people() === 1, 40_000);
    is('back on the page: the line is there within 2 s', s !== null && (s < 2 || before === 1), `${s} s, before: ${before}`);
    await until(async () => false, 3000);
    is('and nobody hears a word of it', seen.length === 0, seen.join(' | '));
    await until(async () => false, 4000);
    is('and a worker that is awake is left alone', await chrome.evaluate<boolean>('!!window.before'));
  }
  if (steps.includes('release') && !OLD) {
    seen.length = 0;
    // As the server says it: `net::Why::OTHER_RELEASE`.
    await chrome.evaluate('(() => { const l = engine2.line; Atomics.store(l, 7, 1); Atomics.store(l, 8, 3); return 1; })()');
    await until(async () => false, 1000);
    await photo('release');
    is('another release: it says so, with a button', said(/new version.*load again/i), seen.join(' | '));
    await until(async () => false, 1500);
  }
  for (const [how, most] of [['dumb', 26], ['noframes', 26], ['nopictures', 26], ['throws', 5]] as const) {
    if (!steps.includes(how)) continue;
    // Three loads in a minute are the limit, and each of these is a visit of its own.
    await chrome.evaluate('sessionStorage.removeItem("engine2.again"); sessionStorage.removeItem("engine2.still"); window.before = 1');
    seen.length = 0;
    // Somewhere else than at the start, so that one sees whether the place is kept.
    await chrome.evaluate('window.menu.goTo("village", [0, 0, 0, 60, 14, -40, 1.2, -0.2]).then(() => 1)', 40_000);
    await sleep(2500);
    const was = (await place())!, from = Date.now();
    await chrome.evaluate(`new BroadcastChannel("faults.ts").postMessage("${how}"); 1`);
    let shot = false;
    const again = await until(async () => {
      if (!shot && /stands still/i.test(seen.at(-1) ?? '')) { shot = true; await photo(how); }
      return !(await chrome.evaluate<boolean>('!!window.before'));
    }, 40_000);
    // The browser may forget a frame for good: then being asked is enough, and nothing is loaded.
    const n = await drawn().catch(() => 0);
    await sleep(500);
    const goes = again === null && await drawn().catch(() => 0) > n;
    is(`${how}: healed within ${most} s`, goes || again !== null && again < most, `${goes ? 'without a new load' : `loaded again after ${again} s`}; said: ${seen.join(' | ')}`);
    if (how !== 'throws' && !goes) is(`${how}: it says so first`, said(/stands still/i));
    if (again === null) { if (!goes) break; continue; }
    const back = await until(FLIES, 60_000), at = await place();
    const off = at ? Math.hypot(at.x + at.cell[0]! * 562.5 - was.x - was.cell[0]! * 562.5, at.y - was.y, at.z + at.cell[1]! * 562.5 - was.z - was.cell[1]! * 562.5) : Infinity;
    is(`${how}: and one goes on where one was`, off < 3 && Math.abs(at!.heading - was.heading) < 0.1, `${off.toFixed(1)} m off, flying again after ${((Date.now() - from) / 1000).toFixed(1)} s, of these ${back} s to load`);
    await until(async () => false, 2000);
    await sleep(3000);
  }
  const errors = chrome.console.filter((l) => l.level === 'exception' && !/broken on purpose/.test(l.text));
  is('no other error', errors.length === 0, errors.map((e) => e.text.slice(0, 200)).join(' | '));
} catch (e) { if (e) { say('WRONG', String(e)); bad++; } }
finally { await chrome.close(); server?.kill('SIGKILL'); }
if (process.exitCode !== 4) { say(bad ? `${bad} WRONG` : 'All is well.'); process.exitCode = bad ? 1 : 0; }
process.exit();
