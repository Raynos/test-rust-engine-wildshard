//! What a screen needs of the pools, for every kind of zone in a real world, without a graphics card:
//!
//! `phone <folder with world.wsworld, world.kinds and the .tables> [--pages N] [--tiles N] [--rows R]
//! [--aspect A] [--turn SECONDS] [--mb-s N] [--behind HALVINGS]
//! [--behind-most HALVINGS] [--fill SHARE] [--zones A,B] [--heights M,M] [--fly M/S] [--old-rest] [--trace] [--quick]`
//!
//! For each kind it takes the place nearest to the middle and the one among the heaviest neighbours, stands
//! at the start of the zone, at a corner of four and high above, looks round, and then turns by half a circle.
//! It prints what the streamer needs, how much detail it had to give up, and how wrong the picture is while
//! it turns. With `--fly M/S` it then flies off for 8 s, stops, and compares that place with the same one jumped to.
//! Where the .wshard lies beside the .tables, a part of a model counts by its nearest copy, as in the page; without
//! it by one box round all of them. Whatever is loaded comes from the disk of the phone, at `--mb-s` with unpacking.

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
                    let (_, facts, _) = Zone::open(Box::new(body), None)?;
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
        /// `Config::trial`.
        rule: u32,
        /// `Config::gaps_most` and `gaps_floor`.
        gaps: (usize, f32, f32),
        /// Prints how it comes to rest.
        trace: bool,
        /// `Config::back_px_per_s`.
        back: f32,
    }

    pub struct Try<'w> {
        world: &'w World,
        pub brain: Brain,
        line: Line,
        now: f64,
        trace: bool,
        vel: [f32; 3],
        /// Bytes of pages and tiles that came, unpacked.
        came: f64,
        /// Nanoseconds of processor time that the streamer took for each frame.
        cpu: Vec<u64>,
    }

    fn cpu_ns() -> u64 {
        unsafe extern "C" {
            fn clock_gettime(clock: i32, out: *mut [i64; 2]) -> i32;
        }
        let mut t = [0i64; 2];
        // SAFETY: a POSIX call that writes one timespec. 16 is this thread's processor time on macOS.
        assert_eq!(unsafe { clock_gettime(if cfg!(target_os = "macos") { 16 } else { 3 }, &mut t) }, 0);
        t[0] as u64 * 1_000_000_000 + t[1] as u64
    }

    impl<'w> Try<'w> {
        pub fn new(
            world: &'w World,
            sizes: &PoolSizes,
            [rows, aspect]: [f32; 2],
            mb_s: f64,
            tries: Tries,
        ) -> Result<Try<'w>, String> {
            let mut config = steering::config(sizes, world.shapes(), 1.0, (tries.back, true));
            if let Some(b) = tries.behind {
                config.behind = [b; 2];
            }
            if let Some(b) = tries.behind_most {
                config.behind[1] = b;
            }
            if let Some(f) = tries.fill {
                config.page_limit = (config.page_slots as f32 * f) as u32;
                config.tile_limit = (config.tile_slots as f32 * f) as u32;
            }
            (config.gaps_most, config.gaps_floor, config.gaps_up_to) = tries.gaps;
            config.shown_loads = std::env::args().any(|a| a == "--shown");
            // Rule 0: as before the cure. 1: in turns. 2: at rest, from free pages.
            config.fill_gaps = [stream::Fill::Moved, stream::Fill::InTurns, stream::Fill::AtRest][tries.rule.min(2) as usize];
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
                trace: tries.trace,
                vel: [0.0; 3],
                came: 0.0,
                cpu: Vec::with_capacity(1 << 16),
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
            self.now += FRAME;
            self.answers();
            let from = cpu_ns();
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
            self.cpu.push(cpu_ns() - from);
            for s in self.brain.tables_gone() {
                self.line.tables.retain(|t| t.1 != *s);
            }
            for s in self.brain.table_asks() {
                self.line.tables.push((self.now + 0.03, *s));
            }
            for a in self.brain.asks() {
                let bytes = f64::from(a.pages) * f64::from(gpu::rows::PAGE_BYTES);
                self.came += bytes;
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
                    self.tell("never at rest");
                    for _ in 0..if self.trace { 40 } else { 0 } {
                        (0..15).for_each(|_| self.frame(at, dir, false));
                        self.tell("still");
                    }
                    return None;
                }
                self.frame(at, dir, first);
                first = false;
                let s = &self.brain.stats;
                let busy = s.queued + s.in_flight + s.easing + s.cut_left + s.want_left;
                let (part, trace) = (((self.now - from) * 60.0) as u32, self.trace);
                if trace && (part < 1200 && part % 20 == 0 || busy > 0 && part > 1200 && part % 60 < 40) {
                    self.tell("on the way");
                }
                quiet = if busy == 0 { quiet + 1 } else { 0 };
            }
            Some(self.now - from)
        }
    }

    /// How long each gap has been in view without a break, in frames.
    #[derive(Default)]
    struct Watch {
        since: std::collections::HashMap<[u32; 2], [u32; 3]>,
        frames: u32,
        longest: [u32; 2],
        sum: u64,
        px: f64,
        left: usize,
        /// Frames that each stayed open.
        open: Vec<u32>,
        /// The most pixels that each open one is off by; then frames and those pixels of each closed one, and so many a frame by pixels.
        worst: std::collections::HashMap<[u32; 2], f32>,
        sizes: Vec<(u32, f32)>,
        by_px: [u64; 6],
    }

    /// Up to 2, 3.4, 5, 8 and 16 pixels, and more.
    fn bin(px: f32) -> usize {
        [2.0, 3.4, 5.0, 8.0, 16.0].iter().position(|&m| px <= m).unwrap_or(5)
    }

    impl Watch {
        fn look(&mut self, b: &Brain) {
            self.frames += 1;
            let (now, mut count, mut worst) = (self.frames, 0, 0.0f32);
            check::absent_each(b, |g, px| {
                let e = self.since.entry(g).or_insert([now, 0, 0]);
                // The frame it was last seen in, and for how many it has been there, and there and off by much.
                *e = if e[0] + 1 == now { [now, e[1] + 1, if px > WRONG_PX { e[2] + 1 } else { 0 }] } else { [now, 1, u32::from(px > WRONG_PX)] };
                self.longest = [self.longest[0].max(e[1]), self.longest[1].max(e[2])];
                (count, worst) = (count + 1, worst.max(px));
                self.by_px[bin(px)] += 1;
                let w = self.worst.entry(g).or_insert(0.0);
                *w = if e[1] == 1 { px } else { w.max(px) };
            });
            (self.sum, self.px, self.left) = (self.sum + count as u64, self.px + f64::from(worst), count);
            let (open, sizes, worst) = (&mut self.open, &mut self.sizes, &mut self.worst);
            self.since.retain(|g, e| e[0] == now || { open.push(e[1]); sizes.push((e[1], worst.remove(g).unwrap_or(0.0))); false });
        }

        fn look_end(&mut self) {
            for (g, e) in self.since.drain() {
                self.open.push(e[1]);
                self.sizes.push((e[1], self.worst.remove(&g).unwrap_or(0.0)));
            }
            self.open.sort_unstable();
        }
    }

    /// Land, models and the sharpness of textures.
    type Look = [f32; 3];

    /// What a place looks like for somebody who has just come there and stays.
    struct Stay {
        /// After 1, 2, 3, 5 and 8 seconds.
        by: [Look; 5],
        /// The same moments, and at rest: how many pixels the land in view is wrong by, on average.
        off: [f32; 6],
        rest: Look,
        /// Seconds until nothing changed any more.
        still: Option<f64>,
        /// How often land got finer and coarser.
        ways: [u32; 2],
        /// The coarsest land while the head turns by 20 degrees and back.
        turned: f32,
    }

    impl Try<'_> {
        /// With `--trace`: what the streamer steers by.
        fn tell(&self, when: &str) {
            if !self.trace {
                return;
            }
            let s = &self.brain.stats;
            println!(
                "AT {when} {:.2} s: land {:.3} models {:.3} goal {:.3} margin {:.2} behind {:.2} sharp {:.3} full {:.3?} off {:.1?} queued {} in flight {} easing {} cut {} want {} needed {} spare {}",
                self.now,
                s.quality,
                s.models,
                s.goal,
                s.margin,
                s.behind,
                s.sharp,
                s.full,
                s.seen_px,
                s.queued,
                s.in_flight,
                s.easing,
                s.cut_left,
                s.want_left,
                s.pages_needed,
                s.pages_spare
            );
        }

        fn look(&self) -> Look {
            let s = &self.brain.stats;
            [s.quality, s.models, s.sharp]
        }

        fn stay(&mut self, at: WorldPos, yaw: f32, pitch: f32, jump: bool) -> Stay {
            let (mut by, mut off) = ([[0.0; 3]; 5], [0.0; 6]);
            let wrong = |b: &Brain| {
                check::bands(b)
                    .iter()
                    .map(|o| o[0] * o[1] / 100.0)
                    .sum::<f32>()
            };
            let (mut was, mut ways, mut last) = (self.look()[0], [0, 0], 0);
            for n in 0..3600u32 {
                self.frame(at, dir(yaw, pitch), jump && n == 0);
                if n % 15 == 0 && n < 1200 {
                    self.tell(if jump { "jumped" } else { "landed" });
                }
                if let Some(k) = [60, 120, 180, 300, 480].iter().position(|&m| m == n + 1) {
                    by[k] = self.look();
                    off[k] = wrong(&self.brain);
                }
                let now = self.look()[0];
                if now != was {
                    ways[usize::from(now < was)] += 1;
                    last = n;
                }
                was = now;
            }
            let rest = self.look();
            off[5] = wrong(&self.brain);
            let mut turned = rest[0];
            for n in 0..600 {
                let part = if n < 300 {
                    n as f32 / 30.0
                } else {
                    (600 - n) as f32 / 30.0
                };
                self.frame(at, dir(yaw + part.min(1.0) * 0.35, pitch), false);
                turned = turned.min(self.look()[0]);
            }
            Stay {
                by,
                off,
                rest,
                still: (last < 3300).then_some(f64::from(last) * FRAME),
                ways,
                turned,
            }
        }
    }

    /// What is there at a rest besides the gaps, so that nothing can have been thrown out for them unseen.
    fn holds(b: &mut stream::Brain, zone: impl std::fmt::Display, cell: [i32; 2], place: &str, after: &str) {
        let mut wrong = 0;
        let ([gaps, _], gap_px) = check::absent_each(b, |_, px| wrong += u32::from(px > 0.5));
        let (off, _) = check::off(b, 0.5);
        let ([won, seen, around, near, _], _) = check::held_for(b);
        let ([have, all], s) = (check::sharp_in_view(b), b.stats);
        println!("HOLDS {zone} {cell:?} {place} {after}: gaps {gaps} gap_px {gap_px:.2} off {} quality {:.3} models {:.3} sharp {:.3} sharp_low {:.3} have {have} all {all} near_lacks {} behind {:.2} won {won} seen {seen} around {around} near {near} pages {:.3} tiles {:.3} late {} no_room {} no_room_tiles {} most_used {:.3} most_tiles {:.3} queued {}",
            off - wrong, s.quality, s.models, s.sharp, s.sharp_min, check::near_lacks(b)[0], s.behind, s.full[0], s.full[1], s.late_seen, b.no_room[0], b.no_room[1], b.most_used[0], b.most_used[1], s.queued);
        (b.no_room, b.most_used) = ([0; 2], [0.0; 2]);
        b.forget_history();
    }

    fn dir(yaw: f32, pitch: f32) -> [f32; 3] {
        [
            -yaw.sin() * pitch.cos(),
            pitch.sin(),
            -yaw.cos() * pitch.cos(),
        ]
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
        fly: [f32; 6],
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
        // A computer's pools and picture, or a phone's.
        let desktop = args.iter().any(|a| a == "--desktop");
        let small = if desktop { PoolSizes::LAPTOP } else { PoolSizes::SMALL };
        let sizes = PoolSizes {
            pages: num("--pages", f64::from(small.pages))? as u32,
            tiles: num("--tiles", f64::from(small.tiles))? as u32,
            ..small
        };
        let rows = num("--rows", if desktop { 1964.0 } else { 960.0 })? as f32;
        let aspect = num("--aspect", if desktop { 1.547 } else { 402.0 / 874.0 })? as f32;
        let (turn, mb_s) = (num("--turn", 0.5)?, num("--mb-s", 60.0)?);
        let given = |name: &str| -> Result<Option<f32>, String> {
            let n = text(name).map(|_| num(name, 0.0)).transpose()?;
            Ok(n.map(|n| n as f32))
        };
        let tries = Tries {
            behind: given("--behind")?,
            behind_most: given("--behind-most")?,
            fill: given("--fill")?,
            trace: args.iter().any(|a| a == "--trace"),
            back: num("--back", 0.8)? as f32,
            rule: num("--trial", 0.0)? as u32,
            gaps: (num("--most", 256.0)? as usize, num("--floor", 0.0)? as f32, num("--up-to", 0.965)? as f32),
        };
        let fly = num("--fly", 0.0)? as f32;
        let quick = args.iter().any(|a| a == "--quick");
        let first = args.iter().any(|a| a == "--first");
        let one = args.iter().any(|a| a == "--one-cell");
        let gaps = args.iter().any(|a| a == "--gaps");
        let wobble = args.iter().any(|a| a == "--wobble");
        let each = args.iter().any(|a| a == "--each");
        let (takeoffs, shift) = (num("--takeoffs", 0.0)? as u32, num("--shift", 0.0)?);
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
        let mut worst = vec![Worst::default(); world.names.len()];
        let only = text("--zones");
        for (kind, sum) in worst.iter_mut().enumerate() {
            if only.is_some_and(|z| !z.split(',').any(|z| z == world.names[kind])) {
                continue;
            }
            (sum.detail, sum.models, sum.sharp) = (1.0, 1.0, 1.0);
            (sum.fly[0], sum.fly[1]) = (1.0, 1.0);
            for cell in world.cells(kind).into_iter().take(if one { 1 } else { usize::MAX }) {
                let h = &world.briefs[kind].head;
                let [x, y, z] = h.spawn;
                let mut places = vec![
                    ("start", [x, y + 1.7, z], 0.0),
                    ("corner", [279.0, h.ground + 3.0, 279.0], 0.0),
                    ("high", [0.0, h.ground + 120.0, 0.0], -0.35),
                    // Where people fly. One zone holds less than half of its land's detail here.
                    ("over", [69.0, h.ground + 60.0, 75.0], -0.2),
                ];
                if quick {
                    places.truncate(1);
                }
                if let Some(only) = text("--place") {
                    places.retain(|p| p.0 == only);
                }
                if let Some(heights) = text("--heights") {
                    places.clear();
                    for up in heights.split(',').filter_map(|h| h.parse::<f32>().ok()) {
                        for (name, x, z) in [
                            ("middle", 0.0, 0.0),
                            ("inside", 69.0, 75.0),
                            ("rim", -200.0, 140.0),
                        ] {
                            places.push((name, [x, h.ground + up, z], -0.2));
                        }
                    }
                }
                for (name, m, pitch) in places {
                    if args.iter().any(|a| a == "--where") {
                        println!("WHERE {} {cell:?} {name} {m:?} pitch {pitch}", world.names[kind]);
                        continue;
                    }
                    let at = WorldPos { cell, m };
                    if args.iter().any(|a| a == "--swing") {
                        // Four rounds at half a turn a second, then one slow one: what a frame costs while the view turns,
                        // and what is missing right after.
                        let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                        let mut watch = Watch::default();
                        t.settle(at, dir(0.8, pitch), 60.0, true);
                        let d = 1f32.to_radians();
                        let legs = if wobble { [("even60", 60.0 * d, 480), ("wobble", 90.0 * d, 480), ("even120", 120.0 * d, 480)] }
                            else { [("still", 0.0, 120), ("fast", std::f32::consts::PI, 480), ("slow", 0.5, 480)] };
                        for (what, a_second, frames) in legs {
                            // Swings between 60 and 120 degrees a second, twice a second.
                            let extra = |k: i32| if what == "wobble" { 30.0 * d / 12.566 * (1.0 - (12.566 * k as f32 / 60.0).cos()) } else { 0.0 };
                            t.brain.churn = (wobble || each).then(Default::default);
                            let woken = t.brain.view_woken;
                            t.cpu.clear();
                            for k in 0..frames {
                                t.frame(at, dir(0.8 + k as f32 / 60.0 * a_second + extra(k), pitch), false);
                                if gaps {
                                    watch.look(&t.brain);
                                }
                                if each && what == "slow" {
                                    let s = t.brain.stats;
                                    let [aims, down, loads, behind, margin, full, line] = check::steering(&t.brain);
                                    println!("STEER {name} {k} aims {aims:.3} down {down:.3} loads {loads:.3} behind {behind:.2} margin {margin:.2} full {full:.3} line {line} absent {} by the picture alone {}", check::absent_where(&t.brain, true).len(), check::absent_where(&t.brain, false).len());
                                    for a in check::absent_where(&t.brain, true) {
                                        println!("EACH {name} {k} {} {} px {:.2} inside {:.2} wide {:.2} away {:.0} tier {} model {} pages {} up_on {} up_due {} gone {:.2} | goal {:.3} land {:.3} models {:.3} behind {:.2} full {:.3} due {}", a.who[0], a.who[1], a.px, a.inside, a.wide, a.away,
                                            a.tier, u8::from(a.model), a.pages, a.up_on, u8::from(a.up_due), a.gone.unwrap_or(-1.0), s.goal, s.quality, s.models, s.behind, s.full[0], s.want_left);
                                    }
                                }
                            }
                            // And after it, while the camera rests.
                            for _ in 0..if gaps { 180 } else { 0 } {
                                t.frame(at, dir(0.8 + (frames - 1) as f32 / 60.0 * a_second, pitch), false);
                                watch.look(&t.brain);
                            }
                            if gaps {
                                watch.look_end();
                                println!("GAPS {} {cell:?} {name} {what}: longest {:.2} s, over {WRONG_PX} px {:.2} s, {:.0} in view on average, {:.1} px on average, {} left at rest", world.names[kind],
                                    watch.longest[0] as f64 * FRAME, watch.longest[1] as f64 * FRAME, watch.sum as f64 / watch.frames as f64, watch.px / watch.frames as f64, watch.left);
                                let at = |p: usize| watch.open.get((watch.open.len() * p / 100).min(watch.open.len().saturating_sub(1))).map_or(0.0, |&f| f64::from(f) * FRAME);
                                println!("OPEN {} {cell:?} {name} {what}: {} gaps, half closed after {:.3} s, 95 % {:.3}, 99 % {:.3}, {} open for over 0.3 s", world.names[kind], watch.open.len(), at(50), at(95), at(99), watch.open.iter().filter(|&&f| f64::from(f) * FRAME > 0.3).count());
                                println!("SIZES {} {cell:?} {name} {what}: a frame, by pixels up to 2, 3.4, 5, 8, 16, more: {:.1?}", world.names[kind], watch.by_px.map(|n| n as f64 / f64::from(watch.frames)));
                                for (from, to) in [(0, 6), (6, 18), (18, 60), (60, u32::MAX)] {
                                    let mut n = [0; 6];
                                    watch.sizes.iter().filter(|(f, _)| *f > from && *f <= to).for_each(|(_, px)| n[bin(*px)] += 1);
                                    println!("SIZES {} {cell:?} {name} {what}: open {from} to {to} frames: {n:?}", world.names[kind]);
                                }
                                watch = Watch::default();
                            }
                            if let Some(c) = t.brain.churn.take() {
                                println!("CHURN {} {cell:?} {name} {what}: {} parents woken, {} again within 0.5 s; {} groups made, {} again within 1 s", world.names[kind], c.counts[0], c.counts[1], c.counts[2], c.counts[3]);
                            }
                            t.cpu.sort_unstable();
                            let n = t.cpu.len();
                            println!("SWING {} {cell:?} {name} {what}: mean {:.0} p99 {:.0} most {:.0} us, {:.1} woken a frame", world.names[kind],
                                t.cpu.iter().sum::<u64>() as f64 / n as f64 / 1e3, t.cpu[n * 99 / 100] as f64 / 1e3, t.cpu[n - 1] as f64 / 1e3, (t.brain.view_woken - woken) as f64 / f64::from(frames));
                            t.settle(at, dir(0.8, pitch), 10.0, false);
                            holds(&mut t.brain, &world.names[kind], cell, name, what);
                            let (n, most) = check::holes(&t.brain);
                            println!("HOLES {} {cell:?} {name} after {what}: {} missing, {} whose coarser one isn't drawn, {} of which it shows nothing (at most {:.2} px, box {:.1} m); {} models, {} copies, {} from the far shape", world.names[kind], n[0], n[1], n[2], most[0], most[1], n[3], n[4], n[5]);
                            println!("ABSENT {} {cell:?} {name}: at rest after {what} {:?}, behind {:.2}, pages full {:.2}", world.names[kind], check::absent(&t.brain), t.brain.stats.behind, t.brain.stats.full[0]);
                        }
                        // A look aside, 20 degrees within half a second, and back after 4 s: what it costs, and what is there again.
                        let was = t.brain.stats;
                        let mut least = [was.quality, was.models];
                        for k in 0..540 {
                            let part = (k as f32 / 30.0).min(1.0) - ((k as f32 - 270.0) / 30.0).clamp(0.0, 1.0);
                            t.frame(at, dir(0.8 + 20.0 * d * part, pitch), false);
                            let s = &t.brain.stats;
                            least = [least[0].min(s.quality), least[1].min(s.models)];
                        }
                        let s = t.brain.stats;
                        println!("LOOK {} {cell:?} {name}: land {:.3} least {:.3} after {:.3}, models {:.3} least {:.3} after {:.3}", world.names[kind], was.quality, least[0], s.quality, was.models, least[1], s.models);
                        if args.iter().any(|a| a == "--pan") {
                            continue; // only the turns
                        }
                        // Half a turn and back, as somebody does who looks round.
                        for half in [std::f32::consts::PI, 0.0] {
                            let from = if half == 0.0 { std::f32::consts::PI } else { 0.0 };
                            (0..30).for_each(|k| t.frame(at, dir(0.8 + from + (half - from) * k as f32 / 30.0, pitch), false));
                            let calm = t.settle(at, dir(0.8 + half, pitch), 10.0, false);
                            holds(&mut t.brain, &world.names[kind], cell, name, if half > 0.0 { "half" } else { "back" });
                            println!("ABSENT {} {cell:?} {name}: at rest after a half turn {:?}, behind {:.2}, pages full {:.2}, still after {calm:.1?}", world.names[kind], check::absent(&t.brain), t.brain.stats.behind, t.brain.stats.full[0]);
                        }
                        continue;
                    }
                    if takeoffs > 0 {
                        // Several take-offs, each its own way and after a rest of its own length: one alone says little.
                        let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                        let p0 = at.moved([0.0, (h.ground + 60.0 - at.m[1]).max(0.0), 0.0]);
                        let mut told = String::new();
                        for k in 0..takeoffs {
                            let yaw = 0.8 + k as f32 * std::f32::consts::TAU / takeoffs as f32;
                            t.vel = [0.0; 3];
                            t.settle(p0, dir(yaw, pitch), 20.0, true);
                            for _ in 0..((shift + 0.7 * f64::from(k)) * 60.0) as u32 {
                                t.frame(p0, dir(yaw, pitch), false);
                            }
                            let from = t.brain.stats;
                            let (mut p, way) = (p0, dir(yaw, 0.0));
                            t.vel = way.map(|x| x * fly);
                            let (mut sum, mut low, mut most, mut bad) = (0.0f32, 1.0f32, 0.0f32, 0u32);
                            for n in 0..480 {
                                p = p.moved(way.map(|x| x * fly * FRAME as f32));
                                t.frame(p, dir(yaw, pitch), false);
                                let (_, px) = check::off(&t.brain, WRONG_PX);
                                most = most.max(px);
                                bad += u32::from(px > WRONG_PX);
                                if n % 4 == 3 {
                                    let [have, all] = check::sharp_in_view(&t.brain);
                                    let part = have as f32 / all.max(1) as f32;
                                    (sum, low) = (sum + part / 120.0, low.min(part));
                                }
                            }
                            let s = t.brain.stats;
                            told += &format!(" {sum:.4}/{low:.4}/{}/{most:.2}/{bad}/{:.3}/{:.3}", s.late_tiles - from.late_tiles, from.sharp, s.sharp);
                        }
                        println!("TAKE {} {cell:?} {name}: avg/low/late/px/bad/sharp before/after{told}", world.names[kind]);
                        continue;
                    }
                    if first {
                        // Until nothing in view is off by more than 16 pixels, then 4, and until all is there.
                        let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                        let (mut marks, mut quiet, mut frames) = ([None; 3], 0, 0);
                        let mut clock = String::new();
                        while marks[2].is_none() && frames < 60 * 120 {
                            t.frame(at, dir(0.8, pitch), frames == 0);
                            frames += 1;
                            let s = t.brain.stats;
                            let (_, px) = check::off(&t.brain, WRONG_PX);
                            quiet = if s.queued + s.in_flight == 0 && frames > 60 { quiet + 1 } else { 0 };
                            let [have, all] = check::sharp_in_view(&t.brain);
                            let now = Some([f64::from(frames) * FRAME, t.came / 1.0e6, f64::from(have) / f64::from(all.max(1))]);
                            if [3, 5, 8, 12, 20, 30].iter().any(|s| s * 60 == frames) {
                                clock += &format!(" {}:{:.2}/{px:.1}", frames / 60, f64::from(have) / f64::from(all.max(1)));
                            }
                            for (m, there) in marks.iter_mut().zip([frames > 30 && px < 16.0, frames > 30 && px < 4.0, quiet > 45]) {
                                if there && m.is_none() {
                                    *m = now;
                                }
                            }
                        }
                        println!("FIRST {} {cell:?} {name}: s, MB, sharp share at 16 px, 4 px, rest {marks:.2?}", world.names[kind]);
                        println!("CLOCK {} {cell:?} {name}: second:sharp share/px off{clock}", world.names[kind]);
                        continue;
                    }
                    let mut t = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                    let (mut needed, mut spare, mut tiles) = (0, 0, 0);
                    let mut settled = true;
                    let (mut px, mut groups, mut after) = (0.0f32, 0, 0.0f64);
                    let (mut detail, mut behind, mut models) = (f32::MAX, 0.0f32, f32::MAX);
                    for start in [0.8f32, 2.4] {
                        let first = start < 1.0;
                        settled &= t.settle(at, dir(start, pitch), 60.0, first).is_some();
                        let s = t.brain.stats;
                        println!("TILES {name} {cell:?} sharp {:.2}: {} needed of {}, in view {:?}", s.sharp, s.tiles_needed, t.brain.cfg.tile_limit, check::sharp_in_view(&t.brain));
                        needed = needed.max(s.pages_needed);
                        spare = spare.max(s.pages_spare);
                        tiles = tiles.max(s.tiles_needed);
                        detail = detail.min(s.quality);
                        models = models.min(s.models);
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
                        models,
                        s.margin,
                        s.full[6],
                        s.sharp,
                    );
                    println!(
                        "BANDS {} {cell:?} {name} {:.0} m up: {detail:.2}/{models:.2}, {:.1?}, full {:.2?}",
                        world.names[kind],
                        m[1] - h.ground,
                        check::bands(&t.brain),
                        s.full
                    );
                    sum.needed = sum.needed.max(needed);
                    sum.tiles = sum.tiles.max(tiles);
                    sum.detail = sum.detail.min(detail);
                    sum.behind = sum.behind.max(behind);
                    sum.px = sum.px.max(px);
                    sum.after = sum.after.max(after);
                    sum.models = sum.models.min(models);
                    sum.sharp = sum.sharp.min(s.sharp);
                    sum.view = sum.view.max(view);
                    sum.around = sum.around.max(around);
                    sum.near = sum.near.max(near);
                    sum.restless += u32::from(!settled);
                    if fly > 0.0 {
                        // Straight off from rest, and what is missing on the way.
                        t.settle(at, dir(0.8, pitch), 60.0, false);
                        let from = t.brain.stats;
                        let way = dir(0.8, 0.0);
                        let mut p = at.moved([0.0, (h.ground + 60.0 - at.m[1]).max(0.0), 0.0]);
                        // First at rest up there: neither the turn just before nor the way up is part of the flight.
                        t.vel = [0.0; 3];
                        t.settle(p, dir(0.8, pitch), 10.0, false);
                        let from = t.brain.stats;
                        let watch: Vec<[u32; 2]> = text("--watch").map_or(Vec::new(), |w| {
                            let n: Vec<u32> = w.split(',').filter_map(|n| n.parse().ok()).collect();
                            n.chunks_exact(2).map(|c| [c[0], c[1]]).collect()
                        });
                        for w in &watch {
                            println!("WATCH {w:?} at rest: {}", check::tell_group(&t.brain, *w));
                        }
                        let s = &t.brain.stats;
                        println!("ABSENT {} {cell:?} {name}: at rest after the turns {:?}", world.names[kind], check::absent(&t.brain));
                        println!("BEFORE pages {} spare {} tiles {} behind {:.2} full {:.2?} still {:?}", s.pages_needed, s.pages_spare, s.tiles_needed, s.behind, s.full, check::waiting(&t.brain));
                        t.vel = way.map(|x| x * fly);
                        let (mut most, mut wrong, mut lowest, mut low_models) =
                            (0.0f32, 0u32, 1.0f32, 1.0f32);
                        let (mut pages, mut bare) = (0u32, 0usize);
                        let (mut worst_sharp, mut sum_sharp, mut least_sharp) = (1.0f32, 0.0f32, 1.0f32);
                        let came = t.came;
                        let mut when = String::new();
                        let mut then = from;
                        let mut most_now = 0.0f32;
                        let (mut trace, mut low_at) = (String::new(), None);
                        for n in 0..480 {
                            p = p.moved(way.map(|x| x * fly * FRAME as f32));
                            t.frame(p, dir(0.8, pitch), false);
                            let s = &t.brain.stats;
                            if s.quality < lowest - 0.01 {
                                low_at = Some((n, p, check::bands(&t.brain)));
                            }
                            if n % 30 == 0 {
                                trace +=
                                    &format!(" {:.2}/{:.2}/{:.2}", s.quality, s.models, s.full[6]);
                            }
                            (lowest, low_models) =
                                (lowest.min(s.quality), low_models.min(s.models));
                            pages = pages.max(s.pages_needed + s.pages_spare + s.in_flight);
                            bare = bare.max(check::without_parents(&t.brain));
                            least_sharp = least_sharp.min(t.brain.stats.sharp);
                            let [have, all] = check::sharp_in_view(&t.brain);
                            let part = have as f32 / all.max(1) as f32;
                            (worst_sharp, sum_sharp) = (worst_sharp.min(part), sum_sharp + part);
                            if (n < 90 || n < 480 && n % 20 == 0) && text("--watch").is_some() {
                                let [mut pages, mut tiles] = [0u32; 2];
                                for a in &t.line.on_way {
                                    *if a.1.tiles { &mut tiles } else { &mut pages } += u32::from(a.1.pages);
                                }
                                let s = &t.brain.stats;
                                println!(
                                    "LINE frame {n}: on the way {pages} pages {tiles} tiles, {:.0} ms; queued/held pages, tiles {:?}; behind {:.2} margin {:.2} lead {:.2} sharp {:.2} tiles full {:.2}; worst {:?}",
                                    (t.line.free - t.now).max(0.0) * 1000.0, check::waiting(&t.brain), s.behind, s.margin, check::lead(&t.brain), s.sharp, s.full[1], check::worst_of(&t.brain)
                                );
                                for w in &watch {
                                    println!("  {w:?} {}", check::tell_group(&t.brain, *w));
                                }
                            }
                            let (many, px) = check::off(&t.brain, WRONG_PX);
                            wrong += u32::from(many > 0);
                            most_now = most_now.max(px);
                            if n % 60 == 59 {
                                let s = t.brain.stats;
                                when += &format!(" {most_now:.1}/{}/{}/{:.2}/{:.2}/{:.2}", s.late_tiles - then.late_tiles, s.late_pages - then.late_pages, s.sharp, s.behind, s.full[1]);
                                (then, most_now) = (s, 0.0);
                            }
                            most = most.max(px);
                        }
                        let after = t.brain.stats;
                        println!(
                            "SHARP {} {cell:?} {name}: in flight {:.3} of the tiles in view there on average, {worst_sharp:.3} at worst, sharpness down to {least_sharp:.2}, {} late tiles, {:.0} MB came",
                            world.names[kind],
                            sum_sharp / 480.0,
                            after.late_tiles - from.late_tiles,
                            (t.came - came) / 1.0e6
                        );
                        t.vel = [0.0; 3];
                        // The same place, come to by flying and by a jump. Then the one where detail was lowest.
                        let landed = t.stay(p, 0.8, pitch, false);
                        let mut j = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                        let jumped = j.stay(p, 0.8, pitch, true);
                        let same = |a: Look, b: Look| {
                            a.iter()
                                .zip(b)
                                .map(|(a, b)| (a / b - 1.0).abs())
                                .fold(0.0, f32::max)
                        };
                        println!(
                            "REST {} {cell:?} {name}: {} after 5 s, {} at rest: land by {:.0} and {:.0} %",
                            world.names[kind],
                            if same(landed.by[3], jumped.by[3]) <= 0.03 {
                                "same"
                            } else {
                                "NOT SAME"
                            },
                            if same(landed.rest, jumped.rest) <= 0.03 {
                                "same"
                            } else {
                                "NOT SAME"
                            },
                            100.0 * (landed.by[3][0] / jumped.by[3][0] - 1.0),
                            100.0 * (landed.rest[0] / jumped.rest[0] - 1.0),
                        );
                        for (how, s) in [("landed", landed), ("jumped", jumped)] {
                            println!(
                                "    {how}: at 1, 2, 3, 5, 8 s {:.2?}, rest {:.2?}, still after {:.1?} s, {} up {} down, turned {:.2}, off by {:.2?} px",
                                s.by, s.rest, s.still, s.ways[0], s.ways[1], s.turned, s.off
                            );
                        }
                        let there = |p: WorldPos| -> Result<_, String> {
                            let mut f = Try::new(&world, &sizes, [rows, aspect], mb_s, tries)?;
                            let calm = f.settle(p, dir(0.8, pitch), 60.0, true).is_some();
                            let s = f.brain.stats;
                            Ok(format!(
                                "{:.2}/{:.2}{}",
                                s.quality,
                                s.models,
                                if calm { "" } else { " restless" }
                            ))
                        };
                        if let Some((n, at, bands)) = low_at {
                            println!(
                                "LOW {} {cell:?} {name}: at {:.1} s over {:?} at {:.0?}, at rest there {}. Bands {bands:.1?}",
                                world.names[kind],
                                f64::from(n) * FRAME,
                                at.cell,
                                at.m,
                                there(at)?
                            );
                        }
                        println!("WHEN each second px/late tiles/late groups/sharp/behind/tiles full:{when}");
                        println!("TRACE land/models/full each 0.5 s:{trace}");
                        let s = &after;
                        let f = &mut sum.fly;
                        f[0] = f[0].min(lowest);
                        f[1] = f[1].min(low_models);
                        f[2] = f[2].max(most);
                        f[3] += wrong as f32;
                        f[4] += (s.late_pages - from.late_pages) as f32;
                        f[5] += (s.late_seen - from.late_seen) as f32;
                        println!(
                            "FLY {} {cell:?} {name}: detail {:.2} to {lowest:.2}, models {:.2} to {low_models:.2}, {most:.1} px at most, {wrong} of 480 frames over {WRONG_PX}, pages {pages}, bare {bare}, late {} in view {}",
                            world.names[kind],
                            from.quality,
                            from.models,
                            s.late_pages - from.late_pages,
                            s.late_seen - from.late_seen
                        );
                    }
                }
            }
        }
        println!("\nWorst of each zone\n");
        println!(
            "| Zone | pages | tiles | detail | models | behind | turn: px | after s | in view | around | near pages | sharp | never at rest | flying off: land, models, px, frames over 3.4 px, late, late in view |"
        );
        println!("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|");
        for (name, w) in world.names.iter().zip(&worst) {
            println!(
                "| {name} | {} | {} | {:.2} | {:.2} | {:.2} | {:.1} | {:.2} | {} | {} | {} | {:.2} | {} | {:.2}, {:.2}, {:.1}, {}, {}, {} |",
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
                w.restless,
                w.fly[0],
                w.fly[1],
                w.fly[2],
                w.fly[3],
                w.fly[4],
                w.fly[5]
            );
        }
        Ok(())
    }
}
