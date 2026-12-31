# Build a zone

> Written by: Claude. From nothing to one file to hand in. You need this kit, Node 24.18 or newer, git and Chrome.

A zone is a piece of the world, 500 x 500 m, written as ordinary three.js in TypeScript. You work in a git repository of
your own. Nothing you do here is sent anywhere.

## Install

Put the kit's `.tgz` into an empty folder and begin there:

```sh
git init
npm init -y
npm install ./engine2-sdk-0.1.0.tgz
```

Type every command below in that folder. Anywhere else `npx` doesn't find the kit's program and asks the public package
list for one called `wshard`, and that one isn't ours. `npx --no-install wshard ...` never asks.

## Make

```sh
npx wshard new mill
npx wshard build mill
```

`examples/quarry-tarn` is a whole zone made this way, with its people, its music and a hero of its own.

`mill/zone.ts` is a small zone that works: hills, trees, a tower, a lift. Change it.
[All calls](../packages/sdk/README.md) has the rest: water, plants, doors, movers, mounts, light.
What is built goes into `out/`.

- End the ground in one sheet exactly on the 250 m line. The world's own roads run past it.
- Put `zone.spawn` where somebody can stand. They look north, to -z, unless you turn them.
- People on foot can jump over a rail. Where the drop behind it is deadly, put a hidden wall over it: `solid(wall, { onFoot: true })`.
- `mill/people` has somebody who walks and talks, and a dog. `mill/heroes` has a body for the player, made with the same sticks.
  Change them, or delete both folders: the zone needs neither.

Without a hero of your own, whoever comes is a spirit. This makes the one in `mill/heroes`; then take the two
slashes off the line with `zone.hero` in `mill/zone.ts`, build again, and write a line for it into `mill/credits.txt`:

```sh
npx wshard hero mill/heroes/mill-walker.ts
```

They walk, run, jump and fall. Swimming and gliding they borrow from the engine, and that shows only online.

## Look

```sh
npx wshard life mill
npx wshard look mill
```

`life` puts who lives there onto the ground of the last build. `look` prints an address. Open it in Chrome, on a computer with a
graphics card: your zone as players will see it, on your computer only. After another build load the page again; Ctrl+C ends it.

A quick picture without the engine and without a graphics card. It shows neither people nor heroes, and a shader of your own has a
stand-in colour in it:

```sh
npx wshard inspect out/mill.wspack --png mill.png --from 30,12,60 --to 0,8,0
```

## Check

```sh
npx wshard check mill
npx wshard map mill
```

`check` builds twice and compares, asks TypeScript and Chrome, and says what a world wouldn't take, with what to do.
`map` draws `mill/menu/above.webp` and `mill/map.txt` from the built zone. Run it again when the land changes.

## Hand in

The menu shows your zone from `zone.view`, a place and a direction that you choose. This takes both pictures from there,
`mill/menu/card.webp` and `mill/menu/wide.webp`. Look at them.

```sh
npx wshard look mill --pictures
```

In `mill/credits.txt` name everything that you didn't make, with its maker, source and licence. Music
(`mill/music-mill.m4a`, with `zone.music(seconds)`) always needs a line there. The file is a little longer than its loop:
[Music](../packages/sdk/README.md) says how to make it. A person reads whether every work is named.

```sh
npx wshard hand-in mill
```

It checks, builds and cooks, and writes `out/mill-hand-in.tgz`. **That one file is what you send;** whoever takes it checks
it again, cooks the zone anew from the pack in it, and runs nothing from it. It holds no source and no names of your
folders. If something is wrong, it says what, and makes nothing. Who lives there comes along, with their voices.

## Limits

| what | most |
| --- | --- |
| from the middle to any side | 281.25 m; the zone's own square ends at 250 m |
| the cooked zone, `.wshard` | 80 MB; it warns from 40 on, and 24 is the aim |
| the pack, `.wspack` | 800 MB |
| music, each hero, and all voices together | 3 MB; a loop of 300 s |
| who lives there, and the same for phones | 5 and 6 MB |
| things that can be pushed over | 64 |
| pictures: card, wide, above | 120, 300 and 200 KB |
| lamps, with all rooms together | 834 |

A zone's name in files (`mill`) can't end in a number like `-50`, in `-wide` or `-missing`, or begin with `above-`: files
are called so online. `wshard new` says so.

The 281.25 m hold for every zone. A shader of your own may take 1,200 steps for a pixel, or the cook refuses it. This is
the kit's rough count, and the insides of the engine's helpers aren't in it. A zone that needs up to 1,600 says why in
`defineZone`: `budget: { groups: 8, steps: 1600, why: '...' }`. Every loop runs a fixed number of times, 16 at most, such
as `loop(8, ...)`. In WGSL of your own it may be 96, and the text has to say so: `for (var i = 0; i < 9; i++)`, or
`i < min(n, 9)` for an end that is worked out.

Whoever takes the zone counts its shaders in another way, with every round of a loop and all that is in the engine's helpers:
16,000 steps and 600 reads for a pixel at most by that count, however few the kit has said. One `ws_tex` is about 6 reads. Ours take 11,443 and 432.

Fine things that should end with distance, such as frames before a wall that has them painted on too, sink into it with a
`move_` and say `wgsl({ ends: 'own look' })`. Then none of them is drawn past `ws_own_look()` metres, about 160 on a large
screen and 45 in a small window. Without that word they would come back there. In Low graphics, so on phones, they stay.
