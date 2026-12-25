//! What a screen needs of the pools, for every kind of zone in a real world, without a graphics card:
//!
//! `phone <folder with world.wsworld, world.kinds and the .tables> [--pages N] [--tiles N] [--rows R]
//! [--aspect A] [--turn SECONDS] [--mb-s N] [--behind HALVINGS]
//! [--behind-most HALVINGS] [--fill SHARE] [--quick]`
//!
//! `--rests [--card PART] [--zones A,B]` does something else: at each kind's start it comes to rest in seven ways, and prints the
//! detail and what is missing 10 s later. The card's count is then PART of what the streamer reckons with, 0.25 if not said.
//!
//! For each kind it takes the place nearest to the middle and the one among the heaviest neighbours, stands
//! at the start of the zone, at a corner of four and high above, looks round, and then turns by half a circle.
//! It prints what the streamer needs, how much detail it had to give up, and how wrong the picture is while
//! it turns. Where the .wshard lies beside the .tables, a part of a model counts by its nearest copy, as in the
//! page; without it by one box round all of them. Whatever is loaded comes from the disk of the phone, at `--mb-s` with unpacking.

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
#[path = "../../../physics/examples/zone/mod.rs"]
#[allow(dead_code)]
mod solids;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use std::collections::VecDeque;
    use std::path::Path;

    use client::brief::{self, Brief};
    use client::layout::{self, Layout};
    use client::links::{Links, kid_from};
    use client::steering;
    use client::ups::Ups;
    use client::zone::Zone;
    use gpu::rows::PoolSizes;
    use stream::meta::{MAX_TEX, Placement, Record, WorldSource, ZoneInfo};
    use stream::nearest::Stands;
    use stream::seats::MODELS;
    use stream::{Brain, Costs, FrameInput, Needs, TexRef, WorldPos, check};

    const FRAME: f64 = 1.0 / 60.0;
    /// Pages for plants, which the page keeps for itself: `seated::PLANT_SLOTS`.
    const PLANT_SLOTS: u32 = 192;

    struct Kind {
        links: Links,
        ups: Ups,
        costs: Costs,
        stands: Stands,
    }

    pub struct World {
        pub names: Vec<String>,
        briefs: Vec<Brief>,
        zones: Vec<Kind>,
        layout: Layout,
        places: Vec<Placement>,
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
        pub fn read(folder: &Path) -> Result<World, String> {
            let file = |name: &str| {
                let bytes = std::fs::read(folder.join(name));
                bytes.map_err(|e| format!("{name}: {e}"))
            };
            let bytes = file("world.wsworld")?;
            let mut words = vec![0u32; bytes.len().div_ceil(4)];
            bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
            let (kinds, layout) = layout::from_world(&bytemuck::cast_slice(&words)[..bytes.len()])?;
            let briefs = brief::read(&file("world.kinds")?)
                .ok_or("world.kinds was made by other code: run `tables` first")?;
            let (mut names, mut zones) = (Vec::new(), Vec::new());
            for (k, b) in kinds.iter().zip(&briefs) {
                let name = k.name.trim_end_matches(".wshard").to_string();
                let tables = file(&format!("{name}.tables"))?;
                // Behind the hash and the head stands the length of a list with one number for each group,
                // and one more.
                let at = 8 + 8 + 32 + 4 + 12 * 4;
                let len = tables.get(at..at + 4).ok_or("a short file of tables")?;
                let len = u32::from_le_bytes(len.try_into().map_err(|_| "no length")?);
                let groups = (len / 4).saturating_sub(1);
                let links = Links::from_bytes(&tables, &b.hash, groups)
                    .ok_or(format!("{name}.tables: {}", client::links::WANTED))?;
                let mut costs = Costs::from_words(&links.costs).ok_or("no costs")?;
                let mut stands = Stands::default();
                if let Ok(body) = std::fs::read(folder.join(format!("{name}.wshard"))) {
                    let (_, facts, _) = Zone::open(Box::new(body), Some(&tables))?;
                    costs = Costs::from_words(&facts.costs).ok_or("no costs")?;
                    stands = Stands::from_words(&facts.stands).ok_or("no stands")?;
                }
                let ups = Ups::of(&links, groups);
                names.push(name);
                zones.push(Kind {
                    links,
                    ups,
                    costs,
                    stands,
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
            })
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

    /// The disk and the workers: every answer comes in the order it was asked for.
    struct Line {
        bytes_per_s: f64,
        free: f64,
        on_way: VecDeque<(f64, stream::brain::Ask)>,
        tables: Vec<(f64, stream::Seat)>,
        shaders: Vec<(f64, u32, u32)>,
    }

    /// What a run changes of the page's own setup.
    #[derive(Clone, Copy)]
    pub struct Tries {
        /// `Config::behind`: both numbers, or only the most.
        behind: Option<f32>,
        behind_most: Option<f32>,
        /// The share of the slots that may be needed at once.
        fill: Option<f32>,
    }

    pub struct Try<'w> {
        world: &'w World,
        pub brain: Brain,
        line: Line,
        now: f64,
        vel: [f32; 3],
        /// The card counts this part of what the streamer reckons with. Without it there is no card that answers.
        card: Option<f32>,
        over: [f32; 4],
        step: Option<f64>,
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
            if let Some(f) = tries.fill {
                config.page_limit = (config.page_slots as f32 * f) as u32;
            }
            let mut brain = Brain::new(config, world)?;
            brain.set_picture(rows, aspect);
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
                vel: [0.0; 3],
                card: None,
                over: [0.0; 4],
                step: None,
            })
        }

        fn answers(&mut self) {
            let now = self.now;
            while self.line.on_way.front().is_some_and(|a| a.0 <= now) {
                let Some((_, a)) = self.line.on_way.pop_front() else {
                    break;
                };
                if a.tiles || a.near {
                    self.brain.arrived(a.ticket, Some(Record::default()));
                    continue;
                }
                let z = &self.world.zones[a.content as usize];
                let kids: Vec<_> = z.links.kids(a.what).iter().map(kid_from).collect();
                let tex = z.links.tex(a.what).iter().take(MAX_TEX);
                let tex: Vec<TexRef> = tex
                    .map(|&[block, reach, tiles]| TexRef {
                        block,
                        reach: f32::from_bits(reach),
                        tiles,
                    })
                    .collect();
                let ups: Vec<_> = z.ups.of_group(&z.links, a.what).map(kid_from).collect();
                let record = Record {
                    kids: &kids,
                    tex: &tex,
                };
                self.brain.arrived_with(a.ticket, Some(record), &ups);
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
            self.now += self.step.unwrap_or(FRAME);
            self.answers();
            self.brain.look(dir);
            let kind = self.world.kind_at(at.cell).unwrap_or(0);
            let ground = self.world.briefs[kind].head.ground;
            self.brain.update(&FrameInput {
                cam: at,
                vel: self.vel,
                surface: (at.m[1] - ground).abs().max(2.0),
                now: self.now,
                gpu_done: self.brain.frame.saturating_sub(2),
                pose_bytes: 24_000,
                jump,
            });
            if let Some(part) = self.card {
                check::card(&mut self.brain, part);
                let full = check::card_full(&self.brain, part);
                // By the card's count: its list has room for 1/.9 of the limit.
                self.over[0] = self.over[0].max(full);
                self.over[1] += f32::from(full > 1.0);
                self.over[2] += f32::from(full > 1.0 / 0.9);
                self.over[3] += 1.0;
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

    /// What is solid straight above and below one point: height, whether its face looks up, whether it is solid from both sides, whether it is land.
    type Column = Vec<(f32, bool, bool, bool)>;

    /// The columns over so many points of a zone, out of its solid shapes.
    fn columns(file: &Path, points: &[[f32; 2]]) -> Result<Vec<Column>, String> {
        use format::solid::{COPIES, DOUBLE, LAND, LEAF, SLOT, SolidView};
        let zone = crate::solids::Zone::open(file.to_str().ok_or("a path")?);
        let solid = zone.solid();
        let mut pages: Vec<Vec<u32>> = Vec::new();
        for (k, stored) in zone.pages.iter().enumerate() {
            let mut page = [0; SLOT];
            solid.unpack(k, stored, &mut page).map_err(|e| format!("{e:?}"))?;
            pages.push(page.to_vec());
        }
        let mut out: Vec<Column> = vec![Vec::new(); points.len()];
        let mut add = |t: [[f32; 3]; 3], double: bool, land: bool| {
            let [a, b, c] = t;
            let area = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
            if area.abs() < 1.0e-6 {
                return;
            }
            for (k, p) in points.iter().enumerate() {
                let side = |u: [f32; 3], v: [f32; 3]| ((v[2] - u[2]) * (p[0] - u[0]) - (v[0] - u[0]) * (p[1] - u[2])) / area;
                let (wc, wa, wb) = (side(a, b), side(b, c), side(c, a));
                if wa >= 0.0 && wb >= 0.0 && wc >= 0.0 {
                    out[k].push((wa * a[1] + wb * b[1] + wc * c[1], area > 0.0, double, land));
                }
            }
        };
        for page in &pages {
            let v = SolidView::new(page);
            if v.head.kind == LAND {
                for (t, kind) in v.tris.iter().zip(v.kinds) {
                    add(t.map(|i| v.at(v.points[i as usize])), kind & DOUBLE != 0, true);
                }
            } else if v.head.kind == COPIES {
                for c in v.copies {
                    let shape = &solid.shapes[c.shape as usize];
                    let v = SolidView::new(&pages[shape.page as usize]);
                    let m = &c.m;
                    let from = shape.first_leaf as usize * LEAF;
                    for k in from..from + shape.leaves as usize * LEAF {
                        let t = v.tris[k].map(|i| {
                            let q = v.at(v.points[i as usize]);
                            [0, 1, 2].map(|r| m[r * 4] * q[0] + m[r * 4 + 1] * q[1] + m[r * 4 + 2] * q[2] + m[r * 4 + 3])
                        });
                        add(t, v.kinds[k] & DOUBLE != 0, false);
                    }
                }
            }
        }
        Ok(out)
    }

    /// Is this height inside something? Then the next face above is seen from its back.
    fn inside(column: &Column, y: f32) -> bool {
        let above = column.iter().filter(|h| h.0 > y).min_by(|a, b| a.0.total_cmp(&b.0));
        above.is_some_and(|&(_, up, double, _)| up && !double)
    }

    impl Try<'_> {
        /// Rests here until detail hasn't changed for 2 s: whether it did within 60 s.
        fn rest(&mut self, at: WorldPos, d: [f32; 3], jump: bool) -> bool {
            let from = self.now;
            let mut still = self.settle(at, d, 60.0, jump).is_some();
            let (mut same, mut was) = (0, self.brain.stats.quality);
            while still && same < 120 {
                self.frame(at, d, false);
                let now = self.brain.stats.quality;
                (same, was) = if (now - was).abs() < 0.0005 { (same + 1, was) } else { (0, now) };
                still = self.now - from < 60.0;
            }
            still
        }

        fn say(&self, what: &str, name: &str, at: WorldPos, up: f32, yaw: f32, still: bool) {
            let s = &self.brain.stats;
            println!("{what} {name} {},{} {:.1},{:.1},{:.1} up {up:.0} yaw {yaw:.3} land {:.4} models {:.4} pool {:.3} list {:.3} margin {:.2} {}", at.cell[0], at.cell[1],
                at.m[0], at.m[1], at.m[2], s.quality, s.models, s.full[0], s.full[6], s.margin, if still { "still" } else { "RESTLESS" });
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

    pub fn run() -> Result<(), String> {
        let args: Vec<String> = std::env::args().skip(1).collect();
        let folder = args.first().ok_or("phone <folder> [--pages N] …")?;
        let text = |name: &str| {
            let at = args.iter().position(|a| a == name)?;
            args.get(at + 1)
        };
        let num = |name: &str, or: f64| -> Result<f64, String> {
            let given = text(name).map(|t| t.parse::<f64>());
            given.unwrap_or(Ok(or)).map_err(|e| format!("{name}: {e}"))
        };
        let small = PoolSizes::SMALL;
        let sizes = PoolSizes {
            pages: num("--pages", f64::from(small.pages))? as u32,
            tiles: num("--tiles", f64::from(small.tiles))? as u32,
            ..small
        };
        let rows = num("--rows", 960.0)? as f32;
        let aspect = num("--aspect", 402.0 / 874.0)? as f32;
        let (turn, mb_s) = (num("--turn", 0.5)?, num("--mb-s", 60.0)?);
        let given = |name: &str| -> Result<Option<f32>, String> {
            let n = text(name).map(|_| num(name, 0.0)).transpose()?;
            Ok(n.map(|n| n as f32))
        };
        let tries = Tries {
            behind: given("--behind")?,
            behind_most: given("--behind-most")?,
            fill: given("--fill")?,
        };
        let quick = args.iter().any(|a| a == "--quick");
        let world = World::read(Path::new(folder))?;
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
        if let Some(pose) = text("--pose") {
            // `x,z of the zone, x, y, z, yaw, pitch`: the film of twice42.ts; does anything change between two pictures of one moment?
            let v: Vec<f32> = pose.split(',').filter_map(|n| n.parse().ok()).collect();
            let at = WorldPos { cell: [v[0] as i32, v[1] as i32], m: [v[2], v[3], v[4]] };
            for card in [0.25f32, 0.5, 0.9] {
                let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                t.card = Some(card);
                let d = dir(v[5], v[6]);
                let long = t.settle(at, d, 60.0, true);
                let state = |t: &Try| (t.brain.entries().to_vec(), t.brain.softness().all, t.brain.softness_of_models().all, t.brain.softness_of_models().far);
                let (mut once, mut late, mut moved) = (0, 0, 0); let mut busy = [0usize; 5]; let add = |t: &Try, b: &mut [usize; 5]| { b[0] += t.brain.tile_changes().len(); b[1] += t.brain.near_changes().len(); b[2] += t.brain.copies().len(); b[3] += t.brain.asks().len(); b[4] += t.brain.changed().len(); };
                for _ in 0..53 {
                    let was = state(&t);
                    t.step = Some(0.2);
                    t.frame(at, d, false); add(&t, &mut busy);
                    let a = state(&t);
                    moved += u32::from(a != was);
                    t.step = Some(0.0);
                    t.frame(at, d, false); add(&t, &mut busy);
                    once += u32::from(state(&t) != a);
                    for _ in 0..14 { t.frame(at, d, false); add(&t, &mut busy); }
                    let e = state(&t);
                    t.frame(at, d, false); add(&t, &mut busy);
                    late += u32::from(state(&t) != e);
                }
                let s = t.brain.stats;
                println!("POSE {pose} card {card}: settled {long:?}; land {:.3} models {:.3} list {:.3} pool {:.3}; of 53 moments {moved} moved the scene, {once} pairs at once and {late} later pairs differ; changes of tiles, near pages, copies, asks, entries in all these pictures: {busy:?}", s.quality, s.models, s.full[6], s.full[0]);
            }
            return Ok(());
        }
        if let Some(share) = text("--live-share") {
            // TRIAL: zones' own shaders reach only this share as far, whatever the pool holds.
            let share: f32 = share.parse().map_err(|_| "--live-share wants a number")?;
            stream::shaders::LONGER.store(share.to_bits(), std::sync::atomic::Ordering::Relaxed);
        }
        if let Some(list) = text("--busy") {
            // First visits that last 90 s: in each 5 s, in how many frames something was still going on, by kind, and what steers.
            for v in list.split(';').filter(|v| !v.is_empty()) {
                let v: Vec<f32> = v.split(',').filter_map(|n| n.parse().ok()).collect();
                let at = WorldPos { cell: [v[0] as i32, v[1] as i32], m: [v[2], v[3], v[4]] };
                let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                t.card = Some(num("--card", 0.3)? as f32);
                println!("BUSY {v:?}");
                for k in 0..18 {
                    let (mut n, mut asks, mut swings, mut was) = ([0u32; 5], 0, 0, t.brain.stats.behind);
                    for f in 0..300 {
                        t.frame(at, dir(v[5], 0.0), k == 0 && f == 0);
                        let s = &t.brain.stats;
                        for (n, b) in n.iter_mut().zip([s.queued, s.in_flight, s.easing, s.cut_left, s.want_left]) { *n += u32::from(b > 0); }
                        asks += t.brain.asks().len();
                        swings += u32::from(s.behind != was);
                        was = s.behind;
                    }
                    let s = &t.brain.stats;
                    println!("  {:>2} s: queued, in flight, easing, cut, want in {n:?} of 300 frames; now {:?}; {asks} asks, behind changed {swings} times, now {:.2}; goal {:.3} land {:.3} sharp {:.4} pages {:.3} tiles {:.3}; settled {} left {} no room {}", (k + 1) * 5, [s.queued, s.in_flight, s.easing, s.cut_left, s.want_left], s.behind, s.goal, s.quality, s.sharp, s.full[0], s.full[1], t.brain.is_settled(), s.unsettled(), s.no_room);
                }
            }
            return Ok(());
        }
        if let Some(list) = text("--half") {
            // `cx,cz,x,y,z,yaw` or the name of a zone, for its start; with `;` between them. First visit, loads in 20 s of rest,
            // then half a turn, 10 s, back, 1 s, and round again: what is off in view after each, for how long, and what is missing at rest.
            for v in list.split(';').filter(|v| !v.is_empty()) {
                let (at, yaw) = if let Some(kind) = world.names.iter().position(|n| n == v) {
                    let h = &world.briefs[kind].head;
                    (WorldPos { cell: *world.cells(kind).first().ok_or("a kind without a place")?, m: [h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]] }, 0.8)
                } else {
                    let v: Vec<f32> = v.split(',').filter_map(|n| n.parse().ok()).collect();
                    (WorldPos { cell: [v[0] as i32, v[1] as i32], m: [v[2], v[3], v[4]] }, v[5])
                };
                let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                t.card = Some(num("--card", 0.3)? as f32);
                let long = t.settle(at, dir(yaw, 0.0), 60.0, true);
                let rest = |t: &mut Try, yaw: f32, seconds: f64| {
                    let (mut asks, mut kb, mut fullest) = (0, 0u64, 0.0f32);
                    for _ in 0..(seconds / FRAME).round() as u32 {
                        t.frame(at, dir(yaw, 0.0), false);
                        asks += t.brain.asks().len();
                        kb += t.brain.asks().iter().map(|a| u64::from(a.pages) * 16).sum::<u64>();
                        fullest = fullest.max(t.brain.stats.full[0]);
                    }
                    (asks, kb, fullest)
                };
                let (asks, kb, fullest) = rest(&mut t, yaw, 20.0);
                let s = t.brain.stats;
                println!("HALF {v}: first rest after {:.1} s; in 20 s of rest {asks} loads, {} MB, pool at most {fullest:.3}, behind {:.2}, tiles {:.3}, land {:.3}", long.unwrap_or(99.0), kb / 1024, s.behind, s.full[1], s.quality);
                let steps = (turn / FRAME).round() as u32;
                let mut from = yaw;
                for (what, wait) in [("round", 10.0), ("back after 10 s", 1.0), ("round after 1 s", 10.0)] {
                    let before = t.brain.stats.behind;
                    let (mut px, mut groups, mut gaps, mut last, mut sharp) = (0.0f32, 0, 0u64, 0.0f64, 0.0f64);
                    let mut quality = Vec::new();
                    for n in 1..=steps + 180 {
                        let part = (f64::from(n) / f64::from(steps)).min(1.0) as f32;
                        t.frame(at, dir(from + part * std::f32::consts::PI, 0.0), false);
                        let (many, most) = check::off(&t.brain, WRONG_PX);
                        (px, groups, gaps) = (px.max(most), groups.max(many), gaps + u64::from(many));
                        if most > WRONG_PX { last = f64::from(n) * FRAME - turn; }
                        // Everything that the picture is to have is there.
                        if check::off(&t.brain, 1.0).0 > 0 { sharp = f64::from(n) * FRAME - turn; }
                        quality.push(t.brain.stats.quality);
                    }
                    from += std::f32::consts::PI;
                    let (asks, kb, _) = rest(&mut t, from, wait);
                    let end = t.brain.stats.quality;
                    let back = quality.iter().rposition(|q| (q - end).abs() > 0.02).map_or(0.0, |k| (k + 1) as f64 * FRAME - turn).max(0.0);
                    let gone = check::absent(&t.brain);
                    println!("  {what}: let go before {before:.2}; most {px:.1} px, {groups} groups at once, {gaps} group-pictures over {WRONG_PX} px, the last {last:.2} s after the turn; all to 1 px {sharp:.2} s; land as at the end {back:.2} s, least {:.3}, end {end:.3}; missing then {} by {:.1} px; {asks} loads, {} MB; behind {:.2}, sharp {:.3}",
                        quality.iter().copied().fold(9.0f32, f32::min), gone.0, gone.1, kb / 1024, t.brain.stats.behind, t.brain.stats.sharp);
                }
            }
            return Ok(());
        }
        if let Some(list) = text("--views") {
            // `cx,cz,x,y,z,yaw;…`: only these, each a first visit.
            for v in list.split(';').filter(|v| !v.is_empty()) {
                let v: Vec<f32> = v.split(',').filter_map(|n| n.parse().ok()).collect();
                let at = WorldPos { cell: [v[0] as i32, v[1] as i32], m: [v[2], v[3], v[4]] };
                let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                t.card = Some(num("--card", 0.3)? as f32);
                let still = t.rest(at, dir(v[5], 0.0), true);
                t.say("VIEW", &world.names[world.kind_at(at.cell).unwrap_or(0)], at, 0.0, v[5], still);
                let ([won, seen, around, near, idle], _) = check::held_for(&t.brain);
                let s = &t.brain.stats;
                println!("  LIVE own look until {:.1} m", t.brain.live_reach());
                println!("  HOLDS shapes in view {} around {around}, near {near}, nobody's {idle}; tiles {:.3} full, needed {}; behind {:.2}; sharp {:.3}", won + seen, s.full[1], s.tiles_needed, s.behind, s.sharp);
                println!("  land, models, copies: in view / around, each pages, only behind finer, drawn: {:.0?}; near pages in view, behind: {:?}", check::uses(&t.brain), check::near_uses(&t.brain));
                // And then 20 s more: what is asked for, what changes on the card, and how sharp it stays.
                let (mut asks, mut kb, mut tiles, mut sharp) = (0, 0u64, 0, [9.0f32, 0.0]); let mut kinds = [0u32; 3]; let s0 = t.brain.stats; let mut copies = 0; let mut drops = 0; let mut each = std::collections::BTreeMap::<u32, u32>::new();
                let mut again = std::collections::HashMap::<(u32, u32), u32>::new();
                for _ in 0..1200 {
                    t.frame(at, dir(v[5], 0.0), false);
                    for a in t.brain.asks() {
                        asks += 1;
                        kb += u64::from(a.pages) * 16;
                        *again.entry((a.content, a.what)).or_default() += 1;
                    }
                    for a in t.brain.asks() { kinds[if a.tiles { 0 } else if a.near { 1 } else { 2 }] += 1; *each.entry(a.content).or_default() += 1; }
                    copies += t.brain.copies().len(); drops += t.brain.drops().len();
                    tiles += t.brain.tile_changes().len();
                    let now = t.brain.stats.sharp;
                    sharp = [sharp[0].min(now), sharp[1].max(now)];
                }
                { let s = t.brain.stats; println!("  tiles, near, shapes asked {kinds:?}; copies {copies} drops {drops}; cancelled {} retries {}; by zone file {each:?}; full {:.3?} behind {:.2} blur, goal {:.3}", s.cancelled - s0.cancelled, s.retries - s0.retries, s.full, s.behind, s.goal); }
                println!("  20 s more: {asks} asks for {} different things, {kb} KB unpacked, {tiles} tile changes, sharp {sharp:.3?}, tiles {:.3} full, needed {}", again.len(), t.brain.stats.full[1], t.brain.stats.tiles_needed);
            }
            return Ok(());
        }
        if args.iter().any(|a| a == "--grid") {
            let (card, only, heavy) = (num("--card", 0.3)? as f32, text("--zones"), args.iter().any(|a| a == "--heavy"));
            const HALF: f32 = 281.25;
            for kind in 0..world.names.len() {
                let name = &world.names[kind];
                if only.is_some_and(|o| !o.split(',').any(|z| z == name)) {
                    continue;
                }
                let cells = world.cells(kind);
                let Some(&cell) = (if heavy { cells.get(1) } else { cells.first() }) else { continue };
                let step = HALF * 2.0 / 8.0;
                let points: Vec<[f32; 2]> = (0..64).map(|k| [(k % 8) as f32, (k / 8) as f32].map(|n| (n + 0.5) * step - HALF)).collect();
                let over = columns(&Path::new(folder).join(format!("{name}.wshard")), &points)?;
                let base = world.briefs[kind].head.ground;
                let (mut bare, mut solid) = (0, 0);
                let mut top = f32::MIN;
                for (p, column) in points.iter().zip(&over) {
                    // The highest land that looks up. Where there is none, the zone's one ground.
                    let ground = column.iter().filter(|h| h.3 && h.1).map(|h| h.0).max_by(f32::total_cmp);
                    bare += u32::from(ground.is_none());
                    let ground = ground.unwrap_or(base);
                    top = top.max(ground);
                    for up in [2.0f32, 30.0, 90.0] {
                        if inside(column, ground + up) {
                            solid += 1;
                            println!("SOLID {name} {},{} {:.1},{:.1},{:.1} up {up:.0}", cell[0], cell[1], p[0], ground + up, p[1]);
                            continue;
                        }
                        let at = WorldPos { cell, m: [p[0], ground + up, p[1]] };
                        let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                        t.card = Some(card);
                        for k in 0..4 {
                            let yaw = 0.4 + k as f32 * std::f32::consts::FRAC_PI_2;
                            let still = t.rest(at, dir(yaw, 0.0), k == 0);
                            t.say("GRID", name, at, up, yaw, still);
                        }
                    }
                }
                println!("POINTS {name} cell {cell:?}: 64, of them {bare} without land under them; {solid} of 192 places inside something solid; the zone's ground {base:.1}, highest point's ground {top:.1}");
                // Across the zone and out of it, corner to corner, 60 m over its highest point, at 100 m a second.
                let from = WorldPos { cell, m: [HALF, top + 60.0, HALF] };
                let d = dir(std::f32::consts::FRAC_PI_4, 0.0);
                let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                t.card = Some(card);
                t.rest(from, d, true);
                let (mut least, mut place, mut n, mut under) = (t.brain.stats.quality, from, 0, 0);
                let frames = (HALF * 2.0 * 2.0f32.sqrt() / 100.0 / FRAME as f32) as u32;
                for k in 1..=frames {
                    t.vel = d.map(|v| v * 100.0);
                    let at = from.moved(d.map(|v| v * 100.0 * FRAME as f32 * k as f32));
                    t.frame(at, d, false);
                    let now = t.brain.stats.quality;
                    n += 1;
                    under += u32::from(now < 0.6);
                    if now < least {
                        (least, place) = (now, at);
                    }
                }
                println!("FLIGHT {name} {:?} least land {least:.4} at {:?}, {n} pictures, {under} under .6", place.cell, place.m);
            }
            return Ok(());
        }
        if args.iter().any(|a| a == "--rests") {
            let (card, only) = (num("--card", 0.25)? as f32, text("--zones"));
            for kind in 0..world.names.len() {
                let name = &world.names[kind];
                if only.is_some_and(|o| !o.split(',').any(|z| z == name)) {
                    continue;
                }
                let h = &world.briefs[kind].head;
                let cell = *world.cells(kind).first().ok_or("a kind without a place")?;
                let mut places = vec![("start", WorldPos { cell, m: [h.spawn[0], h.spawn[1] + 1.7, h.spawn[2]] }, 0.8f32)];
                if name == "pine-hollow" {
                    // Where the card's list is what is full.
                    places.push(("wood", WorldPos { cell: [0, -1], m: [150.0, 50.0, 150.0] }, 0.785));
                }
                for (place, at, yaw) in places {
                    println!("PLACE {name} {place} {:?} {:?} {yaw}", at.cell, at.m);
                    for way in WAYS {
                        let speed = if way == "slow line" { 10.0 } else { mb_s };
                        let mut t = Try::new(&world, &sizes, [rows, aspect], speed, tries)?;
                        t.card = Some(card);
                        t.take(way, at, yaw, WorldPos { cell: [1, 1], m: [-62.0, 4.5, 122.0] });
                        let way_over = std::mem::take(&mut t.over);
                        // Whatever is on its way comes first.
                        let long = t.settle(at, dir(yaw, 0.0), 60.0, false).unwrap_or(60.0);
                        // The detail right after, then 10 s of rest, in which nothing may get coarser.
                        let after = t.brain.stats.quality;
                        let (mut least, mut last) = (0.0f32, after);
                        for _k in 0..600 {
                            t.frame(at, dir(yaw, 0.0), false);
                            least = least.max(last - t.brain.stats.quality);
                            last = t.brain.stats.quality;
                        }
                        let (s, gone) = (t.brain.stats, check::absent(&t.brain));
                        println!("OVER {name} {place} {} card {card}: on the way at most {:.3}, over the limit in {:.0} and over the end in {:.0} of {:.0} pictures; at rest at most {:.3}, {:.0} and {:.0} of {:.0}", way.replace(' ', "-"), way_over[0], way_over[1], way_over[2], way_over[3], t.over[0], t.over[1], t.over[2], t.over[3]);
                        println!("REST {name} {place} {}: land {:.4} models {:.4} pool {:.3} tiles {:.3} list {:.3}; after {after:.3}, coarser at rest by {least:.4}; missing {} by {:.1} px; left {}, still after {long:.1} s",
                            way.replace(' ', "-"), s.quality, s.models, s.full[0], s.full[1], s.full[6], gone.0, gone.1, s.queued + s.in_flight);
                    }
                }
            }
            return Ok(());
        }
        let mut worst = vec![Worst::default(); world.names.len()];
        for (kind, sum) in worst.iter_mut().enumerate() {
            (sum.detail, sum.models, sum.sharp) = (1.0, 1.0, 1.0);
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
}
