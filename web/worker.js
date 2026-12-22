// Every worker starts here. The first message brings the compiled engine and says which part
// to play; the Rust code then takes over `onmessage`.
// `build.sh` puts all of client.js in place of the next line: Safari refuses a script that a worker
// imports when a service worker sets up the shared memory, as on GitHub Pages.
import { initSync, worker_main } from "./client.js";

// On some newer Macs, timing the graphics card's work makes Metal fail the picture with "Insufficient
// Memory", although little is held. So for visitors the engine doesn't learn that the card can be
// timed. On this computer it does, because our tests need the times.
if (typeof GPUAdapter === "function" && !["127.0.0.1", "localhost"].includes(self.location.hostname)) {
  const { get } = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, "features");
  Object.defineProperty(GPUAdapter.prototype, "features", {
    configurable: true,
    get() {
      return new Set([...get.call(this)].filter((name) => name !== "timestamp-query"));
    },
  });
}

// Safari says only "Type error". So outside Chrome, whatever the graphics card's functions throw or
// refuse says which function it was, and with what: a report from a phone is all we get to see of it.
if (!("userAgentData" in navigator)) {
  const short = (value) => {
    try {
      return JSON.stringify(value, (key, v) => (typeof v === "string" && v.length > 60 ? `${v.slice(0, 60)}…` : ArrayBuffer.isView(v) ? "bytes" : v)).slice(0, 500);
    } catch {
      return "";
    }
  };
  for (const name of Object.getOwnPropertyNames(self).filter((n) => n.startsWith("GPU"))) {
    const of = self[name]?.prototype;
    for (const key of of ? Object.getOwnPropertyNames(of) : []) {
      const was = Object.getOwnPropertyDescriptor(of, key);
      if (key === "constructor" || typeof was.value !== "function" || !was.configurable) continue;
      const say = (error, given) => {
        const why = new Error(`${error?.message || error} (${name}.${key} ${short(given)})`);
        why.name = error?.name ?? "Error";
        return why;
      };
      Object.defineProperty(of, key, {
        ...was,
        value(...given) {
          let answer;
          try {
            answer = was.value.apply(this, given);
          } catch (error) {
            throw say(error, given);
          }
          return key.startsWith("request") || key.endsWith("Async") ? answer.catch((error) => { throw say(error, given); }) : answer;
        },
      });
    }
  }
}

self.onmessage = ({ data }) => {
  self.onmessage = null;
  initSync({ module: data.module });
  worker_main(data);
};
