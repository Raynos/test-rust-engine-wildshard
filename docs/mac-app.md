# The Mac app

`crates/app` is the engine without a browser, as `Wildshard.app`. The same engine
draws the same world as in the page, and the menu has the page's words, colours
and order.

    crates/app/mac/bundle.sh DATA Wildshard.app [VERSION]

builds it: the program, the icon, and the world (about 440 MB) inside. `MUSIC`
names the folder of the music if that lies apart, and `PEOPLE_SERVER` the server
where one meets others. It is signed for the Mac it was
made on. For others it needs a Developer ID (`SIGN`), which only the owner can
give.

The program holds two parts, for Apple chips and for Intel, so building it needs
`rustup target add aarch64-apple-darwin x86_64-apple-darwin`. On a Mac whose card
has its own memory, the start size goes by that. No Intel Mac has run it yet:
under Rosetta, on an Apple chip, the Intel part drew all ten zones with BC7.

## How it is made

- **The world lies in the .app** and is read from there. A start needs no line,
  and nothing is stored a second time.
- **A newer world** is a folder with a `files.json`: size and checksum of each
  file, and which engine it fits. `Wildshard --update FROM` gets only the files
  that differ, goes on after a break, and checks each. The next start takes them,
  or the world in the .app if anything is wrong with them. No address is built in.
- **What it remembers** (place, view, way, hero, name, window, settings) is
  written every 5 s and at the end, always as a whole file:
  `~/Library/Application Support/Wildshard/saved.json`.
- **The menu lies on a sheet of glass** before the picture, with a device of its
  own. It is there before the engine is, and stays when the engine has lost the
  card. In flight the sheet is hidden. The small map, the numbers and the notes
  are painted into the engine's own picture.
- **Other people** through the server that the app was built for
  (`PEOPLE_SERVER`), or that `--people` names. Without either it asks only its own
  Mac (127.0.0.1:8200). It starts without waiting for an answer.
- **Quitting takes a second at most** (`quit.rs`), whatever hangs: first what it
  remembers is written, then the card gets 200 ms, then the program ends. The
  window's button, the menu, Cmd-Q and the Dock all go this one way.
- **Who lives here.** Without a server twenty inhabitants, as in the page, on a
  thread of their own and without any network (`village.rs`).
- **After a lost card** that the engine can't mend itself, a new engine begins
  where one was. So it is when the engine waits 30 s for a new card. After the
  fourth time in a minute, or in ten if it had to wait, it says so, with a report
  to copy. The report goes nowhere by itself.

- **The whole picture as long as the card keeps up.** A card with little to do
  goes slower to save power, so its milliseconds don't say how much more it could
  do. The app counts the beats of the screen that got no picture because three
  were still at the card. Only when that goes on for more than 3 s does the
  picture get smaller, and it is whole again at once if that didn't help. Later a
  larger one is tried (`client/src/fit.rs`, `beat`). The page still goes by its aim
  of 6 ms, with up to four pictures at the card.
- **No line at the card.** If most pictures of a second waited longer than 1.6
  beats, only two may be there in the next one, so keys are felt at once.
- **Reading the own disk is free.** The page stops loading when far too much was
  downloaded. The app counts what it reads, and never stops.
- **What lies over the picture outlives the card.** The small map and the text
  are kept whole beside the canvas, and a new card gets all of it at once.

## What it can do and the page can't

- **The screen's own beat.** The page draws when the browser asks. The app hears
  each beat of the screen on a thread of its own, draws one picture for it, and
  moves the world by the even time between two beats. It counts the pictures that
  were really shown (`shown`).
- **A thread that goes first.** Drawing and the beat run at the highest class of
  the system, and in full screen the Mac's Game Mode puts them before all else.
- **Metal without a step between.** No second process that checks and passes on
  every command.
- **Loading beside drawing.** Loaders write straight into memory that the card
  reads. The page has to pass everything through the drawing worker's memory.
- **Larger pools.** No limit of a browser on one buffer or on all of them.

Two were chosen: the beat with its fast thread, and loading taken off the drawing
thread. Loading keeps its promise: in ten minutes of flight it took 0.007 ms of a
picture, 0.24 at most. The beat alone doesn't make the flight smooth, see "In a
real window".

