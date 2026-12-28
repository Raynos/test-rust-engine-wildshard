# Release 53.2

Built and checked on 28 December 2026, not yet online.

What two reviewers of the engine's code found, 53 of their 58 findings, on top of [release 53.1](release-53.1.md). Most of it shows only to whoever builds
a zone.

## New for players

- **After a jump into Nine Dragon City on a computer** the houses begin with about eight times the detail of 53.1 and get sharp from there
- **Grass and flowers stand on the ground without black feet**
- **The kitchens of the Night Market call out,** four of them by turns, and its shopkeepers greet one aloud: 196 recordings, on computers
- **Mossgate has a new file:** umbels in the meadow again, light in the oaks, and 1.6 MB less to load
- **More people and voices:** 33 more people in Brasscap, whose talkers now all speak, and 92 lines in Driftwood
- **Phones set aside 30 MB less** for the engine's own lists: counted, not yet weighed on a real iPhone
- **Stairs keep their speed:** whoever goes up a flight no longer slows down, and one slides past a post instead of standing at it
- **Crates and barrels can be pushed together** in every kind of zone, also from the fifth kind on
- **Whoever flies very high** no longer stands still for the others
- **The title no longer lies under a button** on short phones and on phones held sideways

## New for whoever builds a zone

- **A zone brings its own mount,** its own wind, its own height for ships, its own people and their voices, all in its own files
- **One command takes a zone from outside into the world.** A parcel of the template zone went through it with a real cook; a stranger's zone hasn't yet
- **What the author says is solid is solid.** The name of a material only counts where nobody said anything
- **One list says how much a zone may take,** and a world that doesn't fit is refused by name, with the place
- **What is a phone** is decided in one place, not in six

## Loading again

- The page and the lists of all zones are new, for whoever comes back too. Of the zones' own files Mossgate's is, 51 MB, and the people and voices of the city, Brasscap and Driftwood.

## Going online

- **The people's server speaks a new version.** Whoever has 53.1 open is told once to load the page again, and can go on flying alone until then
- The way back is 53.1, page and server together

## Known

- **The city's railings and balustrades can still be walked through, and Sky Reach has no people yet.** Both are ready. Together they make the download
  about 10 MB heavier, and that is for Jake to say
- **While one stands still, the sky whale and the freighter change their detail every few seconds,** up to 82 shapes at once, by about 2 pixels each. The
  first-visit test is red for it in Chrome. Nothing is loading then and nothing is missing. 53 and 53.1 do the same: what 53.1's notes call shapes that
  change after PLAY is nearly all this. The cure is the engine's and still to come
- **The paving of the Night Market has lost the warm shine of its lanterns** on computers: it is much darker than in 53.1. To be mended in the next release
- What stands under "Known" in [release 53.1](release-53.1.md) stands here too

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- A real first visit in Chrome and in Safari's engine, two players who see each other, and one look into each of the ten zones. Two players: green. The
  ten zones: green. The first visit: green in Safari's engine, red in Chrome for the changing shapes under "Known" and nothing else
- Every file of the world by its sum, all tables by this page's own tools, and that page, engine, world and server belong together

## Not run before the release

- Prices, memory and weights against 53.1, long walks, the page in every browser and size, who comes back after 53.1, the Mac app
- The whole Rust round on exactly this state. 1,018 tests were green on the review's part of it, 174 of the graphics card's on the engine team's
- A real iPhone with exactly these files
