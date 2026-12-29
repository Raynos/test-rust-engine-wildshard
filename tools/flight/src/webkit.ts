// Playwright's build of WebKit, without a window, driven over its pipe.
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { mustBeOpen, noWayOut } from "./inside.ts";

export function findWebKit(): string {
  const folder = join(homedir(), "Library/Caches/ms-playwright");
  const newest = (existsSync(folder) ? readdirSync(folder) : [])
    .filter((d) => /^webkit-\d+$/.test(d)).sort((a, b) => +b.slice(7) - +a.slice(7))[0];
  if (!newest) throw new Error("Playwright's WebKit is not installed");
  return join(folder, newest);
}

export interface WebKit { version: string; picture: () => Promise<Buffer>; close: () => void }

export async function openWebKit(url: string): Promise<WebKit> {
  mustBeOpen(url);
  const folder = findWebKit();
  const child = spawn(join(folder, "Playwright.app/Contents/MacOS/Playwright"), ["--inspector-pipe", "--headless", "--no-startup-window"], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    env: { ...process.env, DYLD_FRAMEWORK_PATH: folder, DYLD_LIBRARY_PATH: folder },
  });
  const kill = () => { child.kill("SIGKILL"); };
  process.on("exit", kill);
  const to = child.stdio[3] as Writable, from = child.stdio[4] as Readable;
  let id = 0, text = "", target = "";
  const waiting = new Map<number, (d: any) => void>();
  const got = (d: any) => { waiting.get(d.id)?.(d); waiting.delete(d.id); };
  from.on("data", (d) => {
    text += d;
    for (let at = text.indexOf("\0"); at >= 0; at = text.indexOf("\0")) {
      const m = JSON.parse(text.slice(0, at));
      text = text.slice(at + 1);
      if (m.method === "Target.targetCreated") {
        const { targetId, type, isProvisional, isPaused } = m.params.targetInfo;
        if (type === "page" && !isProvisional) target = targetId;
        if (isPaused) void send("Target.resume", { targetId }, m.pageProxyId).catch(() => {});
      } else if (m.method === "Target.didCommitProvisionalTarget") target = m.params.newTargetId;
      else if (m.method === "Target.dispatchMessageFromTarget") got(JSON.parse(m.params.message));
      else if (m.id) got(m);
    }
  });
  const wait = (n: number, what: string) => new Promise<any>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`WebKit did not answer ${what}`)), 30_000);
    waiting.set(n, (d) => { clearTimeout(timer); if (d.error) reject(new Error(`WebKit: ${d.error.message}`)); else resolve(d.result); });
  });
  const send = (method: string, params: object = {}, pageProxyId?: string) => {
    const n = ++id, answer = wait(n, method);
    to.write(JSON.stringify({ id: n, method, params, ...(pageProxyId ? { pageProxyId } : {}) }) + "\0");
    return answer;
  };
  try {
    await send("Playwright.enable");
    const { proxy } = { proxy: undefined, ...noWayOut() };
    const { browserContextId } = await send("Playwright.createContext", proxy ? { proxyServer: proxy.server, proxyBypassList: proxy.bypass } : {});
    const { pageProxyId } = await send("Playwright.createPage", { browserContextId });
    await send("Playwright.navigate", { url, pageProxyId });
    const picture = async () => {
      const n = ++id, answer = wait(n, "Page.snapshotRect");
      const message = JSON.stringify({ id: n, method: "Page.snapshotRect", params: { x: 0, y: 0, width: 800, height: 600, coordinateSystem: "Viewport" } });
      await send("Target.sendMessageToTarget", { message, targetId: target }, pageProxyId);
      return Buffer.from((await answer).dataURL.split(",")[1], "base64");
    };
    return { version: folder.split("-").at(-1)!, picture, close: () => { process.off("exit", kill); kill(); } };
  } catch (e) {
    kill();
    throw e;
  }
}