**Between the screen's thread and the drawing thread** no lock may be held while
the other one is rung. `Canvas::beat` once did that, and the drawing thread looked
at the beat while it held its own post: each waited for the other, the picture
froze for good, and the app didn't quit. Now the beat lets go before it rings
(`card.rs`), and a test sends 200,000 beats against a drawing thread. Only a run
with a screen can meet this fault, or that test.

## Loading beside drawing

- **Loaders do the work.** They read, unpack, read what stands before the pages,
  and lay the bytes into buffers that the card can read (`stand::hand::Load`).
  Files, pictures and lists of heroes are read by three more threads
  (`stand::aside`). Between threads things go as they are, without packing.
- **The drawing thread only takes finished pieces**: at most 1.5 ms of a picture
  (`client/src/budget.rs`). The first piece always goes, so loading never stops,
  and one large piece can take longer. The rest waits in its order (`came.rs`).
- **The streamer asks for fewer copies** when they turn out to be slow.
- **A zone that is let go** while it loads gives its bytes back at once. If its
  tables had not been begun, they never are.
- **After a lost card** nothing of the old one is taken: every answer carries the
  number of its card, and the old buffers go with it.
- **At most 96 MB** of such buffers. What finds no place goes the old way.

`say` prints what loading took of a picture, and how often it was over its limit.
Under it stands each sort of piece, the one with the longest first: opening the
tables or the shaders of a zone is one piece. If one is over the limit, it has to
be cut further.

The page does as before: there the limit is off.

## Switches in the shaders

WGSL's `override` lets a pipeline set a value in a finished shader. wgpu 31 refuses
some correct shaders once there is one in them, with "ExpressionAlreadyInScope": a
`let` that holds a vector of plain numbers, read by its parts, is enough. So
`crates/stand` writes the values into the text first (`settled` in `card.rs`), and
wgpu never sees an `override`. A shader that fails says nothing to the player: its
things have the baked look. `say` counts them.

## What the page has, and the app

Gone through on the code of both, point by point. Which of it was looked at, and
how, stands in [DONE.md](DONE.md) under "Mac app".

| The page                                   | The app                       |
|--------------------------------------------|-------------------------------|
| Heroes, water, rides, board, gliding,      | The same engine, the same     |
| lifts, winds, crates, bots, names, waving  | files, the same keys          |
| Menu, cards, travel, "Fly by itself",      | The same words and order; a   |
| controls, settings, credits                | test compares the words       |
| "Detail is coming"                         | The same                      |
| Small map, big map, number of people       | The same                      |
| Inhabitants when there is no server        | The same twenty               |
| Why a key changed nothing, what one waits  | The same lines                |
| for                                        |                               |
| Black while the air carries one through    | The same, in the same time    |
| rock                                       |                               |
| Numbers in the corner                      | The same, without the         |
|                                            | browser's own memory          |
| Music, quieter behind the menu             | The same                      |
| Meets others, and comes back to them.      | The same, at the server it was|
| Says when the server lets nobody in        | built for. For another release|
|                                            | "update to see others"        |
| Takes less of the card after losses, and   | The same. After a start that  |
| knows that the next time                   | died only the second time     |
| Loads itself again when pictures stop      | Says so after 20 s, and "Start|
|                                            | again" is a new process       |
| The loading screen's long table            | Left out: files come from the |
|                                            | disk. After 60 s without      |
|                                            | anything new it says so       |
| Benchmark, touch, "Saved world"            | Left out                      |

**Still missing**

- **News of a newer world.** `--update` gets it, but nobody is told that there is
  one. That needs an address, which the owner has to name.
- **A meeting over the internet.** The app can ask a server elsewhere, but it has
  met others only through one on its own Mac.
- **A signature for other Macs,** and a start on any other Mac.
- **Smooth flight, and Chrome's speed:** see "In a real window".

## What it changes for the page

The page is built from the same `crates/client` and `crates/gpu`, so its .wasm has
other bytes with the app than without it. Of `web` only `loading.js` is
changed. `crates/net` and `crates/physics` are untouched, and so is the number that a page and its server share. To look at
before a release:

