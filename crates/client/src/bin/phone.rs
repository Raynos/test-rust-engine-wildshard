//! What a screen needs of the pools, for every kind of zone in a real world, without a graphics card:
//!
//! `phone <folder with world.wsworld, world.kinds and the .tables> [--pages N] [--tiles N] [--rows R]
//! [--aspect A] [--turn SECONDS] [--mb-s N] [--behind HALVINGS]
//! [--behind-most HALVINGS] [--behind-in-flight HALVINGS] [--swift SHARE] [--fill SHARE] [--far-first SHARE] [--lead SECONDS] [--least-pace M_PER_S] [--finest METRES] [--alone HALVINGS] [--worn 0|1|2] [--quick] [--zones A,B] [--holds]
//! [--pools large|middle|small|phone|iphone|tiny]`
//!
//! `--pools` has the lists of that size too, not only its pages and tiles, and is `small` if not said. The names are the page's own.
//! With `large`, a computer's last pages come only near a kind that needs them, as in the page, and stay. With `--fill` or
//! `--far-first` all are there from the start.
//!
//! `--holds` also prints, for each place, what kinds of model and which models hold the pages: a hash of the name, as in the
//! file, kind (0 the zone's own shape, 1 fixed things, 2 plants, 3 trees, 4 rocks), shapes in view, shapes around, near pages.
//!
//! `--rests [--on MACHINE] [--card PART] [--zones A,B]` does something else: at each kind's start, looking the way one arrives there, it comes to rest in
//! seven ways, and prints the detail and what is missing 10 s later. The card's count is then PART of what the streamer reckons with, `CARD` if not said.
//!
//! `--arrives [--on MACHINE] [--zones A,B] [--more ...]`: jumps from far off to each kind's start and to the places of `--more`, as in `--rests`, and prints the detail
//! 1 to 30 s after that, and how full the page store is. Then it jumps along the places of `--more`, 3 s at each.
//!
//! `--pace [--fps N] [--slice US] [--slow TIMES] [--rows R] [--zones A,B] [--trace]` flies: at each kind's start it settles, flies
//! 20 s at 40 m/s and 60 m up, and then jumps to the next kind. It prints how long the choice of pages took for each picture, what
//! part of the picture wasn't as fine as it should be, and how long after the jump that lasts. With `--slow` a picture takes as
//! long as the choice of pages does on a processor so many times slower, and 10 ms more, but never less than `--fps` says.
//! With `--trace` it prints a hash of everything chosen: two programs that print the same one chose the same.
//!
//! `--rounds [N] [--radius METRES] [--fps N] [--slice US] [--zones A,B]` flies the round of tools/iphone/run.ts N times at each kind's start, a circle
//! of 90 m at 40 m/s, looking ahead. For each round it prints how many pages were copied, how many of those had been thrown out
//! before, and what the pool held on the way: needed, spare, and what of it was in view.
//!
//! `--starts [--ways N] [--fps N] [--zones A,B]` walks 6 s at each kind's start, 5 m/s at eye height, and is then in full flight within half a
//! second: 100 m/s, straight on and up to 25 m. It prints how much of the picture wasn't as fine as it should be in the 5 s after
//! that, and how far off, how many pages were copied while walking and while flying, and how many groups came late for want of
//! pages or behind others. `--ways`: so many directions, one after the other.
//!
//! `--still SECONDS [--on MACHINE] [--turns N] [--card PART] [--round 0|1] [--zones A,B]` stands at each kind's start and in its corner and looks N ways, while everything
//! that moves goes its way. For each it prints the slides from one shape to the next that began in view, on what moves and on what stands, the
//! most that a shape changed in one picture, the pages and triangles, and how long the choice of pages took. Nobody should see any of it.
//! It also says when the late pages came (`Pools::grow`), and why.
//! `--still 1 --border`, with `--on`: over the line beside a very large kind and back, on foot and riding, and to and fro on it, as today and with
//! `Config::whole_round`: what changes in view in each second.
//!
//! `--tight`, with `--pieces`: every page takes what it would packed, see `format::tight`. `--on` does so by itself where the page does.
//!
//! `--on large|middle|small|android|iphone`: with all that the page has by itself there, computers in high graphics and phones in low, and with the plainer
//! files from the folder `lean` for whoever gets them. A number of one's own beside it stops the count, and so does any switch that nobody reads.
//! `--on iphone`: an iPhone 13 as it is played, held sideways, 1266 x 585, and beside it the same phone upright. Each line says
//! at its end which of them it is, and the worse one counts. `--shape sideways|upright`: only that one. Without `--on` the picture is `--rows` and
//! `--aspect`, or `--shape`. Who says none of them gets no count.
//!
//! `--round`, in every mode: `Config::whole_round`, if not as the page has it for these pools.
//!
//! `--spread [--zones A,B] [--up METRES]` stands 25 m over each kind's start and counts the pages needed there by distance and by error.
//!
//! `--skies-in-time [--speed M_PER_S] [--crossings N]` flies straight over the world, 40 m up, one zone after the other. It prints how many metres before
//! each border all of the next zone's sky was there, its sharp textures too, or how many metres behind it.
//!
//! `--tiles-rest [--zones A,B] [--on iphone] [--stays SECONDS] [--skip CELLS] [--beside ZONE] [--without own,sky] [--also ...]` arrives anew at nine places of up to two cells
//! of each kind and stays there. It prints how many tiles are wanted with room for all, whose they are (`--beside`: that zone's apart from the other neighbours'), how sharp textures end up with the
//! room there is, and after how many seconds all of them are there. `--own-in-flight` walks, rides and flies instead, and says how much of
//! what zones' own shaders read wasn't there where they drew.
//!
//! `--tiles-fit [--zones A,B] [--on large|iphone] [--also tiles=8192]` is for a new cook: do its textures fit into the pools of the
//! page as it is? It looks from 33 places of each kind, there and after half a turn, and flies into it along x and along z at 30 and
//! at 100 m/s, once as a computer at 3456 x 2234 and once as an iPhone in low graphics. Where more is asked for at once than the pool
//! allows, textures get less sharp. Then it says so and ends with 1. From nine tenths of the pool on it warns, TIGHT: the ten zones of
//! December 2026 came to 3,986 of the 4,352 that low graphics have. Takes four threads. `--on`: only that one. Phones may get
//! plainer files than computers, and then each needs its own world. `--also` puts more options of the page behind its address.
//!
//! For each kind it takes the place nearest to the middle and the one among the heaviest neighbours, stands
//! at the start of the zone, at a corner of four and high above, looks round, and then turns by half a circle.
//! It prints what the streamer needs, how much detail it had to give up, and how wrong the picture is while
//! it turns. Where the .wshard lies beside the .tables, a part of a model counts by its nearest copy, as in the
//! page; without it by one box round all of them. In place of the folder it takes a .wsworld file too, and the zones beside it. Whatever is loaded comes from the disk of the phone, at `--mb-s` with unpacking.

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    native::run().unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(1);
    });
}
#[cfg(target_arch = "wasm32")]
fn main() {}

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use std::collections::VecDeque;
    use std::path::Path;
    use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

    use client::brief::{self, Brief};
    use client::layout::{self, Layout};
    use client::links::{Links, kid_from};
    use client::order::AROUND;
    use client::params::Params;
    use client::share::Share;
    use client::steering;
    use client::traits::Traits;
    use client::ups::Ups;
    use client::zone::Zone;
    use gpu::rows::PoolSizes;
    use stream::meta::{MAX_TEX, Placement, Record, WorldSource, ZoneInfo};
    use stream::nearest::Stands;
    use stream::seats::MODELS;
    use stream::{Brain, Costs, FrameInput, Needs, TexRef, WorldPos, check};

    const FRAME: f64 = 1.0 / 60.0;
    /// `--tiles-fit`: from here on nobody sees that a texture is less sharp than asked for.
    const SHARP: f32 = 0.995;
    /// `--tiles-fit` warns from this share of the pool on.
    const TIGHT: f32 = 0.9;
    /// So many pictures after somebody has asked, a computer's late pages are there: 201 MiB, 8 in each, and the card's two answers.
    const LATE_PICTURES: u32 = 30;
    /// Pages for plants, which the page keeps for itself: `seated::PLANT_SLOTS`.
    const PLANT_SLOTS: u32 = 192;

    struct Kind {
        links: Links,
        ups: Ups,
        costs: Costs,
        stands: Stands,
        /// By group, the balls that ride: the mover, and the ball in its frame.
        riders: Vec<Vec<(usize, glam::Vec3, f32)>>,
        movers: Vec<format::Mover>,
        keys: Vec<format::ClipKey>,
        /// `Shaders::tiles_read` for the few shaders of low graphics, and for all of them.
        read: [Vec<u8>; 2],
        /// For `--pieces`: by group its first page, and by page what it takes in KiB and its near page.
        firsts: Vec<u32>,
        takes: Vec<(u8, u32)>,
        /// For `--tight`: what a page takes packed for one of its groups. Near pages lie in `takes`.
        packed: std::collections::HashMap<(u32, u32), u8>,
    }

    /// What each page takes packed: as `format::tight` does it, those of shapes for each group.
    fn pack(body: &[u8], takes: &mut [(u8, u32)]) -> Result<std::collections::HashMap<(u32, u32), u8>, String> {
        use format::zone::today::{PAGE_WORDS, Today};
        let mut read = |at: u64, to: &mut [u8]| {
            to.copy_from_slice(&body[at as usize..][..to.len()]);
            Ok(())
        };
        let (_, mut zone) = Today::open(&mut read, body.len() as u64).map_err(|e| e.to_string())?;
        let kinds: Vec<u8> = zone.pages().iter().map(|p| p.kind).collect();
        let (mut out, mut packer) = (std::collections::HashMap::new(), format::tight::Packer::default());
        let mut page = Box::new([0u32; PAGE_WORDS]);
        let kib = |bytes: usize| bytes.div_ceil(1024).clamp(1, 16) as u8;
        for (i, kind) in kinds.iter().enumerate().filter(|k| *k.1 != format::page_kind::INSTANCES) {
            zone.page(i as u32, &mut read, &mut page).map_err(|e| e.to_string())?;
            let head = *format::Page::header(bytemuck::cast_slice(&page[..])).map_err(|e| format!("{e:?}"))?;
            if *kind == format::page_kind::NEAR {
                takes[i].0 = kib(packer.near(&mut page).map_err(|e| format!("{e:?}"))? * 4);
                continue;
            }
            for group in head.first_group..head.first_group + u32::from(head.group_count) {
                let mut one = page.clone();
                for c in one[16..16 + usize::from(head.cluster_count) * 16].as_chunks_mut::<16>().0 {
                    if c[13] != group {
                        c[12] &= !0xff00;
                    }
                }
                gpu::rows::number_clusters(&mut one[..]);
                out.insert((group, i as u32), kib(packer.shape(&mut one).map_err(|e| format!("{e:?}"))? * 4));
            }
        }
        Ok(out)
    }

    /// As `gpu::rows::page_kib` says it on the page.
    fn takes(p: &format::PageEntry) -> (u8, u32) {
        let (clusters, points, triangles) = (u32::from(p.cluster_count), u32::from(p.point_count), u32::from(p.triangle_count));
        let bytes = match p.kind {
            format::page_kind::GEOMETRY => 64 + clusters * 64 + points * 20 + triangles * 4,
            format::page_kind::NEAR => 64 + points * 16,
            _ => gpu::rows::PAGE_BYTES,
        };
        (bytes.div_ceil(1024).clamp(1, 16) as u8, p.near_page)
    }

    pub struct World {
        pub names: Vec<String>,
        briefs: Vec<Brief>,
        zones: Vec<Kind>,
        layout: Layout,
        places: Vec<Placement>,
        /// What each zone's .traits say of a good place to be.
        views: Vec<Option<[f32; 5]>>,
    }

    impl WorldSource for World {
        fn placements(&self) -> &[Placement] {
            &self.places
        }
        fn contents(&self) -> u32 {
            self.briefs.len() as u32
        }
        fn zone(&self, content: u32) -> ZoneInfo {
            self.briefs[content as usize].head.info()
        }
        fn needs(&self, content: u32) -> Needs {
            self.briefs[content as usize].needs
        }
    }

    impl World {
        pub fn read(at: &Path, tight: bool, lean: bool) -> Result<World, String> {
            let is_file = at.extension().is_some_and(|e| e == "wsworld");
            let folder = if is_file { at.parent().ok_or("no folder")? } else { at };
            let name = at.file_stem().filter(|_| is_file).map_or("world".into(), |n| n.to_string_lossy());
            // As the page does it: whoever gets the plainer files gets each that is there, `client::params::files_for`.
            let picked = |name: &str| Some(folder.join("lean").join(name)).filter(|own| lean && own.exists()).unwrap_or(folder.join(name));
            let file = |name: &str| std::fs::read(picked(name)).map_err(|e| format!("{name}: {e}"));
            if lean {
                let own = |e: std::io::Result<std::fs::DirEntry>| e.ok()?.file_name().into_string().ok().filter(|n| n.ends_with(".wshard"));
                let mut plainer: Vec<String> = std::fs::read_dir(folder.join("lean")).map_or(Vec::new(), |d| d.filter_map(own).collect());
                plainer.sort();
                match &plainer[..] {
                    [] => println!("FILES no folder with plainer ones beside them, so these count as the phone's own"),
                    all => println!("FILES the plainer ones of {}", all.join(" ")),
                }
            }
            let bytes = file(&format!("{name}.wsworld"))?;
            let mut words = vec![0u32; bytes.len().div_ceil(4)];
            bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
            let (kinds, layout) = layout::from_world(&bytemuck::cast_slice(&words)[..bytes.len()])?;
            let briefs = brief::read(&file(&format!("{name}.kinds"))?)
                .ok_or("world.kinds was made by other code: run `tables` first")?;
            let (mut names, mut zones, mut views) = (Vec::new(), Vec::new(), Vec::new());
            for (k, b) in kinds.iter().zip(&briefs) {
                let name = format::world::zone_name(&k.name).to_string();
                let tables = file(&format!("{name}.tables"))?;
                // Behind the hash and the head stands the length of a list with eight numbers for each group.
                let at = 8 + 8 + 32 + 4 + 12 * 4;
                let len = tables.get(at..at + 4).ok_or("a short file of tables")?;
                let len = u32::from_le_bytes(len.try_into().map_err(|_| "no length")?);
                let groups = len / 32;
                let links = Links::from_bytes(&tables[..], &b.hash, groups)
                    .ok_or(format!("{name}.tables: {}", client::links::WANTED))?;
                let mut costs = Costs::from_words(&links.costs).ok_or("no costs")?;
                let mut stands = Stands::default();
                let (mut riders, mut movers, mut keys) = (Vec::new(), Vec::new(), Vec::new());
                let mut read = [Vec::new(), Vec::new()];
                let (mut firsts, mut taken) = (Vec::new(), Vec::new());
                let mut packed = Default::default();
                if let Ok(body) = std::fs::read(picked(&format!("{name}.wshard"))) {
                    let whole = tight.then(|| body.clone());
                    let start = client::front::Start::read(&body)?;
                    let (_, facts, _) = Zone::open(Box::new(body), Some(&tables))?;
                    costs = Costs::from_words(&facts.costs).ok_or("no costs")?;
                    stands = Stands::from_words(&facts.stands).ok_or("no stands")?;
                    let (words, front, _) = start.into_parts();
                    let shard = format::Shard::parse_front(&bytemuck::cast_slice(&words)[..front]).map_err(|e| format!("{e:?}"))?;
                    (movers, keys) = (shard.movers.to_vec(), shard.clip_keys.to_vec());
                    let mut by_model = vec![Vec::new(); shard.tables.models.len()];
                    for c in costs.clumps.iter().filter(|c| c.rides > 0) {
                        let m = c.rides as usize - 1;
                        // Counted where its carriers start: at their first keys, whatever the clock says.
                        let mut at = glam::Vec3::from(c.at);
                        let mut chain = vec![m];
                        while let Ok(p) = usize::try_from(movers[chain[chain.len() - 1]].parent) { chain.push(p); }
                        for &m in chain.iter().rev() {
                            let k = keys[movers[m].first_key as usize];
                            at = glam::Quat::from_array(k.rot).inverse() * (at - glam::Vec3::from(k.pos));
                        }
                        by_model[c.curve as usize].push((m, at, c.radius));
                    }
                    firsts = shard.tables.groups.iter().map(|g| g.first_page).collect();
                    taken = shard.tables.pages.iter().map(takes).collect();
                    if let Some(body) = whole {
                        packed = pack(&body, &mut taken)?;
                    }
                    riders = shard.tables.groups.iter().map(|g| by_model[usize::from(g.model)].clone()).collect();
                    read = [client::needs::Shaders::Few, client::needs::Shaders::All].map(|s| s.tiles_read(&facts, client::reads::OwnSky::of(&facts, false)));
                }
                let ups = Ups::of(&links, groups);
                let traits = file(&format!("{name}.traits")).ok().and_then(|t| Traits::read(&String::from_utf8_lossy(&t)).ok());
                views.push(traits.and_then(|t| t.card.view).map(|v| v.map(|n| n as f32)));
                names.push(name);
                zones.push(Kind {
                    links,
                    ups,
                    costs,
                    stands,
                    riders,
                    movers,
                    keys,
                    read,
                    firsts,
                    takes: taken,
                    packed,
                });
            }
            let place = |p: &layout::Place| Placement {
                origin: WorldPos {
                    cell: p.cell,
                    m: [0.0; 3],
                },
                content: p.kind,
            };
            let places = layout.places.iter().map(place).collect();
            Ok(World {
                names,
                briefs,
                zones,
                layout,
                places,
                views,
            })
        }

        /// Where somebody is put down who picks this kind in the menu or taps it on the map, and the way one looks there, to the side and up.
        fn start(&self, kind: usize) -> Option<(WorldPos, f32, f32)> {
            let (h, cell) = (&self.briefs[kind].head, *self.cells(kind).first()?);
            let [x, y, z, yaw, pitch] = self.views[kind].unwrap_or([h.spawn[0], h.spawn[1] + 1.7, h.spawn[2], h.facing, 0.0]);
            Some((WorldPos { cell, m: [x, y, z] }, yaw, pitch))
        }

        /// Pages that never leave: `world::shape_slots`.
        fn shapes(&self) -> u32 {
            (self.briefs.len() + self.layout.blocks.len()) as u32 + PLANT_SLOTS
        }

        fn kind_at(&self, cell: [i32; 2]) -> Option<usize> {
            let p = self.layout.places.iter().find(|p| p.cell == cell)?;
            Some(p.kind as usize)
        }

        /// Pages of all different kinds in the 3 x 3 round a cell.
        fn weight(&self, [x, z]: [i32; 2]) -> u32 {
            let mut kinds: Vec<usize> = (-1..=1)
                .flat_map(|dx| (-1..=1).map(move |dz| [x + dx, z + dz]))
                .filter_map(|c| self.kind_at(c))
                .collect();
            kinds.sort_unstable();
            kinds.dedup();
            kinds.iter().map(|&k| self.briefs[k].head.pages).sum()
        }

        /// The cell of a kind nearest to the middle, and the one among the heaviest neighbours within 12 cells.
        fn cells(&self, kind: usize) -> Vec<[i32; 2]> {
            let far = |c: &[i32; 2]| c[0].abs().max(c[1].abs());
            let of_kind = self
                .layout
                .places
                .iter()
                .filter(|p| p.kind as usize == kind);
            let all: Vec<[i32; 2]> = of_kind.map(|p| p.cell).filter(|c| far(c) <= 12).collect();
            let near = all.iter().copied().min_by_key(|c| (far(c), *c));
            let heavy = all.iter().copied().max_by_key(|c| (self.weight(*c), *c));
            let mut out: Vec<_> = near.into_iter().chain(heavy).collect();
            out.dedup();
            out
        }
    }

    /// Which models of which zones hold how many pages.
    fn holds(folder: &Path, world: &World, brain: &Brain, place: &str) -> Result<(), String> {
        let mut of = std::collections::BTreeMap::<(u32, u8, u32), [u32; 3]>::new();
        let mut models = std::collections::HashMap::new();
        for (content, group, near, view, pages) in check::holders(brain) {
            if let std::collections::hash_map::Entry::Vacant(e) = models.entry(content) {
                let path = folder.join(format!("{}.wshard", world.names[content as usize]));
                let file = std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
                let (words, front, _) = client::front::Start::read(&file)?.into_parts();
                let shard = format::Shard::parse_front(&bytemuck::cast_slice(&words)[..front]).map_err(|e| format!("{e:?}"))?;
                let of: Vec<(u8, u32)> = shard.tables.groups.iter().map(|g| {
                    let m = &shard.tables.models[g.model as usize];
                    (m.kind, m.name)
                }).collect();
                e.insert(of);
            }
            // The far record and the like have no group of the file.
            let (kind, name) = models[&content].get(group as usize).copied().unwrap_or((255, 0));
            of.entry((content, kind, name)).or_default()[if near { 2 } else { usize::from(!view) }] += pages;
        }
        let mut list: Vec<_> = of.into_iter().collect();
        list.sort_by_key(|(_, n)| std::cmp::Reverse(n.iter().sum::<u32>()));
        for ((content, kind, name), [view, around, near]) in list {
            println!("HOLDS {place} {} {kind} {name:08x} {view} {around} {near}", world.names[content as usize]);
        }
        Ok(())
    }

    /// The disk and the workers: every answer comes in the order it was asked for.
    struct Line {
        bytes_per_s: f64,
        free: f64,
        on_way: VecDeque<(f64, stream::brain::Ask)>,
        tables: Vec<(f64, stream::Seat)>,
        shaders: Vec<(f64, u32, u32)>,
    }

    /// What a run changes of the page's own setup.
    #[derive(Clone, Copy, Default)]
    pub struct Tries {
        /// `Config::behind`: both numbers, or only the most.
        behind: Option<f32>,
        behind_most: Option<f32>,
        /// `Config::behind_in_flight`.
        behind_in_flight: f32,
        swift: f32,
        /// The share of the slots that may be needed at once.
        fill: Option<f32>,
        far_first: Option<f32>,
        /// Seconds that the movers' clock is ahead.
        clock: f64,
        /// `Config::lead_s` and `tile_lead_s`.
        lead: Option<f32>,
        /// `Config::least_pace`.
        least_pace: Option<f32>,
        /// `Config::finest`.
        finest: f32,
        /// `Config::land_alone`.
        alone: Option<f32>,
        /// `Config::whole_round`.
        round: Option<f32>,
        /// `Config::frame_bytes`.
        copies: Option<u32>,
        /// 1: only tiles that low graphics read.
        worn: u32,
        /// `Params::apart`, where `worn` is 0.
        apart: bool,
        /// Each page takes only the pieces of 2 KiB it needs, as with `pieces=1` in the page. Needs the .wshard files.
        pieces: bool,
        /// For telling what each brings: without the rule for what only own shaders read, and without the one for skies.
        without: [bool; 2],
    }

    pub struct Try<'w> {
        world: &'w World,
        pub brain: Brain,
        line: Line,
        now: f64,
        /// Seconds from one picture to the next.
        step: f64,
        /// Nanoseconds that the last choice of pages took.
        took: u64,
        /// The streamer hears that it took so many times longer.
        slow: Option<f64>,
        vel: [f32; 3],
        /// The card counts this part of what the streamer reckons with. Without it there is no card that answers.
        card: Option<f32>,
        clock: f64,
        /// `Params::worn` is 2: no near pages. The page has them for the few groups that its zones' own shaders draw.
        no_near: bool,
        pieces: bool,
        late: Option<LatePages>,
        /// When somebody asked for the late pages, and was it for want of pages?
        asked_late: Option<(f64, bool)>,
        /// `Config::whole_round`, wherever no very large kind is beside.
        round: bool,
        /// The cell that was looked round last, and whether a very large kind was near yet or `--far-first` says how detail gives way.
        seen: Option<[i32; 2]>,
        is_settled: bool,
    }

    /// The pages of a computer that come only near a kind that needs them, as in the page: `Pools::grow`. Then they stay.
    struct LatePages {
        /// `Config::page_limit` once they are there.
        then: u32,
        /// How many pictures the card still needs, as soon as somebody has asked.
        left: Option<u32>,
    }

    impl<'w> Try<'w> {
        pub fn new(
            world: &'w World,
            sizes: &PoolSizes,
            [rows, aspect]: [f32; 2],
            mb_s: f64,
            tries: Tries,
        ) -> Result<Try<'w>, String> {
            let mut config = steering::config(sizes, world.shapes(), 1.0, (0.8, true));
            if let Some(b) = tries.behind {
                config.behind = [b; 2];
            }
            if let Some(b) = tries.behind_most {
                config.behind[1] = b;
            }
            config.behind_in_flight = tries.behind_in_flight;
            // Who tries another share of the pages, or shares detail out otherwise, has all pages from the start.
            let tried = tries.fill.is_some() || tries.far_first.is_some();
            let (closed, is_late) = sizes.first_piece(f64::MAX, f64::MAX, !tried);
            let late = is_late.then_some(LatePages { then: config.page_limit, left: None });
            if is_late {
                (config.pages_closed, config.page_limit) = (closed, steering::page_limit(sizes, world.shapes(), closed));
            }
            if let Some(f) = tries.far_first {
                config.far_first = f;
            }
            if let Some(f) = tries.fill {
                config.page_limit = (config.page_slots as f32 * f) as u32;
            }
            if let Some(s) = tries.lead {
                (config.lead_s, config.tile_lead_s) = (s, s);
            }
            config.finest = tries.finest;
            config.land_alone = tries.alone.unwrap_or(config.land_alone);
            config.whole_round = tries.round.map_or(config.whole_round, |r| r > 0.0);
            config.frame_bytes = tries.copies.unwrap_or(config.frame_bytes);
            config.least_pace = tries.least_pace.unwrap_or(config.least_pace);
            let (limit, rooms, round) = (config.page_limit, config.page_slots, config.whole_round);
            if tries.pieces {
                (config.page_slots, config.pages_closed) = (steering::numbers(rooms, sizes.trials.tight), 0);
                config.page_limit = config.page_slots;
            }
            let mut brain = Brain::new(config, world)?;
            if tries.pieces {
                brain.place_pages(rooms, limit, if is_late { closed } else { 0 })?;
                brain.holds_as_much_as(sizes.as_plain(rooms));
            }
            for kind in 0..world.contents() {
                brain.is_too_large(kind, sizes.trials.lean || steering::is_too_large(&world.needs(kind), limit));
            }
            if tries.worn > 0 || tries.apart {
                for (k, zone) in world.zones.iter().enumerate() {
                    let mut read = zone.read[usize::from(tries.worn == 0)].clone();
                    for r in &mut read {
                        *r |= if tries.without[0] && *r & 2 != 0 { 32 } else { 0 };
                        *r &= if tries.without[1] { !64 } else { !0 };
                    }
                    brain.read_only(k as u32, read);
                }
            }
            brain.set_picture(rows * tries.swift, aspect);
            Ok(Try {
                world,
                brain,
                line: Line {
                    bytes_per_s: mb_s * 1.0e6,
                    free: 0.0,
                    on_way: VecDeque::new(),
                    tables: Vec::new(),
                    shaders: Vec::new(),
                },
                now: 1.0,
                step: FRAME,
                took: 0,
                slow: None,
                vel: [0.0; 3],
                clock: tries.clock,
                card: None,
                no_near: tries.worn > 1,
                pieces: tries.pieces,
                late,
                asked_late: None,
                round,
                seen: None,
                is_settled: tries.far_first.is_some(),
            })
        }

        /// As `client::world` does it: from a very large kind in the 5 x 5 on all detail gives way alike. It asks for the late pages, and
        /// the card clears a bit of them in each picture.
        fn open_pages(&mut self, cell: [i32; 2]) {
            if self.seen.replace(cell) != Some(cell) {
                let world = self.world;
                let large = |around: i32| {
                    let mut round = (-around..=around).flat_map(|x| (-around..=around).map(move |z| [cell[0] + x, cell[1] + z]));
                    round.any(|c| world.kind_at(c).is_some_and(|k| steering::wants_all_pages(&world.briefs[k].needs)))
                };
                let off = (0..=AROUND).find(|&cells| large(cells));
                self.brain.goes_round(self.round && steering::whole_round(off, self.brain.cfg.whole_round));
                if off.is_some() {
                    if !std::mem::replace(&mut self.is_settled, true) {
                        self.brain.gives_way(steering::far_first(true));
                    }
                    if let Some(late) = &mut self.late {
                        late.left.get_or_insert(LATE_PICTURES);
                        self.asked_late.get_or_insert((self.now, false));
                    }
                }
            }
            let is_short = self.brain.is_short_of_pages();
            let Some(late) = &mut self.late else { return };
            if is_short {
                late.left.get_or_insert(LATE_PICTURES);
                self.asked_late.get_or_insert((self.now, true));
            }
            match &mut late.left {
                None => {}
                Some(0) => {
                    self.brain.open_pages(late.then);
                    self.late = None;
                }
                Some(n) => *n -= 1,
            }
        }

        fn answers(&mut self) {
            let now = self.now;
            while self.line.on_way.front().is_some_and(|a| a.0 <= now) {
                let Some((_, a)) = self.line.on_way.pop_front() else {
                    break;
                };
                let z = &self.world.zones[a.content as usize];
                if a.tiles || a.near && !self.pieces {
                    self.brain.arrived(a.ticket, Some(Record::default()));
                    continue;
                }
                let first = z.firsts.get(a.what as usize).map_or(0, |f| *f as usize);
                let kib = |page: usize| z.takes.get(page).map_or(16, |t| t.0);
                if a.near {
                    let sizes: Vec<u8> = (0..16).filter(|k| a.first_page >> k & 1 == 1).map(|k| kib(z.takes[first + k].1 as usize)).collect();
                    assert!(self.brain.arrived_sized(a.ticket, Some(Record::default()), &[], &sizes));
                    continue;
                }
                let kids: Vec<_> = z.links.kids(a.what).map(kid_from).collect();
                let tex = z.links.tex(a.what).take(MAX_TEX);
                let tex: Vec<TexRef> = tex
                    .map(|[block, reach, tiles]| TexRef {
                        block,
                        reach: f32::from_bits(reach),
                        tiles,
                    })
                    .filter(|t| !self.no_near || !t.is_near())
                    .collect();
                let ups: Vec<_> = z.ups.of_group(&z.links, a.what).map(kid_from).collect();
                let record = Record {
                    kids: &kids,
                    tex: &tex,
                };
                if self.pieces {
                    let sizes: Vec<u8> = (first..first + usize::from(a.pages)).map(|p| z.packed.get(&(a.what, p as u32)).copied().unwrap_or_else(|| kib(p))).collect();
                    assert!(self.brain.arrived_sized(a.ticket, Some(record), &ups, &sizes));
                } else {
                    self.brain.arrived_with(a.ticket, Some(record), &ups);
                }
            }
            let (come, wait) = self.line.tables.iter().partition(|t| t.0 <= now);
            self.line.tables = wait;
            for (_, s) in come {
                let zone = &self.world.zones[s.content as usize];
                let costs = zone.costs.clone();
                if usize::from(s.rung) == MODELS {
                    self.brain.set_stands(s.content, zone.stands.clone());
                }
                self.brain.tables(s, Some(costs));
            }
            let (come, wait) = self.line.shaders.iter().partition(|t| t.0 <= now);
            self.line.shaders = wait;
            let come: Vec<(f64, u32, u32)> = come;
            for (_, id, turn) in come {
                self.brain.shaders.ready(id, turn);
            }
        }

        pub fn frame(&mut self, at: WorldPos, dir: [f32; 3], jump: bool) {
            self.now += self.step;
            self.answers();
            self.open_pages(at.cell);
            self.brain.look(dir);
            let kind = self.world.kind_at(at.cell).unwrap_or(0);
            let ground = self.world.briefs[kind].head.ground;
            let input = FrameInput {
                cam: at,
                vel: self.vel,
                surface: (at.m[1] - ground).abs().max(2.0),
                now: self.now,
                clock: self.now + self.clock,
                gpu_done: self.brain.frame.saturating_sub(2),
                pose_bytes: 24_000,
                jump,
            };
            let from = std::time::Instant::now();
            self.brain.update(&input);
            self.took = from.elapsed().as_nanos() as u64;
            if let Some(times) = self.slow {
                self.brain.took((self.took as f64 * times) as f32);
            }
            if let Some(part) = self.card {
                check::card(&mut self.brain, part);
            }
            for s in self.brain.tables_gone() {
                self.line.tables.retain(|t| t.1 != *s);
            }
            for s in self.brain.table_asks() {
                self.line.tables.push((self.now + 0.03, *s));
            }
            for a in self.brain.asks() {
                let bytes = f64::from(a.pages) * f64::from(gpu::rows::PAGE_BYTES);
                self.line.free = self.line.free.max(self.now) + bytes / self.line.bytes_per_s;
                self.line.on_way.push_back((self.line.free + 0.008, *a));
            }
            for t in self.brain.drops() {
                self.line.on_way.retain(|a| a.1.ticket != *t);
            }
            if let (true, Some(w)) = (
                self.line.shaders.len() < 4,
                self.brain.shaders.wishes().first().copied(),
            ) {
                self.brain.shaders.started(w.id, w.turn);
                self.line.shaders.push((self.now + 0.3, w.id, w.turn));
            }
        }

        /// What moves and isn't as fine as where it is now asks for: groups, and the most pixels.
        fn riders_off(&self) -> (u32, f32) {
            let clock = self.now + self.clock;
            let known = std::cell::RefCell::new(std::collections::HashMap::new());
            check::riders_off(&self.brain, WRONG_PX, &|content, group, at| {
                let z = &self.world.zones[content as usize];
                let balls = z.riders.get(group as usize).filter(|b| !b.is_empty())?;
                let away = balls.iter().map(|&(m, ball, r)| {
                    let p = *known.borrow_mut().entry((content, m)).or_insert_with(|| client::mover::pose(&z.movers, &z.keys, m, clock));
                    ((p.pos + p.turn * ball).distance(glam::Vec3::from(at)) - r).max(0.0)
                });
                Some(away.fold(f32::MAX, f32::min))
            })
        }

        /// Stands still until nothing more comes. How long that took, or None after `most` seconds.
        pub fn settle(
            &mut self,
            at: WorldPos,
            dir: [f32; 3],
            most: f64,
            jump: bool,
        ) -> Option<f64> {
            let from = self.now;
            let mut quiet = 0;
            let mut first = jump;
            while quiet < 45 {
                if self.now - from > most {
                    return None;
                }
                self.frame(at, dir, first);
                first = false;
                let s = &self.brain.stats;
                let busy = s.queued + s.in_flight + s.easing + s.cut_left + s.want_left;
                quiet = if busy == 0 { quiet + 1 } else { 0 };
            }
            Some(self.now - from)
        }
    }

    fn dir(yaw: f32, pitch: f32) -> [f32; 3] {
        [
            -yaw.sin() * pitch.cos(),
            pitch.sin(),
            -yaw.cos() * pitch.cos(),
        ]
    }

    /// The ways to one place. The first four begin there, the others elsewhere.
    const WAYS: [&str; 7] = ["opened", "slow line", "quick rounds", "slow round", "jump", "flight", "on foot"];

    impl Try<'_> {
        /// Comes in a straight line from so far behind and so far above, at so many metres a second, and brakes in the end.
        fn come(&mut self, at: WorldPos, yaw: f32, [far, above]: [f32; 2], speed: f32) {
            let (d, whole) = (dir(yaw, 0.0), far.hypot(above));
            let along = |left: f32| at.moved([-d[0] * far * left, above * left, -d[2] * far * left]);
            self.settle(along(1.0), d, 30.0, true);
            let mut left = whole;
            while left > 0.01 {
                let now = speed.min((left * 1.5).max(0.3));
                self.vel = [d[0] * far, -above, d[2] * far].map(|v| v / whole * now);
                left = (left - now * FRAME as f32).max(0.0);
                self.frame(along(left / whole), d, false);
            }
            self.vel = [0.0; 3];
        }

        fn take(&mut self, way: &str, at: WorldPos, yaw: f32, away: WorldPos) {
            use std::f32::consts::TAU;
            match way {
                "jump" => {
                    self.settle(away, dir(0.49, -0.015), 30.0, true);
                    self.frame(at, dir(yaw, 0.0), true);
                }
                "flight" => self.come(at, yaw, [600.0, 60.0], 100.0),
                "on foot" => self.come(at, yaw, [40.0, 0.0], 5.0),
                _ => {
                    self.settle(at, dir(yaw, 0.0), 30.0, true);
                    let (rounds, frames) = if way == "quick rounds" { (4.0, 480) } else { (1.0, 960) };
                    if way.ends_with("rounds") || way.ends_with("round") {
                        (1..=frames).for_each(|k| self.frame(at, dir(yaw + rounds * TAU * k as f32 / frames as f32, 0.0), false));
                    }
                }
            }
        }
    }

    /// Pixels of the picture's own rows that count as wrong in a turn: twice the usual limit.
    const WRONG_PX: f32 = 3.4;

    #[derive(Clone, Copy, Default)]
    struct Worst {
        needed: u32,
        tiles: u32,
        detail: f32,
        behind: f32,
        px: f32,
        after: f64,
        models: f32,
        view: u32,
        around: u32,
        near: u32,
        sharp: f32,
        restless: u32,
    }

    /// What was chosen in one picture, mixed into a hash of all before.
    fn mix(hash: u64, brain: &Brain) -> u64 {
        let mut h = hash;
        let mut add = |v: u64| h = (h.rotate_left(5) ^ v).wrapping_mul(0x517c_c1b7_2722_0a95);
        for &i in brain.changed() {
            let e = &brain.entries()[i as usize];
            add(u64::from(i) << 32 | u64::from(e.slot) << 16 | u64::from(e.morph));
            add(u64::from(e.hidden) << 32 | u64::from(e.cell) << 16 | u64::from(e.shader));
        }
        for a in brain.asks() {
            add(u64::from(a.ticket) << 32 | u64::from(a.what));
            add(u64::from(a.content) << 32 | u64::from(a.due_in.to_bits()));
        }
        for c in brain.copies() {
            add(u64::from(c.ticket) << 32 | u64::from(c.part) << 16 | u64::from(c.slot));
        }
        brain.drops().iter().for_each(|&d| add(u64::from(d)));
        add(u64::from(brain.stats.quality.to_bits()));
        h
    }

    /// `--pace`: see above.
    fn pace(t: &mut Try, kinds: &[usize], fps: f64, slow: Option<f64>, trace: bool) -> Result<(), String> {
        let least = 1.0 / fps;
        let next = |t: &mut Try, took: u64| {
            if let Some(times) = slow {
                t.step = (took as f64 / 1.0e9 * times + 0.010).clamp(least, 0.1);
            }
        };
        let mut hash = 0;
        println!("PACE zone | fps | choice ms p50 p95 p99 max | not fine in flight, mean and worst % | px off p50 p95 | s after the jump until 5 % and 1 % are left | detail");
        for &kind in kinds {
            let h = &t.world.briefs[kind].head;
            let cell = *t.world.cells(kind).first().ok_or("a kind without a place")?;
            let start = WorldPos { cell, m: [h.spawn[0], h.ground + 60.0, h.spawn[2]] };
            let d = dir(0.8, -0.2);
            (t.step, t.vel) = (least, [0.0; 3]);
            let (from, mut after) = (t.now, [0.0f64; 2]);
            while t.now - from < 8.0 {
                let first = t.now == from;
                t.frame(start, d, first);
                hash = mix(hash, &t.brain);
                next(t, t.took);
                let rough = t.brain.stats.rough;
                for (left, a) in [0.05, 0.01].into_iter().zip(&mut after) {
                    if rough > left {
                        *a = t.now - from;
                    }
                }
            }
            t.vel = [d[0], 0.0, d[2]].map(|v| v * 40.0);
            let (from, mut took, mut rough, mut off) = (t.now, Vec::new(), Vec::new(), Vec::new());
            while t.now - from < 20.0 {
                let gone = (t.now - from) as f32;
                t.frame(start.moved(t.vel.map(|v| v * gone)), d, false);
                hash = mix(hash, &t.brain);
                next(t, t.took);
                took.push(t.took as f64 / 1.0e6);
                rough.push(f64::from(t.brain.stats.rough) * 100.0);
                off.push(f64::from(t.brain.stats.seen_px[0]));
            }
            let frames = took.len() as f64;
            let mean = rough.iter().sum::<f64>() / frames;
            let sorted = |mut v: Vec<f64>| {
                v.sort_unstable_by(f64::total_cmp);
                move |p: f64| v[((v.len() - 1) as f64 * p) as usize]
            };
            let (took, rough, off) = (sorted(took), sorted(rough), sorted(off));
            println!("PACE {:13} | {:5.1} | {:5.2} {:5.2} {:5.2} {:6.2} | {mean:5.2} {:5.1} | {:5.1} {:5.1} | {:4.2} {:4.2} | {:.2} | slowness {:.2}",
                t.world.names[kind], frames / 20.0, took(0.5), took(0.95), took(0.99), took(1.0), rough(1.0), off(0.5), off(0.95),
                after[0], after[1], t.brain.stats.quality, t.brain.slowness());
        }
        if trace {
            println!("TRACE {hash:016x}");
        }
        Ok(())
    }

    /// `--spread`: see above.
    fn spread(t: &mut Try, kinds: &[usize], up: f32) -> Result<(), String> {
        const AWAY: [f32; 9] = [4.0, 16.0, 32.0, 64.0, 128.0, 256.0, 512.0, 1024.0, f32::INFINITY];
        const ERROR: [f32; 8] = [0.005, 0.01, 0.02, 0.04, 0.08, 0.16, 0.64, f32::INFINITY];
        println!("SPREAD zone | pages needed, of them in view | by metres away: 4 16 32 64 128 256 512 1024 more | by metres of error: .005 .01 .02 .04 .08 .16 .64 more");
        for &kind in kinds {
            let h = &t.world.briefs[kind].head;
            let cell = *t.world.cells(kind).first().ok_or("a kind without a place")?;
            t.vel = [0.0; 3];
            t.settle(WorldPos { cell, m: [h.spawn[0], h.spawn[1] + up, h.spawn[2]] }, dir(0.0, -0.15), 30.0, true);
            let (mut away, mut error, mut sums) = ([0u32; 9], [0u32; 8], [0u32; 2]);
            let mut kinds_of = [[0u32; 2]; 4];
            for s in t.brain.spread() {
                let (m, e, pages, seen) = (s.away, s.error, s.pages, s.seen);
                let of = &mut kinds_of[usize::from(s.model) * 2 + usize::from(s.drawn)];
                *of = [of[0] + pages, of[1] + s.triangles];
                away[AWAY.iter().position(|&a| m < a).unwrap_or(8)] += pages;
                error[ERROR.iter().position(|&a| e < a).unwrap_or(7)] += pages;
                sums = [sums[0] + pages, sums[1] + if seen { pages } else { 0 }];
            }
            let list = |all: &[u32]| all.iter().map(|n| format!("{n:5}")).collect::<Vec<_>>().join("");
            println!("SPREAD {:13} | {:5} {:5} |{} |{}", t.world.names[kind], sums[0], sums[1], list(&away), list(&error));
            let named = ["land, replaced", "land, drawn", "models, replaced", "models, drawn"];
            for (name, [pages, triangles]) in named.iter().zip(kinds_of) {
                println!("  FILL {name:16} {pages:5} pages, {:7} triangles, {:4} a page", triangles, triangles / pages.max(1));
            }
            let (near, tiles) = t.brain.spread_worn();
            let mut by = [0u32; 5];
            for [content, block, n, _] in tiles {
                let read = t.world.zones[content as usize].read[0].get(block as usize).copied().unwrap_or(0);
                by[[1, 2, 4, 8].iter().position(|bit| read & bit != 0).unwrap_or(4)] += n;
            }
            println!("  WORN near pages {near:5}; tiles: skies {}, own shaders {}, far looks {}, ground {}, READ BY NOBODY {}", by[0], by[1], by[2], by[3], by[4]);
        }
        Ok(())
    }

    /// `--skies-in-time`: see above.
    fn skies_in_time<'w>(anew: &dyn Fn() -> Result<Try<'w>, String>, speed: f32, many: usize) -> Result<(), String> {
        let t = &mut anew()?;
        let all: Vec<usize> = (0..t.world.names.len()).collect();
        let mut blocks = Vec::new();
        for &kind in &all {
            let cell = *t.world.cells(kind).first().ok_or("a kind without a place")?;
            t.vel = [0.0; 3];
            t.settle(WorldPos { cell, m: [0.0, 40.0, 0.0] }, dir(0.8, 0.0), 30.0, true);
            let worn = t.brain.spread_worn().1.into_iter();
            let its: Vec<[u32; 4]> = worn.filter(|w| w[0] == kind as u32 && w[3] & stream::meta::SKY != 0).collect();
            println!("SKY {:13} {:4} tiles in {} blocks", t.world.names[kind], its.iter().map(|w| w[2]).sum::<u32>(), its.len());
            blocks.push(its.iter().map(|w| w[1]).collect::<Vec<_>>());
        }
        let mut out = Vec::new();
        for row in [3, -7, 12, 20, -15, 28] {
            // Nothing is there from the flight before.
            let t = &mut anew()?;
            let kind_at = |x: i32| t.world.layout.places.iter().find(|p| p.cell == [x, row]).map(|p| p.kind as usize);
            let kinds: Vec<usize> = (0..=many as i32 + 1).filter_map(|k| kind_at(k - many as i32 / 2)).collect();
            let from = WorldPos { cell: [-(many as i32) / 2, row], m: [0.0, 40.0, 40.0] };
            // Yaw -90 degrees looks along +x.
            let d = dir(-std::f32::consts::FRAC_PI_2, 0.0);
            t.settle(from, d, 60.0, true);
            t.vel = [d[0] * speed, 0.0, d[2] * speed];
            let is_whole = |t: &Try, kind: usize| blocks[kind].iter().all(|&b| t.brain.tile_block(kind as u32, b).is_some());
            // Metres flown when each kind's sky became whole, while it is. Whatever is there before the flight says nothing.
            let mut whole: Vec<Option<f32>> = all.iter().map(|&k| is_whole(t, k).then_some(f32::NEG_INFINITY)).collect();
            let (mut far, mut next) = (0.0f32, 0usize);
            let border = |k: usize| (k as f32 + 0.5) * stream::pos::PITCH;
            while next < many {
                far += speed * t.step as f32;
                t.frame(from.moved([d[0] * far, 0.0, d[2] * far]), d, false);
                for &kind in &all {
                    whole[kind] = is_whole(t, kind).then(|| whole[kind].unwrap_or(far));
                }
                // Until the next border it may still come. After that it's of no use.
                if far >= border(next) && (whole[kinds[next + 1]].is_some() || far >= border(next + 1)) {
                    let at = whole[kinds[next + 1]].map_or(f32::NEG_INFINITY, |at| border(next) - at);
                    out.push((at, kinds[next + 1]));
                    next += 1;
                }
            }
        }
        // Those further off than three zones have been there from the start, or since the zone was here last.
        out.retain(|o| o.0 < 3.0 * stream::pos::PITCH);
        // Five of the ten have no picture in their sky.
        out.retain(|o| !blocks[o.1].is_empty());
        let mut sorted = out.clone();
        sorted.sort_by(|a, b| a.0.total_cmp(&b.0));
        let first: Vec<String> = sorted.iter().take(12).map(|(m, kind)| format!("{} {m:.0}", t.world.names[*kind])).collect();
        println!("  metres before the border, worst first: {}", first.join(", "));
        let count = |is: &dyn Fn(f32) -> bool| out.iter().filter(|o| is(o.0)).count();
        if sorted.is_empty() {
            println!("SKIES none came in flight");
        }
        println!("SKIES {} borders at {speed} m/s: {} whole 31 m before, {} up to 562 m behind it, {} never", out.len(), count(&|m| m >= 31.0), count(&|m| m < 31.0 && m.is_finite()), count(&|m| m.is_infinite()));
        Ok(())
    }

    /// `--tiles-fit`: see above. What one kind needs of the pools of one screen: a line to print, and the least part of a texture's
    /// distance at which it was still as sharp as asked for, and the share of the pool that was needed.
    fn tiles_fit(world: &World, machine: &Machine, also: &str, [rows, aspect]: [f32; 2], kind: usize) -> Result<(String, f32, f32), String> {
        let (name, params, share) = (machine.name, machine.page(also)?, machine.share()?);
        let (sizes, swift) = (params.sizes(share), params.swift_on(share));
        let rows = steering::rows(rows, sizes.rows());
        let tries = Tries { lead: Some(params.lead), worn: params.worn, apart: params.apart, behind_in_flight: params.behind, swift: 1.0, ..Tries::default() };
        let h = &world.briefs[kind].head;
        let cells = world.cells(kind);
        // Tiles and pages needed, and where the tiles were; then the least of sharpness and of the land's detail.
        let (mut most, mut least) = ((0, 0, String::new()), [1.0f32; 2]);
        let mut look = |t: &Try, place: &dyn Fn() -> String| {
            let s = &t.brain.stats;
            if s.tiles_needed > most.0 {
                (most.0, most.2) = (s.tiles_needed, place());
            }
            most.1 = most.1.max(s.pages_needed);
            least = [least[0].min(s.sharp), least[1].min(s.quality)];
        };
        for &cell in &cells {
            let mut t = Try::new(world, &sizes, [rows, aspect], 60.0, tries)?;
            let mut places = vec![[h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]]];
            for x in [-200.0, -70.0, 70.0, 200.0] {
                places.extend([-200.0, -70.0, 70.0, 200.0].into_iter().flat_map(|z| [3.0, 45.0].map(|up| [x, h.ground + up, z])));
            }
            for (n, m) in places.into_iter().enumerate() {
                // As one arrives, and after half a turn: what lies there by then isn't the same.
                for (turn, stays) in [(0.0, 20.0), (std::f32::consts::PI, 10.0)] {
                    t.settle(WorldPos { cell, m }, dir(0.8 + turn, 0.0), stays, n == 0 && turn == 0.0);
                    look(&t, &|| format!("standing in {cell:?} at {m:?}"));
                }
            }
        }
        let cell = *cells.first().ok_or("a kind without a place")?;
        // From this many cells before it to one behind it.
        for (speed, before) in [(30.0f32, 1i32), (100.0, 3)] {
            for [x, z] in [[1i32, 0], [0, 1]] {
                let mut t = Try::new(world, &sizes, [rows * swift, aspect], 60.0, tries)?;
                let from = WorldPos { cell: [cell[0] - before * x, cell[1] - before * z], m: [20.0, h.ground + 60.0, 20.0] };
                let d = [x as f32, -0.1, z as f32];
                t.settle(from, d, 30.0, true);
                t.vel = [x as f32 * speed, 0.0, z as f32 * speed];
                let whole = ((before + 1) as f32 * stream::pos::PITCH / speed / FRAME as f32) as u32;
                for far in (1..=whole).map(|n| n as f32 * FRAME as f32 * speed) {
                    t.frame(from.moved([x as f32 * far, 0.0, z as f32 * far]), d, false);
                    look(&t, &|| format!("at {speed} m/s along {}, {far:.0} m on", if x == 1 { "x" } else { "z" }));
                }
            }
        }
        let limit = steering::config(&sizes, world.shapes(), 1.0, (0.8, true));
        let share = most.0 as f32 / sizes.tiles as f32;
        let line = format!(
            "{} {name:7} {:13} | tiles {:5} of {:5} | sharp {:.3} | pages {:5} of {:5} | detail {:.3} | most tiles {}",
            if least[0] < SHARP { "BLURS" } else if share > TIGHT { "TIGHT" } else { "fits " },
            world.names[kind], most.0, limit.tile_limit, least[0], most.1, limit.page_limit, least[1], most.2
        );
        Ok((line, least[0], share))
    }

    /// `--tiles-rest`: whoever arrives anew at a place and stays there. How many tiles are wanted with room for all of them, whose
    /// they are, how sharp textures are in the end with the room there is, and after how many seconds they are whole. Then the
    /// same after each of three quarter turns. A line for each place, and one for the zone.
    #[allow(clippy::too_many_arguments)]
    fn tiles_rest(world: &World, machine: &Machine, also: &str, Screen { shape: [rows, aspect], said }: Screen, kind: usize, beside: Option<usize>, [stays, skips]: [f64; 2], without: [bool; 2]) -> Result<(), String> {
        let (name, params) = (machine.name, machine.page(also)?);
        let sizes = params.sizes(machine.share()?);
        let rows = steering::rows(rows, sizes.rows());
        let tries = Tries { lead: Some(params.lead), worn: params.worn, apart: params.apart, behind_in_flight: params.behind, swift: 1.0, without, ..Tries::default() };
        let h = &world.briefs[kind].head;
        let allowed = steering::config(&sizes, world.shapes(), 1.0, (0.8, true)).tile_limit;
        let mut places = vec![[h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]]];
        for (r, up) in [(200.0, 3.0), (70.0, 45.0)] {
            places.extend([[-r, -r], [r, -r], [-r, r], [r, r]].map(|[x, z]| [x, h.ground + up, z]));
        }
        let (mut n, mut blurred, mut most, mut least, mut slowest) = (0, 0, 0, 1.0f32, 0.0f64);
        let cells = world.cells(kind);
        let first = (skips as usize).min(cells.len() - 1);
        for cell in cells.into_iter().skip(first) {
            for &m in &places {
                let at = WorldPos { cell, m };
                let anew = |tiles| {
                    let sizes = PoolSizes { tiles, ..sizes };
                    Try::new(world, &sizes, [rows, aspect], 60.0, tries).map(|t| Try { step: 1.0 / 30.0, ..t })
                };
                let (mut real, mut free) = (anew(sizes.tiles)?, anew(40_000)?);
                let (mut want, mut whose, mut ends, mut whole) = (0, Vec::new(), Vec::new(), 0.0);
                for turn in 0..4 {
                    let d = dir(0.8 + turn as f32 * std::f32::consts::FRAC_PI_2, 0.0);
                    let (from, stays) = (real.now, if turn == 0 { stays } else { 10.0 });
                    let mut last = from;
                    let mut frame = 0;
                    while real.now - from < stays {
                        real.frame(at, d, turn == 0 && frame == 0);
                        frame += 1;
                        if real.brain.stats.sharp < SHARP || check::tiles_of(&real.brain).1 > 0 {
                            last = real.now;
                        }
                    }
                    if turn == 0 {
                        whole = last - from;
                    }
                    ends.push(real.brain.stats.sharp);
                    free.settle(at, d, 20.0, turn == 0);
                    if free.brain.stats.tiles_needed > want {
                        want = free.brain.stats.tiles_needed;
                        whose = check::tiles_of(&free.brain).0;
                    }
                }
                let of = |k: Option<usize>| k.and_then(|k| whose.get(k)).copied().unwrap_or(0);
                let (own, next) = (of(Some(kind)), of(beside.filter(|&b| b != kind)));
                let end = ends.iter().copied().fold(1.0, f32::min);
                let from = std::time::Instant::now();
                let count = check::tiles_at(&real.brain, 1.0);
                let took = from.elapsed().as_secs_f64() * 1000.0;
                println!(
                    "REST {} | {},{} | {:.0} {:.0} {:.0} | wants {want} of {allowed} | own {own} | beside {next} | others {} | sharp {} | whole after {whole:.1} s | detail {:.3} | counted {count} in {took:.1} ms | room {}{said}",
                    world.names[kind], cell[0], cell[1], m[0], m[1], m[2], want - own - next,
                    ends.iter().map(|e| format!("{e:.2}")).collect::<Vec<_>>().join(" "), real.brain.stats.quality,
                    if check::tight(&real.brain) { "tight" } else { "enough" },
                );
                (n, most, least) = (n + 1, most.max(want), least.min(end));
                if end < SHARP {
                    blurred += 1;
                } else {
                    slowest = slowest.max(whole);
                }
            }
        }
        println!("ZONE {name} {} | wants at most {most} of {allowed} | {blurred} of {n} places blur | least sharp {least:.2} | the others whole within {slowest:.1} s{said}", world.names[kind]);
        Ok(())
    }

    /// `--own-in-flight`: on foot, riding and flying from the first cell of a kind through its neighbours. Of the blocks of tiles that a
    /// zone's own shader reads where it draws: how many there were, summed over all looks, how many of those nobody had asked for, and
    /// how many weren't there yet.
    fn own_in_flight(world: &World, machine: &Machine, also: &str, Screen { shape: [rows, aspect], said }: Screen, kind: usize, without: [bool; 2]) -> Result<(), String> {
        let params = machine.page(also)?;
        let sizes = params.sizes(machine.share()?);
        let tries = Tries { lead: Some(params.lead), worn: params.worn, apart: params.apart, behind_in_flight: params.behind, swift: 1.0, without, ..Tries::default() };
        let h = &world.briefs[kind].head;
        let cell = *world.cells(kind).last().ok_or("a kind without a place")?;
        for (speed, metres) in [(5.0f32, 150.0f32), (12.0, 360.0), (30.0, 600.0), (100.0, 1200.0)] {
            for [x, z] in [[1.0f32, 0.0], [-1.0, 0.0], [0.0, 1.0], [0.0, -1.0]] {
                let mut t = Try::new(world, &sizes, [steering::rows(rows, sizes.rows()), aspect], 60.0, tries)?;
                t.step = 1.0 / 30.0;
                let from = WorldPos { cell, m: [20.0, h.ground + if speed > 50.0 { 60.0 } else { 6.0 }, 20.0] };
                let d = [x, -0.1, z];
                t.settle(from, d, 30.0, true);
                let (mut all, mut unasked, mut late, mut far, mut looks, mut now, mut worst) = (0, 0, 0, 0.0f32, 0u32, 0.0f32, [0.0f32; 3]);
                while far < metres {
                    // Half a second to full speed, as the free camera takes.
                    now = speed.min(now + speed * 2.0 * t.step as f32);
                    t.vel = [x * now, 0.0, z * now];
                    far += now * t.step as f32;
                    t.frame(from.moved([x * far, 0.0, z * far]), d, false);
                    looks += 1;
                    if looks % 3 == 0 {
                        let was = [all, late];
                        for (.., [asked, there, drawn]) in check::own_worn(&t.brain) {
                            if drawn {
                                (all, unasked, late) = (all + 1, unasked + u32::from(!asked), late + u32::from(!there));
                            }
                        }
                        let share = (late - was[1]) as f32 / (all - was[0]).max(1) as f32;
                        if share > worst[0] {
                            worst = [share, far, t.brain.stats.full[1]];
                        }
                    }
                }
                println!("OWN {} | {speed} m/s to {x},{z} | {all} blocks in {} looks | {unasked} not asked for | {late} not there ({:.2} %), at most {:.1} % at {:.0} m with {:.2} of the room | sharp {:.2} at least{said}",
                    world.names[kind], looks / 3, 100.0 * late as f32 / all.max(1) as f32, 100.0 * worst[0], worst[1], worst[2], t.brain.stats.sharp_min);
            }
        }
        Ok(())
    }

    /// One picture that is counted for: rows and width over height, and what stands at the end of its lines.
    #[derive(Clone, Copy, Debug, PartialEq)]
    struct Screen {
        shape: [f32; 2],
        said: &'static str,
    }
    const LARGE: Screen = Screen { shape: [2234.0, 3456.0 / 2234.0], said: "" };
    /// 844 x 390 points, of which low graphics draw 1.5 dots each. Both ask for the same detail, as the store holds fewer rows than either has, but not for
    /// the same pages: sideways one sees three times as far to the sides.
    const IPHONE: [Screen; 2] = [
        Screen { shape: [585.0, 1266.0 / 585.0], said: " | sideways, 1266 x 585" },
        Screen { shape: [1266.0, 585.0 / 1266.0], said: " | upright, 585 x 1266" },
    ];
    /// 915 x 412 points, as many Android phones have.
    const ANDROID: [Screen; 2] = [
        Screen { shape: [618.0, 1372.0 / 618.0], said: " | sideways, 1372 x 618" },
        Screen { shape: [1372.0, 618.0 / 1372.0], said: " | upright, 618 x 1372" },
    ];

    /// A machine that `--on` names, as the page finds it: its pools, its graphics, its browser and its pictures.
    #[derive(Debug, PartialEq)]
    struct Machine {
        name: &'static str,
        pools: &'static str,
        low: bool,
        phone: bool,
        browser: &'static str,
        screens: &'static [Screen],
    }
    const MACHINES: [Machine; 5] = [
        Machine { name: "large", pools: "large", low: false, phone: false, browser: "", screens: &[LARGE] },
        Machine { name: "middle", pools: "middle", low: false, phone: false, browser: "", screens: &[LARGE] },
        Machine { name: "small", pools: "small", low: false, phone: false, browser: "", screens: &[LARGE] },
        Machine { name: "android", pools: "phone", low: true, phone: true, browser: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36", screens: &ANDROID },
        Machine { name: "iphone", pools: "iphone", low: true, phone: true, browser: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1", screens: &IPHONE },
    ];

    impl Machine {
        fn named(name: &str) -> Result<&'static Machine, String> {
            MACHINES.iter().find(|m| m.name == name).ok_or_else(|| format!("--on {name}: nobody knows that machine, only {}", MACHINES.map(|m| m.name).join(", ")))
        }

        /// Everything the page settles by itself there. `also`: more for its address.
        fn page(&self, also: &str) -> Result<Params, String> {
            let mut p = Params::on_page(&format!("?{}{also}", if self.low { "low=1&" } else { "" }), self.phone, "")?;
            p.on_machine(self.browser, self.phone);
            Ok(p)
        }

        fn share(&self) -> Result<Share, String> {
            Share::asked(self.pools)
        }

        /// Whether it gets the plainer file of a zone that has one: `client::params::files_for`.
        fn lean(&self) -> bool {
            self.low || self.phone || self.pools == "small"
        }

        /// Its pictures, or the one that `--shape` names.
        fn screens(&self, only: Option<&str>) -> Result<Vec<Screen>, String> {
            match only {
                None => Ok(self.screens.to_vec()),
                Some(o) => {
                    let one = self.screens.iter().find(|s| s.said.starts_with(&format!(" | {o},")));
                    one.map(|s| vec![*s]).ok_or(format!("--shape {o}: only for a phone, and it is sideways or upright"))
                }
            }
        }

        /// Its store, and what the page tells the streamer.
        fn given(&self) -> Result<(PoolSizes, Tries), String> {
            // ALSO="tight=0": more behind the page's address, for a comparison.
            let p = self.page(&std::env::var("ALSO").unwrap_or_default())?;
            let tries = Tries { lead: Some(p.lead), worn: p.worn, apart: p.apart, behind_in_flight: p.behind, swift: 1.0, pieces: p.in_pieces() > 0, copies: Some(p.copies()), ..Tries::default() };
            Ok((p.sizes(self.share()?), tries))
        }
    }

    /// Is all there that nothing coarser stands for? At each of these places, at rest: `x,y,z,yaw,pitch` in metres and radians, from the middle of the
    /// zone at `cell x,cell z`, which come first, with a colon between places.
    fn stands(world: &World, sizes: &PoolSizes, shape: [f32; 2], mb_s: f64, tries: Tries, said: &str) -> Result<(), String> {
        let mut bad = 0;
        for one in said.split(':') {
            // A kind's start by its name, with so many metres more after a plus: `NAME+60`.
            let (name, up) = one.split_once('+').unwrap_or((one, "0"));
            let start = world.names.iter().position(|n| n == name).and_then(|k| world.start(k));
            let one = &match start {
                Some((at, yaw, pitch)) => {
                    let up: f32 = up.parse().map_err(|e| format!("--stands {one}: {e}"))?;
                    format!("{},{},{},{},{},{yaw},{}", at.cell[0], at.cell[1], at.m[0], at.m[1] + up, at.m[2], if up > 0.0 { -0.33 } else { pitch })
                }
                None => one.to_owned(),
            };
            let n: Vec<f32> = one.split(',').map(|n| n.trim().parse().map_err(|e| format!("--stands {one}: {e}"))).collect::<Result<_, _>>()?;
            let [cx, cz, x, y, z, yaw, pitch] = n[..] else { return Err(format!("--stands {one}: seven numbers")) };
            let at = WorldPos { cell: [cx as i32, cz as i32], m: [x, y, z] };
            let look = [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()];
            let mut t = Try::new(world, sizes, shape, mb_s, tries)?;
            // Other settings than the page's, to compare: TURNS=.4 LOOK=90 BIG=8.
            let set = |name: &str| std::env::var(name).ok().and_then(|v| v.parse::<f32>().ok());
            t.brain.cfg.big = set("BIG").unwrap_or(t.brain.cfg.big);
            t.brain.cfg.turns = set("TURNS").unwrap_or(t.brain.cfg.turns);
            t.brain.cfg.look_least = set("LOOK").unwrap_or(t.brain.cfg.look_least);
            // FILL=turns or FILL=rest: when what was let go out of view comes back.
            match std::env::var("FILL").as_deref() {
                Ok("turns") => t.brain.cfg.fill_gaps = stream::Fill::InTurns,
                Ok("rest") => t.brain.cfg.fill_gaps = stream::Fill::AtRest,
                _ => {}
            }
            // The list a lean page has room for: ALSO="most=1300&pages=9760".
            let most = if sizes.trials.lean { (sizes.indices / 3) as f32 } else { gpu::rows::LEAN_ALL as f32 };
            // `LEAN_WORLD` is what the land had of a list of 850,000. On the page the card's own count makes up for a longer one.
            t.brain.cfg.seen_tris *= most / 850_000.0;
            println!("STORE lean {} | {} pages, {} may be full, late {:?} | list {most} | land up to {:.0}", sizes.trials.lean, sizes.pages, t.brain.cfg.page_limit, t.late.as_ref().map(|l| l.then), t.brain.cfg.seen_tris);
            if std::env::var("GATE").is_ok() {
                // As after a jump behind a still picture: when does the gate open, and what does it wait for?
                t.brain.is_unseen(true);
                t.frame(at, look, true);
                let (from, mut told) = (t.now, 0.0);
                while !t.brain.stands_near(stream::STREET_M) && t.now - from < 20.0 {
                    t.frame(at, look, false);
                    if t.now - from >= told + 1.0 {
                        told += 1.0;
                        println!("  after {told} s the gate waits for: {}", t.brain.lacks_near_by(stream::STREET_M));
                    }
                }
                println!("GATE {one}: open after {:.2} s", t.now - from);
                continue;
            }
            t.frame(at, look, true);
            let (from, mut by_second) = (t.now, Vec::new());
            while by_second.len() < 20 {
                t.frame(at, look, false);
                if t.now - from >= (by_second.len() + 1) as f64 {
                    by_second.push(check::ends_early(&t.brain).gone[0]);
                }
            }
            println!("SECONDS {one}: missing in view after each second {by_second:?}");
            t.settle(at, look, 40.0, false);
            let (e, s) = (check::ends_early(&t.brain), t.brain.stats);
            let forms = check::forms(&t.brain);
            println!("FORMS {one}: with a copy in view [all, missing, pages] {forms:?} | {:?}", t.brain.room);
            println!("STANDS {one}: in view {} of {} batches are missing, elsewhere {} of {} | detail {:.3} models {:.3} pages {} of them needed, full {:.3}, list {:.3}, waiting {}",
                e.gone[0], e.stand[0], e.gone[1], e.stand[1], s.quality, s.models, s.pages_needed, s.full[0], s.full[6], s.queued + s.in_flight);
            println!("DOTS {one}: at rest [missing, over 10 dots, the largest] {:?} | {:.0?}", e.sizes(), e.dots);
            for (cell, group, away, end) in e.which.iter().take(400) {
                println!("  missing: group {group} of place {cell}, {away:.0} m off, begins to leave at {end:.0} m: {}", check::why_early(&t.brain, *cell, *group));
            }
            if let Ok(which) = std::env::var("WHICH") {
                let on: std::collections::HashSet<u32> = check::standing(&t.brain).iter().map(|(g, _)| g[1]).collect();
                for g in which.split(',').filter_map(|g| g.parse::<u32>().ok()) {
                    println!("  WHICH {g}: on {}", on.contains(&g));
                    for line in check::placed(&t.brain, g) {
                        println!("    {line}");
                    }
                }
            }
            if std::env::var("FILLS").is_ok() {
                for (k, name) in world.names.iter().enumerate() {
                    println!("NAME {k} {name}");
                }
                for line in check::fills(&t.brain) {
                    println!("F99 {line}");
                }
            }
            let live: u32 = check::holders(&t.brain).iter().map(|h| h.4).sum();
            let near: [u32; 2] = [true, false].map(|view| check::holders(&t.brain).iter().filter(|h| h.2 && h.3 == view).map(|h| h.4).sum());
            let [land, forms, batches] = check::uses(&t.brain);
            println!("PAGES {one}: needed and there {live} | in view, elsewhere [all, replaced by finer ones, drawn]: land {land:.0?} forms {forms:.0?} batches {batches:.0?} | near pages in view {}, elsewhere {} | lack theirs {:?} | own look up to {:.0} m | rows {:.0} | behind {:.2} | land really {:.3} | turns {} look {}",
                near[0], near[1], check::near_lacks(&t.brain), t.brain.live_reach(), t.brain.cfg.rows, s.behind, s.quality * t.brain.shrunk(), t.brain.cfg.turns, t.brain.cfg.look_least);
            let a = check::asked(&t.brain);
            let (all, cap) = (a.land + a.copies, most);
            println!("ASKS {one}: land {:.3} M and copies {:.3} M triangles, {:.3} M with the coarsest shape of each, the list has room for {:.3} M | {}", a.land / 1e6, a.copies / 1e6, a.least / 1e6, cap / 1e6, if all > cap { "TOO MUCH" } else { "fits" });
            for ([kind, band], tris) in a.lands.iter().take(12) {
                println!("  land: {:.3} M of {} {}", tris / 1e6, world.names[*kind as usize], ["up to 50 m", "50 to 150 m", "150 to 400 m", "400 m to 1 km", "over 1 km"][*band as usize]);
            }
            for ([kind, model], tris, copies) in a.by.iter().take(8) {
                println!("  copies: {:.3} M for {copies:.0} of shape {model} of {}", tris / 1e6, world.names[*kind as usize]);
            }
            for c in &a.bare {
                println!("  bare: place {c}, {}", world.names[world.places[*c as usize].content as usize]);
            }
            // WASTE=folder: where the list's triangles end up, with the shapes of the files in that folder.
            if let Ok(folder) = std::env::var("WASTE") {
                let read = |n: &String| std::fs::read(format!("{folder}/{n}.wshard")).map_err(|e| format!("{n}: {e}")).and_then(|f| stream::sim::page::PageFile::read_with(&f, true));
                let files = world.names.iter().map(read).collect::<Result<Vec<_>, _>>()?;
                let eye = stream::sim::page::Eye { at, yaw, pitch, aspect: shape[1] };
                let (lists, pages) = stream::sim::eye::Look::reasons(&t.brain, &files, &eye, shape[0]);
                println!("  WASTE pages without near ones: {} needed in all | something in view, not hidden, seen: {pages:?}", t.brain.stats.pages_needed);
                for (r, what) in lists.iter().zip(["solid, one side", "solid, two sides", "leaves and glass"]) {
                    println!("  WASTE {what}: {r:?}");
                }
                continue;
            }
            // Half a turn in half a second. What has to stay is there at once, near pages may take a while.
            // What the streamer's work for a picture takes: at rest, turning, walking.
            let mut took = [(0.0, 0.0, 0.0f64); 3];
            let mut count = |k: usize, t: &Try| took[k] = (took[k].0 + t.took as f64 / 1e6, took[k].1 + 1.0, took[k].2.max(t.took as f64 / 1e6));
            for _ in 0..240 {
                t.frame(at, look, false);
                count(0, &t);
            }
            let (began, mut turned) = (t.now, Vec::new());
            // TRACE=place:group,..: what becomes of these batches in the turn, each time that it changes.
            let trace: Vec<(u32, u32)> = std::env::var("TRACE").unwrap_or_default().split(',').filter_map(|p| p.split_once(':')).filter_map(|(c, g)| Some((c.parse().ok()?, g.parse().ok()?))).collect();
            let mut told: Vec<String> = vec![String::new(); trace.len()];
            while turned.len() < 6 {
                let yaw = yaw + std::f32::consts::PI * ((t.now - began) / 0.5).min(1.0) as f32;
                t.frame(at, [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()], false);
                if turned.is_empty() {
                    count(1, &t);
                }
                for ((cell, group), told) in trace.iter().zip(&mut told) {
                    let says = check::why_early(&t.brain, *cell, *group);
                    // Without the numbers that change in every picture.
                    let brief: String = says.split("m off").map(|p| p.trim_end_matches(|c: char| c.is_ascii_digit() || c == ' ')).collect();
                    if brief != *told {
                        println!("  TRACE {:.2} s, {group} of place {cell}: full {:.3} detail {:.3} {says}", t.now - began, t.brain.stats.full[0], t.brain.stats.quality);
                        *told = brief;
                    }
                }
                if t.now - began >= 0.5 + turned.len() as f64 {
                    turned.push((check::ends_early(&t.brain).sizes(), check::near_lacks(&t.brain)[0], check::forms(&t.brain)[1]));
                }
            }
            println!("TURN {one}: right after half a turn, and after each second [missing, pages without their near pages, last shapes missing] {turned:?}");
            let (e, s) = (check::ends_early(&t.brain), t.brain.stats);
            println!("AFTER {one}: detail {:.3} full {:.3} pages {} waiting {} | {:?}", s.quality, s.full[0], s.pages_needed, s.queued + s.in_flight, t.brain.room);
            for (cell, group, away, end) in e.which.iter().take(12) {
                println!("  after the turn: group {group} of place {cell}, {away:.0} m off, begins to leave at {end:.0} m: {}", check::why_early(&t.brain, *cell, *group));
            }
            let (seconds, faces) = (t.now, [(yaw + std::f32::consts::PI).sin() * -pitch.cos(), pitch.sin(), -(yaw + std::f32::consts::PI).cos() * pitch.cos()]);
            while t.now - seconds < 20.0 {
                t.frame(at, faces, false);
            }
            let (e, s) = (check::ends_early(&t.brain), t.brain.stats);
            println!("LATER {one}: at rest for 20 s more [missing, over 10 dots, the largest] {:?} of {} | detail {:.3} models {:.3} full {:.3} list {:.3}", e.sizes(), e.stand[0], s.quality, s.models, s.full[0], s.full[6]);
            bad += turned[0].0.0 + turned[5].2;
            // Round a corner: back to the first view, then 12 m to the right in two seconds, and a quarter turn to the right with it.
            let began = t.now;
            while t.now - began < 4.0 {
                t.frame(at, look, false);
            }
            let (began, mut stepped) = (t.now, Vec::new());
            t.vel = [6.0 * yaw.cos(), 0.0, -6.0 * yaw.sin()];
            while stepped.len() < 5 {
                let gone = ((t.now - began) / 2.0).min(1.0) as f32;
                if gone >= 1.0 {
                    t.vel = [0.0; 3];
                }
                let (mut to, turn) = (at, yaw - std::f32::consts::FRAC_PI_2 * gone);
                (to.m[0], to.m[2]) = (at.m[0] + 12.0 * gone * yaw.cos(), at.m[2] - 12.0 * gone * yaw.sin());
                t.frame(to, [-turn.sin() * pitch.cos(), pitch.sin(), -turn.cos() * pitch.cos()], false);
                count(2, &t);
                if t.now - began >= 2.0 + stepped.len() as f64 {
                    stepped.push((check::ends_early(&t.brain).sizes(), check::near_lacks(&t.brain)[0], check::forms(&t.brain)[1]));
                }
            }
            println!("CORNER {one}: right after 12 m round a corner, and after each second [missing, pages without their near pages, last shapes missing] {stepped:?}");
            println!("TIME {one}: the streamer takes {:.3?} ms a picture at rest, in the half turn and round the corner, at most {:.1?}", took.map(|(sum, n, _)| sum / n), took.map(|t| t.2));
            bad += stepped[2].0.0 + stepped[2].2;
            bad += e.gone[0] + a.bare.len() as u32 + u32::from(all > cap);
        }
        if bad > 0 { Err(format!("{bad} times something in view is missing or the list is too full")) } else { Ok(()) }
    }

    /// `--on` is a whole machine. What it would pass over, or a mode that doesn't ask for it, stops the count.
    fn only_with(args: &[String], on: bool) -> Result<(), String> {
        let has = |names: &[&'static str]| names.iter().copied().find(|n| args.iter().any(|a| a == n));
        let own = ["--pools", "--pages", "--first", "--tiles", "--rows", "--aspect", "--lead", "--worn", "--apart", "--behind", "--behind-most", "--behind-in-flight",
            "--swift", "--fill", "--far-first", "--clock", "--least-pace", "--finest", "--alone"];
        match (on, has(&own), has(&["--still", "--rests", "--arrives", "--tiles-fit", "--tiles-rest", "--own-in-flight"])) {
            (true, Some(o), _) => Err(format!("--on brings the machine's own numbers, {o} beside it would be passed over")),
            (true, None, None) if has(&["--stands"]).is_none() => Err("--on is for --still, --rests, --arrives, --tiles-fit, --tiles-rest and --own-in-flight".into()),
            _ => Ok(()),
        }
    }

    /// Switches that stand alone, and those with a value behind them. `--rounds` may have one.
    const ALONE: &[&str] = &[
        "--arrives", "--border", "--holds", "--own-in-flight", "--pace", "--pieces", "--quick", "--rests", "--skies-in-time", "--spread", "--starts",
        "--tight", "--tiles-fit", "--tiles-rest", "--trace",
    ];
    const WITH: &[&str] = &[
        "--stands",
        "--alone", "--also", "--apart", "--aspect", "--behind", "--behind-in-flight", "--behind-most", "--beside", "--card", "--clock", "--crossings",
        "--far-first", "--fill", "--finest", "--first", "--fps", "--lead", "--least-pace", "--mb-s", "--more", "--on", "--pages", "--pools", "--radius",
        "--rides", "--round", "--rounds", "--rows", "--shape", "--skip", "--slice", "--slow", "--speed", "--stays", "--still", "--swift", "--tiles", "--turn",
        "--turns", "--up", "--ways", "--without", "--worn", "--zones",
    ];

    /// A word that nothing here reads stops the count: passed over, it would give an answer to another question.
    fn knows(args: &[String]) -> Result<(), String> {
        let mut left = args.iter().map(String::as_str).peekable();
        while let Some(a) = left.next() {
            if WITH.contains(&a) {
                if left.next_if(|v| !v.starts_with("--")).is_none() && a != "--rounds" {
                    return Err(format!("{a} needs a value behind it"));
                }
            } else if !ALONE.contains(&a) {
                return Err(format!("phone doesn't know {a}"));
            }
        }
        Ok(())
    }

    /// For who doesn't say it.
    const WHICH: &str = "which picture? Say --on large or --on iphone, or --aspect or --shape with --rows, which the textures' counts and --own-in-flight don't take";

    /// Width over height for a mode that isn't told a machine: `--aspect`, or a phone's by its name. Nobody gets an upright phone without asking for it.
    fn shape_said(by_machine: bool, aspect: Option<f32>, named: Option<&str>) -> Result<f32, String> {
        match (aspect, named) {
            (Some(a), _) => Ok(a),
            (None, Some(_)) if !by_machine => Machine::named("iphone")?.screens(named).map(|s| s[0].shape[1]),
            (None, _) if by_machine => Ok(IPHONE[0].shape[1]), // each of its pictures brings its own
            _ => Err(WHICH.into()),
        }
    }

    /// Lines, each with which picture they are for at its end.
    fn signed(lines: &str, said: &str) -> String {
        lines.lines().map(|l| format!("{l}{said}\n")).collect()
    }

    /// The same for all these kinds on this machine's pictures, four at a time.
    fn all_fit(world: &World, kinds: &[usize], machine: &Machine, only: Option<&str>, also: &str) -> Result<(), String> {
        let screens = machine.screens(only)?;
        let jobs: Vec<_> = kinds.iter().flat_map(|&k| screens.iter().map(move |&s| (s, k))).collect();
        if jobs.is_empty() {
            return Err("nothing to look at: --zones are names of this world".into());
        }
        let (next, blurs, tight) = (AtomicUsize::new(0), AtomicUsize::new(0), AtomicUsize::new(0));
        std::thread::scope(|scope| {
            let work = || -> Result<(), String> {
                while let Some(&(screen, kind)) = jobs.get(next.fetch_add(1, Relaxed)) {
                    let (line, sharp, share) = tiles_fit(world, machine, also, screen.shape, kind)?;
                    println!("{line}{}", screen.said);
                    blurs.fetch_add(usize::from(sharp < SHARP), Relaxed);
                    tight.fetch_add(usize::from(sharp >= SHARP && share > TIGHT), Relaxed);
                }
                Ok(())
            };
            let all: Vec<_> = (0..4).map(|_| scope.spawn(work)).collect();
            all.into_iter().try_for_each(|w| w.join().map_err(|_| "a thread broke off".to_string())?)
        })?;
        match (tight.into_inner(), blurs.into_inner()) {
            (0, 0) => Ok(()),
            (n, 0) => {
                println!("WARNING: {n} of {} need more than nine tenths of the texture tiles that there are. The next zone may blur", jobs.len());
                Ok(())
            }
            (_, n) => Err(format!("{n} of {} ask for more texture tiles at once than the pool allows", jobs.len())),
        }
    }

    /// `--starts`: see above.
    fn starts(t: &mut Try, kinds: &[usize], ways: u32) -> Result<(), String> {
        println!("START zone | needed walking | copied walking, flying | flying: not fine %, mean and worst | px off, mean and worst | late for pages, behind others, px | needed at most, of | quality, least");
        for (&kind, way) in kinds.iter().flat_map(|k| (0..ways).map(move |w| (k, w))) {
            let h = &t.world.briefs[kind].head;
            let cell = *t.world.cells(kind).first().ok_or("a kind without a place")?;
            let (d, dt) = (dir(0.8 + std::f32::consts::TAU * way as f32 / ways as f32, 0.0), t.step as f32);
            let mut m = [h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]];
            t.vel = [0.0; 3];
            t.settle(WorldPos { cell, m }, d, 30.0, true);
            let (mut copied, mut worst, mut sums, mut flown, mut needed) = ([0u32; 2], [0.0f32; 2], [0.0f64; 2], 0.0, 0);
            let (from, mut speed) = (t.now, 5.0f32);
            t.brain.forget_history();
            let (mut most, mut least) = (0, 1.0f32);
            while t.now - from < 11.5 {
                let flies = t.now - from > 6.0;
                if flies {
                    speed = (speed + 190.0 * dt).min(100.0);
                }
                let up = if flies && m[1] < h.spawn[1] + 25.0 { 25.0 } else { 0.0 };
                t.vel = [d[0] * speed, up, d[2] * speed];
                m = std::array::from_fn(|k| m[k] + t.vel[k] * dt);
                t.frame(WorldPos { cell, m }, d, false);
                copied[usize::from(flies)] += t.brain.copies().iter().filter(|c| !c.tiles).count() as u32;
                let s = &t.brain.stats;
                if !flies {
                    needed = s.pages_needed;
                    continue;
                }
                flown += 1.0;
                (most, least) = (most.max(s.pages_needed), least.min(s.quality));
                for (k, v) in [s.rough * 100.0, s.seen_px[0]].into_iter().enumerate() {
                    (worst[k], sums[k]) = (worst[k].max(v), sums[k] + f64::from(v));
                }
            }
            let [rough, off] = sums.map(|s| s / flown);
            let s = &t.brain.stats;
            println!("START {:13} | {needed:5} | {:5} {:5} | {rough:4.1} {:4.1} | {off:4.1} {:4.1} | {:5} {:5} {:4.1} | {most:5} {} | {:.2} {least:.2}", t.world.names[kind], copied[0], copied[1], worst[0], worst[1], s.late_pages, s.late_after, s.late_px, t.brain.cfg.page_limit, s.quality);
        }
        Ok(())
    }

    /// `--rounds`: see above.
    fn rounds(t: &mut Try, kinds: &[usize], many: u32, r: f32) -> Result<(), String> {
        println!("ROUND zone | copied pages, tiles | of them again | needed, mean | spare, mean | in view, mean | limit | not fine %, mean and worst | margin | quality");
        for &kind in kinds {
            let h = &t.world.briefs[kind].head;
            let cell = *t.world.cells(kind).first().ok_or("a kind without a place")?;
            let speed = 40.0f32;
            let [x, y, z] = [h.spawn[0], h.spawn[1] + 26.7, h.spawn[2]];
            t.vel = [0.0; 3];
            t.settle(WorldPos { cell, m: [x, y, z] }, dir(0.0, -0.15), 30.0, true);
            let (mut seen, mut names) = (std::collections::HashSet::new(), std::collections::HashMap::new());
            for round in 1..=many {
                let (from, lap) = (t.now, std::f64::consts::TAU * f64::from(r / speed));
                let (mut copied, mut again, mut sums, mut frames, mut worst) = ([0u32; 2], 0, [0.0f64; 6], 0.0, 0.0f32);
                while t.now - from < lap {
                    let a = ((t.now - from) / lap * std::f64::consts::TAU) as f32;
                    let m = [x + r * (a.cos() - 1.0), y, z - r * a.sin()];
                    t.vel = [-a.sin() * speed, 0.0, -a.cos() * speed];
                    t.frame(WorldPos { cell, m }, dir(a, -0.15), false);
                    for q in t.brain.asks() {
                        names.insert(q.ticket, (q.content, q.what, q.near, q.first_page));
                    }
                    for c in t.brain.copies() {
                        copied[usize::from(c.tiles)] += 1;
                        if let (false, Some(&n)) = (c.tiles, names.get(&c.ticket)) {
                            again += u32::from(!seen.insert((n, c.part)));
                        }
                    }
                    let s = &t.brain.stats;
                    let ([won, view, ..], _) = if (frames as u32).is_multiple_of(30) { check::held_for(&t.brain) } else { ([0; 5], [0; 6]) };
                    for (sum, n) in sums.iter_mut().zip([f64::from(s.pages_needed), f64::from(s.pages_spare), f64::from(won + view) * 30.0, f64::from(s.rough) * 100.0, f64::from(s.margin), f64::from(s.quality)]) {
                        *sum += n;
                    }
                    worst = worst.max(s.rough * 100.0);
                    frames += 1.0;
                }
                let [needed, spare, view, rough, margin, quality] = sums.map(|s| s / frames);
                println!("ROUND {:13} {round} | {:5} {:5} | {again:5} | {needed:5.0} | {spare:5.0} | {view:5.0} | {} | {rough:.1} {worst:.1} | {margin:.2} | {quality:.2}", t.world.names[kind], copied[0], copied[1], t.brain.cfg.page_limit);
            }
        }
        Ok(())
    }

    /// What one stands still for: how long, and how many ways one looks.
    #[derive(Clone, Copy)]
    struct Rest { seconds: f64, turns: u32, card: f32 }
    /// What a card draws of the triangles that the streamer reckons in view. A GUESS until somebody holds it against a real machine.
    const CARD: f64 = 0.25;

    /// `--border`: see the top. Metres from the line on, positive outside, and what changed in view in each second of the way.
    fn border(world: &World, sizes: &PoolSizes, shape: [f32; 2], mb_s: f64, tries: Tries) -> Result<(), String> {
        let is_large = |c: [i32; 2]| world.kind_at(c).is_some_and(|k| steering::wants_all_pages(&world.briefs[k].needs));
        let kind = (0..world.names.len()).find(|&k| steering::wants_all_pages(&world.briefs[k].needs)).ok_or("no very large kind")?;
        let beside = |c: [i32; 2]| (-1..=1).any(|x| (-1..=1).any(|z| is_large([c[0] + x, c[1] + z])));
        let mut lines = world.cells(kind).into_iter().flat_map(|c| [[1, 0], [-1, 0], [0, 1], [0, -1]].map(|d| (c, d)));
        let (c, d) = lines.find(|(c, d)| world.kind_at([c[0] + 2 * d[0], c[1] + 2 * d[1]]).is_some() && !beside([c[0] + 2 * d[0], c[1] + 2 * d[1]])).ok_or("no line round it")?;
        let outside = [c[0] + 2 * d[0], c[1] + 2 * d[1]];
        let d = d.map(|v| v as f32);
        let up = world.briefs[world.kind_at(outside).unwrap_or(0)].head.ground + 6.0;
        let at = |u: f32| WorldPos { cell: outside, m: [0.0, up, 0.0] }.moved([d[0] * (u - 0.5 * stream::pos::PITCH), 0.0, d[1] * (u - 0.5 * stream::pos::PITCH)]);
        println!("BORDER from {} {outside:?} towards {} {c:?}; before the line {:?}, behind it {:?}", world.names[world.kind_at(outside).unwrap_or(0)], world.names[kind], at(1.0).cell, at(-1.0).cell);
        for round in [0.0f32, 1.0] {
            for (name, speed, legs) in [("walks in", 5.0f32, vec![30.0f32, -30.0]), ("walks out", 5.0, vec![-30.0, 30.0]), ("rides in", 12.0, vec![72.0, -72.0]), ("rides out", 12.0, vec![-72.0, 72.0]), ("to and fro", 5.0, (0..21).map(|k| if k % 2 == 0 { 1.0 } else { -1.0 }).collect()), ("far out", 25.0, vec![-150.0, 900.0]), ("far in", 25.0, vec![900.0, -150.0])] {
                let mut t = Try::new(world, sizes, shape, mb_s, Tries { round: Some(round), ..tries })?;
                t.card = Some(0.25);
                let towards = |to: f32, from: f32| [d[0] * (to - from).signum(), -0.05, d[1] * (to - from).signum()];
                let look = towards(legs[1], legs[0]);
                t.settle(at(legs[0]), look, 90.0, true);
                let mut was = std::collections::HashMap::<u32, (u32, f32, bool)>::new();
                // By second: slides that began in view, the shapes that changed, and the most pixels in one picture.
                let mut seconds = std::collections::BTreeMap::<i32, (u32, u32, f32)>::new();
                let (mut lines, mut detail, mut mb, mut slides) = (0, 1.0f32, [f64::MAX, 0.0], 0);
                let (mut u, mut told) = (legs[0], false);
                for leg in &legs[1..] {
                    while (leg - u).abs() > 1.0e-3 {
                        let step = (leg - u).clamp(-speed * FRAME as f32, speed * FRAME as f32);
                        lines += u32::from((u > 0.0) != (u + step > 0.0));
                        u += step;
                        t.vel = [d[0] * step / FRAME as f32, 0.0, d[1] * step / FRAME as f32];
                        t.frame(at(u), look, false);
                        let s = t.brain.stats;
                        let closed = if t.late.is_some() { sizes.first_piece(f64::MAX, f64::MAX, true).0 } else { 0 };
                        let needs = f64::from(s.full[0]) * f64::from(steering::page_limit(sizes, world.shapes(), closed)) * f64::from(gpu::rows::PAGE_BYTES) / 1e6;
                        (detail, mb) = (detail.min(s.quality), [mb[0].min(needs), mb[1].max(needs)]);
                        // Seconds before the line and after it, in the way one goes.
                        let second = ((u - legs[0]) / (legs[1] - legs[0]).signum() - legs[0].abs()) / speed;
                        let sum = seconds.entry(second.floor() as i32).or_default();
                        let mut now = std::collections::HashMap::with_capacity(was.len());
                        check::drawn(&t.brain, |n| {
                            let (w, eased) = was.get(&n.id).filter(|o| o.0 == n.group).map_or((0.0, false), |o| (o.1, o.2));
                            if told && n.seen && n.w != w {
                                (sum.1, sum.2) = (sum.1 + 1, sum.2.max((n.w - w).abs() * n.px));
                            }
                            if told && n.seen && n.eases && !eased {
                                (sum.0, slides) = (sum.0 + 1, slides + 1);
                            }
                            now.insert(n.id, (n.group, n.w, n.eases));
                        });
                        (was, told) = (now, true);
                    }
                }
                let list: Vec<String> = seconds.iter().map(|(k, (a, _, px))| format!("{k}:{a}/{px:.2}")).collect();
                println!("BORDER {} {name:10} crosses {lines} times | slides {slides} | detail at least {detail:.3} | needs {:.1} to {:.1} MB | by second, slides/most px in a picture: {}", if round > 0.0 { "new  " } else { "today" }, mb[0], mb[1], list.join(" "));
            }
        }
        Ok(())
    }

    /// `--still`: see the top.
    fn still(world: &World, sizes: &PoolSizes, shape: [f32; 2], mb_s: f64, tries: Tries, kind: usize, rest: Rest) -> Result<String, String> {
        let h = &world.briefs[kind].head;
        let (start, first, up) = world.start(kind).ok_or("a kind without a place")?;
        let cell = start.cell;
        let mut told = String::new();
        for (place, m, first, up) in [("start", start.m, first, up), ("corner", [240.0, h.ground + 3.0, 240.0], 0.8, 0.0)] {
            for turn in 0..rest.turns {
                let yaw = first + turn as f32 / rest.turns as f32 * std::f32::consts::TAU;
                let mut t = Try::new(world, sizes, shape, mb_s, tries)?;
                t.card = Some(rest.card);
                let (at, came) = (WorldPos { cell, m }, t.now);
                let mut needs = [f64::MAX, 0.0, 0.0];
                t.settle(at, dir(yaw, up), 40.0, true);
                let frames = (rest.seconds / FRAME) as u32;
                let mut was = std::collections::HashMap::<u32, (u32, f32, bool)>::new();
                // By content and whether it moves: slides that began in view, the most pixels, and the shapes that changed at all.
                let mut sums = std::collections::BTreeMap::<(u32, bool), (u32, f32, std::collections::HashSet<(u32, u32)>, f32)>::new();
                let mut worst = std::collections::BTreeMap::<(u32, u32), (u32, f32)>::new();
                let (mut looks, mut most, mut pages, mut tris, mut took, mut longest, mut quality) = (0u32, 0u32, [u32::MAX, 0, 0], [f64::MAX, 0.0, 0.0], 0u64, 0u64, [1.0f32, 0.0]);
                for k in 0..frames {
                    t.frame(at, dir(yaw, up), false);
                    let s = t.brain.stats;
                    let closed = if t.late.is_some() { sizes.first_piece(f64::MAX, f64::MAX, true).0 } else { 0 };
                    let mb = f64::from(s.full[0]) * f64::from(steering::page_limit(sizes, world.shapes(), closed)) * f64::from(gpu::rows::PAGE_BYTES) / 1e6;
                    needs = [needs[0].min(mb), needs[1].max(mb), needs[2] + mb / f64::from(frames)];
                    (took, longest) = (took + t.took, longest.max(t.took));
                    (quality[0], quality[1]) = (quality[0].min(s.quality), quality[1].max(s.quality));
                    let (mut now, mut eases, mut all) = (std::collections::HashMap::with_capacity(was.len()), 0, 0.0f64);
                    check::drawn(&t.brain, |d| {
                        eases += u32::from(d.eases);
                        all += f64::from(d.tris) * f64::from(u8::from(d.seen));
                        let old = was.get(&d.id).filter(|o| o.0 == d.group);
                        let (w, eased) = old.map_or((0.0, false), |o| (o.1, o.2));
                        if k > 0 && d.seen && (d.w != w || d.eases) {
                            let sum = sums.entry((world.places[d.cell as usize].content, d.wakes)).or_default();
                            sum.2.insert((d.cell, d.group));
                            sum.3 = sum.3.max((d.w - w).abs() * d.px);
                            if d.eases && !eased {
                                (sum.0, sum.1) = (sum.0 + 1, sum.1.max(d.px));
                                let x = worst.entry((d.cell, d.group)).or_default();
                                *x = (x.0 + 1, x.1.max(d.px));
                            }
                        }
                        now.insert(d.id, (d.group, d.w, d.eases));
                    });
                    was = now;
                    (looks, most) = (looks + u32::from(eases > 0), most.max(eases));
                    pages = [pages[0].min(s.pages_needed), pages[1].max(s.pages_needed), pages[2] + s.pages_needed / 60];
                    tris = [tris[0].min(all), tris[1].max(all), tris[2] + all / f64::from(frames)];
                }
                told += &format!("STILL {} {place} {turn}: slides in {looks} of {frames} pictures, {most} at once; pages {} to {} mean {}; Mtris in view {:.3} to {:.3} mean {:.3}; detail {:.3} to {:.3}; store {:.3} full; reckons {:.3} M in view, {:.3} M in the worst; {:.1} us a picture, longest {:.0}\n",
                    world.names[kind], pages[0], pages[1], pages[2] * 60 / frames.max(1), tris[0] / 1e6, tris[1] / 1e6, tris[2] / 1e6, quality[0], quality[1], t.brain.stats.full[0], check::reckons(&t.brain)[1] / 1e6, t.brain.stats.view_tris / 1e6, took as f64 / f64::from(frames) / 1e3, longest as f64 / 1e3);
                let late = match t.asked_late {
                    None => "never".to_string(),
                    Some((when, short)) => format!("after {:.1} s, {}", when - came, if short { "for want of pages" } else { "for a large kind near" }),
                };
                told += &format!("    needs {:.1} to {:.1} mean {:.1} MB; late pages asked for: {late}\n", needs[0], needs[1], needs[2]);
                for ((content, moves), (slides, px, shapes, step)) in &sums {
                    told += &format!("    {} {}: {slides} slides, {px:.2} px at most; {} shapes changed, by {step:.3} px in a picture at most\n", world.names[*content as usize], if *moves { "what moves" } else { "what stands" }, shapes.len());
                }
                let mut worst: Vec<_> = worst.into_iter().collect();
                worst.sort_by(|a, b| b.1.1.total_cmp(&a.1.1));
                for ((cell, group), (n, px)) in worst.iter().take(4) {
                    let place = &world.places[*cell as usize];
                    told += &format!("      {} cell {:?} group {group}: {n} times, {px:.2} px\n", world.names[place.content as usize], place.origin.cell);
                }
            }
        }
        Ok(told)
    }

    pub fn run() -> Result<(), String> {
        let args: Vec<String> = std::env::args().skip(1).collect();
        let folder = args.first().ok_or("phone <folder> [--pages N] …")?;
        knows(&args[1..])?;
        let text = |name: &str| {
            let at = args.iter().position(|a| a == name)?;
            args.get(at + 1)
        };
        let num = |name: &str, or: f64| -> Result<f64, String> {
            let given = text(name).map(|t| t.parse::<f64>());
            given.unwrap_or(Ok(or)).map_err(|e| format!("{name}: {e}"))
        };
        let machine = text("--on").map(|on| Machine::named(on)).transpose()?;
        only_with(&args, machine.is_some())?;
        // As the page itself has it, see `tiles_rest`. It packs its shapes on computers and iPhones without being asked.
        let page = machine.map(|m| m.page("")).transpose()?;
        let tight = args.iter().any(|a| a == "--tight") || page.as_ref().is_some_and(|p| p.trials.tight);
        let small = Share::asked(text("--pools").map_or("small", String::as_str))?.sizes();
        let small = if tight { PoolSizes { trials: gpu::rows::Trials { tight, ..small.trials }, ..small }.packed() } else { small };
        let sizes = PoolSizes {
            pages: num("--pages", f64::from(small.pages))? as u32,
            first: num("--first", f64::from(small.first))? as u32,
            tiles: num("--tiles", f64::from(small.tiles))? as u32,
            ..small
        };
        let wide = text("--aspect").map(|_| num("--aspect", 0.0)).transpose()?.map(|a| a as f32);
        let aspect = shape_said(machine.is_some(), wide, text("--shape").map(String::as_str))?;
        let rows = num("--rows", 960.0)? as f32;
        let (turn, mb_s) = (num("--turn", 0.5)?, num("--mb-s", 60.0)?);
        let given = |name: &str| -> Result<Option<f32>, String> {
            let n = text(name).map(|_| num(name, 0.0)).transpose()?;
            Ok(n.map(|n| n as f32))
        };
        let tries = Tries {
            behind: given("--behind")?,
            behind_most: given("--behind-most")?,
            behind_in_flight: given("--behind-in-flight")?.unwrap_or(0.0),
            swift: given("--swift")?.unwrap_or(1.0),
            fill: given("--fill")?,
            far_first: given("--far-first")?,
            clock: num("--clock", 0.0)?,
            lead: given("--lead")?,
            least_pace: given("--least-pace")?,
            finest: given("--finest")?.unwrap_or(0.0),
            alone: given("--alone")?,
            round: given("--round")?,
            copies: None,
            worn: num("--worn", 0.0)? as u32,
            apart: num("--apart", 1.0)? > 0.0,
            without: [false; 2],
            pieces: args.iter().any(|a| a == "--pieces"),
        };
        let quick = args.iter().any(|a| a == "--quick");
        let world = World::read(Path::new(folder), tight, machine.is_some_and(Machine::lean))?;
        // For the modes that take a whole machine: its store, what the streamer is told, and its pictures.
        let (own_sizes, own_tries, pictures) = match machine {
            None => (sizes, tries, vec![Screen { shape: [rows, aspect], said: "" }]),
            Some(m) => {
                let (sizes, own) = m.given()?;
                let screens = m.screens(text("--shape").map(String::as_str))?;
                let seen = screens.iter().map(|s| Screen { shape: [steering::rows(s.shape[0], sizes.rows()), s.shape[1]], said: s.said });
                (sizes, Tries { round: tries.round, ..own }, seen.collect())
            }
        };
        if let Some(seconds) = given("--still")? {
            let only = text("--zones");
            let kinds: Vec<usize> = (0..world.names.len()).filter(|&k| only.is_none_or(|o| o.split(',').any(|z| z == world.names[k]))).collect();
            let (sizes, tries) = (own_sizes, own_tries);
            // What the streamer was given, beside what `world::new_brain` works out for these pools.
            let rest = Rest { seconds: f64::from(seconds), turns: num("--turns", 4.0)? as u32, card: num("--card", CARD)? as f32 };
            for Screen { shape: seen, said } in pictures {
                let (t, shapes) = (Try::new(&world, &sizes, seen, mb_s, tries)?, world.shapes());
                let (c, closed) = (&t.brain.cfg, sizes.first_piece(f64::MAX, f64::MAX, true).0);
                println!("SETTINGS streamer: rows {} aspect {:.3}, numbers {}, closed {}, whole round {}, copies {}, pieces {}, tiles {}{said}", c.rows, c.aspect, c.page_slots, c.pages_closed, c.whole_round, c.frame_bytes, t.pieces, c.tile_slots);
                println!("SETTINGS page: rows {}, numbers {}, rooms {}, at first {}, closed {closed}, needed at once {} at first and {} with all, shapes that stay {shapes}{said}", seen[0], steering::numbers(sizes.pages - shapes, sizes.trials.tight), sizes.pages, sizes.pages - closed, steering::page_limit(&sizes, shapes, closed), steering::page_limit(&sizes, shapes, 0));
                if args.iter().any(|a| a == "--border") {
                    border(&world, &sizes, seen, mb_s, tries)?;
                    continue;
                }
                let next = AtomicUsize::new(0);
                std::thread::scope(|scope| {
                    let work = || -> Result<(), String> {
                        while let Some(&kind) = kinds.get(next.fetch_add(1, Relaxed)) {
                            print!("{}", signed(&still(&world, &sizes, seen, mb_s, tries, kind, rest)?, said));
                        }
                        Ok(())
                    };
                    let all: Vec<_> = (0..4).map(|_| scope.spawn(work)).collect();
                    all.into_iter().try_for_each(|w| w.join().map_err(|_| "a thread broke off".to_string())?)
                })?;
            }
            return Ok(());
        }
        if args.iter().any(|a| a == "--tiles-fit") {
            let only = text("--zones");
            let kinds: Vec<usize> = (0..world.names.len()).filter(|&k| only.is_none_or(|o| o.split(',').any(|z| z == world.names[k]))).collect();
            return all_fit(&world, &kinds, machine.ok_or(WHICH)?, text("--shape").map(String::as_str), text("--also").map_or("", String::as_str));
        }
        if args.iter().any(|a| a == "--tiles-rest" || a == "--own-in-flight") {
            let only = text("--zones");
            let kinds: Vec<usize> = (0..world.names.len()).filter(|&k| only.is_none_or(|o| o.split(',').any(|z| z == world.names[k]))).collect();
            let beside = text("--beside").and_then(|b| world.names.iter().position(|n| n == b));
            let (on, also) = (machine.ok_or(WHICH)?, text("--also").map_or("", String::as_str));
            let screens = on.screens(text("--shape").map(String::as_str))?;
            let jobs: Vec<_> = kinds.iter().flat_map(|&k| screens.iter().map(move |&s| (s, k))).collect();
            let (next, stays) = (AtomicUsize::new(0), [num("--stays", 40.0)?, num("--skip", 0.0)?]);
            let without = ["own", "sky"].map(|w| text("--without").is_some_and(|o| o.split(',').any(|x| x == w)));
            return std::thread::scope(|scope| {
                let work = || -> Result<(), String> {
                    while let Some(&(screen, kind)) = jobs.get(next.fetch_add(1, Relaxed)) {
                        if args.iter().any(|a| a == "--own-in-flight") {
                            own_in_flight(&world, on, also, screen, kind, without)?;
                        } else {
                            tiles_rest(&world, on, also, screen, kind, beside, stays, without)?;
                        }
                    }
                    Ok(())
                };
                let all: Vec<_> = (0..4).map(|_| scope.spawn(work)).collect();
                all.into_iter().try_for_each(|w| w.join().map_err(|_| "a thread broke off".to_string())?)
            });
        }
        if let Some(said) = text("--stands") {
            return stands(&world, &own_sizes, pictures[0].shape, mb_s, own_tries, said);
        }
        if args.iter().any(|a| a == "--pace") {
            let only = text("--zones");
            let kinds: Vec<usize> = (0..world.names.len()).filter(|&k| only.is_none_or(|o| o.split(',').any(|z| z == world.names[k]))).collect();
            let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
            t.brain.cfg.slice_ns = num("--slice", 0.0)? as u32 * 1000;
            let slow = text("--slow").map(|_| num("--slow", 1.0)).transpose()?;
            t.slow = slow;
            return pace(&mut t, &kinds, num("--fps", 60.0)?, slow, args.iter().any(|a| a == "--trace"));
        }
        if args.iter().any(|a| a == "--rounds" || a == "--starts" || a == "--spread" || a == "--skies-in-time") {
            let only = text("--zones");
            let kinds: Vec<usize> = (0..world.names.len()).filter(|&k| only.is_none_or(|o| o.split(',').any(|z| z == world.names[k]))).collect();
            let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
            t.brain.cfg.slice_ns = num("--slice", 0.0)? as u32 * 1000;
            t.step = 1.0 / num("--fps", 45.0)?;
            if args.iter().any(|a| a == "--spread") {
                return spread(&mut t, &kinds, num("--up", 26.7)? as f32);
            }
            if args.iter().any(|a| a == "--skies-in-time") {
                let step = t.step;
                let anew = || Try::new(&world, &sizes, [rows, aspect], mb_s, tries).map(|t| Try { step, ..t });
                return skies_in_time(&anew, num("--speed", 100.0)? as f32, num("--crossings", 14.0)? as usize);
            }
            if args.iter().any(|a| a == "--starts") {
                return starts(&mut t, &kinds, num("--ways", 1.0)? as u32);
            }
            return rounds(&mut t, &kinds, num("--rounds", 3.0)? as u32, num("--radius", 90.0)? as f32);
        }
        println!(
            "{} pages, {} of them for what never leaves, {} tiles, {rows} rows, {aspect:.2} wide, half a turn in {turn} s, {mb_s} MB/s",
            sizes.pages,
            world.shapes(),
            sizes.tiles
        );
        println!(
            "| Zone and cell | place | pages | spare | tiles | detail | models | margin | behind | view | turn: px | groups | after s | in view | around | near pages | nobody's | sharp | land, models, copies: in view / around, each pages:only behind finer:drawn |"
        );
        println!(
            "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"
        );
        if args.iter().any(|a| a == "--rests" || a == "--arrives") {
            let (card, only) = (num("--card", CARD)? as f32, text("--zones"));
            let (sizes, tries) = (own_sizes, own_tries);
            for (Screen { shape: seen, said }, kind) in pictures.iter().flat_map(|&s| (0..world.names.len()).map(move |k| (s, k))) {
                let name = &world.names[kind];
                if only.is_some_and(|o| !o.split(',').any(|z| z == name)) {
                    continue;
                }
                let (at, yaw, pitch) = world.start(kind).ok_or("a kind without a place")?;
                let mut places = vec![("start".to_string(), at, [yaw, pitch])];
                // `--more "zone,cellx,cellz,x,y,z,yaw;…"`: places where the card's list is what is full.
                for more in text("--more").map_or("", |t| t.as_str()).split(';').filter(|m| !m.is_empty()) {
                    let (zone, at) = more.split_once(',').ok_or("--more has a zone and seven numbers")?;
                    let n: Vec<f64> = at.split(',').filter_map(|n| n.parse().ok()).collect();
                    let [cx, cz, x, y, z, yaw] = n[..] else { return Err("--more has a zone, a cell, a place and a turn".into()) };
                    if zone == name {
                        places.push(("more".into(), WorldPos { cell: [cx as i32, cz as i32], m: [x as f32, y as f32, z as f32] }, [yaw as f32, 0.0]));
                    }
                }
                if args.iter().any(|a| a == "--arrives") {
                    let mut t = Try::new(&world, &sizes, seen, mb_s, tries)?;
                    let away = WorldPos { cell: [1, 1], m: [-62.0, 4.5, 122.0] };
                    // Each place from far off, and then one after the other.
                    for (along, stays) in [(false, vec![1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 15.0, 20.0, 30.0]), (true, vec![1.0, 2.0, 3.0])] {
                        for (place, at, [yaw, pitch]) in &places {
                            if !along {
                                t = Try::new(&world, &sizes, seen, mb_s, tries)?;
                                t.settle(away, dir(0.49, -0.015), 30.0, true);
                            }
                            t.frame(*at, dir(*yaw, *pitch), true);
                            let from = t.now;
                            let told = stays.iter().map(|&s| {
                                while t.now - from < s {
                                    t.frame(*at, dir(*yaw, *pitch), false);
                                }
                                let (off, px) = check::off(&t.brain, WRONG_PX);
                                format!("{s} s {:.3} ({:.2}; {off} off, {px:.0} px)", t.brain.stats.quality, t.brain.stats.full[0])
                            });
                            let told = told.collect::<Vec<_>>().join(", ");
                            println!("{} {name} {place} {:?} {:.0?}: {told}{said}", if along { "ALONG" } else { "ARRIVES" }, at.cell, at.m);
                            // For the head of the world's .traits: where people arrive, and what held there.
                            if !along {
                                while t.now - from < 90.0 && !t.brain.known_rests().any(|(_, r)| r.at == *at) {
                                    t.frame(*at, dir(*yaw, *pitch), false);
                                }
                                let held = t.brain.known_rests().filter(|(_, r)| r.at == *at);
                                let held: Vec<_> = held.map(|(_, rest)| client::rests::Line { zone: name.clone(), pages: sizes.pages, rest }).collect();
                                print!("{}", client::rests::write(&held));
                            }
                        }
                    }
                    continue;
                }
                for (place, at, [yaw, pitch]) in places {
                    println!("PLACE {name} {place} {:?} {:?} looks {yaw} to the side and {pitch} up{said}", at.cell, at.m);
                    for way in WAYS {
                        let speed = if way == "slow line" { 10.0 } else { mb_s };
                        let mut t = Try::new(&world, &sizes, seen, speed, tries)?;
                        t.card = Some(card);
                        t.take(way, at, yaw, WorldPos { cell: [1, 1], m: [-62.0, 4.5, 122.0] });
                        // Whatever is on its way comes first.
                        let long = t.settle(at, dir(yaw, pitch), 60.0, false).unwrap_or(60.0);
                        // The detail right after, then 10 s of rest, in which nothing may get coarser.
                        let after = t.brain.stats.quality;
                        let (mut least, mut last) = (0.0f32, after);
                        for _k in 0..600 {
                            t.frame(at, dir(yaw, pitch), false);
                            least = least.max(last - t.brain.stats.quality);
                            last = t.brain.stats.quality;
                        }
                        let (s, gone) = (t.brain.stats, check::absent(&t.brain));
                        println!("REST {name} {place} {}: land {:.4} models {:.4} pool {:.3} tiles {:.3} list {:.3}; after {after:.3}, coarser at rest by {least:.4}; missing {} by {:.1} px; left {}, still after {long:.1} s; pages {}, reckons {:.2} M triangles in view, {:.2} M in the worst{said}",
                            way.replace(' ', "-"), s.quality, s.models, s.full[0], s.full[1], s.full[6], gone.0, gone.1, s.queued + s.in_flight, s.pages_needed, check::reckons(&t.brain)[1] / 1e6, s.view_tris / 1e6);
                    }
                }
            }
            return Ok(());
        }
        // Stands in one place, or flies, while everything that moves goes its way: `--rides <seconds>`.
        if let Some(seconds) = given("--rides")? {
            let only = text("--zones");
            for kind in 0..world.names.len() {
                let name = &world.names[kind];
                if only.is_some_and(|o| !o.split(',').any(|z| z == name)) {
                    continue;
                }
                let h = &world.briefs[kind].head;
                let cell = *world.cells(kind).first().ok_or("a kind without a place")?;
                let start = WorldPos { cell, m: [h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]] };
                for (place, fast) in [("stands", 0.0f32), ("flies", 60.0), ("crosses", 60.0)] {
                    let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                    let up = if fast > 0.0 { start.moved([0.0, 60.0, 0.0]) } else { start };
                    t.settle(up, dir(0.8, 0.0), 30.0, true);
                    let (mut held, mut least, mut most, mut px, mut wrong) = (0u64, u32::MAX, 0, 0.0f32, 0);
                    let (mut land, mut models, mut restless, mut behind) = ([1.0f32, 0.0], [1.0f32, 0.0], 0, 0.0);
                    let frames = (f64::from(seconds) / FRAME) as u32;
                    let (mut came, mut late, mut off) = ([0u32; 2], 0.0, 0.0);
                    for k in 0..frames {
                        // Round and round over the zone.
                        let a = k as f32 * FRAME as f32 * fast / 150.0;
                        let (way, a) = match place {
                            "flies" => ([150.0 * a.sin(), 0.0, 150.0 * (1.0 - a.cos())], a),
                            // Straight on, over one zone after the other.
                            _ => ([150.0 * a * 0.7f32.cos(), 0.0, 150.0 * a * 0.7f32.sin()], 0.7),
                        };
                        t.vel = if fast > 0.0 { [fast * a.cos(), 0.0, fast * a.sin()] } else { [0.0; 3] };
                        let yaw = if fast > 0.0 { (-a.cos()).atan2(-a.sin()) } else { 0.8 };
                        t.frame(up.moved(way), dir(yaw, 0.0), false);
                        for c in t.brain.copies() {
                            came[usize::from(c.tiles)] += 1;
                        }
                        late += f64::from(t.brain.stats.rough) / f64::from(frames);
                        let s = t.brain.stats;
                        let (many, by) = t.riders_off();
                        (px, wrong, off) = (px.max(by), wrong + u32::from(many > 0), off + by / frames as f32);
                        held += u64::from(s.pages_needed);
                        (least, most) = (least.min(s.pages_needed), most.max(s.pages_needed));
                        for (x, now) in [(&mut land, s.quality), (&mut models, s.models)] {
                            *x = [x[0].min(now), x[1] + now / frames as f32];
                        }
                        behind += s.behind / frames as f32;
                        restless += u32::from(s.queued + s.in_flight + s.easing > 0);
                    }
                    println!("RIDES {name} {place}: land {:.2} mean {:.2}, models {:.2} mean {:.2}; pages {least} to {most}, mean {}; movers wrong by {px:.1} px at most, {off:.2} on average, in {wrong} of {frames} frames; busy in {restless}; {behind:.2} halvings coarser behind; {:.1} MB a second copied, of it tiles {:.1}; {:.2} % of the picture late",
                        land[0], land[1], models[0], models[1], held / u64::from(frames.max(1)),
                        f64::from(came[0] + came[1]) * f64::from(gpu::rows::PAGE_BYTES) / 1.0e6 / f64::from(seconds),
                        f64::from(came[1]) * f64::from(gpu::rows::PAGE_BYTES) / 1.0e6 / f64::from(seconds), late * 100.0);
                }
            }
            return Ok(());
        }
        let mut worst = vec![Worst::default(); world.names.len()];
        for (kind, sum) in worst.iter_mut().enumerate() {
            (sum.detail, sum.models, sum.sharp) = (1.0, 1.0, 1.0);
            if text("--zones").is_some_and(|o| !o.split(',').any(|z| z == world.names[kind])) {
                continue;
            }
            for cell in world.cells(kind) {
                let h = &world.briefs[kind].head;
                let [x, y, z] = h.spawn;
                let mut places = vec![
                    ("start", [x, y + 1.7, z], 0.0),
                    ("corner", [279.0, h.ground + 3.0, 279.0], 0.0),
                    ("high", [0.0, h.ground + 120.0, 0.0], -0.35),
                ];
                if quick {
                    places.truncate(1);
                }
                for (name, m, pitch) in places {
                    let at = WorldPos { cell, m };
                    let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                    let (mut needed, mut spare, mut tiles) = (0, 0, 0);
                    let mut settled = true;
                    let (mut px, mut groups, mut after) = (0.0f32, 0, 0.0f64);
                    let (mut detail, mut behind) = (f32::MAX, 0.0f32);
                    for start in [0.8f32, 2.4] {
                        let first = start < 1.0;
                        settled &= t.settle(at, dir(start, pitch), 60.0, first).is_some();
                        let s = t.brain.stats;
                        needed = needed.max(s.pages_needed);
                        spare = spare.max(s.pages_spare);
                        tiles = tiles.max(s.tiles_needed);
                        detail = detail.min(s.quality);
                        behind = behind.max(s.behind);
                        // Half a turn, and then what is still wrong after it.
                        let mut last = 0.0;
                        let steps = (turn / FRAME).round() as u32;
                        for n in 1..=steps + 90 {
                            let part = (f64::from(n) / f64::from(steps)).min(1.0) as f32;
                            t.frame(at, dir(start + part * std::f32::consts::PI, pitch), false);
                            let (many, most) = check::off(&t.brain, WRONG_PX);
                            (px, groups) = (px.max(most), groups.max(many));
                            if most > WRONG_PX {
                                last = f64::from(n) * FRAME - turn;
                            }
                        }
                        after = after.max(last);
                    }
                    let s = t.brain.stats;
                    // What the pool holds: shapes in the view, the rest of the circle, and near pages.
                    let ([won, seen, around, near, idle], _) = check::held_for(&t.brain);
                    let view = won + seen;
                    let sort = |s: &[[f32; 3]; 2]| {
                        let part = |p: &[f32; 3]| format!("{:.0}:{:.0}:{:.0}", p[0], p[1], p[2]);
                        format!("{} / {}", part(&s[0]), part(&s[1]))
                    };
                    let uses = check::uses(&t.brain).each_ref().map(sort).join(", ");
                    println!(
                        "| {} {cell:?} | {name}{} | {needed} | {spare} | {tiles} | {detail:.2} | {:.2} | {:.2} | {behind:.2} | {:.2} | {px:.1} | {groups} | {after:.2} | {view} | {around} | {near} | {idle} | {:.2} | {uses} |",
                        world.names[kind],
                        if settled { "" } else { ", never at rest" },
                        s.models,
                        s.margin,
                        s.full[6],
                        s.sharp,
                    );
                    if let Some((_, free, waits)) = t.brain.page_gaps() {
                        let (rooms, held) = (sizes.pages - world.shapes(), t.brain.pages_held() as u32);
                        let kib = (rooms * 8 - free - t.brain.cfg.pages_closed * 8) * 2;
                        println!("PIECES {} {name}: {held} pages take {} rooms of {rooms}, {:.2} KiB each; {waits} waits so far", world.names[kind], kib / 16, kib as f32 / held.max(1) as f32);
                    }
                    if args.iter().any(|a| a == "--holds") {
                        holds(Path::new(folder), &world, &t.brain, name)?;
                    }
                    sum.needed = sum.needed.max(needed);
                    sum.tiles = sum.tiles.max(tiles);
                    sum.detail = sum.detail.min(detail);
                    sum.behind = sum.behind.max(behind);
                    sum.px = sum.px.max(px);
                    sum.after = sum.after.max(after);
                    sum.models = sum.models.min(s.models);
                    sum.sharp = sum.sharp.min(s.sharp);
                    sum.view = sum.view.max(view);
                    sum.around = sum.around.max(around);
                    sum.near = sum.near.max(near);
                    sum.restless += u32::from(!settled);
                }
            }
        }
        println!("\nWorst of each zone\n");
        println!(
            "| Zone | pages | tiles | detail | models | behind | turn: px | after s | in view | around | near pages | sharp | never at rest |"
        );
        println!("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
        for (name, w) in world.names.iter().zip(&worst) {
            println!(
                "| {name} | {} | {} | {:.2} | {:.2} | {:.2} | {:.1} | {:.2} | {} | {} | {} | {:.2} | {} |",
                w.needed,
                w.tiles,
                w.detail,
                w.models,
                w.behind,
                w.px,
                w.after,
                w.view,
                w.around,
                w.near,
                w.sharp,
                w.restless
            );
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use stream::Config;
        use stream::sim::flight::Rig;
        use stream::sim::host::Net;

        use super::*;

        /// What is held against a real iPhone 13: `pages` and `full` of its own report, 30 December 2026.
        #[test]
        fn a_machine_gets_what_the_page_gives_it() {
            let of = |name: &str| {
                let m = Machine::named(name).unwrap();
                let (sizes, tries) = m.given().unwrap();
                (sizes.pages, sizes.rows(), sizes.trials.tight, tries.pieces, m.lean())
            };
            assert_eq!(of("iphone"), (8_192, 327.68, true, true, true));
            assert_eq!(of("android"), (16_384, 655.36, false, true, true));
            assert_eq!((of("small").0, of("small").2, of("small").4), (24_000, true, true));
            assert!(of("large").1 > 960.0 && of("large").2 && !of("large").4 && of("middle").0 < of("large").0);
            assert!(Machine::named("low").is_err() && Machine::named("phone").is_err(), "was counted as a large computer");
            let line = |l: &str| l.split(' ').map(String::from).collect::<Vec<_>>();
            assert!(only_with(&line("--rests --tight --zones village"), true).is_ok() && only_with(&line("--pace --rows 720"), false).is_ok());
            assert!(only_with(&line("--rests --rows 720"), true).is_err() && only_with(&line("--pace"), true).is_err());
        }

        #[test]
        fn a_switch_nobody_reads_stops_the_count() {
            let said = |line: &str| knows(&line.split(' ').map(String::from).collect::<Vec<_>>());
            assert_eq!(said("--still 1 --on iphone --shape upright --tight --rounds --zones village,sky-reach --lead -2"), Ok(()));
            let odd = ["--", "spots"].concat();
            assert_eq!(said(&format!("--still 1 {odd} places.txt")), Err(format!("phone doesn't know {odd}")));
            assert!(said("--still 1 village").is_err() && said("--on --tight").is_err() && said("--still 1 --rows").is_err());
            // The lists are what the program reads: no switch in its text is missing there, none stands there for nothing.
            let text = include_str!("phone.rs");
            let (lists, rest) = (text.find("const ALONE").unwrap()..text.find("fn knows").unwrap(), text.find("mod tests {").unwrap());
            let named = |t: &str| -> std::collections::BTreeSet<String> {
                t.split('"').filter(|w| w.starts_with("--") && w.len() > 2 && w[2..].chars().all(|c| c == '-' || c.is_ascii_lowercase())).map(String::from).collect()
            };
            let read = &named(&text[..lists.start]) | &named(&text[lists.end..rest]);
            assert_eq!(named(&text[lists]), read);
        }

        /// A phone has two pictures, sideways first, and a computer one. A name that isn't there is no upright phone by accident.
        #[test]
        fn a_phone_is_counted_sideways_and_upright() {
            let screens = |on: &str, only: Option<&str>| Machine::named(on)?.screens(only);
            assert_eq!(screens("iphone", None), Ok(IPHONE.to_vec()));
            assert_eq!(screens("android", Some("sideways")), Ok(vec![ANDROID[0]]));
            assert_eq!(IPHONE[0].shape, [585.0, 1266.0 / 585.0]);
            assert_eq!(IPHONE[1].shape, [1266.0, 585.0 / 1266.0]);
            assert_eq!(screens("iphone", Some("upright")), Ok(vec![IPHONE[1]]));
            assert_eq!(screens("large", None), Ok(vec![LARGE]));
            assert!(screens("iphone", Some("across")).is_err() && screens("large", Some("upright")).is_err());
            let said = |on, wide, named| shape_said(on, wide, named);
            assert!(said(false, None, None).unwrap_err().starts_with("which picture?"), "nobody said a shape, and it was counted");
            assert_eq!([said(false, Some(2.0), None), said(false, None, Some("upright")), said(false, None, Some("sideways"))], [Ok(2.0), Ok(585.0 / 1266.0), Ok(1266.0 / 585.0)]);
            assert!(said(false, None, Some("across")).is_err() && said(true, None, None).is_ok());
            assert_eq!(signed("a\nb\n", IPHONE[0].said), "a | sideways, 1266 x 585\nb | sideways, 1266 x 585\n");
        }

        /// Both ask for the same detail, so what differs is only how much of the world lies in view. If a mode of this program forgot the shape on its way
        /// to the streamer, these two would be the same.
        #[test]
        fn the_two_shapes_need_different_pages() {
            let most = PoolSizes { pages: 8192, ..Params::default().sizes(Share::named("iphone").unwrap()) }.rows();
            assert_eq!(steering::rows(IPHONE[0].shape[0], most), steering::rows(IPHONE[1].shape[0], most));
            let world = stream::sim::model::World::nine_kinds(1, 7, true, 650);
            let needs = IPHONE.map(|s| {
                let cfg = Config { page_slots: 24_000, page_limit: 23_000, tile_slots: 6000, tile_limit: 5500, nodes: 30_000, kid_chunks: 80_000, tex_chunks: 90_000, view_first: true, ..Config::laptop() };
                let mut rig = Rig::new(cfg, Net::local(), &world, 5);
                rig.brain.set_picture(steering::rows(s.shape[0], most), s.shape[1]);
                rig.brain.look(dir(0.8, 0.0));
                rig.settle(WorldPos::new(0, 0, [10.0, 40.0, 10.0]), 60.0);
                check::books(&rig.brain).unwrap();
                rig.brain.stats.pages_needed
            });
            assert!(needs[0] > needs[1] + needs[1] / 50, "sideways {} pages, upright {}", needs[0], needs[1]);
        }
    }
}
