//! What a kind of zone has on the card hangs on its seats, and here it comes and goes. The streamer
//! says who sits: `stream::seats`. "One seat for each kind of zone" in `docs/architecture.md` says
//! what each rung holds, and what stands in for a kind without it.

use stream::nearest::Stands;
use stream::seats::{MODELS, Seat};

use super::*;
use crate::came::Later;
use crate::held::{Held, ROWS_FOR_TWO};
use crate::lists::take_list;
use crate::needs::{BUDGETS, SEATS};
use crate::patches::{AWAY, COMES, is_here};
use crate::seat_rows::model_rows;
use crate::zone::WHOLE_HERE;

/// Page slots for the shapes of plants, after the far records.
pub(super) const PLANT_SLOTS: u32 = BUDGETS[PLANTS][needs::PLANT_PAGES] / 2 * ROWS_FOR_TWO;
/// In the table of textures: the picture of the ground of each kind whose file is open. Before them
/// are the words of those with a seat.
const PICTURES_AT: u32 = BUDGETS[TABLES][needs::TEX_WORDS] / 2 * ROWS_FOR_TWO;
/// The picture's tiles and its row: see `ws_ground`.
const PICTURE_TILES: u32 = 6;
/// Its row begins on a multiple of four, since the card reads the table in fours.
const PICTURE_ROW: u32 = PICTURE_TILES.next_multiple_of(4);
const PICTURE_WORDS: u32 = PICTURE_ROW + 4;
/// Draw lists for zones' own shaders: for solid things, and for see-through materials. Of those nearly
/// each has its own.
const OWN_LISTS: [u32; 2] = [BUDGETS[SHADERS][0] + FAR_LISTS, 139];
/// So many of the first sort are for looks from afar, one for each zone that sits. They come last, behind what is near.
const FAR_LISTS: u32 = SEATS[TABLES];
/// The first of the lists for see-through materials. The baked ones stand before all own ones of their sort.
const FIRST_THROUGH: u32 = 8 + OWN_LISTS[0];
/// Blocks of field maps that go to the card in one frame: 2 MB.
const BLOCKS_A_FRAME: usize = 32;
/// With more zones to write than this, all are written at once.
const FEW: usize = 256;
/// Metres in a second of who flies fast. A zone's shaders are wanted when that one could be there, so the nearest are made first.
const FLIES: f64 = 40.0;
/// Its sky a little before all else, in seconds.
const SKY_FIRST: f64 = 0.5;
/// The streamer needs four frames to look at all places, and may be in the middle.
const QUIET: u32 = 8;

/// What filling a seat is called where somebody measures it, for each rung.
const NAMES: [&str; RUNGS] = ["picture", "tables", "plants", "models", "shaders", "see-through shaders", "plain shaders"];

/// The draw lists of the painted look, which all zones share.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Painted {
    /// By `Variant::bits`.
    baked: [u32; 8],
    /// The ring road's, with its lines, or `NONE`: `gpu::rows::Setup::road`. It is one of `OWN_LISTS`, and nobody misses that: what is
    /// seen through counts against the same budget and has lists of its own. If ever one is short, a zone waits and asks again.
    road: u32,
}

/// The rows of all tables, and who has them.
pub(super) struct Tables {
    files: Held<1>,
    /// Materials, lamps, live values, words about textures.
    kinds: Held<4>,
    /// Fields, shapes, pages, and rows in the list of blocks.
    plants: Held<4>,
    /// Models, and their parts.
    models: Held<2>,
    /// Blocks of field maps that nobody has.
    blocks: Vec<u32>,
    /// Draw lists that nobody has: solid ones, and see-through ones.
    lists: [Vec<u32>; 2],
    /// The same for looks from afar.
    far: Vec<u32>,
    painted: Painted,
    /// Plants whose maps are on their way to the card.
    filling: maps::Waits<Filling, Blocks>,
    /// Seats for plants whose zone was opened without them, and hasn't got them yet.
    bare: Vec<Seat>,
    /// Seats to be filled for which there was no time yet.
    later: Later<Seat>,
    /// The card has no room for the maps of all kinds that sit, only for what is near the camera.
    near: bool,
    /// Which numbers its fields of plants go by.
    meadows: crate::plants::Room,
    /// Frames since a seat was last filled.
    quiet: u32,
    /// Kinds whose zones have to be written again, and whether their light has changed.
    stale: Vec<u32>,
    /// Kinds that sit on each rung.
    sits: [Vec<u32>; RUNGS],
    light: bool,
}

/// Blocks of a kind's maps on their way to the card.
struct Filling {
    seat: Seat,
    /// Which they are, and where on the card they go.
    which: Vec<u32>,
    to: Vec<u32>,
    /// Everything else about its plants, if they aren't shown yet.
    rows: Option<Plants>,
}

/// The map of a field in blocks, as a loader sent it.
struct Blocks(Made);

impl maps::Blocks for Blocks {
    fn blocks(&self) -> f64 {
        self.0.bytes().length() as f64 / (FIELD_BLOCK_WORDS * 4) as f64
    }
}

impl Drop for Blocks {
    fn drop(&mut self) {
        self.0.let_go();
    }
}

/// What a kind has. Without a part of it the zone is drawn without that.
#[derive(Default)]
pub(super) struct At {
    file: Option<File>,
    tables: Option<InTables>,
    plants: Option<Plants>,
    pub models: Option<[Rows; 2]>,
    /// It has its own shaders, or they are being made, for each of `needs::OWN`.
    pub shaders: [bool; 3],
}

#[derive(Clone, Copy)]
struct File {
    spaces: u32,
    /// Its first word in the table of textures.
    picture: u32,
}

#[derive(Clone, Copy)]
struct InTables {
    materials: u32,
    /// The first of its rows of textures, which are four words each.
    textures: u32,
    lamps: u32,
    live: u32,
    /// The first word of its tiles.
    tiles: u32,
}

struct Plants {
    pub fields: u32,
    shapes: u32,
    pages: u32,
    /// Its first row in the list of blocks, and the blocks: see `patches::AWAY`.
    list: u32,
    blocks: Vec<u32>,
    seat: Seat,
    /// A part of its maps can't be read, so nobody asks for more of them.
    broken: bool,
}

impl Plants {
    /// These blocks of its maps are on the card now, in these places.
    fn set_blocks(&mut self, pools: &Pools, which: &[u32], to: &[u32]) {
        for (&n, &block) in which.iter().zip(to) {
            self.blocks[n as usize] = block;
        }
        // Nobody reads the rows of blocks that aren't there: `patches::has_tile`.
        let there = self.blocks.iter().map(|&b| if is_here(b) { b } else { 0 });
        pools.write_field_blocks(self.list, &there.collect::<Vec<_>>());
    }
}

impl At {
    /// The row of its first field, once its plants may be drawn.
    pub fn fields(&self) -> Option<u32> {
        self.plants.as_ref().map(|p| p.fields)
    }
    /// Where on the card each block of its maps is, one field after another.
    pub fn maps(&self) -> Option<&[u32]> {
        self.plants.as_ref().map(|p| &p.blocks[..])
    }
    pub fn lamps(&self) -> Option<u32> {
        self.tables.map(|t| t.lamps)
    }
    pub fn spaces(&self) -> Option<u32> {
        self.file.map(|f| f.spaces)
    }
}

