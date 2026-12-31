# The page: laying it out, and what looks at it

`publish.sh` puts a release online and runs its own checks before that; with `--try` it uploads
nothing. `prepare.ts` lays a built page and a world out as they are online. `*.test.ts` are the page's
tests with a stand-in for the engine, so they need no graphics card:
`node --no-warnings --test tools/pages/*.test.ts`. The other tools here open the real page, and each
says at its top what it asks and how to run it.

No browser that a tool starts reaches more than this computer (`tools/flight/src/inside.ts`): old pages have the
address of the server for people built in. Only a look at a page online needs `MAY_GO_OUT=1`, as
`MAY_GO_OUT=1 node tools/pages/visit.ts --at <address>`.

## No release that is worse than the one online

`publish.sh` measures both pages in turns, at the start, in Pine Hollow's wood and in the city's
market: memory (`weight.ts`), the card's clocks for a picture (`tools/still/price.ts`) and the
download (`download.ts`). `worse.ts` judges. Its margins only cover chance: each has the runs
that it was worked out from beside it, and is changed only by more such runs.

- A number that is missing is a no.
- **Only Jake lets a worse release through:** `--jake='<day> <his sentence, word for word>'` with
  `--notes=<the release's notes>`, where it is written with all that got worse. The program can't
  know who typed it. So no helper and no lead writes that switch on their own.
- **New shaders:** an iPhone makes each shader once and keeps it, about 2 s apiece, and one with another
  text is a new one. Ask before a release: `cargo run --release -p client --bin shaders -- <data of the
  release> --against tools/pages/before.shaders`. It ends red if one is new, and says whose. `publish.sh`
  doesn't ask by itself. `before.shaders` is the list of 61.3; after a release the program of the commit that is
  online writes the next one: `shaders <data online> > tools/pages/before.shaders`.
- What somebody measured on a real iPhone comes in with `--phone=<file>`. Without it the log says
  that nobody looked.

## Traps

- **The menu isn't there for a test tool.** `web/menu.js` leaves it out where `navigator.webdriver` is
  true, so a script that waits for "Play" or a button of the settings waits for ever, and the page looks
  broken. Open the page with `menu=1`.
- **The first copy of a WebGPU canvas is black in Safari's engine.** Judge the second.
- **A check that hears nothing isn't green.** Whoever reads messages, reports or pictures has to fail
  when none came: a name that changed would otherwise look like good news.
- **Playwright and its browser belong together.** Another version asks for another build of WebKit. Give
  both by `PLAYWRIGHT` and `WEBKIT`.
