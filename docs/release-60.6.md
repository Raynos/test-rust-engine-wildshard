# Release 60.6

Built and checked on 29 December 2026, not yet online.

Less to load at once and less to draw, on top of [release 60.5](release-60.5.md).

## New for players

- **Brasscap runs faster** on computers in high graphics. The Village and Pine Hollow run a little slower until the next page, planned for tonight
- **Driftwood's** sea bed is cheaper to draw, and looks as it did
- **iPhones** keep their shapes packed, as computers do since 60.4, so more of a place fits
- **Computers with Chrome's engine** load the world with two workers, and memory that loading took is given back afterwards
- **What is hidden behind something else** is drawn less often, where that saves more than it takes
- **Small patterns that repeat** stay sharp on computers in high graphics

## Loading again

- The page, and the file of Driftwood. Loaded in all: a computer 796.7 MB, a phone 627.6, all files 905.4

## Going online

- The people's server is started anew, together with the page. **Whoever has 60.5 open is asked to load the page again** and comes back to the same spot
- The way back is 60.5, page, server and world together

## Known

- **Names over heads and the "E" hints in Nine Dragon City** get coarser along with the picture where the market is fullest. A cure is built, not yet proven
- **One of the residents' places in Sky Reach,** at the east gate, still can't be reached
- **The city's railings are solid on computers only.** The phones' city stays as it is, so one can still run through its railings there
- **The Village's far meadows** are still too yellow. On phones in low graphics a few thin posts of the fence at its vegetable bed show from above
- **Signal Dunes' tallest tower:** from beyond about 10 km its tip stands 20 m above its body, on phones
- **The seventeen small zones have no residents and no voices yet**
- **They have the world's sky and haze,** not the night or the storm that some of them were built for
- **The graphics process needs more memory than with 59,** and not only in Pine Hollow: there about 400 MB (measured with 58), on the way into Nine Dragon City 600 to 1,300 MB at the highest, and in the city 372 MB at rest. A cure was built and held back: over the small zones it had the graphics card draw three to four times as many triangles, and the Night Market fell from 135 to 114 FPS. It comes back once it leaves those places as they are
- **Four places in Pine Hollow aren't whole yet** and get closed when the zone is next built: the large hole in Glimmer's cave, which is an old one, the hall's end wall from far off, and small gaps at the deep lift and the foundry
- **The fish hall's ropes aren't visible from the south**
- **On phones with the smallest store** two chandeliers and five wall lamps over the stair between hall and market in Pine Hollow's mines can be missing for a while, perhaps for good; how much hasn't been measured. In return the hall's far wall is there again
- **The far towers of Nine Dragon fade to their painted colours between 700 and 1,100 m,** the round one in the middle too. Their windows go with it
- **Some large buildings of the city still vanish from afar**
- **The first journey into the city by the menu still takes 6 to 10 seconds** until one can walk
- **After a jump the market's people can come a little late**
- **The city's phone file is the one of 55:** nothing of the new evening light is in it
- **From 340 m on some of the city's lit squares lie on beams and on the temple**
- **White flecks on Cratefall's lake on phones** are still there
- **Steep gullies can still hold somebody for some seconds,** one chance walk in twenty in the Village
- **On computers with little graphics memory Nine Dragon City stays the plainer one**
- **On computers with a middling amount of graphics memory a large shadow beside the city's arrival square is missing**
- **After a fast flight through the city detail can stay coarse for a while**
- **On the roofs of Brasscap's front and tower** people can still get stuck behind the washing
- **At the city's south border,** near its chute, two of 80 walks that press against it on purpose still fall out of the world (60.4: four), and one roof there has no way down
- **Nine Dragon City's houses still come late from afar,** as in 60.4; its better outlines are being checked
- **Two of Brasscap's ways end at the shooting booth's painted wall,** which is solid in the original too; one gets round both ends

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 29.6 s, 60 pictures a second) and in Safari (24.8 s, 57), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of thirteen places in high graphics beside those of 60.5: the same
- **Tests** of the page and of the streamer: 816 passed, 1 failed and is known: `a_smaller_picture_asks_for_fewer_tiles` (`crates/stream/tests/sharp.rs`). With the cure against ripples a picture drawn smaller saves only 4 % of the tiles, and the test wants 10. It counts only with `fewer` below 1, which is off in this release. The right test comes with a later release

## Not run before the release

- This very page on a real phone. Packed shapes alone did run on an iPhone 13 this afternoon, with another build: four visits by turns, no crash, 38 pictures a second packed and 37 plain
- All other Rust tests and the TypeScript tests on this code
- Frames per second with this very world, and memory beside 60.5. The page itself was measured against 60.5's on 60.5's world. Brasscap: 8.11 to 5.97 ms for a picture. The Village, on a quiet computer: 0.27 ms slower in the meadow, 0.21 at the start. Pine Hollow: 0.16 ms slower, with a little less detail (0.93 to 0.95 for 1.00). It goes out all the same, for what other places win
- Long walks, the page in every browser and size, who comes back after 60.5, the Mac app

## For those who work on it

- The page's build mark names 9c7a89cd. That commit isn't on GitHub; its content is the same to the byte as ec82b6c5d, which is
- The world's tool is newer than the page by one number: how long the engine's own shader text may be, 72 KiB instead of 64 (`crates/client/src/needs.rs`). Every budget that the page counts with stays the same. Its list of kinds keeps the mark of 60.5 (`SAME_KINDS` in `crates/client/build.rs`), for the page's own code writes the same list, byte for byte: proven on the worlds of 60.5 and 60.6
- The kit's check of zone shaders lacks `points.wgsl` since 60.4 and refuses sound zones. The cure comes with a later release
