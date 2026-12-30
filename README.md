# Wildshard Engine 2

This is the rust engine prototype to demonstrate it works.

---

<!-- agents-below: everything above this line is human-written (Jake); agents
     only edit below it -->

## Agent-written

> Written by: Claude. Everything above the line is Jake's; agents never edit it.

### Build a zone of your own

A zone is a folder with one TypeScript file, `zones/<name>/zone.ts`, that builds an
ordinary three.js scene. You need Node 24.18, pnpm 10.21, Chrome, and Rust through
rustup, because only rustup's `cargo` follows the version this repo pins. For the page
also `wasm-bindgen` 0.2.130 and `wasm-opt` (`brew install binaryen`).

```sh
# once
pnpm install
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"   # if Homebrew has a Rust of its own
cargo build --release -p cook                      # makes the cook

# your zone: a small one that works, to change as you like
node packages/sdk/src/cli.ts new my-zone
pnpm install --filter ./zones/my-zone
pnpm --dir zones/my-zone build       # writes out/my-zone.wspack, cooks my-zone.wshard
pnpm --dir zones/my-zone check

# a picture without the engine: from one point, looking at another
node packages/sdk/src/cli.ts inspect out/my-zone.wspack --png out/look.png \
  --from 48,17,72 --to 5,8,0

# in the engine
web/build.sh                         # once: makes the page
web/run.sh                           # then open the address below
```

Open `http://127.0.0.1:8200/?zone=my-zone`. Without `?zone=` the page looks for a whole
world, which you don't have yet. If something else has port 8200, say
`web/run.sh --port 8300` and use that number in the address.

- The first build after you take out the example's tower and lift stops, because things
  are gone. That is meant to be. Build once more with
  `pnpm --dir zones/my-zone build --accept`.
- `pnpm --dir zones/my-zone typecheck` finds mistakes that the build lets through.
- `no shared crates: world.wsworld: No such file or directory` from `web/run.sh` is
  harmless. It only says that there is no whole world, and `?zone=` needs none.
- `no hero: ./data/spirit.wshero: status 404` in the browser's console is harmless: the
  heroes' files aren't in this repo. F still lets you walk and jump, seen from eye height,
  and B still rides, but you see neither your body nor the board. H calls no mount: the
  page says that your ride can't come.
- `pnpm install` adds your zone to `pnpm-lock.yaml`. Commit that with the zone.
- Every call, with lamps, water, roads and shaders:
  [packages/sdk/README.md](packages/sdk/README.md). The page's options and keys:
  [web/README.md](web/README.md).
- To stand in the world between other zones, a zone needs nothing more: the roads outside it
  fit themselves to its edge ([tools/world/README.md](tools/world/README.md)).

### The point of Engine 2

Jake, 2026-12-22: turn the Wildshard MMO trailer into a real, high-performance,
multiplayer engine tech demo. It must prove that you can go from zone to zone to
zone, for as long as you like, like Minecraft: the world just keeps loading,
with no hitches and no memory growth. The MMO on staging can't do that. It runs
out of memory or fails to load.

- **All in Rust.** The engine, the game and the server are Rust.
- **It runs in the browser.** The client compiles to WebAssembly, whatever it
  takes.
- **120 FPS** in desktop Chrome first, and an iPhone 17 Pro as the later goal. Phone
  tests run on a Mac for now: iOS Simulator, Safari, and Chrome slowed down.
- **The grid is 81 x 81:** 6,561 cells. The centre is the grassy village from
  the trailer. The eight clean rooms and Nine Dragon V1 are shuffled over the rest,
  and no zone touches a copy of itself.
- **You arrive as a spirit** in the village, and you can walk around it.
- **You shapeshift, exactly like the trailer.** On the road you are the spirit.
  Go into a zone and you become its main hero.
- **You have a hoverboard,** and it is fast. It is for zooming along the roads
  and across zones, which is also how we test loading and performance.
- **Zones are built from TypeScript and ship as data.** Each is a shard file, in a new
  format designed from scratch to solve the streaming problem. Each brings its own
  shaders, sun and sky.
- **It is multiplayer.** One Rust process on the VPS runs the whole world, with
  Cloudflare in front.
- **Movement is the whole game:** run, jump, double jump, climb, hoverboard,
  each zone's other ways to get around, and mounts and boats where they belong.
