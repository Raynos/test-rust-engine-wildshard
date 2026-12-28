// Pictures of a pack through viewer/, from the same fixed cameras as the clean room.
//   node tools/shoot-zone.ts <pack slug> <output folder> [camera,camera|all] [times.json]
// SOFT=1 draws on Chrome's software adapter, without the graphics card, and refuses to draw on any other.
// FRESH=1 uses the shaders as they are in shaders/ now, not the ones in the pack.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome } from '../../../tools/flight/src/chrome.ts';
import { serve } from './serve.ts';
const [pack = 'brasscap', out = 'pictures/zone', only = 'all', times] = process.argv.slice(2);
// CAMERAS=file.json looks from other places.
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('room-cameras.json', import.meta.url), 'utf8')), clock = times && existsSync(times) ? JSON.parse(readFileSync(times, 'utf8')) : {};
const { port, close } = await serve();
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', '--hide-scrollbars', ...(process.env.SOFT ? ['--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] : [])] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  if (process.env.SOFT) {
    await chrome.goto(`http://127.0.0.1:${port}/helpers.wgsl`);
    const made = await chrome.evaluate(`(async () => (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))?.info.architecture ?? 'none')()`);
    if (made !== 'swiftshader') throw new Error(`SOFT=1 was asked for, and the adapter is '${made}'`);
  }
  await chrome.goto(`http://127.0.0.1:${port}/?pack=${pack}&still&time=10${process.env.FRESH ? '&fresh' : ''}`);
  // (in software one picture may take minutes on a busy machine, and nothing answers meanwhile)
  const patience = process.env.SOFT ? 900_000 : 60_000;
  if (process.env.SOFT) await chrome.evaluate(`new Promise((ok) => { const t = setInterval(() => { if (window.__ready || window.__error) { clearInterval(t); ok(1); } }, 200); })`, patience);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 240_000)) throw new Error('the viewer did not start: ' + JSON.stringify(chrome.console));
  const error = await chrome.evaluate('window.__error ?? ""'); if (error) console.log('ERROR', error);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    const seen = await chrome.evaluate(`(async () => { Object.assign(__cam, ${JSON.stringify({ eye: c.eye, at: c.at, fov: c.fov, time: clock[name] ?? 10 })}); await __draw(); await __draw(); return JSON.stringify(__stats); })()`, patience);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }, patience);
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); close(); }
