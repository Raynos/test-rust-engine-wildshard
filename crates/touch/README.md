# touch: noclip off, and walking

What a moving body runs into. `Touch` holds the solid shapes round the camera, `sweep` and
`slide` move a ball or capsule, `Walker` walks. The cook makes the shapes (`cook/src/solid.rs`),
`format/src/solid.rs` stores them, `client/src/feet.rs` joins it to the page. Keys: N noclip,
F fly or walk; `?noclip=0`, `?walk=1`.

## Tests

- `cargo test -p touch`: sweeps, slides, no tunnelling, stairs, slopes, doors, eaves, wells.
- `cargo run --release -p cook --example NAME --`, on real files:
  - `stroll zone.wshard 400`: short random walks; falls, traps, overlaps, time.
  - `climbs zone.wshard 60`: finds stairs and steep paths, and walks them up and down.
  - `push zone.wspack 10`: flights at 5, 50 and 500 m/s against every drawn triangle;
    with `walk` on foot. Cooks the shapes itself, so it is heavy.

## How it stands (2026-12-22, native, Mac at load 45 to 75)

- 300 walks of 15 s in each of three zones: no fall out of the world, nobody trapped.
- Steep paths of 35 to 48 degrees: 597 of 600 walked up, 598 down.
- A picture of walking takes 0.01 to 0.02 ms in the middle, 0.05 to 0.11 at 99%. Single ones
  take 3 to 10 ms; whether that is this code or the busy Mac isn't known.
- Flights of 4 minutes at each speed in the largest zone tried: nothing passed through.

## Open, most useful first

1. In a browser: walking after `3784fdb` hasn't been tried there, nor pressing F low above a
   floor or beside a trunk, `?noclip=0`, `?walk=1`, or many zones at once.
2. A walker is at times over 1 cm inside something: 0.01% to 0.5% of pictures, 27 cm at most.
   `stroll` counts it. Not traced; `Touch::out_of` gives the way out.
3. Real stairs: only 4 were found, all walked. The unit tests go up to steps of 0.48 m.
4. Running up steep rock, 3 of 300 ways weren't finished. `climbs` may circle its own goal.
5. The flying ball isn't pushed out of what it is partly in when noclip goes off.
6. Trains and lifts: a shape for each moving part, its pose each frame, and sweeps with the
   difference of the two speeds.

Known limits: pieces under 0.3 m aren't solid; at 500 m/s a cable of about 10 cm may be passed;
land is solid from above only.
