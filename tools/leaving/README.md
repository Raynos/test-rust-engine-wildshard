# leaving: does everything show when you stand at it?

The last check of a cooked zone before it goes into a world. The engine measures where a thing leaves from the
eye to the thing's origin. If the origin is far from the shape, the thing shrinks or is gone while you stand at it.
This reads the finished file, puts an eye in the middle of each thing and uses the engine's own rule
(`cut_copies.wgsl`). It exits with 1 if anything is shrunk there.

```sh
cd tools/leaving
cargo run --release -- ../../out/play/mossgate.wshard      # one or more files
```

The cure is in the zone's source: `far(o, 'none', { gone, from: 'own middle' })`, or let it leave farther out (see
the SDK's README). `wshard check` is stricter: it asks for a thing's farthest point, not its middle, so a zone
passes both.
