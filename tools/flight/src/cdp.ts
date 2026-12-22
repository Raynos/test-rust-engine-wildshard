// A small DevTools-protocol client: one WebSocket to the browser, with "flat"
// sessions for pages and workers. No dependencies: Node 24 has WebSocket.

export type Params = Record<string, unknown>;
type Handler = (params: any, sessionId?: string) => void;

interface Waiting { resolve: (value: any) => void; reject: (why: Error) => void; method: string }

export class Cdp {
  #ws: WebSocket;
  #id = 0;
  #waiting = new Map<number, Waiting>();
  #handlers = new Map<string, Set<Handler>>();
  closed = false;

  url = "";

  static async connect(url: string): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error(`cannot connect to ${url}`));
      setTimeout(() => reject(new Error(`no connection to ${url} in 30 s`)), 30_000).unref();
    });
    const cdp = new Cdp(ws);
    cdp.url = url;
    return cdp;
  }

  constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.onmessage = (m) => this.#receive(String(m.data));
    ws.onclose = () => {
      this.closed = true;
      for (const w of this.#waiting.values()) w.reject(new Error(`browser closed during ${w.method}`));
      this.#waiting.clear();
    };
  }

  #receive(text: string) {
    const d = JSON.parse(text);
    if (d.id !== undefined) {
      const w = this.#waiting.get(d.id);
      this.#waiting.delete(d.id);
      if (d.error) w?.reject(new Error(`${w.method}: ${d.error.message}`));
      else w?.resolve(d.result);
      return;
    }
    for (const h of this.#handlers.get(d.method) ?? []) h(d.params, d.sessionId);
  }

  send(method: string, params: Params = {}, sessionId?: string, timeoutMs = 60_000): Promise<any> {
    if (this.closed) return Promise.reject(new Error(`browser is closed: ${method}`));
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Error(`${method}: no answer in ${timeoutMs / 1000} s`));
      }, timeoutMs);
      this.#waiting.set(id, {
        method,
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.#ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(method: string, handler: Handler): () => void {
    let set = this.#handlers.get(method);
    if (!set) this.#handlers.set(method, (set = new Set()));
    set.add(handler);
    return () => { set.delete(handler); };
  }

  once(method: string, timeoutMs: number): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error(`${method}: not seen in ${timeoutMs / 1000} s`)); }, timeoutMs);
      const off = this.on(method, (p) => { clearTimeout(timer); off(); resolve(p); });
    });
  }

  close() { this.#ws.close(); }
}