fn rows(budget: u32) -> Rows {
    Rows {
        first: 0,
        len: budget / 2 * ROWS_FOR_TWO,
    }
}

fn solid(v: Variant) -> bool {
    !matches!(v.alpha, Alpha::Blend | Alpha::Add)
}

impl Tables {
    /// `plant_slots`: the first page slot for shapes of plants.
    pub fn new(sizes: &gpu::rows::PoolSizes, plant_slots: u32, has_road: bool) -> Self {
        let all = needs::budgets(None, sizes);
        let [t, p] = [all[TABLES], all[PLANTS]];
        // The solid baked lists come first, then as many of the zones' own as may be, and then the same
        // for what one sees through.
        let mut baked = [0; 8];
        let mut next = [0, 4 + OWN_LISTS[0]];
        for bits in 0..8 {
            let next = &mut next[!solid(Variant::from_bits(bits)) as usize];
            baked[bits as usize] = *next;
            *next += 1;
        }
        let road = if has_road { next[0] } else { NONE };
        let blocks = sizes.map_blocks().min(p[needs::MAP_BLOCKS]);
        let most = SEATS.iter().sum::<u32>() as usize;
        let shapes = Rows {
            first: 0,
            len: gpu::rows::PLANT_SHAPES,
        };
        Tables {
            files: Held::new(
                SEATS[FILE] as usize,
                [Rows {
                    first: 0,
                    len: sizes.spaces - 2 - gpu::rows::SHUT_SPACES,
                }],
            ),
            kinds: Held::new(
                SEATS[TABLES] as usize,
                [
                    rows(t[needs::MATERIALS]),
                    rows(t[needs::LAMPS]),
                    rows(t[needs::LIVE]),
                    rows(t[needs::TEX_WORDS]),
                ],
            ),
            plants: Held::new(
                SEATS[PLANTS] as usize,
                [
                    Rows {
                        first: 0,
                        len: FIELD_ROWS,
                    },
                    shapes,
                    Rows {
                        first: plant_slots,
                        len: PLANT_SLOTS,
                    },
                    Rows {
                        first: 0,
                        len: FIELD_BLOCK_ROWS,
                    },
                ],
            ),
            models: Held::new(
                SEATS[MODELS] as usize,
                [needs::MODEL_ROWS, needs::PART_SHAPES].map(|n| rows(all[MODELS][n])),
            ),
            blocks: (0..blocks).rev().collect(),
            lists: [
                (next[0] + u32::from(has_road)..next[0] + OWN_LISTS[0] - FAR_LISTS).rev().collect(),
                (next[1]..next[1] + OWN_LISTS[1]).rev().collect(),
            ],
            far: (next[0] + OWN_LISTS[0] - FAR_LISTS..next[0] + OWN_LISTS[0]).rev().collect(),
            painted: Painted { baked, road },
            filling: maps::Waits::new(2 * SEATS[PLANTS] as usize),
            bare: Vec::new(),
            later: Later::new(most),
            near: blocks < p[needs::MAP_BLOCKS],
            meadows: crate::plants::Room::of(sizes),
            quiet: 0,
            sits: SEATS.map(|n| Vec::with_capacity(n as usize)),
            stale: Vec::with_capacity(most),
            light: false,
        }
    }

    /// All draw lists, with nobody's shaders yet.
    pub fn all_lists(has_road: bool) -> Vec<DrawList> {
        let mut lists = Vec::new();
        for see_through in [false, true] {
            let mut own = Variant::SOLID;
            for v in (0..8)
                .map(Variant::from_bits)
                .filter(|v| solid(*v) != see_through)
            {
                lists.push(DrawList {
                    group: None,
                    variant: v,
                    idle: false,
                    road: false,
                    of: NONE,
                });
                own = v;
            }
            let own = DrawList {
                group: None,
                variant: own,
                idle: true,
                road: false,
                of: NONE,
            };
            let mut own_lists = OWN_LISTS[see_through as usize];
            if has_road && !see_through {
                lists.push(DrawList { variant: Variant::SOLID, idle: false, road: true, ..own });
                own_lists -= 1;
            }
            lists.extend(std::iter::repeat_n(own, own_lists as usize));
        }
        lists
    }

    pub fn baked(&self) -> &[u32; 8] {
        &self.painted.baked
    }

    pub fn painted(&self) -> &Painted {
        &self.painted
    }

    /// Kinds that sit on this rung.
    pub fn sits(&self, rung: usize) -> &[u32] {
        &self.sits[rung]
    }

    /// Only the maps near the camera are on the card.
    pub fn near_only(&self) -> bool {
        self.near
    }

    /// Whether meadows are drawn as phones draw them, or lean computers: `plants::stand_whole`.
    pub fn meadows(&self) -> crate::plants::Room {
        self.meadows
    }

    /// Nothing is on its way into a seat, and the streamer has looked at all places since it last
    /// filled one.
    pub fn calm(&self) -> bool {
        self.filling.is_empty() && self.later.is_empty() && self.quiet > QUIET
    }

    fn change(&mut self, kind: u32, light: bool) {
        self.light |= light;
        if !self.stale.contains(&kind) {
            self.stale.push(kind);
        }
    }
}

impl World {
    /// Once a frame, after the streamer has decided: empties seats and fills others. True if any was
    /// filled, or is being filled.
    pub(super) fn seat(&mut self, r: &mut Renderer) -> bool {
        self.tables.quiet += 1;
        for i in 0..self.brain.tables_gone().len() {
            let s = self.brain.tables_gone()[i];
            // If it still waits, nothing of it is on the card.
            if !self.tables.later.call_off(&s) {
                let _piece = budget::piece("leaving a seat");
                self.leave_seat(r, s);
            }
            if usize::from(s.rung) == MODELS {
                self.costs_back(s.content, false);
            }
        }
        self.tables
            .later
            .add(self.brain.table_asks().iter().copied());
        let mut done = 0;
        while self.budget.goes_on(done, 1.0, now_ms) {
            let Some(s) = self.tables.later.next() else {
                break;
            };
            done += 1;
            let _piece = budget::piece(NAMES[usize::from(s.rung)]);
            if self.fill_seat(r, s) == Some(false) {
                self.tables.quiet = 0;
                continue; // more of it goes to the card in the next frames
            }
            let there = self.sits(s);
            if there {
                self.tables.sits[usize::from(s.rung)].push(s.content);
                self.seats_filled += 1;
                self.tables.quiet = 0;
            }
            let is_models = usize::from(s.rung) == MODELS;
            if there && is_models {
                self.costs_back(s.content, false);
            }
            let facts = &mut self.kinds[s.content as usize].facts;
            let costs = match there {
                false => None,
                // The brain has them from now on, and gives them back.
                true if is_models => facts.costs_read.take(),
                true => Some(Costs::default()),
            };
            if costs.is_some() && is_models {
                // Without these a part of a model counts by one box round all its copies.
                let stands = Stands::from_words(&facts.stands);
                self.brain.set_stands(s.content, stands.unwrap_or_default());
            }
            self.brain.tables(s, costs);
        }
        // Whose plants have come since then gets them now.
        let kinds = &self.kinds;
        let is_here = |s: &mut Seat| !kinds[s.content as usize].is_bare;
        let dressed: Vec<Seat> = self.tables.bare.extract_if(.., is_here).collect();
        for s in dressed {
            if self.open_plants(r, s).is_none() {
                self.brain.tables(s, None);
            }
        }
        let maps = budget::piece("maps of fields");
        self.move_maps();
        self.fill_maps(r);
        drop(maps);
        let _piece = budget::piece("rows of places");
        if std::mem::take(&mut self.tables.light) {
            self.write_spaces(r);
        }
        self.show_places(r);
        if !self.tables.later.is_empty() {
            self.tables.quiet = 0;
        }
        self.tables.quiet == 0 || !self.tables.filling.is_empty()
    }

