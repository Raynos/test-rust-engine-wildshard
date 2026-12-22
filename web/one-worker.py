"""one-worker.py <client.js> <worker.js> <out>: the worker with the engine's glue code in it, see worker.js."""
import sys

client, worker = (open(f).read() for f in sys.argv[1:3])
line = 'import { initSync, worker_main } from "./client.js";\n'
assert worker.count(line) == 1 and "export function worker_main" in client
open(sys.argv[3], "w").write(worker.replace(line, client))
