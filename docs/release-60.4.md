# Release 60.4

Built and checked on 29 December 2026, not yet online.

The game needs less memory and Brasscap's contests stand, on top of [release 60.3](release-60.3.md).

## New for players

- **Less memory on computers with a large graphics card**
  - The shapes of the world lie packed on the graphics card, every point exactly as before. The largest store is 635 MB instead of 1,016 (reckoned from its size) and holds as many shapes
  - What was loaded gives its memory back as soon as it is on the card: before PLAY about 90 MB less in Pine Hollow and 160 MB less in the city. The clouds keep about 6 MB there instead of 42
- **Phones, and computers with little graphics memory,** keep their shapes as they were: on small computers the packed world stayed coarse from high up, and on a real iPhone it ran safely but slower. What was loaded gives its memory back there too, not measured on a phone
- **Nine Dragon City from outside:** its outer walls keep their dark look from afar, where they turned pale. **Inside,** First Station has its door lamps, all four gates are open on foot, the balcony over the stair from Bird Market to Sparrow Town holds, one more railing does, and both deep pits are shut. All this on computers
- **Brasscap's contests stand:** flags, lanes, lanterns, bottles, kegs and the shooting booth. Its signs have words on phones too, the cliffs' glaring yellow and violet patches are calmer, and nobody sticks on the stairs at the saloon and the halt any more
- **On Mossgate's lift and other shuttles** whoever stands at the edge steps aside for a post instead of being brushed off
- **Where not all pictures of a place fit into the store,** sharpness gives way evenly, instead of single things staying blurred for good

## Loading again

- The page, and the files of Brasscap and Nine Dragon City for computers. About 303 MB of them for computers, 73 for phones, of which a visit loads what it comes near. All together it is no heavier than 60.3: 796.7 MB for computers instead of 797.0, 627.6 for phones instead of 628.8, 905.4 for all files instead of 905.7

## Going online

- The people's server is started anew, together with the page. **Whoever has 60.3 open is asked to load the page again** and comes back to the same spot
- The way back is 60.3, page, server and world together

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
- **At the chute on the city's south border** three to five chance walks in a hundred still fall out of the world, before it was sixteen to twenty-one; and one roof there has no way down
- **Two of Brasscap's ways end at the shooting booth's painted wall,** which is solid in the original too; one gets round both ends

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 24.9 s, 60 pictures a second) and in Safari (26.6 s, 58), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of the ten zones and three small ones in high graphics beside those of 60.3: the same
- **Tests** ran one commit before the last two small ones: Rust 1,704 passed and one failed, for a zone's name in a comment, which is mended in 60.6; graphics 122 passed. The world's 31 files fit this page's programs, and all borders are shut

## Not run before the release

- Nothing was looked at on a phone
- The TypeScript tests of this commit, and the Rust tests of its last two commits. For those two there are only the smoke and the pictures above. The strict style check (clippy) finds 14 matters of style
- Frames per second and memory of this very page beside 60.3
- Long walks, the page in every browser and size, who comes back after 60.3, the Mac app

## For those who work on it

- `?tight=0` turns the packing off, `?gives=0` the giving back. `?tight=1` packs on phones and small computers too
- The kit gives a zone its room's unseen walls back, and leaves out faces that nobody can see: `packages/sdk/README.md`
