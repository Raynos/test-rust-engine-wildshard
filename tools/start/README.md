# What a start brings over the line

Runs the real streamer on the real zone files, from where a zone card puts the camera, and counts the bytes until one
can fly and until everything in view is sharp. It needs no graphics card, no browser and no page, so a loading idea can
be judged before anybody builds it.

    cargo run --release -- <folder> [--only zone] [--screen mac|phone|WxH] [--mbit 50]
                           [--piece 64] [--fly] [--trace] [--parts zone]

The folder holds the zone files in the form of 2026-12-24, their `.tables`, `world.json` and `world.wsworld`. Reading
ten zones takes a minute on a free core, and each start some seconds more.

- `--screen`: `mac` is 3456 x 2234 with the large pools, `phone` an iPhone 17 Pro in Safari with the small ones.
  Both follow the page's own rules for the canvas and for the rows of pixels that detail counts. Both if left out.
- `--piece`: kilobytes of packs that become one piece (`PACKS` in `crates/client/src/pieces.rs`).
- `--fly`: stops when one can fly. `--trace`: how it gets there. `--parts`: what the shapes are that came until then.
- `--only-to-fly`: a trial. Until one can fly, nothing else is asked for (`Brain::only_to_fly`; no page uses it yet).

`--dump <folder>` writes every pack of every zone, and for each start how many metres of error each group is and how far
away it stands. `needs.py` works out from that what another limit, another piece size or another gap between joined
requests costs, in seconds and not in minutes. It leaves out the order in which things come, so it's for comparing.

## What it leaves out

- Only zones count. The page, the world file and the heroes come on top: 3.4 MB in a browser on 2026-12-24.
- What the page fetches because it lies between two wanted pieces (`GAP` in `order.rs`), and what it loads ahead.
- Solid shapes are told, but aren't in the sums. The time that shaders take isn't counted.
- The line is even, 50 Mbit/s with 45 ms to an answer, if nothing else is said.

Compared with a browser once, in the village at 1728 x 1117, before the last changes to the start: 53.8 MB here and
47.0 there, 9.5 s and 9.1 s.
