# Release 50

Online since 27 December 2026, 11:15.

Zones, heroes and music are [49's](release-49.md), byte for byte. The zones' tables are made anew.

## In

- **An iPhone's page takes a new process each time it loads again,** and no longer only every third time. Ten loads in one tab on an
  iPhone 13 in Low peaked at 826 MB that way, at 1,235 with every third one, and without it at 1,594, where the page ended at the
  eighth. iOS allows 1,536. After a reload the first picture comes after about 3.8 s, and one can fly after about 8.3 s. The small
  page's wait for its picture is about 0.25 s of that
- **No white screen on the way:** no white in 18 of 18 photographed reloads; a flash under a second at the change to the page can't be
  ruled out. Page and small page are dark from their first lines on. It was tried from a server of our own, not with the service
  worker that is online
- **Under water one stays there.** Whoever begins under water, out of the air or off a ride, stays at that depth. Before, they rose at
  3 m/s until a key was pressed. The camera stays in the water too, 0.4 m from its top and from its end below
- **H gives the zone's own mount for the place where one is, or none.** Nalati, Brasscap and Cratefall have a horse, Signal Dunes the
  camel, Mossgate the boar, Pine Hollow the elk, Driftwood the boat and Sky Reach the ship. Where there is none, also on the roads
  between the zones, the page says "No mount here.", and no horse stands in any more
- **The page's loaders need less memory.** With all ten zones in one loader, as low graphics on an iPhone have it, they take 36.7 MB at
  most and not 65.9, and keep 25.0 and not 44.0. A loader's memory never shrinks, so the most stays for the whole visit.
  [Zone by zone](memory.md). Counted on a Mac, not measured on a phone
- **Computers get 13,312 texture tiles and not 16,384,** which is 48 MB less on the card. The ten zones ask for 10,700 at once at most.
  At rest the pictures are the same, at two places each in Pine Hollow and Signal Dunes, which ask for the most. In flight it is only
  counted
- **In flight the sharp sky of the zone ahead comes in time.** Counted without a phone, with an iPhone's buffers, at 100 m/s from a cold
  start: at 8.25 MB/s it was whole before 10 of 11 borders, at 4 MB/s before 7 of 11, and at 2 MB/s before 2 of 36. Without this,
  before none of 69
- **Sharp skies are held only where they can be seen.** With an iPhone's buffers they took 1,532 to 1,546 texture tiles of 3,072 at one
  place in each zone, and now 438 to 1,234. Counted, not seen on a phone
- **High graphics on iPhones and iPads hold 40 of the zones' own shaders at once at most.** The nearest zone has its own, and nearly
  always a second one. The others keep the painted look. The menu still doesn't offer High there, and no phone has tried this
- **A phone's report says what the last minute was like,** with a row for each 5 s. iOS ends a page without a word, and the next visit
  sends it
- **For the engine's makers:** `jumps` puts somebody into a zone from nowhere, with each of the page's buffer sizes, and fails if anything
  that they need stays waiting. `publish.sh` measures the start first and waits for a calm Mac

## In, but switched off

- **The world in two passes:** the second draws only what the first doesn't hide. `passes=1` in the address switches it on where that
  pays. [What it is, and what it brought](two-passes.md). Not tested: jumps between zones. In its place stand 15 views in which the
  first pass only knew the names of another place; they were equal

## In the world

- **Loaded again by whoever comes back: up to 25.3 MB of the world and the page itself.** Only 3.3 MB of it is new
  - Everybody: the tables of all ten zones, 3.3 MB, and six small files of the world, 1.0 MB. Five of those six have the same bytes as
    before
  - In low graphics also the pictures of floors, 2.1 MB each: the four nearest zones' once one can fly, and all ten's, 21 MB, for
    whoever gets round the whole world. Their bytes are the same, too. They only load again because their name ends in the release's
    number. With 51 that is to end
- The files' names end in `-50`. 49's names stay online for this one release, so a page of 49 that is still open goes on

## How it was checked

- **Page and server are of `194668ba`**
- **An iPhone 13 had exactly this page.** One phone, with the cable in:
  - Three minutes rested in Low, one flight straight across: 59.5, 58.7 and 61.8 FPS in the three minutes. The longest wait
    was 92 ms, and the page took at most 857 MB
  - 33 visits by loading again, in three runs, all came to their end. 10 of 10 that were photographed showed neither white nor black
  - Over 11 weighed loads the page settles at 731 to 753 MB, with peaks of 742 to 834, and doesn't climb from load to load
  - A fresh visitor gets Low, and High isn't offered
- **Under water:** nobody rises by themselves, by the tests of the crate, by a look in the browser and on the iPhone, where the depth held
  for 10 s at two places in Driftwood. H says "No mount here." there. The walks know each zone's water, but don't count who ends in it
- **Rust:** 1,159 tests of the workspace passed and one failed, 56 of the graphics crate passed, and so did 3 with the real zones. The one
  that failed is `the_page_knows_our_options`. It wants the engine to know each option that a phone's report may repeat, and
  the engine doesn't know `renew`. Nobody notices: beside another option `renew=` was refused in 49 as well. The first mend of 51
- **TypeScript:** all 91 test files passed
- **600 walks in each of the ten zones** went word for word as in 49
- **The handover from 49 to 50** held in 4 of 4 runs
- **Price of a picture,** 49 and 50 in quick turns, in millions of the card's clocks: the pinewood 15.08 and in 49 15.14, the village from
  afar 8.32 and in 49 8.25. The middle of the differences is 0.13 less and 0.09 more. Two more places weren't measured before it went
  online
- **Start:** good in 3 of 3 runs. After 0.46 s the world starts to come; allowed are 0.55
- **Pictures:** 49 and 50 beside each other at 21 places, near and far, differ by at most 0.0075 % of the dots
- **Played for five minutes** in Chrome, walking, riding and flying over a border: all 55 looks right, no warning
- **Who comes back from 49** flies after 1.7 s in Chrome and 2.0 in Safari's engine, and loads 4.34 MB of the world, no zone and no hero
  again. One line of this check is red in both: it doesn't want `world-50.wsworld`, 0.39 MB, to load again, because its bytes are 49's.
  That is the matter of the names above
- **An iPhone without WebGPU,** in Safari's engine and three sizes: 30 of 30 times the page says so within 3 s and stays, with no loop and
  no white. That was looked at because a check of `publish.sh` broke off there. It had gone on while the page was still on its way over the
  small one. Now it waits, and also looks whether the same words come back after "Try again"
- **All checks of `publish.sh`** passed before it went online

## Known faults

- Those of release 49
- **50's Mac app came 45 minutes after the page.** A trial option for iPhones calls something that only a browser has, and the app's build
  stopped there. That was found when the page was frozen. The app is 0.50.0, 471 MB, for both chips, of 50's source with that one line
  mended; its own 41 tests pass, and nobody has opened a window of it yet. From 51 on `publish.sh` stops when the app doesn't compile
- **On an iPhone Sky Reach is coarse far off.** In Low distant trees there are thin, and some bushes are plain cones: 8,192 pages of shape
  hold no more. In High, which the menu doesn't offer there, the zone needs more pages at its coarsest than there are: far woods become
  large flat triangles, and 224 to 1,160 pieces stay waiting. No holes, at four places. It is the same in 49
- **Safari's process for graphics creeps up from load to load,** from 112 to 183 MB over those eleven. iOS allows it 300
- **On a phone "No mount here." stands over the minus button**
- **Close under the surface, looking steeply down, the trough of a wave can show air in the upper half of the picture.** Mended for 51
- **The board called under water sinks to the bed.** Mended for 51