    /// The brain needs the costs of this kind no more, so its facts have them again. `seated`: this brain ends.
    pub(super) fn costs_back(&mut self, content: u32, seated: bool) {
        let costs = self.brain.take_costs(content, seated);
        let facts = &mut self.kinds[content as usize].facts;
        if facts.costs_read.is_none() {
            facts.costs_read = costs;
        }
    }

    fn sits(&self, s: Seat) -> bool {
        let at = &self.kinds[s.content as usize].at;
        match usize::from(s.rung) {
            FILE => at.file.is_some(),
            TABLES => at.tables.is_some(),
            PLANTS => at.plants.is_some(),
            MODELS => at.models.is_some(),
            rung => at.shaders[rung - SHADERS],
        }
    }

    /// Writes what a kind needs on a rung. False if that takes more than this frame, and nothing if
    /// there is no room for it.
    fn fill_seat(&mut self, r: &mut Renderer, s: Seat) -> Option<bool> {
        let n = s.content as usize;
        match usize::from(s.rung) {
            FILE => self.open_file(r, s)?,
            TABLES => self.open_tables(r, s)?,
            PLANTS => {
                self.open_plants(r, s)?;
                return Some(false);
            }
            MODELS => {
                let f = &self.kinds[n].facts;
                let needs = [f.models.len() as u32, f.parts.len() as u32];
                let rows = self.tables.models.sit(s.seat, s.turn, needs).ok()?;
                let models: &[ModelRow] = &f.models;
                r.pools.write_models(rows[0].first, models);
                r.pools.write_part_shapes(rows[1].first, &f.parts);
                self.kinds[n].at.models = Some(rows);
                self.tables.change(s.content, false);
            }
            rung => self.open_shaders(r, n, rung)?,
        }
        Some(true)
    }

    fn open_file(&mut self, r: &Renderer, s: Seat) -> Option<()> {
        let k = &mut self.kinds[s.content as usize];
        let f = &k.facts;
        let needs = [f.spaces.len() as u32];
        let [spaces] = self.tables.files.sit(s.seat, s.turn, needs).ok()?;
        let picture = PICTURES_AT + s.seat * PICTURE_WORDS;
        if f.head.picture[0] != NONE {
            let mut words = [NONE; PICTURE_WORDS as usize];
            let [_, light @ ..] = f.head.picture_row;
            words[PICTURE_ROW as usize] = picture;
            words[PICTURE_ROW as usize + 1..].copy_from_slice(&light);
            r.pools.write_tex_table(picture, &words);
        }
        k.at.file = Some(File {
            spaces: spaces.first,
            picture,
        });
        k.light(self.lean);
        self.tables.change(s.content, true);
        Some(())
    }

    fn open_tables(&mut self, r: &mut Renderer, s: Seat) -> Option<()> {
        let away = self.kind_away(s.content);
        let k = &mut self.kinds[s.content as usize];
        let (f, pools) = (&k.facts, &r.pools);
        let n = needs::of(f)[TABLES];
        let needs = [
            n[needs::MATERIALS],
            n[needs::LAMPS],
            n[needs::LIVE],
            n[needs::TEX_WORDS],
        ];
        let [materials, lamps, live, words] = self.tables.kinds.sit(s.seat, s.turn, needs).ok()?;
        // Textures, then their mips, then the tiles. Every stretch is a multiple of four words.
        let mips = words.first + f.textures.len() as u32 * 4;
        let tiles = mips + f.mips.len() as u32 * 4;
        k.lamps.clear();
        k.moved_at = f64::NAN; // its movers carry some of them
        let slower = k.traits.looks.lamps_slower();
        k.lamps.extend(f.lamps.iter().map(|l| LampRow {
            slower,
            live: if l.live < 0 {
                -1
            } else {
                live.first as i32 + l.live
            },
            ..*l
        }));
        pools.write_lamps(lamps.first, &k.lamps);
        pools.write_live(live.first, &f.live);
        let rows = f
            .textures
            .iter()
            .map(|&[mip, a, c, d]| [mips + mip * 4, a, c, d]);
        let mut table = rows.collect::<Vec<_>>();
        table.extend(
            f.mips
                .iter()
                .map(|&[tile, a, c, d]| [tiles + tile, a, c, d]),
        );
        pools.write_tex_table(words.first, table.as_flattened());
        // The streamer names those that are there once it knows of the seat.
        pools.write_tex_table(tiles, &vec![NONE; f.head.tiles as usize]);
        k.at.tables = Some(InTables {
            materials: materials.first,
            textures: words.first / 4,
            lamps: lamps.first,
            live: live.first,
            tiles,
        });
        k.write_materials(pools);
        k.request(r, k.shaders(self.own_shaders), TABLES, away);
        if !k.far_with_near {
            k.show_far(r, s.content, &mut self.tables.far);
        }
        k.light(self.lean);
        k.write_bits(r, self.tables.painted());
        self.tables.change(s.content, true);
        Some(())
    }

    fn open_plants(&mut self, r: &mut Renderer, s: Seat) -> Option<()> {
        if self.kinds[s.content as usize].is_bare {
            self.tables.bare.push(s);
            return Some(());
        }
        let eyes = self.eyes_in(s.content);
        let k = &mut self.kinds[s.content as usize];
        let f = &k.facts;
        let n = needs::of(f)[PLANTS];
        let blocks = n[needs::MAP_BLOCKS];
        let none = vec![AWAY; blocks as usize];
        let which: Vec<u32> = if self.tables.near {
            // What doesn't fit stays away, and `move_maps` asks for it again.
            let [_, near] = patches::moves(&f.fields, &none, &eyes);
            patches::that_fit(near, self.tables.blocks.len())
        } else {
            (0..blocks).collect()
        };
        let left = self.tables.blocks.len().checked_sub(which.len())?;
        let needs = [
            n[needs::FIELDS],
            n[needs::PLANT_SHAPES],
            n[needs::PLANT_PAGES],
            blocks,
        ];
        let [fields, shapes, pages, list] = self.tables.plants.sit(s.seat, s.turn, needs).ok()?;
        let rows = Plants {
            fields: fields.first,
            shapes: shapes.first,
            pages: pages.first,
            list: list.first,
            blocks: none,
            seat: s,
            broken: false,
        };
        write_plants(&r.pools, f, &rows);
        let filling = Filling {
            seat: s,
            which,
            to: self.tables.blocks.split_off(left),
            rows: Some(rows),
        };
        self.load_maps(filling);
        Some(())
    }

