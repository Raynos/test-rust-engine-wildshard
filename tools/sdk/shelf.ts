// A package list on this computer, for a test that installs like a stranger: it has what is installed here, in the versions
// that lie here, and nothing else. Whoever asks for more gets a 404, and npm says the name.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

type Package = { name: string; version: string; dependencies?: Record<string, string> };

/** Where Node would find a package from a folder: in the nearest `node_modules` that has it. */
function found(name: string, from: string): string | undefined {
  for (let at = from; ; at = dirname(at)) {
    const here = join(at, 'node_modules', name);
    if (existsSync(join(here, 'package.json'))) return realpathSync(here);
    if (dirname(at) === at) return undefined;
  }
}

/** Serves the packages called `names` as `from` finds them, and all that they need. */
export async function shelf(names: string[], from: string): Promise<{ address: string; close(): void }> {
  const folders = new Map<string, string>(), take = (name: string, by: string): void => {
    const at = found(name, by);
    if (!at) throw new Error(`${name} isn't installed here, and ${by} needs it`);
    if (folders.has(name)) { if (folders.get(name) !== at) throw new Error(`Two versions of ${name} are installed: ${folders.get(name)} and ${at}`); return; }
    folders.set(name, at);
    for (const next of Object.keys((JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')) as Package).dependencies ?? {})) take(next, at);
  };
  for (const name of names) take(name, from);
  const work = mkdtempSync(join(tmpdir(), 'shelf-'));
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, 'http://localhost').pathname).slice(1), [name, file] = path.split('/-/') as [string, string?], at = folders.get(name);
    if (!at) { res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not on this shelf"}'); return; }
    // As it lies here, packed again. No script of it runs, and npm asks nobody.
    const tar = join(work, `${name.replace('/', '+')}.tgz`), own = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')) as Package;
    if (!existsSync(tar)) {
      const [made] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--offline', '--pack-destination', work], { cwd: at, encoding: 'utf8', env: { ...process.env, npm_config_update_notifier: 'false' } })) as { filename: string }[];
      renameSync(join(work, made!.filename), tar);
    }
    const bytes = readFileSync(tar);
    if (file) { res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(bytes); return; }
    const dist = { tarball: `http://${req.headers.host}/${name}/-/${own.version}.tgz`, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}` };
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ name, 'dist-tags': { latest: own.version }, versions: { [own.version]: { ...own, dist } } }));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => { server.close(); server.closeAllConnections(); rmSync(work, { recursive: true, force: true }); } };
}
