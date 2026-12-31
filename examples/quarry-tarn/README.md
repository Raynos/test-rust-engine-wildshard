# Quarry Tarn

An old slate quarry in the evening. Rain has filled its floor, a hoist still climbs its three steps, and Old Gaffer walks
between the hut and the jetty with the dog Flint. It is a zone for Wildshard Engine 2, written with its kit alone.

Everything in it is made in code: `quarry-tarn/zone.ts` is the land, the light and what stands there,
`quarry-tarn/people/` is who lives there, `quarry-tarn/heroes/slate-splitter.ts` is whom one is oneself, and
`quarry-tarn/music/score.ts` is the piece.

## From an empty folder to the parcel

You need Node 24.18 or newer, git, Chrome, ffmpeg for the music, and the kit, `engine2-sdk-0.1.0.tgz`. Put the kit into
the empty folder and begin there:

```sh
git init
npm init -y
npm install ./engine2-sdk-0.1.0.tgz
npx wshard new quarry-tarn
```

That makes a small zone that works. Now write your own over it: here that is `zone.ts`, `carries.ts`, `credits.txt`,
`people/index.ts`, `music/score.ts` and `heroes/slate-splitter.ts` in place of the walker. Then, in this order:

```sh
npx wshard hero quarry-tarn/heroes/slate-splitter.ts
node quarry-tarn/music/score.ts
ffmpeg -i out/music/score.wav -filter_complex "[0:a]asplit=3[a][b][c];[a]atrim=start=95.75,asetpts=PTS-STARTPTS[x];[c]atrim=end=0.25[z];[x][b][z]concat=n=3:v=0:a=1" -ar 32000 -ac 2 -c:a aac -b:a 96k quarry-tarn/music-quarry-tarn.m4a
npx wshard build quarry-tarn
npx wshard life quarry-tarn
npx wshard map quarry-tarn
npx wshard look quarry-tarn --pictures
npx wshard hand-in quarry-tarn
```

| Command | What there is afterwards |
| --- | --- |
| `hero` | `out/heroes/slate-splitter.wshero` |
| `score.ts`, `ffmpeg` | the piece as a loop, and the file for the page |
| `build` | `out/quarry-tarn.wspack`, and the cooked zone |
| `life` | Gaffer and Flint, standing on the ground of that build |
| `map` | `menu/above.webp` and `map.txt` in the zone's folder |
| `look --pictures` | `menu/card.webp` and `menu/wide.webp`: look at both |
| `hand-in` | `out/quarry-tarn-hand-in.tgz`, checked: the one file to send |

`look` without `--pictures` shows the zone in Chrome while you work on it. Nothing is sent anywhere.

## What isn't in the parcel yet

**Its own mount.** H calls the engine's elk: the kit knows no way to bring one's own.