    /// Asks for blocks of maps, which come in order.
    fn load_maps(&mut self, filling: Filling) {
        let kind = filling.seat.content;
        let fields = patches::by_field(&self.kinds[kind as usize].facts.fields, &filling.which);
        let counts = fields.iter().map(|f| f.len() as u32);
        let tickets = self.tables.filling.begin(filling, counts);
        for ((field, ticket), blocks) in (0..).zip(tickets).zip(&fields) {
            if !blocks.is_empty() {
                self.ask_map(ticket, kind, field, blocks);
            }
        }
    }

    /// The camera along the ground in each zone of this kind among the 3 x 3 round it.
    fn eyes_in(&self, kind: u32) -> Vec<[f32; 2]> {
        let Some(at) = self.last_at else {
            return Vec::new();
        };
        let away = (0..9).map(|n| [n % 3 - 1, n / 3 - 1]);
        let there = away.filter(|a| {
            let cell = [0, 1].map(|k| at.cell[k] - a[k]);
            let place = self.place_at.get(&cell);
            place.is_some_and(|&p| self.layout.places[p as usize].kind == kind)
        });
        there
            .map(|a| [0, 1].map(|k| [at.pos.x, at.pos.z][k] + a[k] as f32 * CELL_METRES))
            .collect()
    }

    /// Where not all maps fit: gives back what the camera has left behind, and asks for what comes near.
    fn move_maps(&mut self) {
        if !self.tables.near {
            return;
        }
        for i in 0..self.tables.sits[PLANTS].len() {
            let kind = self.tables.sits[PLANTS][i];
            let eyes = self.eyes_in(kind);
            let k = &mut self.kinds[kind as usize];
            let Some(rows) = k.at.plants.as_mut().filter(|p| !p.broken) else {
                continue;
            };
            let [gone, wanted] = patches::moves(&k.facts.fields, &rows.blocks, &eyes);
            for n in gone {
                let block = std::mem::replace(&mut rows.blocks[n as usize], AWAY);
                self.tables.blocks.push(block);
            }
            self.maps_short += wanted.len().saturating_sub(self.tables.blocks.len()) as u64;
            let which = patches::that_fit(wanted, self.tables.blocks.len());
            if which.is_empty() {
                continue;
            }
            which.iter().for_each(|&n| rows.blocks[n as usize] = COMES);
            let left = self.tables.blocks.len() - which.len();
            let filling = Filling {
                seat: rows.seat,
                which,
                to: self.tables.blocks.split_off(left),
                rows: None,
            };
            self.load_maps(filling);
        }
    }

    /// Sends some more blocks of field maps, from whichever have come. Whose are all there gets its
    /// plants.
    fn fill_maps(&mut self, r: &Renderer) {
        let filling = &mut self.tables.filling;
        while let Some(a) = self.map_inbox.borrow_mut().pop_front() {
            if a.turn == self.turn {
                filling.take(a.ticket, a.made.map(Blocks));
            }
        }
        let most = BLOCKS_A_FRAME.min(self.budget.copies_left(now_ms()) as usize);
        filling.write(most, |f, n, from, at| {
            let at = at * FIELD_BLOCK_WORDS * 4;
            r.pools
                .write_field_map_from(f.to[n as usize], from.0.bytes(), at);
        });
        while let Some((f, whole)) = self.tables.filling.done() {
            let (seat, k) = (f.seat, &mut self.kinds[f.seat.content as usize]);
            let Some(mut rows) = f.rows else {
                // More of what is shown already.
                let Some(rows) = k.at.plants.as_mut() else {
                    self.tables.blocks.extend(f.to);
                    continue;
                };
                if !whole {
                    rows.broken = true;
                    f.which.iter().for_each(|&n| rows.blocks[n as usize] = AWAY);
                    self.tables.blocks.extend(f.to);
                    continue;
                }
                let mut first = 0;
                for (row, spread) in k.facts.fields.iter().zip(&mut k.spread) {
                    let all = first..first + maps::blocks([row.w, row.h]);
                    first = all.end;
                    let had = &rows.blocks[all.start as usize..all.end as usize];
                    // Where nothing of the field was, it grows from the eye as it does in a new zone.
                    if f.which.iter().any(|n| all.contains(n)) && !had.iter().any(|&b| is_here(b)) {
                        *spread = 0.0;
                    }
                }
                rows.set_blocks(&r.pools, &f.which, &f.to);
                continue;
            };
            if whole {
                rows.set_blocks(&r.pools, &f.which, &f.to);
                for (i, &share) in k.spread.iter().enumerate() {
                    write_field(&r.pools, &k.facts, &rows, i, share);
                }
                k.at.plants = Some(rows);
            } else {
                // Its file is broken there. It keeps the seat, or it would be asked for again and
                // again, and stands there without plants.
                self.tables.blocks.extend(f.to);
            }
            self.tables.sits[PLANTS].push(seat.content);
            self.seats_filled += 1;
            self.brain.tables(seat, Some(Costs::default()));
        }
    }

    fn open_shaders(&mut self, r: &mut Renderer, n: usize, rung: usize) -> Option<()> {
        let away = self.kind_away(n as u32);
        let k = &mut self.kinds[n];
        let through = |kind: u32| !solid(Variant::from_bits(kind as u8)) as usize;
        let mut count = [0; 2];
        let own = k.facts.jobs.iter().enumerate().filter(|j| needs::rung_of(&k.facts, j.0) == rung);
        own.for_each(|(_, j)| count[through(j.kind)] += 1);
        let lists = &mut self.tables.lists;
        if (0..2).any(|i| lists[i].len() < count[i]) {
            return None;
        }
        k.request(r, k.shaders(self.own_shaders), rung, away);
        let sheets = k.facts.looks.iter().enumerate();
        let sheets = sheets.filter(|(_, l)| rung == THROUGH && through(l.variant) == 1);
        // When there are too few for that, those with one shader share a list.
        let each = sheets.clone().count() <= lists[1].len();
        for (i, look) in sheets.filter(|_| each) {
            k.through[i] = take_list(&mut lists[1], Variant::from_bits(look.variant as u8))?;
            let job = k.jobs.get(look.job as usize);
            let list = DrawList {
                group: job.copied().filter(|&h| h != Handle::NONE),
                variant: Variant::from_bits(look.variant as u8),
                idle: false,
                road: false,
                of: n as u32,
            };
            r.set_list(k.through[i], list);
        }
        for (i, job) in k.facts.jobs.iter().enumerate() {
            if needs::rung_of(&k.facts, i) != rung || each && through(job.kind) == 1 {
                continue;
            }
            let variant = Variant::from_bits(job.kind as u8);
            k.lists[i] = take_list(&mut lists[through(job.kind)], variant)?;
            let list = DrawList {
                group: Some(k.jobs[i]).filter(|&h| h != Handle::NONE),
                variant,
                idle: false,
                road: false,
                of: n as u32,
            };
            r.set_list(k.lists[i], list);
        }
        k.at.shaders[rung - SHADERS] = true;
        if k.far_with_near && rung == SHADERS {
            k.show_far(r, n as u32, &mut self.tables.far);
            self.tables.change(n as u32, false);
        }
        k.write_bits(r, self.tables.painted());
        Some(())
    }

