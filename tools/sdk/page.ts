// The engine's page as an author gets it with the kit, out of what `web/build.sh` built. It asks nobody but the server that it comes from:
// no reports, no way to the page where others are, no link to our repository. And it has nothing of our zones: neither their pictures nor
// their thanks. `wshard look` gives it out, and forbids it every other address as well.
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What goes out of which file, and what stands there instead. Each has to be found exactly once, or somebody has changed the page and has to look here. */
const CUTS: [string, RegExp, string][] = [
  ['loading.js', /const REPORTS = "https:[^"]+";/, 'const REPORTS = "";'],
  ['loading.js', /if \(sent\.has\(kind\) \|\| \["127\.0\.0\.1", "localhost"\]\.includes\(location\.hostname\)\) return "";/, 'return "";'],
  ['index.html', /\n *var ask = new XMLHttpRequest\(\);\n *ask\.open\("POST", "https:[^"]+"\);\n *ask\.setRequestHeader\([^\n]+\n *ask\.send\(text\);/, ''],
  ['index.html', /\n *if \([^\n]+a\.href = `https:\/\/github\.com\/[^\n]+/, ''],
  ['menu.js', /\(\) => location\.assign\("https:[^"]+"\)/, '() => {}'],
];
/** Addresses that stay, since nobody asks for them: names of a format, and the manual that wasm-bindgen names in its comments. */
const NAMES = /^https?:\/\/(?:www\.w3\.org|pieces\.invalid|developer\.mozilla\.org\/en-US\/docs)\//;

/** `from`: the built page. `credits`: the engine's own thanks, without any zone's. */
export function pageForAuthors(from: string, to: string, credits: string): void {
  for (const e of readdirSync(from, { withFileTypes: true })) if (e.isFile()) cpSync(join(from, e.name), join(to, e.name));
  for (const [file, what, instead] of CUTS) {
    const text = readFileSync(join(to, file), 'utf8'), found = text.match(new RegExp(what.source, 'g'))?.length ?? 0;
    if (found !== 1) throw new Error(`The page's ${file} has ${what} ${found} times, and not once.\n  Fix: look at what changed there, and put it right in tools/sdk/page.ts`);
    writeFileSync(join(to, file), text.replace(what, () => instead));
  }
  writeFileSync(join(to, 'credits.txt'), credits);
  const left = foreign(to); if (left.length) throw new Error(`The page still knows addresses:\n${left.map((l) => `  - ${l}`).join('\n')}\n  Fix: cut them in tools/sdk/page.ts`);
}

/** Addresses in the page's own scripts, sheets and pages that aren't its own server's. */
export function foreign(page: string): string[] {
  if (!existsSync(join(page, 'index.html'))) throw new Error(`${page} is no built page`);
  return readdirSync(page).filter((n) => /\.(js|html|css)$/.test(n)).flatMap((n) => [...readFileSync(join(page, n), 'utf8').matchAll(/(?:https?|wss?):\/\/[\w.-]+\.[a-z]+[^\s"'`)<]*/g)].map((m) => m[0]).filter((a) => !NAMES.test(a)).map((a) => `${n}: ${a}`));
}
