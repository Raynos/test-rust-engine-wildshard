# From the first byte to Play

How the page starts, and who owns which part. Measured with `tools/pages/waterfall.ts`.
The rule: every step begins when what it needs is there, and waits for nothing else.

**The page, first load (0 to about 0.4 s).** Online, index.html is `tools/pages/first.html`: it registers
the service worker (`isolate.js`) and, as soon as that is active, loads the address once more for shared
memory. The service worker answers that with page.html, the real page.

**In another app's window** (X, Instagram and the like open links in one) there is never shared memory. Both pages
begin with `tools/pages/inside.js`, which says so at once and shows the way to the real browser: about 13 KB are here
by then and nothing else is asked for. What decides is what the window lacks, not time: on Android a WebView, elsewhere
WebKit without service workers that doesn't call itself Safari. Our collector counts these visits as `inside-an-app`.

**The service worker** begins the download when it is installed for the first time, before that second
load. It asks at once for the page's own files, the engine's code and the world file. It keeps what
comes in memory (at most 16 MB) and hands the running answers over when the second load asks for the same
addresses, but not to a request with `no-store`. So the line never stops, and nothing comes twice. It also
keeps the page's own files and the world for the next visit, each under its content's hash.

**The first loader** downloads the zones for all loaders (`fetcher.rs`), as a child of the drawing worker. It
started 0.13 s after the second load began, measured on 2026-12-22, so it needs no wasm of its own and no
place in the `<head>`. It alone writes the disk, with one handle, because no engine here allows a second
one. Which zones open when is in `architecture.md` ("Which kinds open, and when"). It has up to 32 requests
under way for what the picture lacks. What comes ahead fills the line beside those, at most 16 requests of 256 KB to
16 MB at once: as much as comes before an answer begins, the nearest first, until nothing near has been wanted for half a
second, and after that half a second of the line or four times that wait. Not more, because GitHub sends ahead into the
one connection, and a small answer waits behind all that. For the same reason the wait on an empty line counts, not the
present one: while something near is wanted, nothing goes ahead for a moment every ten seconds, and the next answer shows
it. All have `no-store`. How long a whole first visit takes, old and new in turns: `tools/pages/nocache.ts`.

What goes ahead comes by how soon somebody could need it. A piece of the land lies where it lies. A model may stand anywhere,
so the loader that opens a zone tells the first one where all its copies are (`spots.rs`, from the zone's tables), and the
nearest one counts. What rides on something, and what nobody has told of, counts as standing everywhere. Phones aren't told.

A server counts requests, and the pieces of a zone are small so that little comes that isn't needed. So a request of a
computer for what is wanted takes missing neighbours in the file along (`ALONG` in `order.rs`): until the picture is sharp
only those that it needs from there anyway, up to 128 KB or a hundredth of a second of the line, and then any that are to be
on the disk, up to 256 KB or a twentieth. Not before one can fly, nor while somebody waits for ground. What is wanted is
asked for when it was before, or sooner. `?stands=0` and `?along=0` turn the two off.

**The drawing worker** starts in the `<head>`, before its code is there. The engine is compiled while it
comes. The worker first says that it is there, and only then gets the engine. If its script doesn't come it
is started twice more, and then the screen says so (Safari reports that without a word). It starts the
loaders, and their news reach the loading screen through it.

**The card.** The drawing worker asks for the adapter in its first line of JavaScript, before the engine
is there. Card, memory and the engine's shaders then run beside the download and the unpacking. The
picture begins with the player's own zone, and each other zone goes to the card as it comes.

**The zones' shaders** compile at most 4 at once. While nobody flies all 4 may start in one frame, and after
that one a frame. Eight at once until the first flight is planned, not built.

**One moment.** *Play:* everything in the 5 x 5 cells round the player is on this computer, and the picture is
sharp. Nobody gets in before that, except where the download has stopped. `tools/pages/visit.ts` holds that.

**The next visit** finds the service worker, so it loads once, and reads the zones from disk. The world and
the fronts are read as soon as the loaders run.

**Without a disk** (private windows) the first loader keeps 64 MB of pieces in memory for all, and what came
once is read from the browser's cache instead of the line, if there is one (`stash.rs`).

**Planned, not built: the begin file** (`data/begin.<hash>.bin`), one request with all that the first
picture needs: the world, and each zone's front, tables and first look, the nearest first. `online.ts` and
`isolate.js` already take one if it lies there, but nothing writes it and the engine doesn't read it.

**Main thread:** only words and buttons. Pictures are decoded aside, no file is parsed there.

| Part                                         | Owner                 |
|----------------------------------------------|-----------------------|
| Order, `<head>`, `isolate.js`, waterfall, gate | start               |
| First loader, disk, loaders                  | loader                |
| Adapter in JS, memory, shaders, zones one by one | card               |
| Loading screen, Play                         | menu                  |
