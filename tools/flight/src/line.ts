// A line to a server on this Mac that counts every byte that comes through it, and that can be as slow as a
// line from the internet. It passes bytes on as they are, so the page can't tell the difference; only a server
// that is too busy now and then (503) is acted here.
import { connect, createServer, type AddressInfo, type Socket } from "node:net";

export interface Line { url: string; /** Bytes that came from the server so far, heads and all. */ bytes: () => number; /** The same for each file, by its address without what follows a `?`. */ files: () => Map<string, number>; /** The farthest place in each file at which a request began. */ begins: () => Map<string, number>; /** What was answered with 503. */ refused: string[]; close: () => void }
export interface LineOptions { /** Megabits a second for everything together; null: as fast as it goes. */ mbit: number | null; /** Until the first byte of an answer, in milliseconds. */ latency: number; /** Every n-th file is answered with 503 the first time it is asked for; never the page itself. */ busy?: number;
  /** Seconds that the browser may keep a file for, as a website says it; our own server forbids keeping. */ keep?: number }

/** The head of an answer, with leave to keep the file. A piece that doesn't begin with a head stays as it is. */
export function mayKeep(d: Buffer, seconds: number): Buffer {
  if (d.toString("latin1", 0, 9) !== "HTTP/1.1 ") return d;
  const end = d.indexOf("\r\n\r\n"), head = d.toString("latin1", 0, end < 0 ? Math.min(d.length, 4000) : end);
  return Buffer.concat([Buffer.from(head.replace(/^cache-control:.*$/im, `Cache-Control: max-age=${seconds}`), "latin1"), d.subarray(Buffer.byteLength(head, "latin1"))]);
}

/** When a piece of so many bytes has come through a line that is free again at `free`. Milliseconds. */
export const through = (now: number, free: number, bytes: number, mbit: number) => Math.max(now, free) + bytes * 8 / (mbit * 1000);

/** The same address by way of the line. Null if it isn't on this Mac: then nothing can stand in between. */
export async function openLine(address: string, o: LineOptions): Promise<Line | null> {
  const to = new URL(address);
  if (to.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(to.hostname)) return null;
  let bytes = 0, free = 0, asked = 0;
  const refused: string[] = [], files = new Map<string, number>(), begins = new Map<string, number>();
  const all = new Set<Socket>();
  const server = createServer({ allowHalfOpen: true }, (page) => {
    const site = connect({ port: Number(to.port || 80), host: to.hostname, allowHalfOpen: true });
    // A browser asks on one connection for one thing at a time, so what comes back belongs to the last question.
    let first = true, asking = "";
    for (const [a, b] of [[page, site], [site, page]]) {
      all.add(a);
      a.setNoDelay(true);
      a.on("error", () => { a.destroy(); b.destroy(); });
      a.on("close", () => all.delete(a));
    }
    page.on("close", () => site.destroy());
    page.on("data", (d) => {
      // A new connection takes a time there and back of its own before the first question.
      const wait = o.latency + (first ? Math.min(o.latency, 60) : 0);
      first = false;
      const head = d.toString("latin1", 0, 4000), file = head.match(/^GET (\S+) HTTP/)?.[1].split("?")[0];
      if (file) { asking = file; begins.set(file, Math.max(begins.get(file) ?? 0, Number(head.match(/^range: *bytes=(\d+)-/im)?.[1] ?? 0))); }
      if (o.busy && file && file !== to.pathname && ++asked % o.busy === 0 && !refused.includes(file)) {
        refused.push(file);
        setTimeout(() => { if (!page.destroyed) page.write("HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain\r\nContent-Length: 4\r\nCross-Origin-Resource-Policy: same-origin\r\n\r\nbusy"); }, wait);
        return;
      }
      if (wait) setTimeout(() => { if (!site.destroyed) site.write(d); }, wait); else site.write(d);
    });
    page.on("end", () => setTimeout(() => site.end(), o.latency * 2 + 5));
    // Pieces waiting for their turn; the end comes after the last of them.
    let waiting = 0, ended = false;
    const end = () => { if (ended && !waiting) page.end(); };
    site.on("data", (raw) => {
      const d = o.keep ? mayKeep(raw as Buffer, o.keep) : raw;
      const file = asking;
      waiting++;
      site.pause();
      const pass = () => {
        bytes += d.length;
        files.set(file, (files.get(file) ?? 0) + d.length);
        waiting--;
        if (page.destroyed) return;
        if (page.write(d)) site.resume(); else page.once("drain", () => site.resume());
        end();
      };
      if (o.mbit === null) return pass();
      free = through(performance.now(), free, d.length, o.mbit);
      setTimeout(pass, free - performance.now());
    });
    site.on("end", () => { ended = true; end(); });
  });
  await new Promise<void>((r, no) => { server.once("error", no); server.listen(0, "127.0.0.1", r); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${to.pathname}${to.search}${to.hash}`, bytes: () => bytes, files: () => new Map(files), begins: () => new Map(begins), refused,
    close: () => { server.close(); for (const s of all) s.destroy(); } };
}
