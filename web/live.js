// Holds the connection through which people see each other: `crates/client/src/live.rs` starts
// it and reads what has come, `crates/server` is the other end, and `crates/net` has the messages. Here they
// are only bytes, which go into shared memory and out of it. How the line stands is written there as well, for
// `web/states.js`, which tells the player: docs/network.md.

self.onmessage = async ({ data }) => {
  self.onmessage = null;
  const { counters, times, lengths, mine, news, name, place, says, ask, answer, tick, hello, server } = data;
  const CAME = 0, SAID = 1, STOP = 2, CALLED = 3, NOBODY = 6, WHY = 7, places = times.length, say = mine.length / says;
  /** For the player's eyes. `STATE`: 1 calls, 2 is there, 3 waits for the next try, 4 there is no server.
   *  `TRIES`: how many came to nothing since the line was last there, or since the player came back. `NEXT` and `SINCE`: when the next
   *  try is, and since when the line is gone, as `Date.now() | 0`. `CAUSE`: 1 silence, 2 cut, 3 the server starts again, 4 sent away.
   *  `LATENCY`: milliseconds there and back, or -1; `SPREAD`: by how much the last five differ. `CALL`: the page adds 1, and then it is
   *  tried at once. `BEAT`: goes up for as long as this worker lives. */
  const STATE = 8, TRIES = 9, NEXT = 10, SINCE = 11, CAUSE = 12, LATENCY = 13, SPREAD = 14, CALL = 15, BEAT = 16;
  const tell = (which, what) => Atomics.store(counters, which, what | 0);
  tell(LATENCY, -1);
  tell(SINCE, Date.now());

  /** The server that the page was built for. By default there is none, and then only the computer is asked that the
   *  page comes from. */
  let address = server.slice(server.indexOf("=") + 1).trim();
  if (!address) {
    // Asked first, since a connection that is refused leaves an error in the console, whatever one does.
    const page = await fetch("./", { method: "HEAD", cache: "no-store" }).catch(() => null);
    if (!/\blive\b/.test(page?.headers.get("Server-Timing") ?? "")) {
      tell(NOBODY, 1);
      tell(STATE, 4);
      return self.close();
    }
    address = new URL("./live", self.location.href);
    address.protocol = "ws:";
  }
  /** What the server says at the end, and after how many ms it is asked again. `net::Why` has the numbers. */
  const REFUSED = { 4001: [1, 60_000], 4002: [2, 30_000] }, RESTARTS = 4003, SENT_AWAY = { 1002: 1, 1008: 1, 1009: 1 };
  /** Milliseconds of silence after which a line counts as lost. The server says something twice a second. And the same for one that
   *  isn't open yet: whoever gives up sooner on a slow line begins again and again. */
  const SILENT = 5000, OPENS = 10_000;
  /** After a break of this worker or a return to the page the line has so long to show that it lives. */
  const SHOWS = 1500, OPENS_AFRESH = 3000;
  const FIRST = 250, MOST = 30_000, AFTER_RESTART = 1000, AFTER_SENT_AWAY = 30_000;
  let socket, line, waits = FIRST, last = 0, at = 0, heard = 0, beat = 0, asks = 0, asked = 0, called = 0, next = 0;
  /** How many words the page had said when this line brought the first news, or -1, and when it opened. */
  let first = -1, opened = 0, began = 0;
  /** The last ways there and back, and when the last answer came. */
  let ways = [], answered = 0, calls = Atomics.load(counters, CALL);

  /** The line is lost. Each time it waits longer before the next one, up to half a minute. */
  const lost = ({ code } = {}) => {
    clearTimeout(asks);
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = line = null;
    const [why, later] = REFUSED[code] ?? [0, code === RESTARTS ? AFTER_RESTART : SENT_AWAY[code] ? AFTER_SENT_AWAY : waits];
    if (why) {
      tell(WHY, why);
      tell(NOBODY, 1);
    }
    if (Atomics.load(counters, STATE) === 2) {
      tell(SINCE, Date.now());
      tell(TRIES, 0);
    } else Atomics.add(counters, TRIES, 1);
    // What a try after the first loss ended with says nothing about why the line went.
    if (code === RESTARTS || SENT_AWAY[code] || !Atomics.load(counters, CAUSE)) {
      tell(CAUSE, code === RESTARTS ? 3 : SENT_AWAY[code] ? 4 : code === undefined ? 1 : 2);
    }
    ways = [];
    tell(LATENCY, -1);
    tell(SPREAD, 0);
    const wait = later * (0.75 + Math.random() / 2);
    tell(NEXT, Date.now() + wait);
    tell(STATE, 3);
    next = setTimeout(open, wait);
    waits = Math.min(waits * 2, MOST);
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
  /** The answer to that: its first byte, the server's time, and when it was asked. The server reads only every `tick`, so the shortest of
   *  the last five is the way itself. */
  const measure = (said) => {
    if (said.byteLength < 13 || new Uint8Array(said, 0, 1)[0] !== answer) return;
    const took = performance.timeOrigin + performance.now() - new DataView(said).getFloat64(5, true);
    if (!(took >= 0 && took < 60_000)) return;
    ways = [...ways.slice(-4), took];
    answered = performance.now();
    tell(LATENCY, Math.round(Math.min(...ways)));
    tell(SPREAD, Math.max(...ways) - Math.min(...ways));
  };
  const open = () => {
    clearTimeout(next);
    if (Atomics.load(counters, STOP)) return;
    socket = new WebSocket(address);
    heard = performance.now();
    began = Date.now();
    tell(STATE, 1);
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      socket.send(hello);
      line = socket;
      asked = called = 0;                      // here nobody knows the name yet
      [first, opened] = [-1, performance.now()];
      heard = opened;
      inquire();
    };
    socket.onmessage = ({ data: said }) => {
      if (!(said instanceof ArrayBuffer) || said.byteLength > place) return;
      waits = FIRST;
      heard = performance.now();
      if (first < 0) for (const which of [WHY, NOBODY, CAUSE, TRIES]) tell(which, 0);
      if (first < 0) first = Atomics.load(counters, SAID);
      tell(STATE, 2);
      measure(said);
      const n = Atomics.load(counters, CAME), to = (n >>> 0) % places;
      news.set(new Uint8Array(said), to * place);
      lengths[to] = said.byteLength;
      times[to] = performance.timeOrigin + performance.now();
      Atomics.store(counters, CAME, n + 1);
    };
    socket.onclose = lost; // also after an error
  };
  /** The player is back, the network is back, or somebody pressed "Try now". */
  const call = (now) => {
    waits = FIRST;
    tell(TRIES, 0);
    if (!socket) return open();
    // It may be dead without a word: a phone cuts what a page had open while it was away.
    if (!line) {
      if (Date.now() - began < OPENS_AFRESH) return;
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
      return open();
    }
    heard = now - SILENT + SHOWS;
    clearTimeout(asks);
    asked = 0;
    inquire();
  };
  open();

  setInterval(() => {
    const n = Atomics.load(counters, SAID), now = performance.now(), wanted = Atomics.load(counters, CALL);
    Atomics.add(counters, BEAT, 1);
    // The engine can't read what this server says: it is of another release.
    if (Atomics.load(counters, STOP)) {
      for (const which of [WHY, NOBODY]) tell(which, 1);
      tell(STATE, 4);
      return self.close();
    }
    // If this worker itself stood still, what has come meanwhile is only read after this. By the time of day, since on a phone the other
    // clock stands as well.
    if (Date.now() - beat > 1000) heard = Math.max(heard, now - SILENT + SHOWS);
    beat = Date.now();
    if (wanted !== calls) {
      calls = wanted;
      call(now);
    }
    if (socket && now - heard > (line ? SILENT : OPENS)) return lost();
    if (now - answered > 2500 && ways.length) {
      ways = [];
      tell(LATENCY, -1);
    }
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