    /// What one sees through is drawn zone by zone, the farthest first: a line of sight that leaves the
    /// camera's zone only ever gets to zones that are more steps away. So the order changes only when the
    /// camera crosses a border, and from there nobody sees both sides at once. Within a zone it is
    /// the order of materials in its file.
    pub(super) fn order_lists(&self, r: &mut Renderer) {
        let Some(at) = self.last_at else { return };
        let mut near = [(0, NONE); 9];
        for (i, near) in near.iter_mut().enumerate() {
            let [x, z] = [i as i32 % 3 - 1, i as i32 / 3 - 1];
            if let Some(&place) = self.place_at.get(&[at.cell[0] + x, at.cell[1] + z]) {
                *near = (x.abs() + z.abs(), self.layout.places[place as usize].kind);
            }
        }
        near.sort_unstable();
        // A kind that stands here more than once goes by its nearest zone.
        let steps = |kind: u32| near.iter().find(|n| n.1 == kind).map_or(3, |n| n.0);
        let sits = &self.tables.sits[THROUGH];
        let lists = (0..4).rev().flat_map(|far| {
            let kinds = sits.iter().filter(move |&&k| steps(k) == far);
            kinds.flat_map(|&k| {
                let k = &self.kinds[k as usize];
                let sheets = k
                    .through
                    .iter()
                    .chain(k.lists.iter().filter(|&&l| l >= FIRST_THROUGH));
                sheets.copied().filter(|&l| l != NONE)
            })
        });
        r.set_order(FIRST_THROUGH, lists);
    }

    /// Nothing is drawn from this seat any more, from this frame on.
    fn leave_seat(&mut self, r: &mut Renderer, s: Seat) {
        let n = s.content as usize;
        let light = matches!(usize::from(s.rung), FILE | TABLES);
        self.tables.change(s.content, light);
        self.tables.sits[usize::from(s.rung)].retain(|&k| k != s.content);
        let k = &mut self.kinds[n];
        match usize::from(s.rung) {
            FILE => {
                k.at.file = None;
                self.tables.files.leave(s.seat, s.turn);
            }
            TABLES => {
                k.at.tables = None;
                if !k.far_with_near {
                    k.hide_far(r, &mut self.tables.far);
                }
                k.light(self.lean);
                self.tables.kinds.leave(s.seat, s.turn);
                self.forget_shaders(r, n, TABLES);
            }
            PLANTS => {
                self.tables.bare.retain(|b| *b != s);
                while let Some(part) = self.tables.filling.remove(|f| f.seat == s) {
                    self.tables.blocks.extend(part.to);
                }
                if let Some(rows) = k.at.plants.take() {
                    let here = rows.blocks.into_iter().filter(|&b| is_here(b));
                    self.tables.blocks.extend(here);
                }
                self.tables.plants.leave(s.seat, s.turn);
            }
            MODELS => {
                k.at.models = None;
                self.tables.models.leave(s.seat, s.turn);
                for i in 0..self.active.len() {
                    let place = self.active[i] as usize;
                    let of = self.layout.places[place].kind as usize;
                    if of == n && self.rooms.of(place).is_some() {
                        self.rooms.leave(place);
                    }
                }
            }
            rung => {
                k.at.shaders[rung - SHADERS] = false;
                if k.far_with_near && rung == SHADERS {
                    k.hide_far(r, &mut self.tables.far);
                    self.tables.change(n as u32, false);
                }
                let own = k.lists.iter_mut().zip(&k.facts.jobs).enumerate();
                for (_, (list, job)) in own.filter(|j| needs::rung_of(&k.facts, j.0) == rung) {
                    let list = std::mem::replace(list, NONE);
                    if list == NONE {
                        continue;
                    }
                    let variant = Variant::from_bits(job.kind as u8);
                    r.set_list(
                        list,
                        DrawList {
                            group: None,
                            variant,
                            idle: true,
                            road: false,
                            of: NONE,
                        },
                    );
                    self.tables.lists[!solid(variant) as usize].push(list);
                }
                for (list, look) in k.through.iter_mut().zip(&k.facts.looks).filter(|_| rung == THROUGH) {
                    let list = std::mem::replace(list, NONE);
                    if list != NONE {
                        let list_of_none = DrawList {
                            group: None,
                            variant: Variant::from_bits(look.variant as u8),
                            idle: true,
                            road: false,
                            of: NONE,
                        };
                        r.set_list(list, list_of_none);
                        self.tables.lists[1].push(list);
                    }
                }
                k.write_bits(r, self.tables.painted());
                self.forget_shaders(r, n, rung);
            }
        }
    }

    /// Shaders that nobody has begun needn't be made, unless another kind waits for the same one. Where few may sit, those
    /// that are made go too: `Params::own`.
    fn forget_shaders(&mut self, r: &mut Renderer, n: usize, rung: usize) {
        for i in 0..self.kinds[n].jobs.len() {
            if self.kinds[n].rung_of(i) != rung {
                continue;
            }
            let h = std::mem::replace(&mut self.kinds[n].jobs[i], Handle::NONE);
            let mut all = self.kinds.iter().flat_map(|k| &k.jobs);
            let state = r.pipelines.state(h);
            let goes = state == State::Queued || self.own_most.is_some() && state != State::Dropped;
            if goes && !all.any(|&other| other == h) {
                r.pipelines.cancel(h);
            }
        }
    }

    /// Tells the card where the zones of all kinds that came or went find their rows now.
    fn show_places(&mut self, r: &Renderer) {
        let mut stale = std::mem::take(&mut self.tables.stale);
        let zones = |k: &u32| self.zones_of[*k as usize].len();
        if stale.iter().map(zones).sum::<usize>() > FEW {
            let (cells, stills) = self.place_rows(0..self.layout.places.len());
            r.pools.write_cells(0, &cells);
            r.pools.write_instances(0, &stills);
        } else {
            for &i in stale.iter().flat_map(|&k| &self.zones_of[k as usize]) {
                let (cells, stills) = self.place_rows(i as usize..i as usize + 1);
                r.pools.write_cells(i, &cells);
                r.pools.write_instances(i, &stills);
            }
        }
        stale.clear();
        self.tables.stale = stale;
    }

    fn place_rows(&self, places: std::ops::Range<usize>) -> (Vec<CellRow>, Vec<InstanceRow>) {
        let still = |i: usize| still(self.layout.places[i].cell, self.spaces_of(i));
        (
            places.clone().map(|i| self.cell_row(i)).collect(),
            places.map(still).collect(),
        )
    }

    /// The first row of a zone's own light. While its file isn't open, that of its first space, or of all zones
    /// together if there are too many kinds.
    pub(super) fn spaces_of(&self, place: usize) -> u32 {
        let kind = self.layout.places[place].kind as usize;
        let own = self.kinds[kind].at.spaces();
        own.or(self.shut_space(kind)).unwrap_or(self.shared_space())
    }

