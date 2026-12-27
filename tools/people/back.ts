// A page that loads itself again goes on where the player was, and at once: with the real engine and server. No picture between the load and
// the flight may show home, if the player was elsewhere. Also how long it takes, from the load on: the first picture, the one from which on
// nothing changes any more that one could see small, when one can fly, and the flight. And what the engine still waited for in between.
//
//   PAGE=<built page>[:<another, to compare>] DATA=<the zones' files> SERVER=<target/release/server> TURN=<file that says who has the graphics card> node tools/people/back.ts [zone,zone]
//
// OUT=<folder> keeps one picture from the middle of the load and one of the flight. TIMES=<n> loads each place so often (2). FLAGS=<more for the browser>.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';

const { PAGE, DATA, SERVER, TURN, OUT, TIMES = '2', FLAGS } = process.env as Record<string, string>, places = (process.argv[2] ?? 'nalati,cratefall').split(',');
if (!PAGE || !DATA || !SERVER || !TURN) throw new Error('PAGE, DATA, SERVER and TURN are needed');
if (!heldByParent(TURN)) for (let said = ''; ;) { const o = takeTurn(TURN); if (!o) break; if (o.other !== said) console.log('waiting for', (said = o.other).slice(0, 60)); await sleep(1000); }
if (OUT) mkdirSync(OUT, { recursive: true });

