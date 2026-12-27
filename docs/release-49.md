# Release 49

**Not online yet.** What still has to be measured stands as OPEN.

All ten zone files are [48's](release-48.md), byte for byte, and so are the heroes and the music.

## In

- **Low graphics, for phones.** The menu has Low, High and Custom, and a phone starts with Low by itself. One sample a pixel with
  the edges smoothed afterwards, no shadow of the sun, plainer ground, plants full only a third as far out, and at most 60 pictures a second.
  The world's buffers have sizes of their own there, and where a card binds less than all of them take, they lie in two.
  [How it works, and what stops which phone](low.md)
  - An iPhone 13, hot, flew for three minutes with 57 to 61 pictures a second in Pine Hollow, Sky Reach and Brasscap and 46 to 57
    over the Village, and its page took at most 840 MB. That was with the world drawn for every second picture only, which is NOT in.
    In fast flight detail is coarser since then, which brought the Village on a lap from 59 to 62
  - **No Android phone has drawn it yet**
- **On iPhones and iPads a helper makes the shaders,** so the picture no longer stands still for them. An iPhone 13 flew 9 s after
  a first visit began, and 57 s without the helper. When it is hot it still stutters on a first visit. Safari on a Mac makes its shaders
  itself, as in 48: in the one visit that was tried there, all was sharp far later with the helper
- **A first visit fills the line better.** What lies ahead comes in larger pieces, and little of it until the picture is sharp. On a
  simulated line of 66 Mbit/s with 50 ms, middle of six pairs in turns: "Fly early" comes after 4.7 s and not 5.1, the picture is sharp
  after 23.8 s and not 27.7, and all is there after 53.3 s and not 57.7. From the real line there is no number yet: our own
  transfers disturbed those runs. Low graphics in Safari's engine load as in 48
- **At rest the page writes and asks less.** Plants and lamps that haven't changed aren't sent to the card again: in the Village that
  were 87 KB and 71 writes in each picture
- **The zones' tables are leaner:** 12.1 MB for all ten, and 16.7 before
- **A computer whose card isn't Apple's starts with middle buffers.** The browser tells the computer's memory and not the card's,
  so a card with 4 GB would have got 1.4 GB of buffers
- **For whoever makes zones:** `cook floor` makes the picture of a zone's floors that the low graphics show. It refuses a pack whose
  floors aren't the zone's

## In the world

- Loaded again by whoever comes back: the tables of all ten zones and the list of kinds, 3.3 MB, and the page itself. No zone
- New are ten pictures of floors, 2.1 MB each. Only the low graphics load them, once one can fly, and only for the four nearest zones.
  Each knows the zone file it was made for, and the page refuses another's
- The files' names end in `-49`. 48's names stay online for this one release, so a page of 48 that is still open goes on
- Five small files of the world, 1.0 MB, come under the new name though nothing in them changed. OPEN: whether anybody loads them again

## How it was checked

- Page and server are of `d3a36abf`. What came after it changes only the Mac app, notes and the tools that check a release
- Tests on that commit: 1,209 in Rust, 56 more on the graphics card, and 86 files of them in TypeScript. None failed
- OPEN: lints, pictures, play, coming back, weight, app

## Known faults

- Those of release 48, but for the weighing: the page online is weighed with all of its own files now
- Pine Hollow: the cleft at the pond's cliff (-75.6, -0.2, 136.2) still holds you, as in 48. A jump helps from most places, F always. A
  first cure held nobody any more but didn't look good
