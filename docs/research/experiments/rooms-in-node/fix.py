p='/Users/raynos/projects/game-demos/engine2/docs/research/rooms-as-code.md'
s=open(p).read()
def r(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
r("""**Nine Dragon V1 was not tested.** Its source looks favourable: 4,378 lines of
world code, and a level builder that takes no renderer (read).
""","""**Nine Dragon V1 was not tested by me.** Its own tests contain a helper that
builds all nine levels without a browser, so it should work (read, not run).
""")
r("""  Vite-only imports or workers. `tests/headless-world.ts` exists.
- **Canvas:** in the world code, only the sign pictures (`src/world/signs.ts`).
""","""  Vite-only imports or workers. `tests/headless-world.ts` builds the shafts and
  all nine levels with no browser. Its comment says the shapes and collision are
  exactly the browser's. I did not run it.
- **Canvas:** in the world code, only the sign pictures (`src/world/signs.ts`).
  That test uses a do-nothing canvas. A zone build needs a real one.
""")
open(p,'w').write(s)
