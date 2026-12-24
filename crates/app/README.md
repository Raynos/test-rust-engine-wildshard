# Engine 2 as a program for the Mac

The same Rust engine as in the browser, without the browser.

```sh
cd crates/app
cargo run --release -- --data ../../out/play
```

`--data` names a folder like the `data/` of a page: `world.wsworld` and its zones.
`--store FOLDER` keeps loaded pieces there, as the browser's own store does.
`--people PORT` shows others who fly here too, through a `crates/server` at that
port of this computer, which pages may use at the same time.
`--volume 0` is no music. The files `music-*.m4a` lie in the data folder.
`--query` takes what would stand behind the `?` of the page's address.

| Key          | What it does                                 |
| ------------ | -------------------------------------------- |
| W A S D, Q E | fly; Shift is faster, the wheel sets the pace |
| N            | through walls, or not                        |
| F            | walk, or fly again                           |
| Space        | jump; twice and held: glide                  |
| B, H         | hoverboard; a mount, or a boat by the water  |
| C            | who one is on foot: next                     |
| P            | fly by itself                                |
| + and -      | music louder, quieter                        |
| Click, Esc   | catch the mouse, let it go                   |

## How it hangs together

- `crates/stand` has the part of `js-sys`, `web-sys` and `wasm-bindgen` that the
  engine uses, under the same names, over wgpu, threads and files.
- The feature `native` of `gpu` and `client` puts it in their place. The browser's
  build never sees it. `client::native` is the way in, as `client::page` is there.
- This crate is a workspace of its own, so that nothing else is built with `native`.

## Tests without a window

`--play` does steps one after another, draws out of sight and ends:

```sh
cargo run --release -- --data FOLDER --play \
  "go:0,0,0,10,30,-20,1.5,-0.2 shot:/tmp/a.png press:KeyF down:KeyW wait:2 say"
```

The steps are listed in `src/play.rs`. With `--hidden` they run through the real
window, which then stays invisible. Neither makes a sound.

`MUSIC=FOLDER cargo test` also renders a loop into memory and looks at its seam.

## What the page has and this doesn't

The menu, the map, the loading screen, touch, the benchmark, saved settings, and
loading from the net: the world has to lie in a folder.
