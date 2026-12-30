# Release 60.7

Built and checked on 29 December 2026, not yet online.

Whoever is stuck gets free, and the Village runs as fast again as before [release 60.6](release-60.6.md).

## New for players

- **Getting unstuck:** whoever gets stuck in a gap in the rock now comes free by themselves, mostly within 15 seconds; walking is unchanged
- **The Village** runs as fast again as with 60.5
- **Whoever looks about a little** no longer loads what lies behind them for ever

## Loading again

- The page alone; the world stays. Loaded in all: a computer 796.7 MB, a phone 627.6, all files 905.4, as before

## Going online

- The people's server is started anew, together with the page. **Whoever has 60.6 open is asked to load the page again** and comes back to the same spot
- The way back is 60.6, page, server and world together

## Known

- **Names over heads and the "E" hints in Nine Dragon City** get coarser along with the picture where the market is fullest. A cure is built, not yet proven
- **One of the residents' places in Sky Reach,** at the east gate, still can't be reached
- **The city's railings are solid on computers only.** The phones' city stays as it is, so one can still run through its railings there
- **On phones and small computers 41 drawn pieces of floor in the city don't hold a person,** counted anew today. One spot lies on a main way, between The Dyers Hall and The Tower Stair, the others 3 to 8 m off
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
- **In the river bed below the city** one can't climb out by oneself; whoever tries is led out after a while
- **In a very fast flight through the city,** about 90 m a second, a row of houses can vanish for a moment. It was already so with 58; the cause isn't known yet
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

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 28.4 s, 60 pictures a second) and in Safari (26.6 s, 61), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of thirteen places in high graphics beside those of 60.6: the same
- **Frames per second** on a quiet computer, this page beside 60.5's on 60.5's world, three rounds by turns: the Village's meadow 9.97 ms for a picture against 9.94, the start 8.14 against 8.12, level. 60.6 was 0.27 and 0.21 ms slower. Pine Hollow wasn't measured again
- **Walking:** runs against walls with this walker and with the one before: 1,028 in Sky Reach, 1,080 over the other zones, 5,923 in Nine Dragon City and 2,140 in Pine Hollow. No place differs, and nobody is put back who isn't stuck. Not counted: lifts and moving parts, the seventeen small zones, and outside Sky Reach what comes after somebody was put back for the first time
- **Tests,** each with the code it ran on. On this release's own code: the page's (597 passed), the streamer's (221 passed). On the cure for the Village alone: the drawing's, green. With this very walker, in the tree of the next pages: the physics', green

## Not run before the release

- This page on a real phone
- All other Rust tests and the TypeScript tests on this code
- Memory beside 60.6, long walks, the page in every browser and size, the Mac app

## For those who work on it

- The world's air costs a zone nothing in its shaders any more if the zone doesn't use it: the text is left out when the shader is made
- "Every second picture from the lists of the one before" isn't in this release: its gain in walking isn't shown yet
