# Release 43

The village release: the village looks like the trailer. Only the village is new, the nine other zones stay as in 42.

## In

- **The village has its lawn and its thatched roofs back.** When it was brought over from its own room it had been cut
  down: bare ground, roofs with few straws, walls in black shade. Now there is a lawn right up to the houses, close and
  upright near you, in the trailer's warm greens. The roofs are covered with straw that hangs over the edge, the houses
  stand on round stones, there are round flowers in the boxes, and smoke comes out of the chimneys
- **Sun and shade in the village.** The village's houses, roofs and trees throw their own shadows, and what lies in the
  shade gets the warm light of sky and ground instead of being black. So a wall in the sun is white again. Trees too far
  away for these shadows still have a light side and a dark side
  - The shadows are drawn in narrow strips, at most one of them in a picture, so that no picture gets much dearer than its
    neighbours. Our limit was 0.75 million of the card's clocks more for such a picture, and **we didn't hold it
    everywhere:**

    | In the village | normal strip | dearest strip |
    | --- | --- | --- |
    | Near | 0.55 | 0.66 |
    | At the start | 0.62 | 0.84 |
    | Far | 0.77 | 0.89 |

    The dearest is 0.14 over the limit, about 0.1 ms on this Mac. By calculation, 56 of 600 pictures draw a strip while
    one walks. The others cost 0.2 to 0.3 more than without shadows
  - The shadows' edges stay calm while you walk. At 15 of 15 places, one centimetre further on, strips drawn earlier never
    changed more pixels than fresh ones, and no seam between strips can be seen
- **The page never gets another release's files any more.** The world's files and the zones' tables have the release in
  their names now, such as `world-43.ways`. 42's names stay online for one release. This cures 42's fault that whoever
  came from 41 within ten minutes found Mossgate without its people
  - We went from 42 to 43 on one Mac, in three ways, each in Chrome and in Safari's engine. 91 of 92 checks were right,
    and nobody met a file of the wrong release. The one miss: on a second visit, Safari's engine once loaded the world
    file again, 0.75 MB, though it should have kept it. Finding out why is on 44's list

What the village costs, on one Mac at 0.85 of 3456 x 1964 and full detail:

| In the village | time for a picture |
| --- | --- |
| The view at the start | about 6.9 ms |
| The same, when a strip of the shadow is drawn anew | about 7.2 ms |
| What 120 pictures a second leave | 8.3 ms |

## In the world

- **The village** is cooked anew. Its file has 24.3 MB, 3.8 MB more than before. The nine other zones have 42's files,
  byte for byte
- **Those nine look as in 42.** Each part of the new light has a switch for each zone, and only the village's is on. We
  compared two places in each of the nine zones on the finished page with 42, 18 in all, beside a second visit to 42's own
  page, since water, leaves and people move by themselves. 16 were the same. In Brasscap and Cratefall one place each was
  a little softer, because the page makes its picture smaller by itself when the card is slow. At full size both are the
  same as well
- In the repository the sources of seven other zones are already ahead of their files online. They are cooked for 44

## How it was checked

- 1,144 tests: 1,138 passed, 50 of them on the graphics card, and none failed. Six didn't run: they need the real zones'
  files or only show how long something takes, and are started by hand
- 600 walks of 15 seconds in each of the ten zones, on exactly the files that go online: no zone worse than in 42. In the
  village nobody got stuck
- In the village all ways, 35 ledges and 7 steep paths work, and nobody gets trapped
- The cook looks for gaps in the village's models from 25,542 sides and keeps a model finer wherever it finds one. A
  sharper version of that check gives exactly the same village
- Played for three and a half minutes on exactly what goes online, with the villagers there: on foot right after "Fly
  early" on a line of 10 Mbit/s, on the board, by horse from the village into Nalati and back, over the map to Signal
  Dunes, menu and music. The ground was never missing, nobody fell through, and the page had no error. In Sky Reach and
  Driftwood the horse only crossed an edge, and the other five zones weren't played this time
- The check of the start now counts from the page's first request, because Safari's engine needed 0.3 to 0.8 seconds on
  this busy Mac before it asked for anything, with 42 just the same
- No real phone was used

## Known faults

- **The other zones cost a little more than in 42:** 2 % measured at Nalati far, 4 % at Brasscap near, about 0.1 to 0.2 ms
  a frame, because every zone now runs the longer shader. The cure is in work for 44
- **The village takes about half a second longer until everything is sharp:** 8.5 s instead of 8.1 s, the middle of eight
  pairs. The new village has a bigger file and throws shadows; which of the two costs the half second we haven't measured.
  One can fly as early as before, after about 2 s. That was a new profile on one Mac, with shaders the Mac already knew
  and files from the same Mac. A real newcomer waits longer
- **The grass by the path is lighter than in the trailer,** and walls in the sun are 15 to 21 % brighter. The clouds'
  shade on the land is still missing. It comes with 44
- **The trailer's big white clouds are missing.** They come first in 44
- **At the village's south-west corner** the ground has a black step of up to 0.8 m, as in 42. It is closed, nobody falls
  in. New is a bright, jagged rim on it
- **Between the wall and the barrel** at the big house one can't jump, but one can walk out. The houses' doors don't open
- **Leaves still flicker** in Pine Hollow and at Signal Dunes' pool, as in 42
- **Pine Hollow's wood** isn't always as fine as it could be on Macs with plenty of memory, as in 42
- **Mossgate:** the lift at the root still loses who stands at the very rim of the upper stop on the board or runs there,
  and the millpond's shore just under the dam has small teeth, seen from near
- **Brasscap:** the pit at its south-east corner is still open. Press F to fly out
- **Driftwood:** if you swim into the Maelstrom's throat, you fall to the Deep, and there is no way back up on foot. Press
  F to fly out. The sailboat can get caught at two places
- **The horse** can get caught at one place in Sky Reach and at one in Nalati
- **"Failed to fetch":** if the line breaks while the world loads, the page can write this one error line. We saw no harm
  from it
- **Whoever has 42 open and is still loading while 43 goes up** may have to reload. The page tells them that there is a
  new version and shows the button for it

What comes next is in `docs/release-44-list.md`.
