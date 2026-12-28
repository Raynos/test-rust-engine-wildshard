# The page on a real iPhone

> Written by: Claude.

One command builds the page, opens it on an iPhone that hangs on this Mac's cable, stands, flies and walks there, and
comes back with numbers and pictures. Nobody touches the phone.

```sh
node tools/iphone/serve.ts                       # in a terminal of its own; keep it running
export PHONE_QUEUE=<path to phone-queue.mjs>     # who keeps the phone's queue on this Mac
tools/iphone/loop.sh                             # build, then the Village alone
node tools/iphone/run.ts --zones village,pine-hollow,sky-reach,brasscap   # the tour, without a build
node tools/iphone/run.ts --query 'pools=tiny' --name tiny                 # any option of the page
node tools/iphone/serve.ts --stop
```

**What it needs:** an iPhone in developer mode with Safari's Web Inspector switched on, unlocked, that trusts this Mac;
`ios_webkit_debug_proxy` and `libimobiledevice` (Homebrew), `uvx` (it fetches pymobiledevice3), `cloudflared`, Xcode.

| File | What it does |
|---|---|
| `serve.ts` | our server with the built page and the world, behind a tunnel |
| `inspector.ts` | opens addresses and runs scripts in Safari |
| `phone-memory.ts` | memory of the page and the graphics process |
| `run.ts` | one run; `run.txt` and `run.json` in `out/iphone/` |
| `thread.*` | a small page: what single calls cost, and when the chip slows down |
| `weigh.*` | a small page: what Safari holds before any of the world is there |
| `loop.sh` | build and run |

**Rules**

- The phone is shared. `run.ts` never takes it by itself: it goes into the queue, whose keeper cools it, holds its lock
  and parks Safari on an empty page afterwards.
- **No sound.** Before the page's first line runs its volume is 0 and it takes itself for a test tool, which gets no music.
- The tunnel is open to anybody who knows its name. It hands out the page and the world's files, which are public
  anyway. A new tunnel has a new name, and then the phone downloads the whole world again. So keep one while you work,
  and stop it when you stop.
- Nothing here writes down the phone's number, and of the phone's log and iOS's reports only lines about Safari are kept.

**What the numbers mean**

- `page MB` and `card MB`: what iOS counts against its limit (`physFootprint`) for the page's process and for the
  graphics process, the highest in that step. Read over the cable every two seconds. The reading
  takes processor time on the phone, so the pictures a second beside it are too low.
- `fps`: pictures that the engine handed over in a second. What reached the glass isn't measured.
- `ENDED`: the page's process went away or the page was loaded again, with the step in which it happened. Below it stands
  what iOS says about that, if it wrote a report.
