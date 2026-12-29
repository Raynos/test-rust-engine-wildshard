// The engine's page as an author gets it with the kit, out of what `web/build.sh` built. It asks nobody but the server that it comes from:
// no reports, no way to the page where others are, no link to our repository. And it has nothing of our zones: neither their pictures nor
// their thanks. `wshard look` gives it out, and forbids it every other address as well.
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What goes out of which file, and what stands there instead. A line that the page no longer has needs no cut. One that is only written in another way
 *  leaves its address behind, and `foreign` refuses that by its name: what the kit needs is a page that asks nobody, and no line's spelling. */
const CUTS: [string, RegExp, string][] = [
  ['loading.js', /const REPORTS = "https:[^"]+";/, 'const REPORTS = "";'],
  ['loading.js', /if \(sent\.has\(kind\) \|\| \["127\.0\.0\.1", "localhost"\]\.includes\(location\.hostname\)\) return "";/, 'return "";'],
  ['index.html', /\n *var ask = new XMLHttpRequest\(\);\n *ask\.open\("POST", "https:[^"]+"\);\n *ask\.setRequestHeader\([^\n]+\n *ask\.send\(text\);/, ''],
  ['index.html', /\n *if \([^\n]+a\.href = `https:\/\/github\.com\/[^\n]+/, ''],
];
/** Addresses that stay, since nobody asks for them: names of a format, and the manual that wasm-bindgen names in its comments. */
const NAMES = /^https?:\/\/(?:www\.w3\.org|pieces\.invalid|developer\.mozilla\.org\/en-US\/docs)\//;

/** `from`: the built page. `credits`: the engine's own thanks, without any zone's. */
export function pageForAuthors(from: string, to: string, credits: string): void {
  for (const e of readdirSync(from, { withFileTypes: true })) if (e.isFile()) cpSync(join(from, e.name), join(to, e.name));
  for (const [file, what, instead] of CUTS) {
    writeFileSync(join(to, file), readFileSync(join(to, file), 'utf8').replace(new RegExp(what.source, 'g'), () => instead));
  }
  writeFileSync(join(to, 'credits.txt'), credits);
  const left = foreign(to); if (left.length) throw new Error(`The page still knows addresses:\n${left.map((l) => `  - ${l}`).join('\n')}\n  Fix: cut them in tools/sdk/page.ts`);
}

/** Addresses in the page's own scripts, sheets, pages and engine that aren't its own server's. Of the engine only the people's server: it is built in. */
export function foreign(page: string): string[] {
  if (!existsSync(join(page, 'index.html'))) throw new Error(`${page} is no built page`);
  return readdirSync(page).filter((n) => /\.(js|html|css)$/.test(n)).flatMap((n) => [...readFileSync(join(page, n), 'utf8').matchAll(/(?:https?|wss?):\/\/[\w.-]+\.[a-z]+[^\s"'`)<]*/g)].map((m) => m[0]).filter((a) => !NAMES.test(a)).map((a) => `${n}: ${a}`))
    .concat(readdirSync(page).filter((n) => n.endsWith('.wasm')).flatMap((n) => [...readFileSync(join(page, n), 'latin1').matchAll(/people-server=(wss?:[!-~]+) /g)].map((m) => `${n}: ${m[1]}`)));
}
