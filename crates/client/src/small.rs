//! Small pictures that repeat, such as noises, as pictures of their own: `ws_small` in shade.wgsl. A look into one that is
//! cut into tiles takes three reads of a table and a texel, and that for each of two sizes. The card does all of it in one
//! look where the picture lies there whole with all its sizes, and a shader looks into a noise up to 39 times for a dot.
//! They are made of the same tiles, block by block, so nothing more is loaded. Until all are there, all is as without.

use gpu::rows::{SMALL_SIDE, SmallPart};

use crate::zone::Facts;

/// Texels of a tile that aren't its rim.
const USEFUL: u32 = 120;
/// So many of them at most. Each takes 350 KB on the card, and there are only as many as came near so far.
pub const MOST: u32 = 24;
const STEP: u32 = 6;
/// In a picture's flags: it lies there whole, and from bit 5 on where. `ws_tex` reads it.
const WHOLE: u32 = 16;

/// The mips of texture `t`, if it is one of these: no colours, no exact numbers, not read by its place, and it goes into
/// `SMALL_SIDE` evenly. Smaller ones would only lie there more often.
fn mips(facts: &Facts, t: usize) -> Option<&[[u32; 4]]> {
    let [first, count, flags, size] = *facts.textures.get(t)?;
    let side = size & 0xffff;
    let fits = flags & 15 == 2 && size >> 16 == side && [SMALL_SIDE, SMALL_SIDE / 2, SMALL_SIDE / 4].contains(&side) && count == side.ilog2() + 1;
    let mips = facts.mips.get(first as usize..(first + count) as usize)?;
    // All of it is copied in blocks of four by four.
    (fits && mips.iter().all(|m| m[2] & 0x0003_0003 == 0)).then_some(mips)
}

/// How many tiles one mip has.
fn tiles([_, wide, _, size]: [u32; 4]) -> u32 {
    wide * (size >> 16).div_ceil(USEFUL)
}

/// What this tile holds of those mips, and where that goes.
fn parts(mips: &[[u32; 4]], tile: u32) -> Vec<SmallPart> {
    let mut all = Vec::new();
    for (level, m) in (0..).zip(mips) {
        let [first, wide, at, size] = *m;
        let n = tile.wrapping_sub(first);
        if n >= tiles(*m) {
            continue;
        }
        let (side, corner) = (size & 0xffff, [at & 0xffff, at >> 16]);
        let to = [n % wide * USEFUL, n / wide * USEFUL];
        // The rim round a mip under four texels repeats it, so its one block holds it as often as it takes, and such blocks lie side
        // by side.
        let size = to.map(|v| (side - v).min(USEFUL).max(4));
        let every = side.max(4);
        let times = ((SMALL_SIDE >> level) / every).max(1);
        for k in 0..times * times {
            let again = [k % times * every, k / times * every];
            all.push(SmallPart { level, from: corner, to: [to[0] + again[0], to[1] + again[1]], size });
        }
    }
    all
}

struct One {
    kind: u32,
    texture: usize,
    layer: u32,
    /// Its tiles, each once: whether it was copied, and whether the streamer still has it.
    tiles: Vec<(u32, bool, bool)>,
}

#[derive(Default)]
pub struct Smalls {
    all: Vec<One>,
    free: Vec<u32>,
    room: u32,
    /// Pictures that found no place, and are read tile by tile as before.
    pub lost: u32,
}

impl Smalls {
    /// How many layers the card has to have now. It gets some at a time, since each time all of them are copied.
    pub fn room(&self) -> u32 {
        self.room.next_multiple_of(STEP)
    }
    /// So many of them have a picture.
    pub fn count(&self) -> u32 {
        self.all.len() as u32
    }
    /// A tile of this kind is on its way to the card. Where else it goes: to which layer, and what of it.
    pub fn came(&mut self, kind: u32, facts: &Facts, tile: u32) -> Vec<(u32, SmallPart)> {
        let mut to = Vec::new();
        for texture in 0..facts.textures.len() {
            let Some(mips) = mips(facts, texture) else { continue };
            let parts = parts(mips, tile);
            if parts.is_empty() {
                continue;
            }
            let at = self.all.iter().position(|o| o.kind == kind && o.texture == texture);
            let Some(at) = at.or_else(|| self.add(kind, texture, mips)) else {
                self.lost += 1;
                continue;
            };
            let one = &mut self.all[at];
            one.tiles.iter_mut().filter(|t| t.0 == tile).for_each(|t| (t.1, t.2) = (true, true));
            to.extend(parts.into_iter().map(|p| (one.layer, p)));
        }
        to
    }
    fn add(&mut self, kind: u32, texture: usize, mips: &[[u32; 4]]) -> Option<usize> {
        let layer = self.free.pop().or_else(|| {
            let next = (self.room < MOST).then_some(self.room)?;
            self.room += 1;
            Some(next)
        })?;
        let mut tiles: Vec<u32> = mips.iter().flat_map(|m| m[0]..m[0] + tiles(*m)).collect();
        tiles.sort_unstable();
        tiles.dedup(); // the small mips share one
        let tiles = tiles.into_iter().map(|t| (t, false, false)).collect();
        self.all.push(One { kind, texture, layer, tiles });
        Some(self.all.len() - 1)
    }
    /// The streamer gave up a tile. What was copied stays, until the last tile of its picture is gone.
    pub fn left(&mut self, kind: u32, tile: u32) {
        for one in self.all.iter_mut().filter(|o| o.kind == kind) {
            one.tiles.iter_mut().filter(|t| t.0 == tile).for_each(|t| t.2 = false);
        }
        let gone = self.all.extract_if(.., |o| o.tiles.iter().all(|t| !t.2));
        self.free.extend(gone.map(|o| o.layer));
    }
    /// The flags of a kind's texture as they have to be now. `on`: shaders may use what is there.
    pub fn flags(&self, kind: u32, texture: usize, flags: u32, on: bool) -> u32 {
        if flags & 15 != 2 {
            return flags;
        }
        let one = self.all.iter().find(|o| on && o.kind == kind && o.texture == texture);
        2 | one.filter(|o| o.tiles.iter().all(|t| t.1)).map_or(0, |o| WHOLE | o.layer << 5)
    }
}

