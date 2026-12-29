# Release 60.5

Built and checked on 29 December 2026, not yet online.

Nine Dragon City gets a better file, and detail comes back faster after a jump, on top of [release 60.4](release-60.4.md).

## New for players

- **After a jump into Nine Dragon City, on computers with a large graphics card,** near things start sharp again. With 60.4 they started at the coarsest there is, because the packed store looked like a small one
- **Nine Dragon City on computers:** walls of stone show real stone near by, at Foundry, Sparrow Town and Kite Makers, in place of the old grain. What stands along the ways can be walked against now, and every main way arrives (162 of 162, before 161). Of 600 chance walks one ends inside something, before it was five. Its shaders ask for fewer pictures that they don't need

## Loading again

- The page, and the file of Nine Dragon City for computers. Loaded in all: a computer 796.7 MB, a phone 627.6, all files 905.4, the same as 60.4 to a hundredth of a MB

## Going online

- The people's server is started anew, together with the page. Whoever has 60.4 open can stay, and both meet
- The way back is 60.4, page, server and world together

## Known

- **Names over heads and the "E" hints in Nine Dragon City** get coarser along with the picture where the market is fullest. A cure is built, not yet proven
- **One of the residents' places in Sky Reach,** at the east gate, still can't be reached
- **The city's railings are solid on computers only.** The phones' city stays as it is, so one can still run through its railings there
- **The Village's far meadows** are still too yellow, a little less than before. On phones in low graphics a few thin posts of the fence at its vegetable bed show from above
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

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 25.9 s, 60 pictures a second) and in Safari (25.7 s, 58), without an error; music plays at the start and after a border; two players see each other and one is alone again when the other goes
- **Pictures** of thirteen places in high graphics beside those of 60.4: the same
- **One jump into the city,** 150 m up, 60.4 beside 60.5 on 60.4's world, one run each: after 2 s 23 percent of full detail instead of 3, 60 percent after 19 s instead of 24. The last three percent took longer in this run, 53 s instead of 38
- **Tests** of the page and of the streamer on this very code: 802 passed, 0 failed

## Not run before the release

- Nothing was looked at on a phone. Phones keep plain shapes, as in 60.4
- All other Rust tests and the TypeScript tests on this code
- Frames per second and memory of this very page beside 60.4
- Long walks, the page in every browser and size, who comes back after 60.4, the Mac app

## For those who work on it

- A release's conf may name its own limit for GitHub Pages: `SITE_MB`, 950 without a word (`tools/pages/prepare.ts`)
- The streamer is told how much a store holds, not only how many rooms it has: `Brain::holds_as_much_as`
