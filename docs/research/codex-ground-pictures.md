# Keep the fields at 8 km

**Use B for terrain paint. Use A to prevent bad joins and keep the fallback readable.** A 562.5 m cell projects to 136 px at 8 km. I rasterised the 531,650 fine village_ground faces alone, averaged albedo in linear light, round-tripped the cook’s ASTC 4×4 encoder and bilinearly sampled at 136 px. On the interior, 6.43% of pixels missed the fine reference by over 12/255 in any channel with 120². At 240² it was 0.14%. The diagonal tracks survive. This measures albedo only. The black wedges in the live grid also warrant a check for ground sharing normals, light or triangles with merged props.

![Grid crop and ground samples](img/ground-8km.png)

**Store 240², 120² and a small tail.** The existing 128² tiles have 120 useful texels. ASTC 4×4 costs one byte per texel. A 256² level spans nine slots, 240² takes four. With one slot each for 120 and the tail that is 96 KiB per unique terrain, under 1 MiB for ten. With 6,561 unique zones, pack four 56² tails with four-texel gutters in a slot (1,641 slots, 25.6 MiB). Charge this to texture residency. Stream finer levels by projected footprint and visible space. Keep the tail through eviction, and cap by the existing tile budget. Key by shared file and ground layer.

**Start at 3 km and finish by 4 km**, where a 240² texel is 1.13 px. Sample cell-local XZ from the morphed position on both sides of every cut, using the same continuous distance weight. Blend 240→120 over 9–12 km, then to the tail over 18–23 km. Prefetch ahead of the band and ease newly resident detail in over 0.4 s. Test this proposed handoff in motion. Preserve lighting separately.

**Require a unique terrain receiver in the same space.** Carry its identity through collapse, exclude roofs, bridges, caves and mixed faces, reject multi-height footprints, and taper out near slopes and holes. Keep steep or stacked regions on their existing colours. Upward normals alone would paint roads on roofs. Do not add faces just to draw paths.
