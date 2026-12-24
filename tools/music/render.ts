// Makes the music files of the page, and tells `web/music.js` how long each loop is. Never makes a sound: a browser
// without a window plays each piece into memory.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/music/render.ts [out] [--rooms <folder>] [--only a,b] [--pictures <folder>]
//
// `out`, by default out/music, gets `music-<name>.m4a` for each piece. `--rooms` is the folder with the rooms (`<zone>-clean-room`),
// by default the one that this repo is in. Needs ffmpeg with Apple's AAC encoder, so a Mac.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { parseArgs } from 'node:util';
import { rooms } from './rooms.ts';

const HERE = import.meta.dirname, PAGE = join(HERE, '../../web/music.js');
const { values: opt, positionals: [out = join(HERE, '../../out/music')] } = parseArgs({
  allowPositionals: true,
  options: { rooms: { type: 'string', default: join(HERE, '../../..') }, only: { type: 'string' }, pictures: { type: 'string' } },
});

/** The seed decides what the rooms' players make up: chosen by the numbers that this tool prints. And the bars. */
const PIECES: Record<string, [seed: number, bars: number]> = {
  roads: [1, 40], village: [1, 64], glowfen: [1, 28], 'pine-hollow': [1, 32], driftwood: [1, 48], 'signal-dunes': [1, 32],
  brasscap: [1, 32], mossgate: [1, 40], 'sky-reach': [1, 32], nalati: [1, 36], cratefall: [1, 40],
};
const RATE = 48_000, FILE_RATE = 32_000, LOUD = -20, PEAK = -2.5, BITS = '96k';
/** Seconds of the loop's end before it and of its beginning after it: browsers cut a file at different places. */
const EDGE = 0.25;

