# Release 48

**Draft.** Not online yet. What still has to be measured stands as OPEN.

Brasscap and Pine Hollow are cooked anew. The other eight zones, all heroes and the music are [45's](release-45.md).

## In

- **Brasscap's street has no dark bands any more,** and the wheel ruts run through. How high the road lies and how far it is to its
  middle stood in an ordinary colour picture, and packing blurred them. Both are exact pictures now. OPEN: that all their
  tiles find room on the card, 242 of 256 by reckoning
- **In Brasscap small plants, stones and mine things no longer throw a shadow,** as in the original room. Far rock is made of other
  triangles, as coarse as before
- **Pine Hollow:** OPEN, from whoever cooks it
- **What rides on a lift, a ferry or a train counts by where that is,** not as near all along its way. So less is loaded for things
  that are far off just now. OPEN: how much, on the card
- **A zone's colour tables lie in the shader itself,** not in each pixel's own memory. OPEN: the memory in Pine Hollow's wood, which was
  red in 47
- OPEN, not in yet: where not all copies of a thing find room, they stand a little less far, and none blinks
- OPEN, not in yet: the rest of the world fills the line better on a first visit
- **For whoever makes zones:** the cook names pictures that a shader reads as numbers and nobody marked. The kit refuses whole numbers
  over 2,048 on a point, which the file can't hold exactly. A cooked file says which switches the cook had, and `cook compare`
  refuses two files that were cooked with different ones

## In the world

- Loaded again by whoever comes back: Brasscap and Pine Hollow with their tables, the world file, the list of kinds and the
  ways of those who live there. OPEN: how many MB. About 88 with today's sizes, and as with every new zone file nobody needs
  all of it before flying
- The eight other zones and their tables stay on the disk of whoever has them
- The files' names end in `-48`. 47's names stay online for this one release, so a page of 47 that is still open goes on
- Three small files of the world, 0.4 MB, come under the new name though nothing in them changed
- `world.kinds` counts only a zone's own shader text from now on. So a change to the engine's shaders never makes it wrong again, as
  it did in 47

## How it was checked

- OPEN. The page's commit, the tests, the pictures beside 47, the walks in both zones, memory at the start and in the wood
- `publish.sh` now also runs `tables check` with the program of the page's own commit

## Known faults

- Brasscap: two ledges of 2 to 3 m in the canyon's walls can no longer be climbed; one still gets down from them. They are at
  (-128, -223, 151) and (-124, -71, -66). Their slope is almost exactly the steepest one can walk, 50 degrees, and the new cook
  tilts them by about 0.1
- Those of [release 47](release-47.md), but for `world.kinds`, which is right now. OPEN: whether the memory in the wood is, too
- Not in: Low for phones, and pages in two buffers. Both come with 49
