# The page: laying it out, and what looks at it

`publish.sh` puts a release online and runs its own checks before that; with `--try` it uploads
nothing. `prepare.ts` lays a built page and a world out as they are online. `*.test.ts` are the page's
tests with a stand-in for the engine, so they need no graphics card:
`node --no-warnings --test tools/pages/*.test.ts`. The other tools here open the real page, and each
says at its top what it asks and how to run it.

## Traps

- **The menu isn't there for a test tool.** `web/menu.js` leaves it out where `navigator.webdriver` is
  true, so a script that waits for "Play" or a button of the settings waits for ever, and the page looks
  broken. Open the page with `menu=1`.
- **The first copy of a WebGPU canvas is black in Safari's engine.** Judge the second.
- **A check that hears nothing isn't green.** Whoever reads messages, reports or pictures has to fail
  when none came: a name that changed would otherwise look like good news.
- **Playwright and its browser belong together.** Another version asks for another build of WebKit. Give
  both by `PLAYWRIGHT` and `WEBKIT`.
