# From the first byte to Play

How the page starts, and who owns which part. Measured with `tools/pages/waterfall.ts`.
The rule: every step begins when what it needs is there, and waits for nothing else.

**The page, first load (0 to about 0.4 s).** Online, index.html is `tools/pages/first.html`: it registers
the service worker (`isolate.js`) and, as soon as that is active, loads the address once more for shared
memory. The service worker answers that with page.html, the real page.

**The service worker** begins the download when it is installed for the first time, before that second
load. It asks at once for the page's own files, the engine's code and the **begin file**. It keeps what
comes in memory (at most 16 MB) and hands the running answers over when the second load asks for the same
addresses, but not to a request with `no-store`. So the line never stops, and nothing comes twice.

**The begin file** (`data/begin.<hash>.bin`) holds all that "Fly early" needs, packed, in this order: a
list of the zones (name, hash, sizes and counts), the world, and for each zone, the nearest first, its
front, its tables and its first look, each with a checksum. One request, so the line is full from the
first byte, and the rest can be asked for beside it. The page knows its hash and doesn't ask for it when
it is on disk. Missing or old: separate requests. Built by a program beside `tables`.

**The download worker** belongs to the page and starts in the `<head>` with a small wasm of its own
(`download.js`). It alone writes and reads the disk, with one handle, because no engine here allows a
second one. It reads the begin file as it comes, then fetches the rest: the 5 x 5 zones round the
player, at least three requests under way and pieces large enough to fill 200 Mbit/s at 100 ms, all with
`no-store`. It never holds more than 32 MB. It parses the world once and hands the parts out. It tells
the loading screen about bytes on a port of its own.

**The engine's workers** also start in the `<head>`, before their code is there: one that draws, and the
loaders, all children of the page. The engine is compiled while it comes. A worker first says that it is
there, and only then gets its ports and the engine. One whose script doesn't come is started twice more,
and then the screen says so (Safari reports that without a word).

**The card.** The drawing worker asks for the adapter in its first line of JavaScript, before the engine
is there. Card, memory and the engine's shaders then run beside the download and the unpacking. The
world opens as soon as the fronts are there, and each zone goes to the card as it comes.

**Two moments.** *Fly early:* first looks of all kinds on the card, engine's shaders ready, one picture
drawn. *Play:* everything round the player on disk and sharp. The download goes on in between and after.

**The next visit** finds the service worker, so it loads once, and reads everything from disk. While the
engine compiles, the download worker already reads the fronts.

**Without a disk** (private windows) nobody holds whole files: the pieces go to the loaders, 16 MB each.

**Main thread:** only words and buttons. Pictures are decoded aside, no file is parsed there.

| Part                                         | Owner                 |
|----------------------------------------------|-----------------------|
| Order, `<head>`, `isolate.js`, waterfall, gate | start               |
| Begin file, download worker, disk, loaders   | loader                |
| Adapter in JS, memory, shaders, zones one by one | card               |
| Loading screen, Play, Fly early              | menu                  |
