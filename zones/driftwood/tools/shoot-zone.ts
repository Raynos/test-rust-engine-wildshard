// Pictures of a pack through viewer/, from the same fixed cameras as the clean room.
//   node tools/shoot-zone.ts <pack slug> <output folder> [camera,camera|all] [times.json]
// CAMERAS=travel photographs the full version from the travel version's cameras, for before and after.
// FRESH=1 uses the shaders as they are in shaders/ now, not the ones in the pack.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome } from '../../../tools/flight/src/chrome.ts';
import { serve } from './serve.ts';
const [pack = 'driftwood', out = 'pictures/zone', only = 'all', times] = process.argv.slice(2);
// CAMERAS=file.json looks from other places.
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL(pack.endsWith('.travel') ? 'travel-cameras.json' : 'room-cameras.json', import.meta.url), 'utf8')), clock = times && existsSync(times) ? JSON.parse(readFileSync(times, 'utf8')) : {};
const { port, close } = await serve();
// Each picture at each of SIZES, as PNG, with the size in its name. SIZES= (empty) gives one JPEG of 1280 x 720.
const sizes = (process.env.SIZES ?? '3456x2234,1920x1080').split(',').filter(Boolean).map((s) => s.split('x').map(Number));
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${port}/?pack=${pack}&still&time=10${process.env.FRESH ? '&fresh' : ''}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 240_000)) throw new Error('the viewer did not start: ' + JSON.stringify(chrome.console));
  const error = await chrome.evaluate('window.__error ?? ""'); if (error) console.log('ERROR', error);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    for (const size of sizes.length ? sizes : [null]) {
      if (size) await chrome.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
      const seen = await chrome.evaluate(`(async () => { Object.assign(__cam, ${JSON.stringify({ eye: c.eye, at: c.at, fov: c.fov, time: clock[name] ?? 10 })}); await __draw(); await __draw(); return JSON.stringify(__stats); })()`);
      const { data } = await chrome.send('Page.captureScreenshot', size ? { format: 'png' } : { format: 'jpeg', quality: 90 });
      writeFileSync(join(out, size ? `${name}-${size.join('x')}.png` : `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
    }
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); close(); }
