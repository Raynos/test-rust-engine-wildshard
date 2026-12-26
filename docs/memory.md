# Five gigabytes, and the way down

Jake, 26 December 2026: "didnt we design the whole rust engine to use like 1GB of VRAM statically with buffers", and
"start the memory fix plan". The buffers are fixed, but there are 1.4 GB of them, and more than twice as much piles up
around them. No release was ever stopped for its weight. That ends with this plan.

## Where it stands

Release 45 in Chrome on an M5 Max, 3456 x 2234, one minute after everything had loaded. One run, 26 December.

| What                                     |    MB | Known how           |
|------------------------------------------|------:|---------------------|
| Our buffers: shapes                      |   805 | from the code       |
| Our buffers: textures                    |   268 | from the code       |
| Our buffers: triangle list               |   164 | from the code       |
| Our buffers: tables, copies, plants      |   138 | from the code       |
| Corners of triangles, kept by the chip   | 1,236 | very likely that    |
| Other graphics memory                    |   996 | what is left over   |
| Finished pictures for the screen         |   177 | measured            |
| The page: Rust, loaders, physics, tables | 1,300 | 1.2 to 1.4 GB in 19 |
| **All**                                  | 5,084 |                     |

## Where it has to go

| When              | All, at most | Our buffers, at most |
|-------------------|-------------:|---------------------:|
| Every release     | not above the last | not above the last |
| After steps 1 to 3 | 3.5 GB      | 1.4 GB               |
| After step 5      | 2.5 GB       | 1.0 GB               |
| The goal          | 1.5 GB       | under 1.0 GB         |

1.5 GB is the goal of 22 December. Whether it can be reached is not known before step 1 has split the unknown lots.

## The steps

Each is a commit of its own, weighed old against new in turns, and none may make a picture worse or slower: at most
0.3 M more clocks of the card in any of the usual places, and pairs of pictures from the same spot.

1. **Split what nobody has split:** the page's 1.3 GB by thread (Rust's memory, JavaScript, buffers under way, physics)
   and the 996 MB of graphics memory (shader programs, shadows, targets, uploads, Chrome's own). `flight.ts weigh` is
   the tool. *Done when* less than 200 MB of each is without a name.
2. **An alarm.** The release check weighs the page now online and the new one in turns, and says no if the new one is
   heavier by more than the two runs of the same page differ. *Done when* a page made heavier on purpose is refused.
3. **Thin corners.** `Varying` in `entry.wgsl` hands 144 bytes from the vertex to the pixel step. First what can be had
   again in the pixel: the numbers of space, material, instance and lamps from one row number, the way to the eye from
   the place. Then what most shaders never read. Last, if it is still worth it, two numbers only and all else fetched in
   the pixel. An early try with 48 to 50 bytes (branch `wip/corner35`) took 113 to 868 MB less in five of six places and
   227 more in one. *Done when* the drop is there in at least five of six places in three pairs each.
4. **The page itself,** largest lot of step 1 first. Whatever is only needed while loading goes back afterwards.
5. **Our buffers under 1.0 GB:** the shape pages by a third, the triangle list from what is really drawn, tables cut to
   what the fullest place needs plus a quarter. Far things may get coarser here, so pictures decide.

Phones have a size of their own, about 350 MB of buffers, because an iPhone 13 kills the page at 1,611 MB.
