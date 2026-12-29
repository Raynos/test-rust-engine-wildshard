// The lines of two homes, on one computer: what goes through one comes as late as there, and in order. A page's line to the server is TCP, so
// nothing on it is ever lost. A lost piece only holds up all that is behind it until it was sent once more, and that is what one sees at home.
//
// Only the line of people goes through it, which is a connection of its own. The files of the zones come as fast as without: this is about people, and
// not about loading, and over such a line 428 MB would take minutes.
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/** Milliseconds one way, how much later a piece may come by chance, and how many pieces of a hundred are lost on the way. */
export interface Line { way: number; more: number; lost: number }
/** Chosen, and on the bad side of what homes have: none of them was measured. */
export const HOMES: Readonly<Record<string, Line>> = {
  fibre: { way: 8, more: 3, lost: 0 },
  wifi: { way: 20, more: 25, lost: .5 },
  mobile: { way: 45, more: 60, lost: 2 },
  far: { way: 110, more: 20, lost: .5 },
};

/** When each piece of one direction comes: never before the one that was sent before it. */
export function comes(line: Line, chance: () => number = Math.random): (now: number) => number {
  let last = 0;
  return (now) => {
    // Sent again after twice the way there and back, and at least 200 ms, as TCP waits.
    const again = chance() * 100 < line.lost ? Math.max(200, 4 * line.way) : 0;
    return last = Math.max(last, now + line.way + chance() * line.more + again);
  };
}

/** A port of this computer that leads to the server's over such a line. `close` ends it and all that go through. */
export async function homeOf(line: Line, to: number): Promise<{ port: number; close: () => void }> {
  const open = new Set<Socket>();
  const oneWay = (from: Socket, into: Socket, far: () => boolean): void => {
    // Two timers for nearly the same moment may ring in the wrong order. So each only lets out who has waited longest.
    const when = comes(line), waits: (() => void)[] = [], later = (what: () => void): void => { if (!far()) return what(); waits.push(what); const now = performance.now(); setTimeout(() => waits.shift()!(), when(now) - now); };
    from.on('data', (b) => later(() => { if (into.writable) into.write(b); }));
    from.on('end', () => later(() => into.end()));
    from.on('close', () => { open.delete(from); later(() => into.destroy()); }); from.on('error', () => {});
  };
  const server = createServer({ allowHalfOpen: true }, (page) => {
    const there = connect({ port: to, host: '127.0.0.1', allowHalfOpen: true });
    for (const s of [page, there]) { open.add(s); s.setNoDelay(true); }
    // Whoever wants the line of people says so in the first piece, and before that nothing has gone either way.
    let people = false; page.once('data', (b) => { people = /^GET [^\r]*\r\n[\s\S]*^upgrade: *websocket\r$/im.test(b.toString('latin1')); });
    oneWay(page, there, () => people); oneWay(there, page, () => people);
  });
  await new Promise<void>((done, no) => { server.once('error', no); server.listen(0, '127.0.0.1', done); });
  return { port: (server.address() as AddressInfo).port, close: () => { server.close(); for (const s of open) s.destroy(); } };
}