const file = (path: string) => { try { return statSync(path).isFile() ? path : ''; } catch { return ''; } };
/** Rooms leave the ending out of an import, as bundlers allow. */
const server = createServer((ask, answer) => {
  const path = normalize(decodeURIComponent(new URL(ask.url!, 'http://x').pathname));
  if (path === '/') return void answer.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>music</title>');
  const at = path.startsWith('/rooms/') ? join(opt.rooms, path.slice(7)) : path.startsWith('/music/') ? join(HERE, path.slice(7)) : '';
  const found = at && [at, `${at}.ts`, join(at, 'index.ts')].map(file).find(Boolean);
  if (!found) return void answer.writeHead(404).end();
  const text = readFileSync(found, 'utf8');
  answer.writeHead(200, { 'content-type': found.endsWith('.json') ? 'application/json' : 'text/javascript' });
  answer.end(found.endsWith('.ts') ? stripTypeScriptTypes(text, { mode: 'transform' }) : text);
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

function ffmpeg(...args: string[]): string {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status) throw new Error(`ffmpeg ${args.join(' ')}\n${r.stderr.slice(-2000)}`);
  return r.stderr;
}
/** Loudness over the whole, how much it moves, and the true peak. */
function loudness(...input: string[]): { lufs: number; range: number; peak: number } {
  const text = ffmpeg(...input, '-af', 'ebur128=peak=true', '-f', 'null', '-').split('Summary:').at(-1)!;
  const n = (name: string) => Number(new RegExp(`${name}:\\s+(-?[\\d.]+|-inf)`).exec(text)![1]!.replace('-inf', '-Infinity'));
  return { lufs: n('I'), range: n('LRA'), peak: n('Peak') };
}
const db = (x: number) => 10 * Math.log10(x + 1e-20);

/** How the place where the loop closes compares with the piece's other bar lines, 0 to 1 is the worst of all: the
 *  sharpest bend in the wave near it, and the change of level. A click would be the sharpest by far. */
function seam(d: Float32Array, n: number, bars: number): { bend: number; level: number } {
  const place = (all: number[]) => all.filter((x) => x < all[0]!).length / (all.length - 1);
  const w = Math.round(FILE_RATE * 0.05), at = (i: number) => d[((i % n) + n) % n]!;
  const bend = (i: number) => { let most = 0; for (let k = -w / 2; k < w / 2; k++) most = Math.max(most, Math.abs(at(i + k + 1) - 2 * at(i + k) + at(i + k - 1))); return most; };
  const power = (i: number) => { let p = 0; for (let k = 0; k < w; k++) p += at(i + k) ** 2; return db(p / w); };
  const lines = Array.from({ length: bars }, (_, i) => Math.round((i * n) / bars));
  return { bend: place(lines.map(bend)), level: place(lines.map((i) => Math.abs(power(i) - power(i - w)))) };
}

const tmp = mkdtempSync(join(tmpdir(), 'music-'));
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const browser = await pw.chromium.launch({ headless: true, args: ['--mute-audio', '--disable-gpu', '--use-mock-keychain', '--password-store=basic'] });
const table: Record<string, string> = {};
mkdirSync(out, { recursive: true });
try {
  for (const name of opt.only?.split(',') ?? Object.keys(PIECES)) {
    const page = await browser.newPage();
    page.on('pageerror', (e: Error) => console.log(`${name}: ${e.message}`));
    page.on('console', (m: { type(): string; text(): string }) => { if (m.type() !== 'log') console.log(`${name}: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    const secs: number = await page.evaluate(async ([name, seed]: [string, number]) => {
      const { render } = await import('/music/stage.ts' as string);
      const { secs, sides: [l, r] } = await render(name, seed), both = new Float32Array(l.length * 2);
      l.forEach((v: number, i: number) => { both[i * 2] = v; both[i * 2 + 1] = r[i]; });
      (window as unknown as { made: Uint8Array }).made = new Uint8Array(both.buffer);
      return secs;
    }, [name, PIECES[name]![0]]);
    // Playwright hands over text only.
    const parts: Buffer[] = [];
    for (let at = 0, size = Math.round(secs * RATE) * 8; at < size; at += 6e6) {
      parts.push(Buffer.from(await page.evaluate(([a, b]: number[]) => {
        let s = '';
        const d = (window as unknown as { made: Uint8Array }).made.subarray(a, b);
        for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192));
        return btoa(s);
      }, [at, Math.min(size, at + 6e6)]), 'base64'));
    }
    await page.close();
    const loop = Buffer.concat(parts), bytes = (s: number) => Math.round(s * RATE) * 8;
    // Two seconds more on both sides than the file gets, for whatever remembers what came before.
    const wide = join(tmp, 'wide.f32'), more = 2 + EDGE;
    writeFileSync(wide, Buffer.concat([loop.subarray(loop.length - bytes(more)), loop, loop.subarray(0, bytes(more))]));
    const raw = ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', wide], cut = `atrim=2:${2 + EDGE * 2 + secs},asetpts=PTS-STARTPTS`;
    const before = loudness(...raw), made = join(tmp, 'made.m4a');
    const even = rooms[name]?.even ? `acompressor=threshold=${before.lufs - 8}dB:ratio=2.5:attack=30:release=500:knee=6,` : '';
    let up = LOUD - before.lufs, after = before, limited = 0;
    for (let round = 0; round < 4; round++) {
      limited = Math.max(0, before.peak + up - PEAK);
      const limit = limited ? `,aresample=192000,alimiter=limit=${10 ** ((PEAK - 0.3) / 20)}:attack=4:release=120:level=false` : '';
      ffmpeg(...raw, '-af', `${even}volume=${up}dB${limit},aresample=${FILE_RATE}:resampler=swr:filter_size=64,${cut}`, '-c:a', 'aac_at', '-b:a', BITS, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', made);
      after = loudness('-i', made);
      if (Math.abs(after.lufs - LOUD) < 0.15) break;
      up += LOUD - after.lufs;
    }
    const data = readFileSync(made);
    writeFileSync(join(out, `music-${name}.m4a`), data);
    table[name] = String(secs);

    // Measured on the file as a browser would loop it.
    ffmpeg('-i', made, '-f', 'f32le', '-c:a', 'pcm_f32le', join(tmp, 'back.f32'));
    const back = readFileSync(join(tmp, 'back.f32')), all = new Float32Array(back.buffer, back.byteOffset, back.length >> 2);
    const n = Math.round(secs * FILE_RATE), first = Math.round(EDGE * FILE_RATE), side = (c: number) => Float32Array.from({ length: n }, (_, i) => all[(first + i) * 2 + c]!);
    const l = side(0), r = side(1), mid = l.map((v, i) => (v + r[i]!) / 2);
    const power = (d: Float32Array) => d.reduce((s, v) => s + v * v, 0) / n;
    const s = seam(mid, n, PIECES[name]![1]), edge = Math.max(...[l, r].map((d) => Math.abs(d[0]! - d[n - 1]!)));
    const parts16 = Array.from({ length: 16 }, (_, i) => db(power(mid.subarray(Math.floor((i * n) / 16), Math.floor(((i + 1) * n) / 16))) * 16));
    console.log(`${name}: ${secs.toFixed(2)} s, ${(data.length / 1e6).toFixed(2)} MB, ${after.lufs} LUFS, range ${after.range}, peak ${after.peak} dB, limited ${limited.toFixed(1)} dB, mono ${(db(power(mid)) - db((power(l) + power(r)) / 2)).toFixed(1)} dB`);
    console.log(`  seam: step ${edge.toFixed(4)}, bend sharper than at ${(s.bend * 100).toFixed(0)}% and level change larger than at ${(s.level * 100).toFixed(0)}% of the other bar lines; level in 16 parts ${parts16.map((x) => x.toFixed(0)).join(' ')}`);
    // What a phone's speaker leaves out is under 150 Hz: the most of a piece has to be above.
    const bands = [['highpass=f=20', 'lowpass=f=150'], ['highpass=f=150', 'lowpass=f=500'], ['highpass=f=500', 'lowpass=f=2000'], ['highpass=f=2000', 'anull']].map((b) => {
      ffmpeg('-i', made, '-af', [...b, ...b, 'aformat=channel_layouts=mono:sample_fmts=flt'].join(','), '-f', 'f32le', '-c:a', 'pcm_f32le', join(tmp, 'band.f32'));
      const d = readFileSync(join(tmp, 'band.f32'));
      return db(power(new Float32Array(d.buffer, d.byteOffset, d.length >> 2)));
    });
    console.log(`  level under 150 Hz, to 500, to 2000, above: ${bands.map((x) => x.toFixed(0)).join(' ')} dB`);
    if (opt.pictures) {
      mkdirSync(opt.pictures, { recursive: true });
      const twice = ['-stream_loop', '1', '-f', 'f32le', '-ar', String(FILE_RATE), '-ac', '2', '-i', join(tmp, 'loop.f32')];
      writeFileSync(join(tmp, 'loop.f32'), back.subarray(first * 8, (first + n) * 8));
      ffmpeg(...twice, '-filter_complex', 'asplit[a][b];[a]showwavespic=s=1400x240:split_channels=1[w];[b]aformat=channel_layouts=mono,showspectrumpic=s=1400x400:legend=0:scale=log:fscale=log:drange=90[s];[w][s]vstack', '-frames:v', '1', join(opt.pictures, `${name}.png`));
    }
  }
} finally {
  await browser.close();
  server.close();
  rmSync(tmp, { recursive: true, force: true });
}

const text = readFileSync(PAGE, 'utf8'), TABLE = /(\/\/ \[tools\/music\/render\.ts\n)([\s\S]*?)(\s*\/\/ \])/;
const lines = TABLE.exec(text);
if (!lines) throw new Error(`${PAGE} has no place for the lengths`);
const now = Object.fromEntries([...lines[2]!.matchAll(/^\s*'?([a-z-]+)'?: ([\d.]+),$/gm)].map((m) => [m[1]!, m[2]!]));
const written = Object.entries({ ...now, ...table }).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `    '${k}': ${v},`).join('\n');
writeFileSync(PAGE, text.replace(TABLE, (_, a) => `${a}${written}\n    // ]`));
