# What Pine Hollow's room sets for its air

For whoever builds `air.md`. Room commit 80e40131. Both passes run before exposure and grade, and
are added to the picture in `src/core/gfx.ts` 413 to 417.

1. **Steps through the air**, `src/core/contact.ts` 47 to 77 (`forestLight`), at full size. 7 steps, 4 on a phone.
2. They run from 4 m to 44 m from the eye, or to what stands there. Each looks in the middle of its part.
3. A step goes along the sun down to y 5 and reads the crowns' map there (`uCanopy`, 660 m a side, uv = xz / 660 + 0.5).
4. Sun: `smoothstep(.35, .89, open) * (.54 + .46 low) * (1 - smoothstep(14, 34, y))`.
   Its light: `(1, .815, .51) * (.00059 + .00286 * towards^5)`.
5. Mist: `low * (1 - .55 open)`, its light `(.43, .67, .8) * .00087`. Both times the step's length in metres.
6. `low = 1 - smoothstep(layer - 3, layer + 3, y)`, `layer = 7 + 1.8 sin(.21 x - .13 t) + 1.26 sin(.35 z - .18 t)`.
7. All of it times `1 - .48 * wet` (`gfx.ts` 603).
8. **Rays from bright spots**, `gfx.ts` 363 to 380 (`mRays`), at a quarter of the size: 32 steps towards the sun's
   place on screen, at most 0.85 of its height long, each worth .975 of the last. Only light above 0.7 counts
   (from the third step of the glow's chain, 587). Times `1 - smoothstep(.05, 1.5, distance)`.
9. Their strength, 582 to 591: `1.6 * smoothstep(.05, .5, towards) * (1 - .5 smoothstep(.55, .92, towards))`; none with the sun behind.
10. Added as `rays / (1 + .306 * (r + g + b)) * mix(.12, .88, smoothstep(.45, 14, depth))`, 416 and 417.
    Glow beside it: 0.085.

## Contact shade

Missing in the zone too. `src/core/contact.ts` 4 to 42 (`surfaceLight`), at full size, on the picture's light
before anything of 1 to 10 is added (`gfx.ts` 413). It needs the picture's depth. No blur, no noise and nothing
kept from frame to frame: its directions stand still.

1. `z` is the depth in metres, `foot = z / focal` a pixel's width there in metres (`focal` in pixels).
   `reach = clamp(.24 / foot, 3, 20)` pixels: 24 cm, but 3 pixels at least and 20 at most.
2. Six pairs of looks, one on each side of the point. In whole pixels: `(1, 0)`, `(0, 1)`; with
   `(a, b) = max(1, floor(reach * (.48, .34) + .5))` the pairs `(a, b)`, `(-b, a)`; with `(.91, .24)` in their
   place `(a, -b)`, `(b, a)`. A phone does the first four.
3. A pair `r` metres out: `delta = z - (depth on one side, on the other)`, `slope = delta / sqrt(delta^2 + r^2)`,
   `falloff = 1 - smoothstep(.08, .42 + 2 r, abs(delta))`, and it is `max(0, dot(slope, falloff) - .075)`.
   So a tilted plane cancels itself, and an edge against the sky falls out.
4. `shade` is the six added up, over 6; on a phone the four, over 4.
5. `light *= 1 - min(.53, .94 * shade) * far * dim * (1, .96, .9)`: at most 53 % darker, blue a little less.
   `far = 1 - smoothstep(12, 42, z)`, `dim = 1 - smoothstep(.42, 2, luma)`: nothing past 42 m or on what is bright.

That is 13 looks at the depth for a pixel, 9 on a phone. It runs before exposure, on sunlight and lamplight alike.

Built on 28 December 2026 as crates/gpu/src/wgsl/contact.wgsl, by these numbers. A zone asks for it: `zone.look({
contact: 1 })`, 1 being the strength above, and `?contact=1` shows it in every zone for a trial. Brightness counts
after exposure there, so the 0.42 and 2 of step 5 are 0.57 and 2.72. The falloff of step 3 is the same for both sides,
the smaller one, or flat ground seen at a slant got 3 % darker. It sits in the last step of the picture, made anew for
zones that ask. Only computers with the large pools have it: elsewhere the depth of a picture is never kept, and that
of all four samples would be 47 MB at 2532 x 1170, an iPhone 13's screen.
