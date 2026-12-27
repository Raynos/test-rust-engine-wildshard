// Fetches the world that is online now, for a page on this computer. The world's files aren't in git: they lie in the
// release "online-demo" of this repository, which tools/pages/publish.sh fills. It takes no login.
//
//   node tools/pages/get-world.ts out/world      about 450 MB; then: web/run.sh --data out/world
//
// Online the world's own files carry the number of their release (names.ts). Here they get their plain names back, which
// a page built on this computer asks for, and those of the release before are left out: a folder with both kinds of
// names opens the wrong ones. Every file is compared with its sum, and a large one that is there and right isn't fetched
// again. Small ones travel packed. Only the page unpacks them itself, so they are unpacked here for the server and the app.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';

const REPO = 'Raynos/test-rust-engine-wildshard', TAG = 'online-demo';
/** The plain name of a file, or null if it belongs to another release than `made`, such as "-45". */
export function plain(name: string, made: string): string | null {
  const end = /^(.+)(-\d+)(\.(?:wsworld|kinds|traits|map|winds|water|carries|ways|folk|tables|floor|wslife|wsvoice))$/.exec(name);
  if (!end) return name;
  return end[2] === made ? end[1]! + end[3]! : null;
}

if (import.meta.main) {
  const out = process.argv[2];
  if (!out) throw new Error('Usage: node tools/pages/get-world.ts <folder>');
  const sum = (b: Uint8Array) => `sha256:${createHash('sha256').update(b).digest('hex')}`;
  const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: status ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
  const release = JSON.parse(new TextDecoder().decode(await get(`https://api.github.com/repos/${REPO}/releases/tags/${TAG}`))) as { assets: { name: string; size: number; digest: string; browser_download_url: string }[] };
  const assets = new Map(release.assets.map((a) => [a.name, a])), site = assets.get('site.tar.gz');
  if (!site) throw new Error('the release has no page: is something being uploaded just now?');
  // The page says which of the names are its own, and which files belong to it.
  const work = mkdtempSync(join(tmpdir(), 'world-'));
  let made: string, files: string[];
  try {
    writeFileSync(join(work, 'site.tar.gz'), await get(site.browser_download_url));
    execFileSync('tar', ['-xzf', join(work, 'site.tar.gz'), '-C', work]);
    made = ['page.html', 'index.html'].map((n) => join(work, n)).filter(existsSync).map((n) => /<meta name="made" content="([^"]*)">/.exec(readFileSync(n, 'utf8'))?.[1]).find((m) => m !== undefined) ?? '';
    files = readFileSync(join(work, 'files.txt'), 'utf8').split('\n').filter(Boolean);
  } finally { rmSync(work, { recursive: true, force: true }); }
  mkdirSync(out, { recursive: true });
  const wanted = new Set(files.map((n) => plain(n, made)).filter((n) => n !== null)), strange = readdirSync(out).filter((n) => !wanted.has(n) && !n.startsWith('.'));
  if (strange.length) throw new Error(`${out} has files of something else: ${strange.slice(0, 5).join(' ')}. Take an empty folder, or worlds get mixed`);
  let came = 0, had = 0;
  for (const name of files) {
    const as = plain(name, made), asset = assets.get(name);
    if (as === null) continue;
    if (!asset) throw new Error(`${name} is missing in the release: is something being uploaded just now?`);
    const to = join(out, as);
    if (existsSync(to) && sum(readFileSync(to)) === asset.digest) { had++; continue; }
    const bytes = await get(asset.browser_download_url);
    if (sum(bytes) !== asset.digest) throw new Error(`${name} came damaged: start again`);
    const packed = bytes.length > 4 && new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === 0xfd2fb528;
    writeFileSync(`${to}.part`, packed ? zstdDecompressSync(bytes) : bytes);
    renameSync(`${to}.part`, to);
    came += bytes.length;
    console.log(`${as} ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
  console.log(`${out}: the world of names "${made}", ${(came / 1e6).toFixed(0)} MB fetched, ${had} files were there. Now: web/run.sh --data ${out}`);
}
