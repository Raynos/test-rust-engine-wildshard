# looks: does a zone's own look match the painted one?

Near the camera a zone's own shaders draw its surfaces. Further off the engine draws the colours that the
cook painted onto the points. If the two differ, a player sees the zone change colour while flying. This
check finds out by how much, for each surface. **A zone passes if none is more than 8 of 255 off** on the mean
of its pixels, in red, green or blue.

```sh
cd tools/looks
node looks.ts <page's folder> --data ../../out --zone driftwood           # one cooked zone by itself
node looks.ts <page's folder> --data ../../out/play3-30r --world world    # all kinds in a world
node --test sums.test.ts
```

It exits with 1 if a surface is over. The list says which, by the material's name, and in which picture it was
worst. The pictures lie in `out/looks` (`--out`): `-own`, `-painted`, and `-names` and `-behind`, which tell the
surface and the distance of each of their pixels (`ws_surface_name` in `crates/gpu/src/wgsl/entry.wgsl`).

- **What it does:** it stands at six places of each zone and takes both looks of the same moment from the same
  spot. It counts only pixels as far off as the game
  changes over, from two thirds of `live_until` (`crates/stream/src/shaders.rs`) up to it. That goes with the rows of
  the picture: 87 to 129 m at 1504. `--rows` takes several sizes, and a surface counts where it is worst.
  `--detail 0.5` asks for a card that can't show everything: there the change comes nearer.
- **What it leaves out:** pixels where the two looks don't show the same thing. A painted bough has no holes, so it
  covers what one sees through its needles. The list says how much of a zone does that, and where most.
- **What it can't tell:** surfaces that only add light, like glow and falling water. Their light changes the numbers in
  `-names`, so those pixels are left out too. Compare them by eye.
- **Names** come from the zone's pack in `out` (`--packs`). Without one the list has numbers.
- **It takes the card's turn**, like `tools/flight`, and runs headless.

## Where a difference usually comes from

- **Haze:** a zone's shader that lays its own haze on. The engine does that for near and far things alike, with the
  numbers in `zone.ts`, so a shader should hand over light without haze.
- **What goes by `p.dist`:** the cook paints what the shader says from 400 m. Whatever still changes between
  160 m and there is missing or too much on the points.
- **What looks at the eye:** shine and rims. The painted look is the mean of four views.
