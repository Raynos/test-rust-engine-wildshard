# Drawing from the packed form

> A plan, 2026-12-22. Nothing here is built. The packed form itself is "Card form" in
> [format.md](format.md).

The packed form holds more detail in the same memory, but a vertex shader that unpacks it for each
corner takes 3.8 times as long. Unpacked once into a plain buffer, drawing takes 1.04 to 1.15 times
today's. So the question is who gets a place in that buffer, and what happens when it is full.

## The buffer is a ring

- **Only clusters that are seen get a place**, and copies of the same model share one. The step
  that culls already looks at each seen cluster, so it hands out the places too.
- **A place is a run of words from a counter that only grows.** Where it lies is the counter modulo
  the ring's size. So clusters of any size fit without gaps, but for one at the ring's end, and
  nothing is ever freed: the oldest is simply written over.
- **A table has a word for each cluster on the card:** the counter's value at its place, 0 for none.
  When another group takes a run, the page writes zeros over the words of its clusters.
- **A place is good** while the counter hasn't come within a quarter of the ring of writing over it.
  A seen cluster whose place is good keeps it. Any other one takes a new place in this frame.
- When the camera stands still, all places are good and nothing is unpacked.

Several copies may ask for the same cluster at once. The first to swap the table's word gets to add
to the counter; the others leave it to that one. `fill` runs after that and copies the place into
the seen cluster's row, which has a spare word, so the vertex shader reads no table.

## A frame

1. `cull`, as today, and it claims places. Each new one goes on a list.
2. `unpack`, 64 points to a workgroup, as many workgroups as the list has rows.
3. `fill`, as today, and it notes the place.
4. Draw. The vertex shader reads both ends of the slide side by side, 7 to 15 words a point.

The depth picture of the hiders comes before `cull`. It uses only clusters that already have a good
place. One that has none hides nothing for a frame, which costs a little time and is never wrong.

## When it is full

- **Never a hole.** A cluster that finds no place in this frame is drawn straight from the packed
  form, by the slow way. It is the same picture, so nobody sees it.
- That happens for a frame or two after a jump, when more than a quarter of the ring is new.
- When everything in view needs more than three quarters of the ring, it would happen in every
  frame. So the streamer counts points as it counts triangles, and lowers the detail before that.
- A group can't give way to its coarser one on the card alone: all its clusters would have to go at
  once, in all buffers, and the streamer decides that. That's why the slow way is the way out.

## What isn't known yet

| Question | How it gets answered |
| --- | --- |
| Words needed in view | Claims alone, on today's pages |
| What the slow way costs as a branch | Two builds, drawing and compiling |
| The ring's size | From the first; 128 MB at most |
| Phones | Same build at the small size |
| Zones that read the author's numbers | Cratefall and Mossgate, by picture |

A phone may bind no more than 128 MB at once. That holds 4.8 million points at 7 words.

## Order of building

1. Claims alone, in today's engine: how many clusters, points and words a view needs, standing,
   flying and jumping. This decides whether the ring fits at all.
2. The ring and `unpack`, from today's pages. The pictures must stay the same, point for point.
3. The packed form in the pool, by a parameter, then for all.