- **Up and down, too.** Every zone keeps its underbelly, and its places in the
  trees or the sky, and you can move through all of it fast.
- **Left out on purpose:** quests, NPCs, enemies and level-ups.

### The first demo: God mode

Jake, 2026-12-22: a free-flying camera over the whole 81 x 81 grid is enough for
the first demo. No character, movement or physics. It must feel like magic:

- steady frame rate, no loading and no streaming problems;
- no pop-in at all;
- a great render distance, with the neighbouring zones and the ones beyond them
  always visible.

**Try it online:** <https://raynos.github.io/test-rust-engine-wildshard/>. It is far
past the first demo: ten kinds of zone in the whole 81 x 81 grid, where you fly, walk,
climb, glide, swim, ride and sail. It needs an Apple-chip Mac and an up-to-date Chrome.
Windows PCs and Intel Macs may come in since release 47, but nobody has tried it on a
real one yet: [docs/try-on-a-pc.md](docs/try-on-a-pc.md).
The world starts once all of it is here: the zones with music and heroes are about
440 MB, and the page keeps them for the next visit. W, A, S, D fly,
Q is down, E is up, the wheel changes speed, F walks, M is the map. The menu has the
rest.

What is new in each release: `docs/release-60.8.md` and the ones before it. How to go on
with the engine: [NEXT.md](NEXT.md). What is proven, and what isn't:
[docs/DONE.md](docs/DONE.md). The line to the other players, and what the player is told when
something goes wrong: [docs/network.md](docs/network.md). What a phone shows and how fingers
steer: [docs/touch.md](docs/touch.md).

**Where it runs:**

| Browser or device      | Flies    | Why, or how it was tried           |
|------------------------|----------|------------------------------------|
| Chrome on the Mac      | yes      | Every release is tried in it       |
| Safari's engine, Mac   | yes      | Playwright's WebKit, in phone      |
|                        |          | size; not the Safari app itself    |
| Private window there   | yes      | Two flights of 10 minutes          |
| Mac app                | yes      | Built from this repository, see    |
|                        |          | [docs/mac-app.md](docs/mac-app.md) |
| Firefox on the Mac     | unknown  | The test's Firefox gets no         |
|                        |          | graphics card, and the page says so|
| iPhone, iOS 26 or newer| in trials| Low graphics flew on an iPhone 13. |
|                        |          | Releases: at its size on a Mac only|
| iPad, Android          | not tried| Low graphics are meant for Android |
|                        |          | too: [docs/low.md](docs/low.md)    |
| Windows PC, in Chrome  | not tried| Should work. Its card reads BC7,   |
|                        |          | which the page makes from ASTC     |
| Mac with an Intel chip | not tried| Should work in Chrome, the same way|
| Any without WebGPU     | no       | The page says what to do           |

`tools/pages/browsers.ts` tries Chrome, Safari's engine and Firefox again, on a
computer and in phone sizes. `tools/pages/publish.sh` uploads nothing that fails it.

`tools/leaving` is the last check of a cooked zone before it goes into a world:
does everything in it show when you stand at it?

`tools/whole` compares a cooked zone with its source on main before every upload: its
rooms, its movers, its named places, and whether its walks arrive.

**The spirit** is the trailer's own, made light enough to play. Its body underneath
is a model of [MakeHuman](http://www.makehumancommunity.org/), which is given away
under CC0; its clothes, hair and light are ours. Rook and his moves are Cratefall's,
and the hoverboard is Sky Reach's. The rider is Nalati's: that game's own scripts built
him in Blender, without a model from elsewhere, and its animator moves him.
The courier, the castaway, the lamplighter, the drifter, the windrider, the hunter and Ren
Tao are those of Signal Dunes, Driftwood, Mossgate, Brasscap, Sky Reach, Pine Hollow and
Nine Dragon, each with that game's own body and moves. Ren Tao's head is shaped from
MakeHuman's person too. The drifter's head and hands have parts of Meta's Momentum
Human Rig, which is under Apache 2.0.

### Why Rust

Jake, 2026-12-22: huge performance, stable memory, no garbage collector, and no
memory problems, because we control the memory ourselves.

The plan is
[docs/plans-jake/2026-12-22-opus-engine2-master-PLAN.md](docs/plans-jake/2026-12-22-opus-engine2-master-PLAN.md),
written from the research in `docs/research/`.
