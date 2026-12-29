//! What all kinds of zones with a seat may take together of each table in the page, and what one of them should take at most: "One
//! seat for each kind of zone" in `docs/architecture.md`. This is the only place for the numbers. The page budgets by them
//! (`client::needs`), the cook warns by them (`cook::needs`), and `packages/sdk/test/limits.test.ts` holds what authors are told
//! against them.

/// One table.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Limit {
    /// What it counts, in plain words.
    pub name: &'static str,
    /// For all kinds with a seat together.
    pub most: u32,
    /// So many kinds always have to fit side by side: the 3 x 3 cells round the camera, or the four that meet at a corner for what
    /// only the nearest get.
    pub zones: u32,
}

const fn nine(name: &'static str, most: u32) -> Limit {
    Limit { name, most, zones: 9 }
}

const fn four(name: &'static str, most: u32) -> Limit {
    Limit { name, most, zones: 4 }
}

pub const MATERIALS: Limit = nine("materials", 8_192);
pub const SPACES: Limit = nine("spaces", 4_096);
pub const LAMPS: Limit = nine("lamps", 8_192);
pub const LIVE: Limit = nine("live values", 680);
pub const TEXTURE_WORDS: Limit = nine("words about textures", 131_072);
/// Facts and shader text, without the engine's own text. On a computer the page allows 4 MB more: `client::needs::BUDGETS`.
pub const KEPT: Limit = nine("bytes that stay in main memory", 28 << 20);
pub const FIELDS: Limit = four("fields of plants", 128);
pub const PLANT_SHAPES: Limit = four("shapes of plants", 2_048);
pub const PLANT_PAGES: Limit = four("pages of plants", 128);
pub const MAP_BLOCKS: Limit = four("blocks of field maps", 832);
/// The page has 256 draw lists for all sorts together, and they are all given away: one more here is one less for what one sees
/// through, `OWN_LISTS` in `client::world::seated`.
pub const SHADERS: Limit = four("shaders of its own", 82);
/// As many as kinds have a seat for their tables, so that each can have one. They come with the tables, far from their zone.
pub const SKIES: Limit = nine("skies of its own", 24);
pub const MODELS: Limit = nine("models", 65_536);
/// Each kind counts once and brings all it has or none, so a city of 16,000 models needs room for its own and its neighbours'. On
/// computers twice as many: `PARTS_SEATED`.
pub const PARTS: Limit = nine("shapes of parts of models", PARTS_SEATED[1]);

/// Parts of models that all kinds with a seat may have together, on computers and in the pools for phones. The pools hold half as
/// many rows again: `gpu::rows`. Doubled for computers it takes 2.9 MB more.
pub const PARTS_SEATED: [u32; 2] = [196_608, 98_304];

/// The page has rows for so many cells a side, with their blocks: `gpu::rows::CELLS`.
pub const WORLD_SIDE: u32 = 81;

/// In the order of `ZoneHead::needs`.
pub const LIMITS: [Limit; 14] =
    [MATERIALS, SPACES, LAMPS, LIVE, TEXTURE_WORDS, KEPT, FIELDS, PLANT_SHAPES, PLANT_PAGES, MAP_BLOCKS, SHADERS, SKIES, MODELS, PARTS];

/// One part in so many of a budget, or of the seats, stays free for coming and going.
const FREE: u32 = 12;

/// So much of a budget, or of the seats, may be taken at once.
pub const fn most_of(n: u32) -> u32 {
    let free = if n / FREE > 1 { n / FREE } else { 1 };
    if n < 2 { n } else { n - free }
}

impl Limit {
    /// What one zone may take, so that as many as have to can always sit.
    pub const fn share(&self) -> u32 {
        most_of(self.most) / self.zones
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn as_many_zones_as_have_to_fit_side_by_side() {
        assert!(LIMITS.iter().all(|l| l.share() > 0 && l.share() * l.zones <= most_of(l.most) && l.most > most_of(l.most)));
        assert_eq!([MATERIALS, LIVE, MAP_BLOCKS, MODELS].map(|l| l.share()), [834, 69, 190, 6_675]);
        assert_eq!([0, 1, 2, 12, 24, 100].map(most_of), [0, 1, 1, 11, 22, 92]);
    }
}