/// Whether a zone has any.
pub fn has(facts: &Facts) -> bool {
    (0..facts.textures.len()).any(|t| mips(facts, t).is_some())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// As the cook lays them: whole tiles for what is large, and one for all that is small.
    fn picture(side: u32) -> Facts {
        let mut facts = Facts::default();
        let mut next = 7;
        let mut x = 4;
        for level in 0..=side.ilog2() {
            let s = side >> level;
            let high = s.div_ceil(USEFUL);
            let is_small = s + 8 <= 64;
            facts.mips.push([if is_small { 90 } else { next }, high, if is_small { x | 4 << 16 } else { 4 | 4 << 16 }, s | s << 16]);
            if is_small { x += (s + 8).next_multiple_of(4) } else { next += high * high }
        }
        facts.textures.push([0, side.ilog2() + 1, 2, side | side << 16]);
        facts
    }

    /// Every block of every size is written, and with the texels that belong there.
    #[test]
    fn all_of_a_picture_is_copied_and_to_its_place() {
        for side in [SMALL_SIDE, SMALL_SIDE / 2, SMALL_SIDE / 4] {
            let facts = picture(side);
            let mips = mips(&facts, 0).expect("one of these");
            let mut seen: Vec<Vec<u32>> = (0..mips.len()).map(|l| vec![0; ((SMALL_SIDE >> l).div_ceil(4).pow(2)) as usize]).collect();
            for tile in 0..100 {
                for p in parts(mips, tile) {
                    let (m, across) = (mips[p.level as usize], SMALL_SIDE >> p.level);
                    let (own, n) = (m[3] & 0xffff, tile - m[0]);
                    let first = [n % m[1] * USEFUL, n / m[1] * USEFUL];
                    assert!(p.size.iter().chain(&p.to).chain(&p.from).all(|v| v % 4 == 0));
                    assert!((0..2).all(|k| p.from[k] + p.size[k] <= 128 && p.to[k] + p.size[k] <= across.max(4)));
                    // What lies at texel `to` is texel `first` of the picture, as often as it repeats.
                    assert!((0..2).all(|k| p.to[k] % own == first[k] % own), "{p:?}");
                    for i in 0..p.size[0] / 4 * p.size[1] / 4 {
                        let [w, x, y] = [p.size[0] / 4, p.to[0] / 4, p.to[1] / 4];
                        seen[p.level as usize][((y + i / w) * across.div_ceil(4) + x + i % w) as usize] += 1;
                    }
                }
            }
            assert!(seen.iter().flatten().all(|&n| n == 1), "{side}: {seen:?}");
        }
    }

    #[test]
    fn it_is_read_once_all_its_tiles_came_and_goes_with_the_last() {
        let facts = picture(SMALL_SIDE);
        let mut all = Smalls::default();
        let tiles: Vec<u32> = (0..100).filter(|&t| !parts(mips(&facts, 0).unwrap(), t).is_empty()).collect();
        assert_eq!(tiles.len(), 25 + 9 + 4 + 1 + 1);
        for &t in &tiles {
            assert_eq!(all.flags(3, 0, 2, true), 2);
            assert!(!all.came(3, &facts, t).is_empty());
        }
        assert_eq!((all.flags(3, 0, 2, true), all.flags(3, 0, 18, false), all.flags(4, 0, 2, true)), (18, 2, 2));
        assert!(all.came(3, &facts, 50).is_empty());
        all.came(5, &facts, 7);
        assert_eq!((all.room, all.room()), (2, STEP));
        for &t in &tiles[1..] {
            all.left(3, t);
        }
        assert_eq!((all.count(), all.flags(3, 0, 18, true)), (2, 18), "what was copied is still right");
        all.left(3, tiles[0]);
        assert_eq!((all.count(), all.flags(3, 0, 18, true)), (1, 2));
        all.came(6, &facts, 7);
        assert_eq!(all.room, 2, "the free layer is taken again");
    }

    /// One too many is read tile by tile, and the others stay as they are.
    #[test]
    fn who_finds_no_place_is_read_as_before() {
        let (facts, mut all) = (picture(SMALL_SIDE), Smalls::default());
        for kind in 0..MOST {
            assert!(!all.came(kind, &facts, 7).is_empty());
        }
        assert!(all.came(MOST, &facts, 7).is_empty());
        assert_eq!((all.room(), all.lost, all.flags(MOST, 0, 2, true)), (MOST, 1, 2));
    }

    #[test]
    fn others_stay_as_they_are() {
        let mut facts = picture(SMALL_SIDE);
        assert!(has(&facts));
        // Colours, one that doesn't repeat, exact numbers, one that is read by its place.
        for flags in [3, 0, 6, 10] {
            facts.textures[0][2] = flags;
            assert!(!has(&facts));
            assert_eq!(Smalls::default().flags(0, 0, flags, true), flags);
        }
        let mut odd = picture(SMALL_SIDE);
        odd.mips[8][2] += 1;
        assert!(!has(&odd), "no block begins there");
        assert!(!has(&picture(1024)));
    }
}
