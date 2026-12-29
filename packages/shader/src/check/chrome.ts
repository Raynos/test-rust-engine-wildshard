// A quiet headless Chrome with a real GPU, for compiling, drawing and comparing shaders.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

/** Where Chrome lies on each system, or another browser made of the same parts. */
const PLACES: Partial<Record<NodeJS.Platform, readonly string[]>> = {
  darwin: ['Google Chrome', 'Chromium', 'Microsoft Edge'].flatMap((n) => ['', homedir()].map((h) => `${h}/Applications/${n}.app/Contents/MacOS/${n}`)),
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge'],
  win32: ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((v) => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((n) => join(process.env[v] ?? 'C:/', n))),
};
/** Options for Chrome's own program that draws without the graphics card, for checks that mustn't touch it. */
export const SOFTWARE: readonly string[] = ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-webgpu'];
/** The browser to run: `CHROME`, or the first that is there. */
export function findChrome(): string {
  const said = process.env.CHROME, found = said || (PLACES[process.platform] ?? []).find((p) => existsSync(p));
  if (!found) throw new Error('Chrome is not on this computer');
  if (!existsSync(found)) throw new Error(`CHROME says ${found}, and nothing is there`);
  return found;
}
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** It reaches this computer and nothing else, as every browser of tools/ (tools/flight/src/inside.ts has why). */
const INSIDE = '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost';

export class Chrome {
  #child: ChildProcess; #dir: string; #server: http.Server; #socket!: WebSocket;
  #id = 0; #wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private constructor(child: ChildProcess, dir: string, server: http.Server) { this.#child = child; this.#dir = dir; this.#server = server; }

  /** `more`: further options, such as `SOFTWARE`. */
  static async start(more: readonly string[] = []): Promise<Chrome> {
    const app = findChrome();
    const server = http.createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>shader check</title>'); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const dir = mkdtempSync(join(tmpdir(), 'shader-chrome-')), page = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const child = spawn(app, [...more, '--headless=new',`--user-data-dir=${dir}`, '--mute-audio', '--use-mock-keychain', '--password-store=basic', INSIDE, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-extensions', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
    const me = new Chrome(child, dir, server);
    try {
      let port = '';
      for (let i = 0; i < 150 && !port; i++) { try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await nap(200); } }
      let target: any;
      for (let i = 0; i < 100 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json() as any[]).find((t) => t.type === 'page'); } catch { /* not up yet */ } if (!target) await nap(200); }
      if (!target) throw new Error('Chrome did not start');
      const ws = me.#socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise<void>((ok, no) => { ws.onopen = () => ok(); ws.onerror = () => no(new Error('could not reach Chrome')); });
      ws.onmessage = (m) => { const d = JSON.parse(String(m.data)), w = me.#wait.get(d.id); if (!w) return; me.#wait.delete(d.id); if (d.error) w.no(new Error(d.error.message)); else w.ok(d.result); };
      ws.onclose = () => { for (const w of me.#wait.values()) w.no(new Error('Chrome went away')); };
      // the first page is still settling when Chrome answers, so load ours and wait until it can draw
      await me.#send('Page.navigate', { url: page });
      for (let i = 0; i < 60; i++) {
        const ready = await me.#send('Runtime.evaluate', { expression: `(async () => location.href === ${JSON.stringify(page)} && document.readyState === 'complete' && !!(await navigator.gpu?.requestAdapter()))()`, awaitPromise: true, returnByValue: true }).catch(() => undefined);
        if (ready?.result?.value === true) return me;
        await nap(200);
      }
      throw new Error('this Chrome has no WebGPU adapter');
    } catch (e) { await me.stop(); throw e; }
  }
  #send(method: string, params: object = {}, limitMs = 20_000): Promise<any> {
    const id = ++this.#id;
    return new Promise<any>((ok, no) => {
      const late = setTimeout(() => { this.#wait.delete(id); no(new Error(`Chrome did not answer in ${limitMs / 1000} s`)); }, limitMs), done = <T>(f: (v: T) => void) => (v: T) => { clearTimeout(late); f(v); };
      this.#wait.set(id, { ok: done(ok), no: done(no) }); this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }
  /** Runs a function in the page and returns its result. */
  async run<T>(fn: (arg: any) => Promise<T> | T, arg: unknown = null, limitMs = 120_000): Promise<T> {
    const r = await this.#send('Runtime.evaluate', { expression: `(${fn.toString()})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true }, limitMs);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  /** Opens an address, in a window of that size. */
  async visit(url: string, width: number, height: number): Promise<void> {
    await this.#send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const went = await this.#send('Page.navigate', { url }); if (went.errorText) throw new Error(`${url}: ${went.errorText}`);
    for (let i = 0; i < 100; i++) { if (await this.run(() => location.href !== 'about:blank' && document.readyState !== 'loading').catch(() => false)) return; await nap(100); }
    throw new Error(`${url} didn't load`);
  }
  /** What the window shows, as a WebP, larger or smaller by `scale`. */
  async photo(quality: number, scale = 1): Promise<Buffer> {
    const [width, height] = await this.run(() => [innerWidth, innerHeight]);
    return Buffer.from((await this.#send('Page.captureScreenshot', { format: 'webp', quality, clip: { x: 0, y: 0, width, height, scale } }, 60_000)).data, 'base64');
  }
  async stop(): Promise<void> {
    try { this.#socket?.close(); } catch { /* already gone */ }
    const gone = new Promise<void>((r) => { if (this.#child.exitCode !== null) r(); else this.#child.once('exit', () => r()); });
    this.#child.kill(); await Promise.race([gone, nap(4000)]); if (this.#child.exitCode === null) this.#child.kill('SIGKILL');
    this.#server.close(); rmSync(this.#dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
