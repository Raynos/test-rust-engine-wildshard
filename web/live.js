// Holds the connection through which people see each other: `crates/client/src/live.rs` starts
// it and reads what has come, `crates/server` is the other end, and `crates/net` has the messages. Here they
// are only bytes, which go into shared memory and out of it.

self.onmessage = async ({ data }) => {
  self.onmessage = null;
  const { counters, times, lengths, mine, news, name, place, says, ask, tick, hello, server } = data;
  const CAME = 0, SAID = 1, STOP = 2, CALLED = 3, NOBODY = 6, WHY = 7, places = times.length, say = mine.length / says;

  /** The server that the page was built for. By default there is none, and then only the computer is asked that the
   *  page comes from. */
  let address = server.slice(server.indexOf("=") + 1).trim();
  if (!address) {
    // Asked first, since a connection that is refused leaves an error in the console, whatever one does.
    const page = await fetch("./", { method: "HEAD", cache: "no-store" }).catch(() => null);
    if (!/\blive\b/.test(page?.headers.get("Server-Timing") ?? "")) {
      Atomics.store(counters, NOBODY, 1);
      return self.close();
    }
    address = new URL("./live", self.location.href);
    address.protocol = "ws:";
  }
  /** What the server says at the end if it can't take this page, and after how many ms it is asked again.
   *  `net::Why` has the numbers. */
  const REFUSED = { 4001: [1, 300_000], 4002: [2, 60_000] };
  /** Milliseconds of silence after which a line counts as lost. The server says something twice a second. */
  const SILENT = 5000;
  let socket, line, waits = 1000, last = 0, at = 0, heard = 0, beat = 0, asks = 0, asked = 0, called = 0;
  /** How many words the page had said when this line brought the first news, or -1, and when it opened. */
  let first = -1, opened = 0;

  /** The line is lost. Each time it waits longer before the next one, up to half a minute. */
  const lost = ({ code } = {}) => {
    clearTimeout(asks);
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = line = null;
    const [why, later] = REFUSED[code] ?? [0, waits];
    if (why) {
      Atomics.store(counters, WHY, why);
      Atomics.store(counters, NOBODY, 1);
    }
    setTimeout(open, later * (0.75 + Math.random() / 2));
    waits = Math.min(waits * 2, 30_000);
  };
  /** What time is it? Often at first, and never in step with the server, or each would wait equally long there. */
  const inquire = () => {
    asks = setTimeout(inquire, (asked++ < 10 ? 100 : 1000) + Math.random() * tick);
    if (!line || line.bufferedAmount > 0) return;
    const said = new DataView(new ArrayBuffer(9));
    said.setUint8(0, ask);
    said.setFloat64(1, performance.timeOrigin + performance.now(), true);
    line.send(said);
  };
  const open = () => {
    if (Atomics.load(counters, STOP)) return self.close();
    socket = new WebSocket(address);
    heard = performance.now();
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      socket.send(hello);
      line = socket;
      asked = called = 0;                      // here nobody knows the name yet
      [first, opened] = [-1, performance.now()];
      inquire();
    };
    socket.onmessage = ({ data: said }) => {
      if (!(said instanceof ArrayBuffer) || said.byteLength > place) return;
      waits = 1000;
      heard = performance.now();
      if (first < 0) for (const which of [WHY, NOBODY]) Atomics.store(counters, which, 0);
      if (first < 0) first = Atomics.load(counters, SAID);
      const n = Atomics.load(counters, CAME), to = (n >>> 0) % places;
      news.set(new Uint8Array(said), to * place);
      lengths[to] = said.byteLength;
      times[to] = performance.timeOrigin + performance.now();
      Atomics.store(counters, CAME, n + 1);
    };
    socket.onclose = lost; // also after an error
  };
  open();

  setInterval(() => {
    const n = Atomics.load(counters, SAID), now = performance.now();
    // If this worker itself stood still, what has come meanwhile is only read after this.
    if (now - beat > 1000) heard = now;
    beat = now;
    if (socket && now - heard > SILENT) return lost();
    // Before any place, so that whoever sees somebody come soon reads who it is.
    const names = Atomics.load(counters, CALLED);
    if (line && names !== called && line.bufferedAmount === 0) {
      called = names;
      line.send(name.slice(1, 1 + name[0]));
    }
    // Without a new picture there is nothing new, but a word now and then says that the page is still open.
    // And what doesn't get away now is old when it does.
    if (!line || n === 0 || line.bufferedAmount > 0 || (n === last && now - at < 1000)) return;
    // On a new line one says that one only looks on until the clock is right. A word from before that would count as
    // the one jump to another place that is allowed in 3 s. The next word but one is surely a new one; a page that
    // draws nothing has no newer one, and its last goes out after a second.
    if ((first < 0 || n - first < 2) && now - opened < 1000) return;
    [last, at] = [n, now];
    const from = ((n >>> 0) % says) * say + 1;
    line.send(mine.slice(from, from + mine[from - 1]));
  }, tick);
};
