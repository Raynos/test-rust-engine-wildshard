// The browsers of our tools reach this computer and nothing else, unless MAY_GO_OUT=1 says so. No test here asks the internet:
// "::1" is this computer too, but no address that the rule lets through. So it stands for all that is outside, and would arrive.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { Chrome, sleep } from "../src/chrome.ts";
import { mustBeOpen, noWayOut, RULE, stayInside } from "../src/inside.ts";

const ROOT = join(import.meta.dirname, "../../.."), CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
/** With the switch or without it, whatever this run was started with. */
async function set<T>(open: boolean, then: () => T | Promise<T>): Promise<T> {
  const was = process.env.MAY_GO_OUT;
  if (open) process.env.MAY_GO_OUT = "1"; else delete process.env.MAY_GO_OUT;
  try { return await then(); } finally { if (was === undefined) delete process.env.MAY_GO_OUT; else process.env.MAY_GO_OUT = was; }
}

test("the rule is one argument, and goes away with the switch", async () => {
  await set(false, () => {
    assert.deepEqual(stayInside(), ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost"]);
    assert.deepEqual(stayInside("MAP a.example 127.0.0.1"), ["--host-resolver-rules=MAP a.example 127.0.0.1 , MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost"]);
    for (const url of ["https://example.org/", "wss://example.org/live", "http://127.0.0.1.example.org/", "http://192.0.2.1/", "http://[::1]/", "http://localhost.example.org/"]) assert.throws(() => mustBeOpen(url), /MAY_GO_OUT=1/);
    for (const url of ["http://127.0.0.1:8200/?a=1", "https://localhost:1/", "http://demo.localhost:1/", "about:blank", "data:text/html,a"]) mustBeOpen(url);
  });
  await set(true, () => {
    assert.deepEqual(stayInside(), []);
    assert.deepEqual(stayInside("MAP a.example 127.0.0.1"), ["--host-resolver-rules=MAP a.example 127.0.0.1"]);
    mustBeOpen("https://example.org/"); assert.deepEqual(noWayOut(), {});
  });
});

test("a page asks for a name outside: nothing goes there by default and the address is named, and with the switch it does", { skip: existsSync(CHROME) ? false : "there is no Chrome here" }, async () => {
  const came: string[] = [], [server, other] = [0, 1].map(() => createServer((q, r) => {
    came.push(q.url!);
    r.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/html" }).end("<!doctype html><title>here</title>");
  }).on("upgrade", (q, socket) => { came.push(q.url!); socket.destroy(); })) as [Server, Server];
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((up, no) => other.once("error", no).listen(port, "::1", up));
  /** What the page heard of a fetch, a worker's fetch and a line of its own; and what arrived. */
  const ask = async () => {
    came.length = 0;
    const chrome = await Chrome.start({ headed: false, width: 400, height: 300, flags: ["--disable-gpu"] });
    try {
      await chrome.goto(`http://127.0.0.1:${port}/`);
      const heard = await chrome.evaluate<string[]>(`(async () => {
        const of = (url) => fetch(url).then((r) => "came", () => "nothing");
        const worker = new Worker(URL.createObjectURL(new Blob(["onmessage = (m) => fetch(m.data).then(() => postMessage('came'), () => postMessage('nothing'))"])));
        const byWorker = new Promise((r) => { worker.onmessage = (m) => r(m.data); worker.postMessage("http://[::1]:${port}/worker"); });
        const line = new Promise((r) => { const s = new WebSocket("ws://[::1]:${port}/line"); s.onclose = s.onerror = () => r("over"); });
        await line;
        return [await of("http://localhost:${port}/near"), await of("http://some.localhost:${port}/near"), await of("http://[::1]:${port}/far"), await byWorker];
      })()`);
      // The log's lines come on their own way, at times after the page's answer.
      for (let i = 0; i < 40 && !process.env.MAY_GO_OUT && chrome.outside.length < 2; i++) await sleep(50);
      return { heard, outside: came.filter((c) => /far|line|worker/.test(c)).sort(), said: chrome.outside.sort() };
    } finally { await chrome.close(); }
  };
  try {
    assert.deepEqual(await set(false, ask), { heard: ["came", "came", "nothing", "nothing"], outside: [], said: [`http://[::1]:${port}`, `ws://[::1]:${port}`] });
    assert.deepEqual(await set(true, ask), { heard: ["came", "came", "came", "came"], outside: ["/far", "/line", "/worker"], said: [] });
  } finally { server.close(); other.close(); }
});

// The proxy of `noWayOut` isn't there. Here one of ours stands in its place and writes down what would have gone out: ".invalid" is no name anywhere.
for (const engine of ["webkit", "firefox"]) test(`${engine} has no way out but the proxy that isn't there`, { skip: process.env.PLAYWRIGHT ? false : "PLAYWRIGHT isn't set" }, async () => {
  const came: string[] = [], asked = new Set<string>(), up = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));
  const site = createServer((q, r) => { came.push(q.url!); r.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>here</title>"); });
  const proxy = createServer((q, r) => { asked.add(new URL(q.url!).hostname); r.writeHead(502).end(); });
  proxy.on("connect", (q, s) => { asked.add(q.url!.split(":")[0]!); s.end("HTTP/1.1 502 no\r\n\r\n"); }).on("upgrade", (q, s) => { asked.add(new URL(q.url!).hostname); s.destroy(); });
  const [port, there] = [await up(site), await up(proxy)], way = await set(false, noWayOut) as { proxy: { server: string; bypass: string } };
  assert.equal(way.proxy.server, "http://127.0.0.1:9");
  const browser = await createRequire(import.meta.url)(process.env.PLAYWRIGHT!)[engine].launch({ headless: true, timeout: 30_000, proxy: { ...way.proxy, server: `http://127.0.0.1:${there}` } }).catch((e: Error) => { site.close(); proxy.close(); throw e; });
  try {
    const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${port}/`);
    await page.evaluate(`(async () => {
      const of = (url) => fetch(url, { mode: "no-cors" }).catch(() => {}), line = (url) => new Promise((r) => { const s = new WebSocket(url); s.onclose = s.onerror = r; });
      await of("http://localhost:${port}/near"); await of("http://some.localhost:${port}/under"); await of("http://a.invalid/"); await of("https://b.invalid/"); await line("ws://c.invalid/"); await line("wss://d.invalid/");
    })()`);
    assert.ok(came.includes("/near"), "this computer isn't reached");
    assert.ok(![...asked].some((h) => h.endsWith("localhost")), "a name of this computer went to the proxy");
    assert.deepEqual([...asked].filter((h) => h.endsWith(".invalid")).sort(), ["a.invalid", "b.invalid", "c.invalid", "d.invalid"]);
  } finally { await browser.close(); site.close(); proxy.close(); }
});

test("whoever starts a browser gives it the rule", () => {
  const files = execFileSync("git", ["ls-files", "-z", "tools", "web", "packages", "zones", "crates"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter((f) => /\.(ts|mts|js|mjs|sh|py)$/.test(f));
  const starts = files.flatMap((f) => {
    if (!existsSync(join(ROOT, f))) return [];
    // One line may start two, and `--mute-audio` stands in every start that is allowed on this Mac.
    return readFileSync(join(ROOT, f), "utf8").split("\n").map((line, i) => ({ at: `${f}:${i + 1}`, line })).filter(({ line }) => /--mute-audio/.test(line) && !/Chrome\.start\(/.test(line) && !/^\s*(\/\/|\*|#)/.test(line));
  }).filter(({ at }) => !at.startsWith("tools/flight/test/inside.test.ts"));
  assert.ok(starts.length >= 20, `only ${starts.length} were found`);
  assert.deepEqual(starts.filter(({ line }) => !/stayInside\(|\bINSIDE\b/.test(line) && !line.includes(`"${RULE}"`)).map(({ at }) => at), []);
  const others = files.filter((f) => /^tools\/.*\.ts$/.test(f) && existsSync(join(ROOT, f))).filter((f) => { const s = readFileSync(join(ROOT, f), "utf8"); return /\.launch(PersistentContext)?\(/.test(s) && /webkit|firefox/.test(s); });
  assert.ok(others.length >= 14, `only ${others.length} were found`);
  assert.deepEqual(others.filter((f) => !readFileSync(join(ROOT, f), "utf8").includes("noWayOut()") && f !== "tools/flight/test/inside.test.ts"), []);
  const shader = readFileSync(join(ROOT, "packages/shader/src/check/chrome.ts"), "utf8");
  assert.ok(shader.includes(`const INSIDE = '${RULE}';`), "packages/shader has another rule");
});