    pub(super) fn cell_row(&self, place: usize) -> CellRow {
        let kind = self.layout.places[place].kind;
        let k = &self.kinds[kind as usize];
        let (tables, room) = (k.at.tables, self.rooms.of(place));
        let [models, shapes, parts, part_count] = model_rows(k.at.models, room);
        // Low graphics make no look from afar. What is never painted wears its near shader there too, which has the same drawing.
        let far = match self.own_shaders {
            Shaders::All => k.far_list() << 8,
            Shaders::None => 0,
            _ => k.facts.never_far().filter(|_| tables.is_some()).map_or(0, |m| (m + 1) << 8 | CellRow::BY_NEAR),
        };
        // With `Params::own_sun` only on land in the zone's own light: its own, and that of zones with the same sun. On other land only its rim does.
        let sun = glam::Vec3::from_slice(&k.brief.space.sun_dir[..3]);
        let throws = CellRow::throws(if takes_shadows(k.traits.looks.light_of(0)) { self.number_of(sun) } else { 0 });
        CellRow {
            instance: place as u32,
            spaces: self.spaces_of(place),
            materials: tables.map_or(NONE, |t| t.materials),
            models,
            shapes,
            parts,
            part_count,
            open: (self.opened[place] > 0) as u32 | throws | (k.facts.hazes() as u32) << 2 | far,
            movers: room.map_or(NONE, |r| r.poses.first),
            lamps: tables.map_or(0, |t| t.lamps),
            lamp_count: tables.map_or(0, |_| k.facts.lamps.len() as u32),
            record: whole_page(self.first_shape + kind),
            cell: self.layout.places[place].cell,
            late: self.late.get(place).map_or(0, |l| l.0),
            came: self.late.get(place).map_or(0.0, |l| l.1),
        }
    }

    /// Tells the tables which tiles came or went.
    pub(super) fn write_tiles(&mut self, r: &mut Renderer) {
        for t in self.brain.tile_changes() {
            let mut slots = [NONE; stream::meta::MAX_PAGES];
            if t.loaded {
                slots = t.slots.map(u32::from);
            }
            let k = &self.kinds[t.content as usize];
            let whole = k.facts.whole();
            for (i, &slot) in t.slots[..t.count as usize].iter().enumerate() {
                let tile = t.first + i as u32;
                if !t.loaded {
                    self.smalls.iter_mut().for_each(|s| s.left(t.content, tile));
                }
                if whole.is_some_and(|w| w.place(tile).is_some()) {
                    slots[i] = NONE; // nobody looks for it by its slot
                    if !t.loaded && self.wholes.left(t.content, tile) {
                        r.pools.drop_whole(t.content);
                    }
                } else if !t.loaded {
                    self.numbers.left(slot);
                } else if k.facts.holds_numbers(t.first + i as u32) {
                    slots[i] = self.numbers.place(slot);
                }
            }
            let slots = &slots[..t.count as usize];
            if let Some(tables) = k.at.tables {
                r.pools.write_tex_table(tables.tiles + t.first, slots);
            }
            // The picture of the ground has words of its own, for zones without tables. Its smallest mip
            // comes first in the file.
            let [_, _, smallest] = k.facts.head.picture;
            let at = t.first.wrapping_sub(smallest);
            if let Some(file) = k.at.file.filter(|_| smallest != NONE && at < PICTURE_TILES) {
                r.pools.write_tex_table(file.picture + at, slots);
            }
        }
        // A small picture's row says where it lies once all of it is there.
        for (i, k) in self.kinds.iter_mut().enumerate() {
            let Some(smalls) = &self.smalls else { break };
            let first = k.at.tables.map(|t| t.tiles - 4 * (k.facts.textures.len() + k.facts.mips.len()) as u32);
            for (n, row) in k.facts.textures.iter_mut().enumerate() {
                let now = smalls.flags(i as u32, n, row[2], self.small_on);
                if std::mem::replace(&mut row[2], now) != now && let Some(first) = first {
                    r.pools.write_tex_table(first + 4 * n as u32 + 2, &[now]);
                }
            }
        }
        // Shaders ask the picture's own row whether all of it is there.
        for (i, k) in self.kinds.iter_mut().enumerate() {
            let Some(w) = k.facts.whole() else { continue };
            let is_whole = self.wholes.is_whole(i as u32);
            let row = &mut k.facts.textures[w.at][1];
            let now = *row & !WHOLE_HERE | if is_whole { WHOLE_HERE } else { 0 };
            if std::mem::replace(row, now) != now && let Some(t) = k.at.tables {
                let first = t.tiles - 4 * (k.facts.textures.len() + k.facts.mips.len()) as u32;
                r.pools.write_tex_table(first + 4 * w.at as u32 + 1, &[now]);
            }
        }
    }
}

impl Kind {
    /// Its own light, as far as it has rows: the picture of the ground, and what mirrors show.
    ///
    /// `lean`: a space with a veil, as the sea is, ends at the top of the highest of them. Else its haze fills the box of the whole zone, and all
    /// the air from the eye down to the sand counts as water. Zones' own shaders take that off again, but the painted look can't, and on lean
    /// computers it begins near by: shallows were turquoise all over.
    fn light(&mut self, lean: bool) {
        let Some(file) = self.at.file else {
            self.spaces.clear();
            return;
        };
        let (f, shows) = (
            &self.facts,
            self.spaces.first().map_or(0.0, |s| s.box_max[3]),
        );
        let veiled = |s: &format::Space| lean && s.sun_fog[3] < 0.0;
        let water = f.spaces.iter().filter(|s| veiled(s)).map(|s| s.box_max[1]).reduce(f32::max);
        let rows = f.spaces.iter().zip(&f.skies).enumerate().map(|(i, (s, &sky))| {
            let mut row = space_row(s, &f.head.bounds);
            if let Some(top) = water.filter(|_| veiled(s)) {
                row.box_max[1] = row.box_max[1].min(top);
            }
            row.light = self.traits.looks.light_of(i);
            row.air = self.traits.looks.air_of(i);
            if f.head.picture[0] != NONE {
                row.box_min[3] = (file.picture + PICTURE_ROW + 1) as f32;
                row.box_max[3] = shows;
            }
            let kept = |k: usize| f.keeps.get(k).zip(self.at.tables).map_or(0.0, |(&m, t)| (t.materials + m + 1) as f32);
            [row.light[2], row.light[3]] = [kept(0), kept(1)];
            // In mirrors of the first space stands the world's sky, and its haze reads the pictures of its own.
            // One like the sea shows its own colours there: the world's sky is far above it.
            let known = sky != NONE && sky == f.skies[0] && i == 0;
            row.amb_down[3] = self.at.tables.map_or(0.0, |t| {
                ZoneRow::own(t.live, known.then_some(t.materials + s.sky_material))
            });
            row
        });
        let rows: Vec<_> = rows.collect();
        self.spaces.clear();
        self.spaces.extend(rows);
    }

    /// The draw list of its looks that keep their picture far away, or 0, which is the painted look's.
    fn far_list(&self) -> u32 {
        let list = self.far_job().and_then(|j| self.lists.get(j)).copied().filter(|&l| l != NONE);
        list.filter(|_| self.at.tables.is_some()).unwrap_or(0)
    }

    /// Gives its look from afar a draw list, if it has one. Without a shader it is the painted look there too.
    fn show_far(&mut self, r: &mut Renderer, of: u32, lists: &mut Vec<u32>) {
        if let Some(i) = self.far_job().filter(|&i| self.jobs[i] != Handle::NONE)
            && let Some(list) = lists.pop()
        {
            self.lists[i] = list;
            r.set_list(list, DrawList { group: Some(self.jobs[i]), variant: Variant::SOLID, idle: false, road: false, of });
        }
    }

