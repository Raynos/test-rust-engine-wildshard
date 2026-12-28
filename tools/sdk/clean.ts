// What is looked for in the packed SDK before it is made: nothing of whoever packs it, and no page that points to nothing.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, relative } from 'node:path';

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(folder, e.name)) : [join(folder, e.name)]));
/** Whole words of at least four letters only: a short name would be found in half of all programs. */
const word = (s: string): RegExp[] => (s.length < 4 ? [] : [new RegExp(`(?<![a-z0-9])${s.replace(/[^\w]/g, '\\$&')}(?![a-z0-9])`, 'i')]);

export interface Private { /** Folders of this computer. */ folders?: string[]; /** Names of people and machines. */ names?: string[] }
/** Private things in the files of `folder`, each with its place. Programs are looked through as well. */
export function privateThings(folder: string, { folders = [homedir()], names = [userInfo().username] }: Private = {}): string[] {
  const looked: [string, RegExp][] = [
    ...folders.map((f): [string, RegExp] => ['a folder of this computer', new RegExp(f.replace(/[^\w]/g, '\\$&'))]),
    // Whoever built the programs may be somebody else than who packs them.
    ['a folder of somebody\'s computer', /\/Users\/(?!Shared\b)[\w.-]+\/|\/home\/(?!\.)[\w-]+\/|\/private\/(?:tmp|var)\/[\w.-]+|[A-Z]:\\Users\\[\w.-]+/],
    ...names.flatMap((n) => word(n).map((r): [string, RegExp] => ['a name', r])),
    ['a mail address', /(?<![\w.])[a-z0-9][\w.+-]*@[a-z0-9-]+\.(?:com|net|org|io|dev|app|me|eu|nl|uk|de|xyz)(?![\w-])/i],
    ['an address of a computer', /(?<![\d.])(?!127\.0\.0\.1|0\.0\.0\.0|255\.)(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]|-)/],
  ];
  return files(folder).flatMap((file) => {
    // Numbers with four parts are versions of libraries in a program, and there is no telling them apart.
    const b = readFileSync(file), text = b.toString('latin1'), program = b.includes(0), path = relative(folder, file).replaceAll('\\', '/');
    return looked.filter(([what]) => !program || !/^a mail|^an address/.test(what)).flatMap(([what, r]) => { const m = r.exec(text); return m ? [`${path} holds ${what}: ${m[0].slice(0, 80)}`] : []; });
  });
}

/** Links of `.md` files to files that aren't there. */
export function deadLinks(folder: string): string[] {
  return files(folder).filter((f) => f.endsWith('.md')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)(?:#[^)]*)?\)/g)]
    .filter(([, to]) => !existsSync(join(dirname(file), to!))).map(([, to]) => `${relative(folder, file).replaceAll('\\', '/')} points to ${to}, which isn't there`));
}

export const sizeOf = (folder: string): number => files(folder).reduce((sum, f) => sum + statSync(f).size, 0);