- **Loading goes through queues** (`came.rs`, `Later` in `world/seated.rs`). For
  the page the limit is endless (`budget::MS`), so all that has come is still taken
  in the same picture. A seat that is asked for and given up before it was filled
  is no longer filled.
- **Small files are read when they come** (winds, water, moves, heroes), and not
  when they are first used. It is the same worker, a little earlier.
- **What stands before the pages of an answer** is read in `ready.rs`, by the
  same code as before.
- **A piece of a file that stays damaged is said** (`unread` in `fetcher.rs` and
  `web/loading.js`). Before, only the browser's console had it. The panel is the
  one that says that a file is gone. The app has the same words.
- **`Now::Pitch` is new**, at the end of its list, so the others keep their
  numbers.
- The beat of the screen, two pictures at the card, reading without counting and
  `?at=` (where one starts) are for the app alone.

## How each point is proven

Out of sight means steps with `--play`, drawn into a picture. `--menu` begins
them at the menu and shows all that a player sees. `--rate 120` draws as often
as a screen with 120 pictures a second would ask for, but no beat of a real screen
comes. `--ghost` is a real window that nobody sees and that takes neither mouse nor
keyboard. `--seen` is one that everybody sees, and it goes by the steps.

| What                      | Proof                                       |
|---------------------------|---------------------------------------------|
| Starts by a double click  | With the network off                        |
| Remembers                 | Five places, once after a crash             |
| Heroes, rides, water,     | The page's own film beside the app's        |
| lifts, gliding, board     |                                             |
| Other people              | App and tab see each other wave             |
| Menu, map, settings,      | A picture of each, and `say` after each way |
| hints, heroes, credits    |                                             |
| Music                     | Rendered into memory: `MUSIC=FOLDER cargo   |
|                           | test`. By ear only by somebody who listens  |
| Trouble                   | A broken file, and a lost card, on purpose  |
| Smooth                    | No late picture in 10 minutes over all      |
|                           | zones at 120 a second                       |
| Fast                      | Milliseconds against Chrome at the corner   |
|                           | (34,35), in turns                           |
| The page loses nothing    | Its .wasm with and without all this         |

What is proven, on which build and in how many places, stands in
[DONE.md](DONE.md).

## In a real window

Measured once, on 26 December 2026, 07:19 to 07:34: release 45's app (`c681597b`)
on an M5 Max with a screen of 120 beats a second.

| What                                 | Seen                             |
|--------------------------------------|----------------------------------|
| Opened as Finder does it             | In front, icon in the Dock       |
| Quit as the Dock asks, three times   | Gone after 0.08 to 0.09 s        |
| Started again                        | 0.00 m beside, settings the same |
| Full screen on and off, twice        | 1496 x 938 points, 1280 x 800    |
| Ten minutes in full screen           | No freeze, **3.1% of beats late**|
| Card in the slowest corner           | **5.14 ms, Chrome 4.65**         |

**The late pictures.** One lap of 617.5 s through all ten zones at 2992 x 1876:
71,801 pictures shown, 2,301 beats without one, 41.7 ms at the longest.

- *Where* is known only for the first 62.6 s, because `shown` names no more than
  40 late moments. Along roads in three zones, for 60 s, 3 beats were missed. Then
  the camera rose from 34 to 60 m at Sky Reach's edge, and 42 were missed in 1.7 s,
  one in five.
- *Why:* in the time of that flight the app looked 73,577 times whether it could
  draw, and 1,757 times the card still had the pictures before. So about three in
  four misses waited for the card. For the other 530 or so the drawing thread began
  no picture, and nothing says why.
- *The size helped:* the picture went down to 70% of its width and height at some
  time, which `fit.rs` does only when smaller ones come faster. At the end it was
  whole again.
- *Not known:* whether the card was busy with our pictures or with another
  program's. The card's own time wasn't taken in this flight, and nothing was
  written down about other programs.

Standing in the slowest corner at 2560 x 1600 not one beat of 3,600 was missed.
The next flight needs a log of every late moment: the place, whether the card had
room, the card's time, and what other programs took.

## Left out on purpose

The benchmark (`--play` measures more), touch, and "Saved world" in the settings:
there is nothing to remove. New is "Full screen" in the settings and Ctrl+Cmd+F.