    fn hide_far(&mut self, r: &mut Renderer, lists: &mut Vec<u32>) {
        let Some(i) = self.far_job() else { return };
        let list = std::mem::replace(&mut self.lists[i], NONE);
        if list != NONE {
            r.set_list(list, DrawList { group: None, variant: Variant::SOLID, idle: true, road: false, of: NONE });
            lists.push(list);
        }
    }

    /// With which seat this one of its shaders comes.
    fn rung_of(&self, job: usize) -> usize {
        if self.far_with_near && self.facts.jobs[job].kind & FAR != 0 { SHADERS } else { needs::rung_of(&self.facts, job) }
    }

    fn far_job(&self) -> Option<usize> {
        self.facts.jobs.iter().position(|j| j.kind & FAR != 0)
    }

    /// Puts on this picture of its floors, or takes it off.
    pub(super) fn wear(&mut self, r: &Renderer, floor: Option<Worn>, painted: &Painted) {
        self.floor = floor;
        self.write_materials(&r.pools);
        self.write_bits(r, painted);
    }

    fn write_materials(&self, pools: &Pools) {
        let Some(t) = self.at.tables else { return };
        let rows = self.facts.materials.iter().map(|m| MaterialRow {
            textures: m.textures.map(|id| if MaterialRow::is_word(id) { id } else { t.textures + id }),
            ..*m
        });
        let mut rows: Vec<_> = rows.collect();
        for (i, part) in self.comes.iter().enumerate() {
            self.soft_ones(i).for_each(|m| rows[m].textures[15] = MaterialRow::comes(rows[m].textures[15], *part));
        }
        if let Some(f) = &self.floor {
            f.wear(&mut rows);
        }
        pools.write_materials(t.materials, &rows);
    }

    /// The materials of one of its jobs that come in softly: they are cut out. One with sixteen pictures has no room to say
    /// how far, but none of ours has that many.
    fn soft_ones(&self, job: usize) -> impl Iterator<Item = usize> {
        let f = &self.facts;
        let is_cut_out = |k: u32| k != SKY && Variant::from_bits(k as u8).alpha == Alpha::Mask;
        let looks = f.looks.iter().zip(&f.materials).enumerate();
        let all = looks.filter(move |(_, (l, m))| l.job == job as u32 && MaterialRow::is_word(m.textures[15]));
        all.filter(move |_| f.jobs.get(job).is_some_and(|j| is_cut_out(j.kind))).map(|(i, _)| i)
    }

    /// Can the look that all zones share draw all that one of its jobs does? That cuts by the first picture, unless it
    /// repeats or the material says itself what stands there meanwhile: strewn leaves and foam are cut by something else.
    fn is_cut_by_picture(&self, job: usize) -> bool {
        let repeats = |m: usize| match self.facts.materials[m].textures[0] {
            NONE => false,
            first => self.facts.textures.get(first as usize).is_some_and(|t| t[2] & 2 != 0),
        };
        let says = |m: usize| self.facts.materials[m].textures[15] != NONE;
        let mut all = self.soft_ones(job).peekable();
        all.peek().is_some() && !all.any(|m| repeats(m) || says(m))
    }

    /// Moves those of its shaders on that came after the first pictures: until then the painted look stood there.
    pub(super) fn come_softly(&mut self, r: &Renderer, dt: f32) {
        const SECONDS: f32 = 1.2;
        let Some(t) = self.at.tables else { return };
        // What nobody has written says that all is in.
        self.comes.resize(self.jobs.len(), 1.0);
        for (i, &h) in self.jobs.iter().enumerate().filter(|j| *j.1 != Handle::NONE) {
            let part = match r.pipelines.state(h) {
                State::Ready => (self.comes[i] + dt / SECONDS).min(1.0),
                State::Dropped => self.comes[i],
                _ => 0.0,
            };
            if part == self.comes[i] {
                continue;
            }
            self.comes[i] = part;
            for m in self.soft_ones(i) {
                let word = self.facts.materials[m].textures[15];
                r.pools.write_comes(t.materials + m as u32, word, part * part * (3.0 - 2.0 * part));
            }
        }
    }

    /// Which draw list each material is on: that of its own shader, or a baked one.
    fn write_bits(&self, r: &Renderer, painted: &Painted) {
        let Some(tables) = self.at.tables else {
            return;
        };
        let own = |list: Option<&u32>| list.copied().filter(|&l| l != NONE);
        let bits = self
            .facts
            .looks
            .iter()
            .zip(&self.through)
            .enumerate()
            .map(|(i, (l, sheet))| {
                let list = own(Some(sheet)).or_else(|| own(self.lists.get(l.job as usize)));
                let list = list.filter(|_| !self.own.passes_by(&self.facts, i));
                // The painted look of what is solid has room for a layer: floor.wgsl. A list of its own has that look
                // too where no shader was asked for.
                let has_shader = self.jobs.get(l.job as usize).is_some_and(|&h| h != Handle::NONE);
                let is_painted = (list.is_none() || !has_shader) && Variant::from_bits(l.variant as u8).alpha == Alpha::Solid;
                let floor = self.floor.as_ref().filter(|_| is_painted).map_or(0, |f| f.bits(i));
                // Without a word of the seat: before a visit and after it a zone has to look the same from afar.
                let ends = l.bits & PlacedRow::ENDS != 0 && self.own.ends(&self.facts, i, r.shares_cuts && self.is_cut_by_picture(l.job as usize));
                let bits = if ends { l.bits } else { l.bits & !PlacedRow::ENDS };
                let is_road = painted.road != NONE && is_painted && l.variant as u8 == Variant::SOLID.bits() && self.facts.is_road(i);
                let list = if is_road { Some(painted.road) } else { list };
                bits | floor | list.unwrap_or(painted.baked[l.variant as usize & 7]) << 4
            });
        r.pools
            .write_material_bits(tables.materials, &bits.collect::<Vec<_>>());
    }

    /// Asks for those of its shaders that go with this seat. One that is refused, because it was blamed for a lost
    /// card or because the list is full, draws as baked. `away`: metres to the nearest zone of this kind.
    fn request(&mut self, r: &mut Renderer, own: Shaders, rung: usize, away: f32) {
        let now = wanted_at(away, rung);
        let uses = Uses {
            numbers: self.facts.textures.iter().any(|t| t[2] & 4 != 0),
            small: r.small && crate::small::has(&self.facts),
            air: r.has_air() && self.traits.looks.has_air(),
        };
        self.own = own;
        let shares = |job| r.shares_cuts && self.is_cut_by_picture(job);
        let sees = self.shows_own_sky();
        let made: Vec<_> = (0..self.jobs.len()).map(|i| self.rung_of(i) == rung && own.has(&self.facts, i) && !shares(i) && (sees || self.facts.jobs[i].kind != SKY)).collect();
        let jobs = self.facts.jobs.iter().zip(&self.codes).enumerate();
        for (i, (job, code)) in jobs.filter(|j| made[j.0]) {
            let hash = content(job);
            let handle = if job.kind == SKY {
                r.pipelines.request_sky(hash, uses, code, now)
            } else {
                let variant = Variant::from_bits(job.kind as u8);
                r.pipelines.request(hash, variant, uses, code, now)
            };
            self.jobs[i] = handle.unwrap_or(Handle::NONE);
        }
    }

