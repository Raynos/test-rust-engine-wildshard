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
