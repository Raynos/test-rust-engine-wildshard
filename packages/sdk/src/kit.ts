// Where the programs are that aren't TypeScript: the cook, and what runs a zone's shaders. In this repository cargo builds them;
// the packed SDK brings them ready built, in `ready/<system>/` (`tools/sdk/pack.ts`).
import { accessSync, chmodSync, constants, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The top of this repository, or of the packed SDK, which keeps its folders. */
export const HOME = fileURLToPath(new URL('../../../', import.meta.url));
/** Packed for others, this program is JavaScript. */
export const isPacked = import.meta.url.endsWith('.js');
export const SYSTEM = `${process.platform}-${process.arch}`;

export type Program = 'cook' | 'hides' | 'above';
const SAID: Record<Program, string> = { cook: 'WSHARD_COOK', hides: 'WSHARD_HIDES', above: 'WSHARD_ABOVE' };

/** The program's path, or why there is none. What the environment names comes first, then what cargo built in `root`, then the kit's own. */
export function program(name: Program, root: string, home = HOME, system = SYSTEM): { path: string; why?: undefined } | { path?: undefined; why: string } {
  const said = process.env[SAID[name]];
  if (said) {
    if (!existsSync(said)) throw new Error(`${SAID[name]} says ${said}, and nothing is there.\n  Fix: give the path of the program, or leave ${SAID[name]} out`);
    return { path: resolve(said) };
  }
  const file = system.startsWith('win32') ? `${name}.exe` : name, ready = join(home, 'ready'), own = join(ready, system, file);
  const built = ['target-cook', 'target'].map((t) => join(root, t, 'release', ...(name === 'cook' ? [] : ['examples']), file)).find((p) => existsSync(p));
  if (built) return { path: built };
  if (existsSync(own)) { runnable(own); return { path: own }; }
  if (!existsSync(ready)) return { why: `build it with: cargo build --release -p ${name === 'above' ? 'format' : 'cook'}${name === 'cook' ? '' : ` --example ${name}`}` };
  return { why: `this kit has none for ${system}, only for ${readdirSync(ready).filter((s) => existsSync(join(ready, s, name)) || existsSync(join(ready, s, `${name}.exe`))).sort().join(', ')}` };
}

/** The engine's page, ready built: `WSHARD_PAGE`, what `web/build.sh` made here, or the kit's own. */
export function pageFolder(root: string, home = HOME): { path: string; why?: undefined } | { path?: undefined; why: string } {
  const said = process.env.WSHARD_PAGE, found = [said, join(root, 'dist'), join(home, 'page')].find((p) => p && existsSync(join(p, 'index.html')));
  if (said && found !== said) throw new Error(`WSHARD_PAGE says ${said}, and no page is there.\n  Fix: give the folder that holds its index.html, or leave WSHARD_PAGE out`);
  return found ? { path: found } : { why: home === HOME && !isPacked ? 'build it with web/build.sh' : 'this kit was packed without it' };
}

/** Some ways to unpack a package lose the mark that a file may be run. */
function runnable(path: string): void {
  try { accessSync(path, constants.X_OK); } catch { chmodSync(path, 0o755); }
}
