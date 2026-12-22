// node open.mjs <zone> [query-extra] : serves and opens one room, stays alive. Kills any earlier browser of ours.
import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs'; import { join } from 'node:path'; import { homedir, tmpdir } from 'node:os';
const SH = '/Users/raynos/projects/games/wildshard/shard-showcase', TR = join(SH, 'src/scripts/mmo-trailer/layers'), S = '/private/tmp/claude-501/s/418837297372/scratchpad';
const { serve } = await import(join(TR, 'serve.mjs'));
const zone = process.argv[2], view = process.argv[3] ?? 'phone', ROOMS = JSON.parse(readFileSync(join(TR, 'rooms.json')));
const src = (f) => readFileSync(f, 'utf8');
if (existsSync(S + '/custom-shaders/out/pid')) { try { process.kill(-Number(src(S + '/custom-shaders/out/pid')), 'SIGKILL'); } catch {} }
const prof = S + '/custom-shaders/profile-cap'; rmSync(prof, { recursive: true, force: true });
const ch = spawn(join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell'), ['--headless', '--mute-audio', '--use-mock-keychain', '--password-store=basic', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--js-flags=--max-old-space-size=8192', '--force_high_performance_gpu', '--window-size=1280,720', '--user-data-dir=' + prof, '--remote-debugging-port=9391', '--remote-allow-origins=*', 'about:blank'], { detached: true, stdio: 'ignore' });
writeFileSync(S + '/custom-shaders/out/pid', String(ch.pid));
const room = zone === 'viewer' ? null : ROOMS[zone], root = room ? join(SH, 'tmp/mmo-trailer/rooms', room.room) : null;
const site = await serve(room ? join(root, 'dist') : S + '/viewer', S + '/custom-shaders/out');
for (let i = 0; i < 100; i++) { try { await (await fetch('http://127.0.0.1:9391/json/version')).json(); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const { connect } = await import(join(SH, 'tmp/mmo-trailer/rooms/pine-hollow-clean-room/tools/media/cdp.mjs'));
const ws = (await (await fetch('http://127.0.0.1:9391/json/version')).json()).webSocketDebuggerUrl;
const P = await connect(ws);
P.on((m) => { if (m.method === 'Runtime.exceptionThrown') console.log('EXC', (m.params.exceptionDetails.exception?.description ?? '').slice(0, 300)); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('ERR', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); });
await P.viewport(1280, 720, 1);
if (!room) { await P.initScript(src(S + '/tool/hook.js')); await P.open(site.url + '/'); console.log('OPEN viewer ' + site.url); }
else {
  const kit = join(root, 'tools/media'), adapter = new Function('window', src(join(kit, 'adapter.js')) + '\n;return window.MEDIA_ADAPTER;')({});
  await P.initScript(`window.__MEDIA_OPTS = ${JSON.stringify(adapter.init || {})};\n${src(join(kit, 'init.js'))}\n${src(S + '/tool/hook.js')}\n${src(S + '/custom-shaders/tools/shook.js')}\n${process.env.BAKE ? src(S + '/tool/bakehook.js') : ''}`);
  const hi = view === 'high';
  const q = ['media', adapter.query ? adapter.query(hi ? { trailer: true, name: 'x' } : { name: 'x' }, 'l') : '', zone === 'brasscap' ? 'gl' : ''].filter(Boolean).join('&');
  const t0 = Date.now();
  await P.open(`${site.url}/?${q}`);
  const wrap = (c, a = '') => '(() => {' + c + '\n' + a + '})();';
  await P.eval([wrap(src(join(kit, 'runner.js'))), src(join(kit, 'adapter.js')), ...(adapter.inject || []).map((x) => wrap(src(join(root, x.file)), x.after || '')), src(join(kit, 'trailer/capture.js')), src(join(kit, 'trailer/shots.js')), '1'].join('\n'));
  await P.eval(src(join(TR, 'page/rooms.js')) + `;window.ZONE=${JSON.stringify(zone)};window.ORIGIN=${JSON.stringify(room.origin)};1`);
  const ok = await P.eval(`new Promise((ok) => { const H = window.__media, t = Date.now(); H.post = () => { X.tick(); if (MEDIA_ADAPTER.ready({name:'x'})) { H.post = () => X.tick(); ok('ready at frame ' + H.frame); } }; })`, 240000);
  console.log('OPEN ' + zone + ' ' + q + ' ' + ok + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
}
setInterval(() => {}, 1e6);
