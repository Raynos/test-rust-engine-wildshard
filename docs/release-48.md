# Release 48

Built and checked on 27 December 2026, not yet online.

Brasscap and Pine Hollow are cooked anew. The other eight zones, all heroes and the music are [45's](release-45.md).

## In

- **Brasscap's street has no dark bands any more,** and the wheel ruts run through. How high the road lies and how far it is to its
  middle stood in an ordinary colour picture, and packing blurred them. Both are exact pictures now. By reckoning they
  take 242 of the 256 places on the card. In all ten zones, each alone and in the world, none was turned away
- **In Brasscap small plants, stones and mine things no longer throw a shadow,** as in the original room. Far rock is made of other
  triangles, as coarse as before
- **Pine Hollow's conifers have sprays cut to their leaf.** Half of each card was empty, and was painted and thrown away. No spray is
  missing. The wood looks as before; close up, single sprays bend a little differently in the wind. Page and zones together,
  the view of the wood costs 12.44 million clocks of the graphics card, and 12.76 with 47 (three pairs: 0.30, 0.28 and 0.41 less)
- **Brasscap's street costs less to draw,** seen along its length: 9.50 million clocks and not 10.59, by the new zone file alone
- **What rides on a lift, a ferry or a train counts by where that is,** not as near all along its way. So less is loaded for things
  that are far off just now. How much less, nobody has measured
- **A zone's colour tables lie in the shader itself,** not in each pixel's own memory. By that alone the view along
  Brasscap's street costs 9.15 million clocks and not 10.28; the wood costs the same. Nobody has measured this gain and the new zone file's together.
  And the memory that was red in 47 is right again, see below
- **Where not all copies of a thing find room, they stand a little less far, and none blinks.** And only copies that may show take a
  place: at most 26,000 in Sky Reach and not 97,000. It is at most about a tenth of a millisecond dearer, three runs can't tell it
  from nothing
- **For whoever makes zones:** the cook names pictures that a shader reads as numbers and nobody marked. The kit refuses whole numbers
  over 2,048 on a point, which the file can't hold exactly. A cooked file says which switches the cook had, and `cook compare`
  refuses two files that were cooked with different ones
- **In Pine Hollow one can no longer walk into the cliffs from behind:** their rock has two sides now

## In the world

- Loaded again by whoever comes back: Brasscap and Pine Hollow with their tables, the world file, the list of kinds and the
  ways of those who live there, 87.4 MB in all. As with every new zone file, nobody needs all of it before flying
- The eight other zones and their tables stay on the disk of whoever has them
- The files' names end in `-48`. 47's names stay online for this one release, so a page of 47 that is still open goes on
- Two small files of the world, 0.3 MB, come under the new name though nothing in them changed
- `world.kinds` counts only a zone's own shader text from now on. So a change to the engine's shaders never makes it wrong again, as
  it did in 47

## How it was checked

- Page, server and app are of `5cbad090`. What came after it changes only notes and the tools that check a release
- Tests on that commit: 1,187 in Rust, 56 more on the graphics card, and 85 files of them in TypeScript. None failed
- Walks: 1,800 in each of the two new zones with the same dice as before. Neither is worse than online.
- Pine Hollow's ways on foot, old file and new: 471,097 places are reached with the old one and 472,562 with the new one. 219 spots are
  shut, all but one step at the cliffs, and no hall, stair, deck or bridge of the mines is among them. 1,546 single places at the
  edge of something were only counted, not walked
- What the engine changes in the picture: ten zones, each from near and from far, and Pine Hollow's wood, beside 47, both on 47's
  zones, with clock and wind held. Ten zones and the wood differ by at most 0.011 % of the dots. In Signal Dunes that is a spot in which
  47 differs from itself just as much
- With the new zones Brasscap differs by 16 to 18 % of the dots, Pine Hollow by 2 to 40 % and the wood by 39 %, as they should. Wherever
  one of the two stands in the distance it shows as well, most in Sky Reach with 2 to 4 %. The differing dots were painted red and looked at:
  in the other eight zones they all lie on those two
- With middle pools, near and on 47's zones: the same but for Sky Reach, 0.7 %. There far trees are drawn finer than with 47, since
  hidden copies take no place any more
- All ten zones and the wood drawn with BC7 on the Mac's card, and looked at: nothing missing, no wrong colour
- Memory at the start, beside 47 and in turns, each page with its own world: the part outside the corners is 2,261 MB and was 2,379
- Memory in Pine Hollow's wood, in the same way: 2,201 MB and not 2,331. 46 had 2,195
- Played for 310 seconds in Chrome on the graphics card, on foot and in flight over the borders, map and settings opened. No error, no
  warning, no file missing
- Whoever comes back from 47, in Chrome and in Safari's engine, loads again only what stands above, and nothing on the next visit but the
  list of kinds, 7 KB
- "Play with others" was pressed at a computer's and at a phone's size, in Chrome and in Safari's engine
- Two browsers on the new server, on one Mac, see each other and each sees the other walk. So do a page of 47 and one of 48 together
- `publish.sh`, uploading nothing: the menu in three browsers, who comes back from 47, every zone against its source, tables and
  kinds, "Fly early" in Chrome and in Safari's engine, every zone alone and in the world, and the weight beside 47
- `publish.sh` now also runs `tables check` with the program of the page's own commit. And it compares with the page that is online on
  that page's own zones: on the new ones that page leaves out Brasscap and Pine Hollow, and looks lighter than it is
- The Mac app: both halves are in it and make the same list of the world's files; its 40 tests pass

## Known faults

- Brasscap: two ledges of 2 to 3 m in the canyon's walls can no longer be climbed; one still gets down from them. They are at
  (-128, -223, 151) and (-124, -71, -66). Their slope is almost exactly the steepest one can walk, 50 degrees, and the new cook
  tilts them by about 0.1
- Those of [release 47](release-47.md), but for two that are cured: `world.kinds` is right, and the memory in the wood is back to 46's
- For us: when `publish.sh` weighs, the page online gets its own zones, but not the tables of those two that changed. It works them out
  itself and looks about 100 MB lighter than it is. 48 passed even so. The numbers above come from a weighing with all of 47's files
- Pine Hollow: the cleft at the pond's cliff (-75.6, -0.2, 136.2) holds you in more places than before, 29 and not 1. A jump helps from
  most, F always. 49 is to close it
- Pine Hollow is not proven to reach 120 pictures a second: its wood costs 12.44 million clocks, and 12.4 would be the most
- Not in: Low for phones, pages in two buffers, and the first visit that fills the line better. They come with 49