/** In each new page, from its first line on: every picture that the engine has drawn, and from where. */
const WATCH = `(() => {
  const seen = window.seen = [];
  let was = 0, looked = 0;
  const small = Object.assign(document.createElement("canvas"), { width: 64, height: 40 }), pen = small.getContext("2d", { willReadFrequently: true });
  window.looks = [];
  /** The engine's own picture, whatever lies over it, four times a second until the flight. */
  const keep = (ms) => {
    if (ms - looked < 250 || looks.at(-1)?.flies) return;
    looked = ms;
    pen.drawImage(document.getElementById("view"), 0, 0, 64, 40);
    const n = window.loadingScreen?.counts?.() ?? {};
    looks.push({ ms, flies: window.menu?.mode() === "flying", rgb: pen.getImageData(0, 0, 64, 40).data, coming: n.coming, shaders: n.shaders, waiting: n.waiting + n.compiling + n.warming });
  };
  /** From when on the picture is as it is at the flight: 4 of 255 apart in the middle at most. */
  window.finished = () => {
    const last = looks.at(-1), apart = (a) => a.rgb.reduce((sum, x, i) => sum + Math.abs(x - last.rgb[i]), 0) / a.rgb.length;
    let from = last;
    for (const a of [...looks].reverse()) { if (apart(a) > 4) break; from = a; }
    return { ms: from?.ms, steps: looks.map(({ ms, coming, shaders, waiting, rgb }) => [ms / 1000, +apart({ rgb }).toFixed(1), coming, shaders, waiting]) };
  };
  const look = () => {
    requestAnimationFrame(look);
    const p = window.engine2?.progress?.();
    if (!p?.at || !(p.frames > was)) return;
    was = p.frames;
    keep(performance.now());
    const cover = document.getElementById("loading"), art = document.querySelector("#menu:not([hidden]):not(.live) img");
    seen.push({ ms: performance.now(), cell: [...p.cell], at: [...p.at], bare: !cover?.checkVisibility() && !art?.checkVisibility(), can: !!engine2.canFly?.(), mode: window.menu?.mode() });
  };
  requestAnimationFrame(look);
})()`;
type Seen = { ms: number; cell: number[]; at: number[]; bare: boolean; can: boolean; mode: string };
let bad = 0, broken = false;
const is = (what: string, good: boolean, more = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', what, more); };
const CELL = 562.5, far = (a: { cell: number[]; at: number[] }, b: { cell: number[]; at: number[] }) => Math.hypot(...a.at.map((x, i) => x - b.at[i]! + (i === 1 ? 0 : (a.cell[i / 2]! - b.cell[i / 2]!) * CELL)));

for (const [n, page] of PAGE.split(':').entries()) {
  const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
  const server = spawn(SERVER, ['--dir', page, '--data', DATA, '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const ends = () => server.kill('SIGKILL');
  process.on('exit', ends);
  await new Promise<void>((up) => server.stdout.once('data', () => up()));
  const chrome = await Chrome.start({ headed: false, width: 960, height: 600, flags: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(FLAGS?.split(' ') ?? [])] });
  const until = async (what: string, most: number) => { for (const from = Date.now(); Date.now() - from < most; await sleep(50)) if (await chrome.evaluate<boolean>(what).catch(() => false)) return true; return false; };
  try {
    console.log(`\n=== ${page}`);
    await chrome.goto(`http://127.0.0.1:${port}/?menu=1&low=1`);
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
    if (!(await until('!!window.menu && window.engine2?.canFly()', 120_000))) throw new Error('NOT VALID: the page never flies');
    await chrome.evaluate('window.menu.fly(); 1', undefined, true);
    for (const zone of places) {
      await chrome.evaluate(`window.menu.goTo(${JSON.stringify(zone)}).then(() => 1)`, 60_000);
      await until('window.menu.mode() === "flying" && window.engine2.canFly()', 60_000);
      // On foot, as most are.
      await chrome.evaluate('document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", bubbles: true })), document.body.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyF", bubbles: true })), 1');
      await sleep(4000);
      for (let time = 1; time <= Number(TIMES); time++) {
        const was = await chrome.evaluate<{ cell: number[]; at: number[]; way: number }>('(({ cell, at, way }) => ({ cell: [...cell], at: [...at], way }))(engine2.progress())');
        await chrome.evaluate('window.before = 1; states.stood("slept"); setTimeout(() => location.reload(), 50); 1');
        const flies = await until('!window.before && window.menu?.mode() === "flying" && engine2.canFly()', 90_000);
        await sleep(1500);
        const seen = await chrome.evaluate<Seen[]>('window.seen'), now = await chrome.evaluate<{ cell: number[]; at: number[]; way: number }>('(({ cell, at, way }) => ({ cell: [...cell], at: [...at], way }))(engine2.progress())');
        const s = (ms?: number) => (ms === undefined ? 'never' : `${(ms / 1000).toFixed(1)} s`), flight = seen.find((x) => x.mode === 'flying');
        const strangers = seen.filter((x) => far(x, was) > 5), bare = strangers.filter((x) => x.bare);
        const name = `${zone} ${time}`;
        is(`${name}: goes on where one was, and as one was`, flies && far(now, was) < 1 && now.way === was.way, `${far(now, was).toFixed(2)} m off, way ${was.way} and ${now.way}; ${Math.round(far({ cell: [0, 0], at: [0, 0, 0] }, was))} m from home`);
        is(`${name}: no picture from elsewhere between the load and the flight`, !!flight && strangers.length === 0, `${strangers.length} of ${seen.length} pictures, ${bare.length} of them with nothing over them`);
        // The first page is the one in question. If it doesn't even draw there, the card's time is for others.
        if (n === 0 && !(flies && seen.length > 0 && far(now, was) < 1)) throw new Error('the first page doesn\'t draw, or doesn\'t stand at the kept place: the rest is left out');
        const done = await chrome.evaluate<{ ms?: number; steps: number[][] }>('finished()');
        console.log(`       ${name}: first picture after ${s(seen[0]?.ms)}, the picture is finished after ${s(done.ms)}, one can fly after ${s(seen.find((x) => x.can)?.ms)}, nothing lies over it after ${s(seen.find((x) => x.bare)?.ms)}, flies after ${s(flight?.ms)}`);
        // Seconds, how far from the last picture, groups to come, shaders made, and those that wait.
        if (time === 1) console.log(`       ${done.steps.map((x) => x.map((v) => (Number.isInteger(v) ? v : v?.toFixed(1))).join('/')).join('  ')}`);
        if (OUT && time === 1) writeFileSync(join(OUT, `back-${n + 1}-${zone}.png`), await chrome.screenshot());
        await sleep(1000);
        // Three loads in a short time are the limit of the page itself.
        await chrome.evaluate('sessionStorage.removeItem("engine2.again"), sessionStorage.removeItem("engine2.still"), 1');
      }
    }
  } catch (e) { bad++; console.log('WRONG', String(e)); if (n === 0) broken = true; } finally { await chrome.close(); ends(); process.off('exit', ends); }
  if (broken) break;
}
console.log(bad ? `${bad} WRONG` : 'ALL RIGHT');
process.exit(bad ? 1 : 0);
