// Tries the people's server as it stands on another machine (docs/people.md), on one computer and in real
// browsers: a page on https, a program in front that speaks wss and says who asks, and the server behind it.
// The page is `web/live.js` alone, with a stand-in for the engine, so it needs no graphics card and no world.
//
//   cargo build --release -p server
//   PLAYWRIGHT=/path/to/playwright-core node tools/people/try.ts target/release/server [chromium|webkit|firefox]
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { connect, type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { temporary } from '../flight/src/temp.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const [program, only] = process.argv.slice(2);
if (!program) throw new Error('Usage: try.ts <server program> [chromium|webkit|firefox]');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const work = temporary('people-'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = join(work, 'key.pem'), cert = join(work, 'cert.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
const tls = { key: readFileSync(key), cert: readFileSync(cert) }, asked: string[] = [];

/** Shared memory as `crates/client/src/live.rs` lays it out, and `live.js` with it. `window.line` says what happened. */
const PAGE = `<!doctype html><meta charset="utf-8"><title>line</title><script type="module">
const COUNTERS = 16, PLACES = 32, PLACE = 8192, SAYS = 4, SAY = 64, NAME = 128;
const at = (n) => new SharedArrayBuffer(n), of = new URLSearchParams(location.search);
const counters = new Int32Array(at(COUNTERS * 4)), times = new Float64Array(at(PLACES * 8)), lengths = new Int32Array(at(PLACES * 4));
const mine = new Uint8Array(at(SAYS * SAY)), news = new Uint8Array(at(PLACES * PLACE)), name = new Uint8Array(at(NAME));
// It only looks on, and says so 20 times a second, as the engine does.
const looksOn = of.get('on').split('-').map(Number);
for (let i = 0; i < SAYS; i++) mine.set([looksOn.length, ...looksOn], i * SAY);
setInterval(() => Atomics.add(counters, 1, 1), 50);
const worker = new Worker('./live.js');
const hello = Uint8Array.from(of.get('hello').split('-').map(Number));
worker.postMessage({ counters, times, lengths, mine, news, name, place: PLACE, says: SAYS, ask: 3, tick: 50, hello, server: 'people-server=' + of.get('server') + ' ' });
window.line = () => ({ came: counters[0], nobody: counters[6], why: counters[7], isolated: crossOriginIsolated, kinds: [...new Set([...Array(Math.min(counters[0], PLACES))].map((_, i) => news[i * PLACE]))] });
</script>`;

/** The page's own place on https, like the page online but for the two headers, which it gets from a worker there. */
const page = createServer(tls, (ask, answer) => {
  const head = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cache-control': 'no-store' };
  if (ask.url!.startsWith('/live.js')) return void answer.writeHead(200, { ...head, 'content-type': 'text/javascript' }).end(readFileSync(join(import.meta.dirname, '../../web/live.js')));
  if (ask.url!.split('?')[0] === '/') return void answer.writeHead(200, { ...head, 'content-type': 'text/html' }).end(PAGE);
  asked.push(ask.url!);
  answer.writeHead(404, head).end();
});
const listen = (s: ReturnType<typeof createServer>) => new Promise<number>((up) => s.listen(0, '127.0.0.1', () => up((s.address() as AddressInfo).port)));
const home = `https://localhost:${await listen(page)}`;

const start = async (pages: string) => {
  const child = spawn(program, ['--port', '0', '--data', '/nowhere', '--page', 'no', '--behind', 'yes', '--per-address', '3', '--pages', pages], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise<number>((got) => child.stdout.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(String(d)); if (m) got(Number(m[1])); }));
  return { child, port };
};
let server = await start(home);
/** What Caddy does: it speaks https and wss, and writes down who asks. */
let from = '192.0.2.1';
const front = createServer(tls, (_, answer) => void answer.writeHead(404).end('there is no page here'));
front.on('upgrade', (ask, socket, head) => {
  const to = connect(server.port, '127.0.0.1', () => {
    const lines = Object.entries(ask.headers).filter(([n]) => n !== 'x-real-ip').map(([n, v]) => `${n}: ${v}`);
    to.write(`GET ${ask.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\nX-Real-IP: ${from}\r\n\r\n`);
    to.write(head);
    to.pipe(socket).pipe(to);
  });
  for (const s of [to, socket]) s.on('error', () => { to.destroy(); socket.destroy(); });
});
const live = `wss://localhost:${await listen(front)}/live`;
const people = () => new Promise<number>((got, no) => request({ port: server.port, host: '127.0.0.1', path: '/live/stats' }, (a) => { let t = ''; a.on('data', (d) => { t += d; }).on('end', () => got(JSON.parse(t).people)); }).on('error', no).end());

// What a page of this very build says first, and what one that only looks on says from then on.
const [hello, looksOn] = execFileSync(join(dirname(program), 'hello'), { encoding: 'utf8' }).split('\n') as [string, string];
const other = hello.split('-').map((n, i) => (i === 2 ? (Number(n) + 1) % 256 : n)).join('-');

let bad = 0;
for (const engine of ['chromium', 'webkit', 'firefox'].filter((e) => !only || e === only)) {
  const say = (what: string, is: boolean, more: unknown) => { if (!is) bad++; console.log(`${is ? 'ok   ' : 'WRONG'} ${engine}: ${what}${is ? '' : `: ${JSON.stringify(more)}`}`); };
  const browser = await pw[engine].launch({ headless: true, ...(engine === 'chromium' ? { args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside()] } : noWayOut()) });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const open = async (hello: string, to = live) => { const p = await context.newPage(); await p.goto(`${home}/?hello=${hello}&on=${looksOn}&server=${encodeURIComponent(to)}`); return p; };
  const until = async (p: any, is: (l: any) => boolean, ms = 8000) => { let l; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (is(l = await p.evaluate('window.line()'))) return [true, l]; return [false, l]; };
  try {
    from = `192.0.2.${10 + ['chromium', 'webkit', 'firefox'].indexOf(engine)}`;
    const p = await open(hello), [came, l] = await until(p, (l) => l.came > 4);
    say('a page on https hears the server over wss', came && l.isolated && l.kinds.includes(128) && l.kinds.includes(130) && !l.why, l);
    // It tells its numbers once a second.
    let count = await people();
    for (const end = Date.now() + 3000; count !== 1 && Date.now() < end; count = await people()) await sleep(100);
    say('the server counts one person', count === 1, count);
    const old = await open(other), [refused, m] = await until(old, (l) => l.why === 1);
    say('another release hears why, and that nobody is there', refused && m.nobody === 1, m);
    await old.close();
    // Three at once from one address, and the server is told who asks.
    const more = [await open(hello), await open(hello), await open(hello)];
    await sleep(3000);
    say('one address gets no more than its share', (await people()) === 3, await people());
    for (const q of more) await q.close();
    // The server goes away and comes back, as with a new release.
    const before = (await p.evaluate('window.line()')).came;
    server.child.kill();
    await new Promise((r) => server.child.once('close', r));
    await sleep(1500);
    server = await start(home);
    const [again, n] = await until(p, (l) => l.came > before + 4, 45_000);
    say('after a new start of the server the page comes back by itself', again && !n.why, n);
    await p.close();
    // By default there is no server: then nothing goes out but one question to the page's own place.
    asked.length = 0;
    const none = await open(hello, '');
    await sleep(2500);
    const quiet = await none.evaluate('window.line()');
    say('a page without a server connects to nobody', quiet.came === 0 && (await people()) === 0, { quiet, people: await people(), asked });
  } catch (e) { say('broke off', false, String((e as Error).message).slice(0, 400)); }
  await browser.close();
}
server.child.kill();
rmSync(work, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
