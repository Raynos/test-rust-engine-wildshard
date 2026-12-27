// Every worker starts here. The first message brings the compiled engine and says which part
// to play; the Rust code then takes over `onmessage`.
// `build.sh` puts all of client.js in place of the next line: Safari refuses a script that a worker
// imports when a service worker sets up the shared memory, as on GitHub Pages.
import { initSync, worker_main } from "./client.js";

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

// The card can open while the engine's code is still on its way. `Gpu::open` takes this for its first try.
if (self.name === "draw") {
  self.earlyAdapter = navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  self.earlyAdapter?.catch(() => {}); // it is heard there
  self.postMessage({ here: true }); // for index.html, which gives the canvas only to a worker that runs
}

self.onmessage = ({ data }) => {
  self.onmessage = null;
  // The page asks whether this worker is awake, also while the engine is still loading. So it is counted here, beside the engine's own ear,
  // and in the shared memory: `Shared::now`.
  if (data.hears) self.addEventListener("message", (e) => { if (e.data?.awake) data.shared[1][data.hears]++; });
  initSync({ module: data.module });
  worker_main(data);
};
