// Every worker starts here. The first message brings the compiled engine and says which part
// to play; the Rust code then takes over `onmessage`.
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

self.onmessage = ({ data }) => {
  self.onmessage = null;
  initSync({ module: data.module });
  worker_main(data);
};
