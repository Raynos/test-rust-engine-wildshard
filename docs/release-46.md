# Release 46

Built and checked on 26 December 2026, not yet online.

GitHub's page gets a button that leads to other people, and a phone that can't go on says why and leaves a report. Nothing
else is new: the ten zones, all heroes and the music are [45's](release-45.md).

## In

- **"Play with others"** stands in the menu under "Play". It leads to <https://rust-engine-test.wildshard.io>, the page where
  people see each other. Only GitHub's page has it. That one stays without people, and the other one has them anyway
- **Whoever's phone can't show the world reads why, in words for a phone.** On a Samsung with an Xclipse chip the page says that
  browsers can't use that chip yet, and that no setting helps. On other Android phones it says what to update. A browser that
  is too old for the page's scripts gets a sentence too, where nothing came before
- **A page that the phone's browser ends leaves a report,** in flight and while it loads. The next visit sends it and offers
  the details to copy. Up to 45 only a page that died while loading did that, and not if it came back at once
- **A report says more about the machine and nothing about the person:** the graphics chip's name, the real versions of
  Android and of the browser, and more of the card's limits. It never has the phone's model: older Android browsers name it
  in their line, and the page takes it out

## In the world

- Nothing changed. All 53 files of the world are 45's, byte for byte, and keep their names with `-45`. So whoever comes back
  loads no zone again
- 44.1's names go, as 45's notes said. Online there are 430 MB instead of 433
- The page itself is 2.6 KB larger

## How it was checked

- The files of the world were compared with 45's by their sums: 53 of 53 are the same. The tables that this commit works out are
  45's too. Between 45 and 46 no code that draws has changed: in the engine's part of the page, only what it tells about the card
- Tests on the page's own commit: 1,158 in Rust, 54 more on the graphics card and 555 in TypeScript
- Walks: 600 in each of the ten zones, with the same dice, on 45's walker and on this commit's. The counts of holes, falls and
  walkers held are the same in all ten
- One picture in each of the ten zones beside 45's, taken in the same run: only what moves by itself differs
- What a picture costs, taking turns with 45, at the village and in Pine Hollow's wood: disturbed runs, no difference seen, no
  clean number
- The button was seen and pressed at a computer's and at a phone's size, in Chrome and in Safari's engine: it leads to the
  other page, and that one has no such button
- Coming back after 45, once in Chrome and twice in Safari's engine: nothing of the world that was there came again but the
  list of kinds, 6.5 KB. What a hero needs comes when one is first met, so a hero's file, about 1.5 MB, can still follow
- Two browsers on the new server, on one Mac, see each other and each other's name, and each sees the other walk
- Played for 305 seconds in Chrome on the graphics card: walking in the Village, Sky Reach, Driftwood and Nalati, ten flights over
  a border, map and settings opened. No error, no warning, no file missing
- No real phone was used, and no two people on two networks

## Known faults

- Those of [release 45](release-45.md). What it promises there for 46 isn't in this release: far land that stays too coarse after
  a stop in full flight in Sky Reach, two of the ladders, the shore by the Trench, Signal Dunes' cliffs from afar, and the smaller
  record of the last pictures. All of it comes later
- The new words and reports for phones were only tried in tests that play the phone's part. No real phone was used
- While 46 goes online, a 45 page that is still open can't meet anybody new until it is loaded again
