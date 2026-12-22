# Leaf outlines after the live shader

Pine Hollow’s pine spray occupies 35.6% of its cropped atlas cell at alpha 0.42. An opaque rectangle fills 100%. A six-point outline fills 41.3% at the original four triangles, but using it up close clips 20% of the opaque texels. Keep the original positions, UVs, wind and cutout at the eye.

For marked, masked foliage, use the cook’s shader evaluator to sample alpha over each connected card in UV space, as for masked charts. The SDK’s `leafArea` measures triangle area alone. Cache by shader, material, UV footprint, filter scale and any varying inputs that affect alpha. Skip unstable masks. Fit the covered area, centre and outline with five to seven points, retaining separate clumps and their gaps. Map back through the original triangles.

Morph to that outline across the live-to-baked blend, using the same targets on both sides of the cut. Keep the original if the error proof fails. Check overlapping crowns against sky from the side and above, both sides of the handover in motion, and main’s full cuts and village budget before enabling it generally.
