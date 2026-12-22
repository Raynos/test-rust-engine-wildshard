# Rapier on streamed ground

Work in progress. Use the existing page trees, including shared model
pages and affine copy transforms. Feed only nearby triangles to Rapier.
This avoids building a second mesh when pages arrive. Reserve 31 MiB
for page and table data, then measure the extra query storage.

The earlier synthetic comparison enabled snap and step-up only in Rapier.
First compare free slides from identical starts in the three cooked zones.
Then check walking separately, including slopes, stairs and missing pages.
