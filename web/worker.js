// Every worker starts here. The first message brings the compiled engine and says which part
// to play; the Rust code then takes over `onmessage`.
import { initSync, worker_main } from "./client.js";

self.onmessage = ({ data }) => {
  self.onmessage = null;
  initSync({ module: data.module });
  worker_main(data);
};
