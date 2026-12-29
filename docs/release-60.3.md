# Release 60.3

Built and checked on 29 December 2026, not yet online.

The city's night market runs faster on computers, the residents find their way better, and nobody stays in a pit, on top of [release 60.2](release-60.2.md).

## New for players

- **The night market in Nine Dragon City runs faster on computers:** where one arrives 94 pictures a second instead of 84, at the fullest spot 92 instead of 68. For that the picture may get smaller there than anywhere else, down to 0.58 of its width and height where it was measured; elsewhere in the city it stays at 0.70. Phones stay as they are
- **Whoever falls into a pit without a way out** is put back where they stood before, a step from the edge
- **Mossgate's lift** takes everybody along: 64 rides in each of three rounds and none went wrong, before it was one to three
- **The residents**
  - ride round water that is too deep for a horse, and go on foot where there is no other way
  - wait in a lift that has stopped, and leave a lift alone that has only one stop
  - who goes to and fro no longer comes to a stand after a while
  - in Sky Reach they take the wind from the west gate into the town, and nobody runs off the bridge there any more

## Loading again

- The page, and three small lists of the world. No zone's file changes. The weight is as with 60.2: 797.0 MB for computers, 628.8 for phones, 905.7 all files together

## Going online

- The people's server is started anew, together with the page. Both reckon walking and climbing in a new way, so **whoever has 60.2 open is asked to load the page again** and comes back to the same spot
- The way back is 60.2, page, server and world together

## Known

- **Names over heads and the "E" hints in Nine Dragon City** get coarser along with the picture where the market is fullest. A cure is built, not yet proven
- **One of the residents' places in Sky Reach,** at the east gate, still can't be reached
- **The city's railings are solid on computers only.** The phones' city stays as it is, so one can still run through its railings there
- **Six lengths of railing at the city's south gate** are still drawn while one walks through them, until the city is built anew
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
- **From about 1,100 m on the city's outer wall is as pale as before,** and turns dark as one comes nearer, down to 700 m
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

## For those who work on it

- A zone can say how steep one walks there: `zone.steepest(degrees)`, 30 to 70. Without it 50, as before. No zone says it yet
- The cook has `calm=<name>:<metres>`: a shape that is named keeps its long edges. Not used yet
- A zone's traits can hold `least 0.55`: how small a computer's picture may get there
- Main now has the sources of the Signal Dunes and the Village that are online since 60.2

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 24.4 s, 60 pictures a second) and in Safari (25.0 s, 58), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of the ten zones and three small ones in high graphics beside those of 60.2: the same. In Pine Hollow, Nalati and Cratefall the card draws fewer triangles for them, 0.33 million instead of 2.92 in Pine Hollow
- **Tests:** each part's own Rust tests are green: page 567 and 576, graphics 121, files 59, walking, residents and cook; the kit's 310 as well
- **The night market** was measured on this computer, old and new by turns with the same people. The page beside it was 59.1's; on 60.1's nothing was measured again

## Not run before the release

- Nothing was looked at on a phone
- All Rust tests in one go on the joined code
- The residents in the finished world: they were tried zone by zone, in Sky Reach with 26 of 26 walks
- Long walks, the page in every browser and size, who comes back after 60.2, the Mac app
