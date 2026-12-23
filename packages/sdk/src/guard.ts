// Same input, same bytes: while a zone builds, anything that could differ between two runs throws and says what to use.
import net from 'node:net';
import { installFixedMath } from './math.ts';
import { miss } from './missing.ts';

const refuse = (what: string, fix: string): never => { throw new Error(`${what} is not allowed while a zone builds, because two builds would differ.\n  Fix: ${fix}`); };

/** three.js names every object with random digits. They never reach the pack, so those calls get plain counting instead. */
let count = 0;
function guardedRandom(): number {
  const limit = Error.stackTraceLimit, prepare = Error.prepareStackTrace, holder: { stack?: unknown } = {};
  Error.stackTraceLimit = 1;
  Error.prepareStackTrace = (_e, sites) => sites[0]?.getFunctionName() ?? '';
  Error.captureStackTrace(holder, guardedRandom);
  const caller = holder.stack;
  Error.stackTraceLimit = limit; Error.prepareStackTrace = prepare;
  if (caller === 'generateUUID') { count = (count + 1) % 4294967296; return count / 4294967296; }
  return refuse('Math.random()', "use zone.random('name'), which gives the same numbers every time");
}

/** Turns the guards on for a build and returns the call that turns them off. The fixed maths stays. */
export function installGuards(): () => void {
  installFixedMath();
  const undo: (() => void)[] = [];
  const swap = (target: object, key: string, value: unknown): void => {
    const before = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { value, writable: true, configurable: true, enumerable: before?.enumerable ?? false });
    undo.push(() => { if (before) Object.defineProperty(target, key, before); else Reflect.deleteProperty(target, key); });
  };
  count = 0;
  swap(Math, 'random', guardedRandom);

  const clock = 'pass the time in as a fixed number; a zone has one fixed time of day';
  const RealDate = Date;
  const FixedDate = function (this: unknown, ...args: unknown[]): unknown {
    if (new.target === undefined || args.length === 0) return refuse('The current date', clock);
    return Reflect.construct(RealDate, args);
  } as unknown as DateConstructor;
  Object.assign(FixedDate, { parse: RealDate.parse, UTC: RealDate.UTC, now: () => refuse('Date.now()', clock) });
  Object.defineProperty(FixedDate, 'prototype', { value: RealDate.prototype });
  swap(globalThis, 'Date', FixedDate);
  // Often used only to time a step for a log, so it stands still instead of throwing.
  swap(performance, 'now', () => 0);

  const network = 'save the file in the zone folder and read it from there';
  // (noted too: a loader that catches this would go on without its file)
  swap(globalThis, 'fetch', (from: unknown) => { miss(`${from instanceof Request ? from.url : String(from)} (over the network)`); return refuse('fetch()', network); });
  swap(globalThis, 'WebSocket', class { constructor() { refuse('WebSocket', network); } });
  swap(net.Socket.prototype, 'connect', () => refuse('A network connection', network));
  swap(crypto, 'randomUUID', () => refuse('crypto.randomUUID()', "use zone.random('name')"));
  swap(crypto, 'getRandomValues', () => refuse('crypto.getRandomValues()', "use zone.random('name')"));
  return () => { for (const step of undo.reverse()) step(); };
}
