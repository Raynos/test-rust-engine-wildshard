# Open plots

Seventeen small zones from one generator. Each has a folder of its own with a `zone.ts` of one line; everything else is here.

| File | What it does |
| --- | --- |
| `read.ts` | Reads a plot's built folder: its triangles, light, haze, pictures |
| `parts.ts` | Asks the plots' own builder where each model stands |
| `plot.ts` | Makes a zone of both |
| `shaders.ts` | Floors, water, sky and lamps, the same for all |

The built folders aren't in this repository. `OPEN_PLOTS=<folder with all of them>` says where they are, and the builder is found beside it.
Nothing is written there. What the builder places is held against the built file: area and middle have to agree, or the build stops.

```bash
OPEN_PLOTS=... npx wshard build night-market
node tools/world/world.ts ring out/night-market.wspack ringed.wspack --look <an earlier cook of it>
cook ringed.wspack plain.wshard rounded shut merged=6000,2000
cook renew plain.wshard night-market.wshard ringed.wspack --places
```

**What keeps them small.** A tree, a stall or a lamp is stored once, however often it stands. Small things leave under 12 pixels. And
`merged=6000,2000` lets copies stay copies for longer: Saltwind Lighthouse has 1.9 MB with it and 2.7 without, with the same steps.

**Left out:** people, creatures and games. Only the place is here.
