# Release 49

Built and checked on 27 December 2026, not yet online.

Pine Hollow is cooked anew. The other nine zones, all heroes and the music are [48's](release-48.md), byte for byte.

## In

- **Low graphics, for phones.** The menu has Low, High and Custom, and a phone starts with Low by itself. One sample a pixel with
  the edges smoothed afterwards, no shadow of the sun, plainer ground, plants full only a third as far out, and at most 60 pictures a second.
  The world's buffers have sizes of their own there, and where a card binds less than all of them take, they lie in two.
  [How it works, and what stops which phone](low.md)
  - It has about 40 pictures a second on an iPhone 13 that has been working for hours: 40.5, 38.0 and 44.1 in three minutes straight.
    99 of 100 pictures came within 76 ms, the longest wait was 204 ms, and the page took at most 903 MB
  - 48, its own page and world, on the same iPhone 13: four visits played to the end, each ended for its memory after 17 to 63 s; it
    stands at 1,300 to 1,340 MB as soon as one can fly
  - What the next step may bring: with the world drawn for every second picture only, which is NOT in, the same phone had 57 to 61 in
    Pine Hollow, Sky Reach and Brasscap and 46 to 57 over the Village
  - **No Android phone has drawn it yet**
- **On iPhones and iPads a helper makes the shaders,** so the picture no longer stands still for them. An iPhone 13 flew 9 s after
  a first visit began, and 57 s without the helper. When it is hot it still stutters on a first visit. Safari on a Mac makes its shaders
  itself, as in 48: in the one visit that was tried there, all was sharp far later with the helper
- **An iPhone's page that is loaded again takes a new process each third time.** Safari goes on in the same one, and 80 to 90 MB of each
  page before stay in it. Now the third time goes by a small page in between. On an iPhone 13 in Low, all in one tab:
  - With it, ten loads and none ended. The 4th, 7th and 10th went by the small page, and each took a new process. The page took at most
    1,235 MB, and 793 to 861 after such a trip. iOS allows 1,536
  - The same build without it: the eighth load was ended for its memory. The page had grown from 775 to 1,332 MB, with peaks up to 1,594
  - The trip isn't slower: one can fly 8.6 to 14.6 s after the click, and after 14 to 18 s without it. Only the loading picture comes
    later, after 3.1 to 6.0 s and not 1.1 to 3.0
- **An upright phone loads its own part of the start picture,** 89 KB in place of 162, and unpacked it holds 7 MB and not 15
- **A first visit fills the line better.** What lies ahead comes in larger pieces, and little of it until the picture is sharp. On a
  simulated line of 66 Mbit/s with 50 ms, middle of six pairs in turns: "Fly early" comes after 4.7 s and not 5.1, the picture is sharp
  after 23.8 s and not 27.7, and all is there after 53.3 s and not 57.7. From the real line there is no number yet: our own
  transfers disturbed those runs. Low graphics in Safari's engine load as in 48
- **In Pine Hollow nobody is held behind the cliff at the pond any more.** Rubble lies in the cleft there. 29 places held whoever
  fell in, now none does. On foot 608,422 places are reached, before 608,222
- **On iPhones and iPads the menu offers Low and Custom, and not High.** Custom goes without the zones' own shaders there. In one of ten
  late visits in High an iPhone 13's page grew by 33 MB a second until iOS ended it. High is to come back in 50. What was made for it is
  in, and helps every change of graphics on a phone:
  - The old page first gives its memory back, and the next one starts in a process of its own. Without that, 1 of 3 pages ended while
    High was starting, and 2 of 5 before High took less. For about half a minute after the first visit that follows 48, the change
    still goes without it
  - An old page that ends while it stops its engine no longer counts as one that died, which gave the next one smaller buffers. On the
    phone it ended so once, before this was in, and in none of five changes since. So that a page which crashes there is forgiven stands
    on a page test alone. In Chrome with the real engine, where no page crashed, the same change made smaller buffers before and doesn't
    now
- **At rest the page writes and asks less.** Plants and lamps that haven't changed aren't sent to the card again: in the Village that
  were 87 KB and 71 writes in each picture
- **The zones' tables are leaner:** 12.1 MB for all ten, and 16.7 before
- **A computer whose card isn't Apple's starts with middle buffers.** The browser tells the computer's memory and not the card's,
  so a card with 4 GB would have got 1.4 GB of buffers
- **For whoever makes zones:** `cook floor` makes the picture of a zone's floors that the low graphics show. It refuses a pack whose
  floors aren't the zone's

## In the world

- Loaded again by whoever comes back: 43.0 MB of the world and the page itself. Pine Hollow is 38.6 MB of it, the tables of all ten
  zones are 3.3 MB, and six small files of the world 1.0 MB. Three of those six have the same bytes as before, 0.4 MB, but a new name
- New are ten pictures of floors, 2.1 MB each. Only the low graphics load them, once one can fly, and only for the four nearest zones.
  Each knows the zone file it was made for, and the page refuses another's
- The files' names end in `-49`. 48's names stay online for this one release, so a page of 48 that is still open goes on

## How it was checked

- **Page, server and app are of `06da2cd4`.** Its engine is the same, byte for byte, as that of `c193b420`, and only the page around it changed
  after that: menu, loading screen and service worker. So what needs the graphics card and a computer ran on `c193b420`
- **Tests:** 1,155 of Rust, 56 of the graphics crate and 3 with real zones on `c193b420`; TypeScript on `06da2cd4`; 56 on the graphics card on
  `d3a36abf`, and nothing in `crates/gpu` changed after it. Both lints are clean
- **Play:** five minutes through several zones, two people who meet, 48 and 49 together, the button, coming back from 48 in Chrome and
  Safari's engine
- **Pictures:** ten zones near and far beside 48, on 48's zones and on the new ones, with BC7 and with middle buffers. All these gates are
  red, and each place that differs was looked at: Pine Hollow's new trees, and the states and shadow edges that 48 shows as well
- **Walks:** 600 in each zone, nine the same as in 48. In Pine Hollow one walk was held, in 1,800 one in either release
- **From 48 to 49 and back** with 48's service worker, in both engines, as at GitHub and as on the people's page
- **An iPhone 13:** Low, High and the change between them. **No Android phone**
- **Coming back, in Chrome, Firefox and Safari's engine:** right, also from 48's page and back to it
- **Memory beside 48, in turns, the part outside the corners:** at the start 2,261 MB and 48 had 2,259, in Pine Hollow's wood 2,207 and 2,206
- **The trial of publishing** went through whole. The one before it found the start picture coming twice, and that is mended

## Known faults

- Those of release 48, but for two: the cleft in Pine Hollow is closed, and the page online is weighed with all of its own files now
- **On an iPhone the page sometimes grows without end.** In High once in ten late visits, by 33 MB a second until iOS ended the page. In Low
  once in 166 visits of 15 s and more, 330 minutes in all, by 16 MB a second for at least 20 s. Nobody knows the cause. The numbers
  would fit if about every second picture of the canvas were kept
- **Safari's process for graphics isn't helped by the new process.** Over the same loads it lay between 103 and 230 MB with it, and between 99
  and 215 without it. iOS allows it 300, and in another round it came to 265
