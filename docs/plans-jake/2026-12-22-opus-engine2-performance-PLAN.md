# Engine 2: ten times better on an ordinary Mac

> Written by: Claude

> **State:** started 2026-12-22, 13:15. Jake: "Engine doesnt load or run for me TBH on the other
> macbook, i think we need to do full benchmaxxing of it", "make it take less RAM, download 1000%
> faster, load a 1000% faster, run a 1000% smoother at higher FPS".

Until now one Mac was the measure: an M5 Max with 128 GB. From here on an ordinary MacBook is
the measure: 16 GB of memory, a smaller chip, files from the internet, other programs open.

## Goals

Each number is measured by `tools/flight` on every new version. None may get worse again.

| What | Today | Goal |
|---|---:|---:|
| Download until you fly | 637 MB | 60 MB |
| Download in all | 637 MB | 300 MB |
| Until you fly, files local | 30 to 48 s | 5 s |
| Until you fly, 50 Mbit/s line | about 2 min | 12 s |
| Memory of the whole page | 6.0 GB | 1.5 GB |
| The same, small Mac | the same | 1 GB |
| Work of the card per frame | not measured quiet | 4 ms |
| Frames on time, quiet Mac | not measured | 99.9% |

The two minutes are reckoned, not measured. A screen shows at most 120 pictures a second, so
"smoother" means: no late frame, and enough time left over in each.

## What we know

- The whole page takes 6.4 GB at most while loading and 6.0 GB at rest: 3.4 GB in the graphics
  process, 2.6 GB in the page and its workers (headless, 3456 x 2234, 13:20).
- The page asks for one buffer of 805 MB and 1,383 MB in all, on every Mac alike.
- All files are downloaded whole before the first picture, and stay whole in memory.
- The same tables are worked out on every visit: 10 s.
- Drawing heavy frames makes the browser hold another 0.8 to 1.2 GB for a while.
- The page needs a chip that reads ASTC textures: any Apple chip, no Intel Mac.

## Who does what

Seven agents and Astra, from 14 before.

1. **Page:** the start in 5 s; pools that fit the machine (three sizes, picked by itself, with a
   plain message if even the smallest doesn't fit); the 1 GB the browser holds beside them.
2. **Loading screen, then download:** only the tables, the far look and the start zone before
   you fly, the rest by range while you fly, nearest first. No file stays whole in memory:
   pages come from the browser's own store on disk through a small cache.
3. **Main menu, then a benchmark in it:** one button, one minute, one report to copy.
4. **Measuring:** that benchmark's flight and numbers, the goals above as a gate, and test runs
   with little memory, a slow line and a slowed processor.
5. **Cook, then smaller files:** where the 637 MB go, and half of them out.
6. **All zones:** the last gaps closed, and every zone light enough.
7. **Streamer:** one number for detail, smooth with small pools, walking.
8. **Astra:** the card's time per frame, pass by pass, ten times less where it's possible.

Paused until this is done: the world of 6,561 different zones, new things in zones.
