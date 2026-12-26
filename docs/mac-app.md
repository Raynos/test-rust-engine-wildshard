# The Mac app

`crates/app` is the engine without a browser, as `Wildshard.app`. The same engine
draws the same world as in the page, and the menu has the page's words, colours
and order.

    crates/app/mac/bundle.sh DATA Wildshard.app [VERSION]

builds it: the program, the icon, and the world (about 440 MB) inside. `MUSIC`
names the folder of the music if that lies apart. It is signed for the Mac it was
made on. For others it needs a Developer ID (`SIGN`), which only the owner can
give.

    tools/app/release.sh COMMIT DATA APP RELEASE VERSION

makes the app of a release with it. It stops if the clone stands at another
commit, if a zone is missing in DATA, if the build fails, or if the finished app
names another release. At the end it says version, commit and SHA-256.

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
- **Other people** only through a server on the same Mac (127.0.0.1:8200).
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
thread. Both are written, and neither has been measured yet.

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

Gone through on the code of both, point by point. Nothing of it has been looked
at on a Mac yet.

| The page                                   | The app                       |
|--------------------------------------------|-------------------------------|
| Heroes, water, rides, board, gliding,      | The same engine, the same     |
| lifts, winds, crates, bots, names, waving  | files, the same keys          |
| Menu, cards, travel, "Fly by itself",      | The same words and order; a   |
| controls, settings, credits                | test compares the words       |
| "Finer detail is still arriving"           | The same                      |
| Small map, big map, number of people       | The same                      |
| Inhabitants when there is no server        | The same twenty               |
| Why a key changed nothing, what one waits  | The same lines                |
| for                                        |                               |
| Black while the air carries one through    | The same, in the same time    |
| rock                                       |                               |
| Numbers in the corner                      | The same, without the         |
|                                            | browser's own memory          |
| Music, quieter behind the menu             | The same                      |
| Meets others, and comes back to them.      | Only through this Mac's own   |
| Says when the server lets nobody in        | server. For another release it |
|                                            | says "update to see others"   |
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
- **Others from other computers.** Only 127.0.0.1 is ever asked.
- **A signature for other Macs.**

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
as a screen with 120 pictures a second would ask for. `--ghost` is a real window that
nobody sees and that takes neither mouse nor keyboard.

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

Proven so far, on the world of release 35 and without the menu: flying, noclip,
walking, jumping, sprinting, and a hidden window. Everything else is written and
waits for its proof.

## Left out on purpose

The benchmark (`--play` measures more), touch, and "Saved world" in the settings:
there is nothing to remove. New is "Full screen" in the settings and Ctrl+Cmd+F.
