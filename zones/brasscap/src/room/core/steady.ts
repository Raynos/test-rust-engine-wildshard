import { fetch } from '../../cuts/files.ts';
// A file asked for once and never again is a hole in the game for as long as
// the page is open: a second without a connection was enough. So everything
// that is fetched is asked for again: soon, then later, and with no connection
// at all as soon as there is one. What is truly not there (404) is not.

/** Pauses between tries, ms. */
export const PAUSES = [400, 1500, 4000, 10_000] as const;
/** No answer at all for this long, ms: that try is given up. */
const DUMB = 30_000;

/** Not on the server: no use asking again. */
export class NotThere extends Error {}

let waiting = 0;
/** How many are waiting for the connection to come back (the loading screen says so: game/lost-card.ts). */
export const waitingForNet = (): number => waiting;

const offline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

async function pause(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
  if (!offline() || typeof addEventListener === 'undefined') return;
  waiting++;
  await new Promise<void>((r) => addEventListener('online', () => r(), { once: true }));
  waiting--;
}

/** Do it, and if it fails do it again after each pause. The last failure is thrown. */
export async function steadily<T>(work: () => Promise<T>, pauses: readonly number[] = PAUSES): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await work();
    } catch (e) {
      if (e instanceof NotThere || i >= pauses.length) throw e;
      await pause(pauses[i]!);
    }
  }
}

/** Fetch `url` and read it, both in the one try: a connection may go in the middle of a file too. */
export function steady<T>(url: string, read: (r: Response) => Promise<T>, pauses?: readonly number[]): Promise<T> {
  return steadily(async () => {
    let dumb: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => (dumb = setTimeout(() => no(new Error(`${url}: no answer`)), DUMB)));
    const r = await Promise.race([fetch(url), late]).finally(() => clearTimeout(dumb));
    if (!r.ok) throw r.status >= 500 || r.status === 429 ? new Error(`${url}: ${r.status}`) : new NotThere(`${url}: ${r.status}`);
    return read(r);
  }, pauses);
}

/** All of it, as it is. */
export const steadyBytes = (url: string): Promise<ArrayBuffer> => steady(url, (r) => r.arrayBuffer());
