# The Mac app

`crates/app` is the engine without a browser, as `Wildshard.app`. The same engine
draws the same world as in the page, and the menu has the page's words, colours
and order.

    crates/app/mac/bundle.sh DATA Wildshard.app [VERSION]

builds it: the program, the icon, and the world (about 440 MB) inside. `MUSIC`
names the folder of the music if that lies apart. It is signed for the Mac it was
made on. For others it needs a Developer ID (`SIGN`), which only the owner can
give.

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
- **After a lost card** that the engine can't mend itself, a new engine begins
  where one was. After the fourth time in a minute it says so, with a report to
  copy. The report goes nowhere by itself.

## What it can do and the page can't

- **The screen's own beat.** The page draws when the browser asks. The app hears
  each beat of the screen on a thread of its own, draws one picture for it, and
  moves the world by the even time between two beats. It counts the pictures that
  were really shown (`shown`).
- **A thread that goes first.** Drawing and the beat run at the highest class of
  the system, and in full screen the Mac's Game Mode puts them before all else.
- **Metal without a step between.** No second process that checks and passes on
  every command.
- **Loading beside drawing.** Files can go straight into memory that the card
  reads. The page has to pass them through its own memory.
- **Larger pools.** No limit of a browser on one buffer or on all of them.

Two bring most: the beat with its fast thread, which is built, and loading taken
off the drawing thread, which waits for a new measurement.

## How each point is proven

Out of sight means steps with `--play`, drawn into a picture. `--menu` begins
them at the menu and shows all that a player sees. `--ghost` is a real window that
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
