// Two mistakes that the tools refuse by themselves since 30 December, 05:00.
// 1. A reading of the size a player gets, taken before the page has chosen it: the page judges once a second and goes down in small steps, so right after a still full picture it still draws the full one.
// 2. Raw files that the next run writes over.
import { existsSync, renameSync, statSync } from 'node:fs';

/** So many ms the page gets to choose its size, after it was let go or put somewhere else. The longest way, from a whole picture to 0.70, took 7.6 s on 30 December, 05:11, under load. */
export const SETTLES = 9_000;

/** Hears everything that is said to the page, and says before a reading whether the size had its time. */
export const settling = (clock: () => number = Date.now) => {
  let free = 0;
  return {
    heard(said: string): void {
      const mode = /engine2\.testMode\((.*)\)/s.exec(said)?.[1];
      if (mode !== undefined) {
        const fixed = Number(/"?size"?\s*:\s*([\d.]+)/.exec(mode)?.[1] ?? 0) > 0 || /"?still"?\s*:\s*true/.test(mode);
        free = fixed ? 0 : free || clock();
      } else if (free && /engine2\.pose\(/.test(said)) free = clock();
    },
    /** Throws where a reading would come too soon. */
    check(): void {
      const had = clock() - free;
      if (free && had < SETTLES) throw new Error(`REFUSED: the page chooses its drawn size by itself and had only ${(had / 1000).toFixed(1)} s for it, it needs ${SETTLES / 1000}: give the variant "wait": ${SETTLES / 1000}`);
    },
  };
};

/** The file's own name, once whoever had it before has moved aside under the time of its last change. */
export const kept = (file: string): string => {
  if (existsSync(file)) {
    const at = new Date(statSync(file).mtimeMs), two = (x: number) => String(x).padStart(2, '0'), stamp = `${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
    let to = '', n = 0; do to = file.replace(/(\.\w+)$/, `-of-${stamp}${n ? `-${n}` : ''}$1`); while (existsSync(to) && ++n);
    renameSync(file, to);
  }
  return file;
};
