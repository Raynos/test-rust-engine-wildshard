# Trying it on a Windows PC or an Intel MacBook

The engine has never run on either. It should work there: nearly every such card
reads BC7, and the page makes its textures in that form. This page is for the
first who tries.

**What you need.** A Windows PC with a card from Nvidia, AMD or Intel, or the
16-inch MacBook Pro of 2019, and a current Chrome. Close other programs that
draw a lot, and plug in the charger.

1. Open the address of the world in Chrome.
2. Wait until it says that you can fly. The first visit downloads the world.
3. Fly over the village for a minute, then into two other zones (Esc opens the
   menu). Look for black, flickering or oddly coloured things, and for stutter.
4. Press Esc, open **Settings**, and press **Copy details**.
5. Send us what it copied, and a screenshot (Windows: Win + Shift + S, Mac:
   Cmd + Shift + 4) of whatever looked wrong.

**If it stops** with a message, press **Copy details** there and send that.
Please send it too if all went well: that is news as well.

**What the details say:** the card, the browser, the window's size, the form of
the textures (`uses ASTC` or `uses BC7`), how much memory the engine takes, what
the card lacks, pictures a second, and what happened last. No name, and nothing
from your disk.

**A laptop with two cards** may use the weak one. The line `adapter` names the
one in use. Help pages of other programs say how to choose the strong one for
Chrome: Windows Settings, System, Display, Graphics, add `chrome.exe`, Options,
High performance, Save, then close all of Chrome and open it again. If that
changes the `adapter` line, tell us.

**Three trials that help us most**, each at the end of the address:

| Add             | What it tells us                                    |
|-----------------|-----------------------------------------------------|
| `?pools=small`  | Whether memory is what is short                     |
| `?lacks=f16`    | Whether the short numbers in shaders are at fault   |
| `?lacks=limits` | Whether the card promises more than it can do       |

**The Mac app** has a part for Intel, also never tried. If it stops, press
**Copy report** and send that.
