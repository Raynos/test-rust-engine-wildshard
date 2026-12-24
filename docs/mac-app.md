# The Mac app against the page

`crates/app` is the engine without a browser. This is what it has, what it lacks
against the page of release 36, and how each point is proven. "Out of sight"
means steps with `--play`, drawn into a picture.

## There and proven, on release 35's world

- **Flying, noclip, walking, jumping, sprinting:** steps out of sight, by the
  numbers of `say` and by pictures.
- **The window:** opened hidden, with the world in it. Nobody has held a real
  mouse and keyboard yet.
- **The disk store:** two starts on an empty folder load 727 MB, then 16 MB.
- **The browser loses nothing:** its .wasm with and without the feature, compared
  section by section on `ae4c3a6`. The same code; nine line numbers differ.

## Written and compiled, not yet proven

- **Release 36 as a whole** (crowd, water, lifts, rides, gliding): clippy is
  clean. To prove: the same steps on 36's world, beside the page's pictures.
- **Heroes (C), mounts and boats (H), hoverboard (B):** on foot, ride and swim
  out of sight, a picture of each.
- **Other people (`--people PORT`):** `crates/server` with its `walkers` beside
  the app; `say` counts them and the picture shows them.
- **Music (+ and - for the volume):** `MUSIC=FOLDER cargo test` renders a loop
  into memory. Its sound, by somebody who listens.
- **The browser loses nothing on 36:** both .wasm built there and compared.

## Missing

- **Loading from the net, going on after a break:** proven when a start with an
  empty folder, cut off halfway, ends with every file's checksum right.
- **The loading screen and "Fly early":** pictures at a slowed line; one can fly
  before all is there.
- **The main menu and pause:** every point of the page's menu by keys, a picture
  of each sheet.
- **The map (M), and travel from it:** one picks a zone and `say` is there.
- **The cards of the zones:** a click on each leads to its zone.
- **Settings** (look speed, music, hero, numbers in the corner, saved world):
  changed, closed, opened again: still so.
- **Hints on the picture:** they stand in the window's title now. A picture shows
  one over the game.
- **The hero sheet with names and homes:** C only goes to the next one.
- **The benchmark and the numbers in the corner:** its result file beside the
  page's, on the same way.
- **The calm way over all zones ("Fly by itself"):** P is the engine's own
  autopilot. The page's way flown to its end.
- **Starting again after the graphics card is lost:** a loss made on purpose; the
  picture comes back and the place is kept.
- **The report of what went wrong:** a broken file on purpose; the report names it.
- **Full screen:** one key there and back, with no late frames in `say`.
- **Credits:** the page's text, opened from the menu.
- **One signed .app with its icon:** started by a double click on a Mac that has
  never seen it. Needs a signing key, which only the owner can give.
- **How fast it is against Chrome:** milliseconds on the card at the corner
  (34,35), 3456x1964, app and Chrome in turns. The script is ready.

Touch and the phone's sheets are left out on purpose: this is a Mac.