    /// One of its fields, with this share of its reach.
    pub(super) fn spread_field(&self, pools: &Pools, i: usize, share: f32) {
        if let Some(rows) = &self.at.plants {
            write_field(pools, &self.facts, rows, i, share);
        }
    }

    /// Whether anything of its own sky is ever seen: below the horizon, or all of it in a space like the sea.
    pub(super) fn shows_own_sky(&self) -> bool {
        self.traits.looks.shows_below() || crate::reads::seas(&self.facts)
    }

    pub(super) fn paints_sky(&self) -> crate::reads::OwnSky {
        crate::reads::OwnSky::of(&self.facts, self.traits.looks.shows_below())
    }

    /// How much of its own sky one sees who is in this of its spaces: 1 what is below the horizon, -1 everything, 0 nothing.
    pub(super) fn sky_from(&self, space: usize) -> f32 {
        let same = space > 0 && self.facts.skies.get(space).is_some_and(|&j| j != NONE && Some(&j) == self.facts.skies.first());
        if same { -1.0 } else { f32::from(self.traits.looks.shows_below()) }
    }

    /// What there is of its own sky. Whole is one whose shader is made, or will never be, with its coarse clouds, and one that nobody
    /// ever sees.
    pub(super) fn own_sky(&self, r: &Renderer, has_tile: impl Fn(u32) -> bool) -> Own {
        if !self.traits.looks.shows_below() {
            return Own::Whole;
        }
        let job = self.sky_job();
        let comes = job.is_some_and(|h| !matches!(r.pipelines.state(h), State::Ready | State::Dropped));
        match self.sky().filter(|_| !comes) {
            None => Own::Nothing,
            Some(_) if self.clouds.iter().all(|&b| has_tile(b)) => Own::Whole,
            Some(_) => Own::NoClouds,
        }
    }

    /// What draws its sky, if it has a shader of its own.
    pub(super) fn sky_job(&self) -> Option<Handle> {
        let job = self.facts.skies.first().filter(|_| self.sky().is_some());
        let job = job.and_then(|&j| self.jobs.get(j as usize)).copied();
        job.filter(|&h| h != Handle::NONE)
    }

    /// The camera sees its sky, or should, so one that was thrown out is made again.
    pub(super) fn keep_sky(&mut self, r: &mut Renderer, own: Shaders, away: f32) {
        if self.sky_job().is_some_and(|h| r.pipelines.state(h) == State::Dropped) {
            self.request(r, own, TABLES, away);
        }
    }

    /// Those of its shaders that still wait for their turn get it by how far the camera is now.
    pub(super) fn hurry(&self, r: &mut Renderer, away: f32) {
        for (i, &h) in self.jobs.iter().enumerate() {
            if h != Handle::NONE && r.pipelines.state(h) == State::Queued {
                r.pipelines.set_deadline(h, wanted_at(away, self.rung_of(i)));
            }
        }
    }

    /// A zone's first space and the material of its sky, while it has them.
    pub(super) fn sky(&self) -> Option<(u32, u32)> {
        let (file, tables) = (self.at.file?, self.at.tables?);
        let sky = self.facts.spaces.first().map_or(0, |s| s.sky_material);
        let known = (sky as usize) < self.facts.materials.len();
        Some((file.spaces, tables.materials + if known { sky } else { 0 }))
    }
}

/// When the shaders of this rung are wanted, in seconds, of a zone so many metres away.
fn wanted_at(away: f32, rung: usize) -> f64 {
    let sky = if rung == TABLES { SKY_FIRST } else { 0.0 };
    gpu::js::now_ms() / 1000.0 + f64::from(away) / FLIES - sky
}

/// One field, for `wgsl/grow.wgsl`.
fn write_field(pools: &Pools, f: &Facts, p: &Plants, i: usize, share: f32) {
    let row = &f.fields[i];
    let before = f.fields[..i].iter().map(|f| maps::blocks([f.w, f.h]));
    let row = FieldRow {
        first_shape: p.shapes + row.first_shape,
        map: FIELD_BLOCKS_AT + p.list + before.sum::<u32>(),
        reach: row.reach * share,
        ..*row
    };
    let words: &[u32] = bytemuck::cast_slice(std::slice::from_ref(&row));
    pools.write_field(p.fields + i as u32, words);
}

/// Everything about a kind's plants but the fields themselves and their maps.
fn write_plants(pools: &Pools, f: &Facts, p: &Plants) {
    let shapes = f.plant_shapes.iter().map(|s| PlantShapeRow {
        cluster: PlacedRow::cluster_word(whole_page(p.pages + s.page), s.first_cluster as u32),
        clusters: s.clusters.min(255) as u8,
        blades: (plants::blade(&f.plant_pages, s) * 2_000.0).round().min(255.0) as u8,
        lean: s.lean.map(|l| (l * 127.0) as i8),
        error: s.error,
        radius: s.radius,
    });
    pools.write_plant_shapes(p.shapes, &shapes.collect::<Vec<_>>());
    for (i, page) in f.plant_pages.as_chunks::<PAGE_WORDS>().0.iter().enumerate() {
        let (at, mut page) = (whole_page(p.pages + i as u32), *page);
        number_clusters(&mut page);
        if i % 2 == 0 {
            page[NEAR_AT as usize / 4] = at + whole_page(1) + 1;
        }
        pools.write_page(at, bytemuck::cast_slice(&page));
    }
}

const _: () = assert!(PICTURES_AT.is_multiple_of(4) && PICTURE_WORDS.is_multiple_of(4));
const _: () =
    assert!(PICTURES_AT + SEATS[FILE] * PICTURE_WORDS <= gpu::rows::PoolSizes::LAPTOP.tex_table);
const _: () = assert!(rows_fit());

/// Every table on the card holds what the budgets allow, and half as much again.
const fn rows_fit() -> bool {
    let (sizes, t) = (gpu::rows::PoolSizes::LAPTOP, BUDGETS[TABLES]);
    t[needs::MATERIALS] / 2 * ROWS_FOR_TWO <= sizes.materials
        && t[needs::LAMPS] / 2 * ROWS_FOR_TWO <= sizes.lamps
        // `ZoneRow::own` packs the first live value into ten bits.
        && t[needs::LIVE] / 2 * ROWS_FOR_TWO <= sizes.live
        && sizes.live <= 1024
        && BUDGETS[FILE][needs::SPACES] / 2 * ROWS_FOR_TWO + 2 + gpu::rows::SHUT_SPACES <= sizes.spaces
        && BUDGETS[MODELS][needs::MODEL_ROWS] / 2 * ROWS_FOR_TWO <= sizes.models
        && BUDGETS[MODELS][needs::PART_SHAPES] / 2 * ROWS_FOR_TWO <= sizes.part_shapes
        && 8 + OWN_LISTS[0] + OWN_LISTS[1] + 3 <= sizes.draw_lists
        // Rows for the blocks of all maps, and room for the blocks round the camera: `tables` counts whether those fit.
        && FIELD_BLOCK_ROWS / ROWS_FOR_TWO * 2 >= BUDGETS[PLANTS][needs::MAP_BLOCKS]
}
