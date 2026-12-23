// Holds the connection through which people on this computer see each other: `crates/client/src/live.rs` starts
// it and reads what has come, `crates/server` is the other end, and `crates/net` has the messages. Here they
// are only bytes, which go into shared memory and out of it.

self.onmessage = async ({ data }) => {
  self.onmessage = null;
  const { counters, times, lengths, mine, news, place, mineBytes, tick, hello } = data;
  const CAME = 0, SAID = 1, STOP = 2, places = times.length, says = mine.length / 32;

  // Asked first, since a connection that is refused leaves an error in the console, whatever one does.
  const page = await fetch("./", { method: "HEAD", cache: "no-store" }).catch(() => null);
  if (!/\blive\b/.test(page?.headers.get("Server-Timing") ?? "")) return self.close();

  const address = new URL("./live", self.location.href);
  address.protocol = "ws:";
  let line, waits = 1000, last = 0, at = 0;

  const open = () => {
    const socket = new WebSocket(address);
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      socket.send(hello);
      line = socket;
    };
    socket.onmessage = ({ data: said }) => {
      if (!(said instanceof ArrayBuffer) || said.byteLength > place) return;
      waits = 1000;
      const n = Atomics.load(counters, CAME), to = (n >>> 0) % places;
      news.set(new Uint8Array(said), to * place);
      lengths[to] = said.byteLength;
      times[to] = performance.timeOrigin + performance.now();
      Atomics.store(counters, CAME, n + 1);
    };
    // Also after an error. Each time it waits longer, up to half a minute.
    socket.onclose = () => {
      line = null;
      if (Atomics.load(counters, STOP)) return self.close();
      setTimeout(open, waits * (0.75 + Math.random() / 2));
      waits = Math.min(waits * 2, 30_000);
    };
  };
  open();

  setInterval(() => {
    const n = Atomics.load(counters, SAID), now = performance.now();
    // Without a new picture there is nothing new, but a word now and then says that the page is still open.
    // And what doesn't get away now is old when it does.
    if (!line || n === 0 || line.bufferedAmount > 0 || (n === last && now - at < 1000)) return;
    [last, at] = [n, now];
    const from = ((n >>> 0) % says) * 32;
    line.send(mine.slice(from, from + mineBytes));
  }, tick);
};
