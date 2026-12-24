//! The thread that looks for ways, so that nobody who walks waits for it. It works for only a part of the time.
//!
//! In a page there is none: there all ways are known beforehand, and whoever asks has the answer at once.

use crate::data::World;
use crate::known::Known;
use crate::paths::{DOWN, Feeler, Found, Goal, Need, Net, aboard};
use crate::ways::Ways;
use glam::Vec3;
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::sync::atomic::AtomicUsize;
use std::sync::atomic::Ordering::{Acquire, Relaxed, Release};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use touch::{Near, Touch};

/// Pages of solid shapes that it keeps, at 16 KiB each, and as many again for lifts.
const PAGES: [usize; 2] = [640, 192];
/// Places that it knows in all zones together. Beyond that it forgets the zone that nobody asked about for longest.
const PLACES: usize = 500_000;
/// Seconds that it works at a time, before it lets others.
const SLICE: f64 = 0.004;

#[derive(Clone, Copy, Debug)]
pub enum Ask {
    Way {
        from: Vec3,
        goal: Goal,
        need: Need,
    },
    /// To water that is deep enough to swim, somewhere within so many metres.
    Swim {
        from: Vec3,
        within: f32,
    },
    /// How one gets onto a lift at each of its stops.
    Lift {
        number: usize,
    },
    /// See `Net::shut`.
    Shut {
        from: Vec3,
        to: Vec3,
    },
}

#[derive(Clone, Debug)]
pub enum Answer {
    Way(Found),
    /// For each stop the way from still ground onto the lift, if there is one.
    Lift(Arc<Vec<Option<Vec<Vec3>>>>),
}
impl Answer {
    /// There is a way, or one gets on somewhere and off elsewhere.
    fn helps(&self) -> bool {
        match self {
            Answer::Way(found) => matches!(found, Found::Way(_)),
            Answer::Lift(stops) => stops.iter().flatten().count() > 1,
        }
    }
}

pub struct Finder {
    waiting: Arc<AtomicUsize>,
    /// Places that it knows, and how often it has forgotten a zone.
    known: Arc<[AtomicUsize; 2]>,
    asks: Option<Sender<(usize, usize, Ask)>>,
    /// Instead of the thread, or asked before it.
    knows: Option<(Known, Sender<(usize, Answer)>)>,
    /// Who couldn't go on where the known way led: their next is looked for on the ground.
    blocked: RefCell<HashSet<usize>>,
    /// So often a known way was the answer.
    at_once: Cell<usize>,
    pub answers: Receiver<(usize, Answer)>,
    thread: Option<JoinHandle<()>>,
}

type Boards = HashMap<(usize, usize), Arc<Vec<Option<Vec<Vec3>>>>>;

struct Looks {
    world: Arc<World>,
    nets: Vec<Net>,
    /// By which ask each of them was last needed.
    last: Vec<u64>,
    count: u64,
    still: Touch,
    moves: Touch,
    boards: Boards,
    rng: crate::Rng,
}

impl Finder {
    /// `share`: the part of a processor that it may use.
    pub fn new(world: Arc<World>, share: f64) -> Finder {
        Finder::with(world, share, None)
    }

    /// One that looks at the ground only for what isn't known, or where a known way led nowhere.
    pub fn with(world: Arc<World>, share: f64, known: Option<Known>) -> Finder {
        let (asks, asked) = channel::<(usize, usize, Ask)>();
        let (tells, answers) = channel();
        let knows_too = known.map(|k| (k, tells.clone()));
        let waiting = Arc::new(AtomicUsize::new(0));
        let waits = waiting.clone();
        let known = Arc::new([AtomicUsize::new(0), AtomicUsize::new(0)]);
        let knows = known.clone();
        let thread = std::thread::spawn(move || {
            let mut looks = Looks::new(world);
            let mut began = Instant::now();
            let mut rest = move || {
                let worked = began.elapsed().as_secs_f64();
                if worked >= SLICE {
                    // Whoever waited for something to do hasn't worked.
                    let pause = worked.min(0.05) * (1.0 / share.clamp(0.01, 1.0) - 1.0);
                    std::thread::sleep(Duration::from_secs_f64(pause));
                    began = Instant::now();
                }
            };
            while let Ok((who, kind, ask)) = asked.recv() {
                rest();
                let answer = looks.answer(kind, ask, &mut rest);
                knows[1].fetch_add(looks.forgets(kind), Relaxed);
                knows[0].store(looks.places(), Relaxed);
                if let Some(answer) = answer
                    && tells.send((who, answer)).is_err()
                {
                    return;
                }
                waits.fetch_sub(1, Release);
            }
        });
        Finder {
            waiting,
            known,
            asks: Some(asks),
            knows: knows_too,
            blocked: RefCell::default(),
            at_once: Cell::new(0),
            answers,
            thread: Some(thread),
        }
    }

    /// One that never looks at any ground.
    pub fn knowing(known: Known) -> Finder {
        let (tells, answers) = channel();
        Finder {
            waiting: Arc::default(),
            known: Arc::default(),
            asks: None,
            knows: Some((known, tells)),
            blocked: RefCell::default(),
            at_once: Cell::new(0),
            answers,
            thread: None,
        }
    }

    /// The ways that it knows, if it is such a one.
    pub fn knows(&mut self) -> Option<&mut Known> {
        self.knows.as_mut().map(|k| &mut k.0)
    }

    /// The ways of this kind of zone, if they are known.
    pub fn ways_of(&self, kind: usize) -> Option<&Ways> {
        self.knows.as_ref()?.0.of(kind)
    }
    pub fn at_once(&self) -> usize {
        self.at_once.get()
    }

    /// So many are asked and not answered yet.
    pub fn waits(&self) -> usize {
        self.waiting.load(Acquire)
    }

    /// How many places it knows, and how often it has forgotten all of a zone.
    pub fn known(&self) -> [usize; 2] {
        [self.known[0].load(Relaxed), self.known[1].load(Relaxed)]
    }

    /// `kind`: of the zone that all its places count in. All but `Ask::Shut` are answered, in their order.
    pub fn ask(&self, who: usize, kind: usize, ask: Ask) {
        let looks = self.asks.is_some();
        let mut blocked = self.blocked.borrow_mut();
        let was = match ask {
            Ask::Shut { .. } => looks && blocked.insert(who),
            Ask::Way { .. } => blocked.remove(&who),
            _ => false,
        };
        if let Some((known, tells)) = &self.knows
            && !was
            && let Some(answer) = known.answer(kind, ask)
            && (!looks || answer.helps())
        {
            self.at_once.set(self.at_once.get() + 1);
            let _ = tells.send((who, answer));
            return;
        }
        if let Some(a) = &self.asks {
            self.waiting.fetch_add(1, Relaxed);
            let _ = a.send((who, kind, ask));
        }
    }
}

impl Drop for Finder {
    fn drop(&mut self) {
        self.asks = None;
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Looks {
    fn new(world: Arc<World>) -> Looks {
        let (mut still, mut moves) = (world.touch(false), world.touch(true));
        still.at_most(PAGES[0]);
        moves.at_most(PAGES[1]);
        Looks {
            nets: world.kinds.iter().map(|_| Net::default()).collect(),
            last: vec![0; world.kinds.len()],
            count: 0,
            still,
            moves,
            boards: HashMap::new(),
            rng: crate::Rng(77),
            world,
        }
    }

    fn places(&self) -> usize {
        self.nets.iter().map(Net::places).sum()
    }

    /// So that its memory stays as it is. How many zones it has forgotten.
    fn forgets(&mut self, kind: usize) -> usize {
        self.count += 1;
        self.last[kind] = self.count;
        let mut many = 0;
        while self.places() > PLACES {
            let old = (0..self.nets.len())
                .filter(|k| *k != kind && self.nets[*k].places() > 0)
                .min_by_key(|k| self.last[*k]);
            let Some(old) = old else { break };
            self.nets[old] = Net::default();
            many += 1;
        }
        many
    }

    fn answer(&mut self, kind: usize, ask: Ask, rest: &mut dyn FnMut()) -> Option<Answer> {
        let world = self.world.clone();
        let near = [Near {
            zone: kind as u32,
            at: Vec3::ZERO,
        }];
        if let Ask::Lift { number } = ask {
            let old = self.boards.get(&(kind, number)).cloned();
            let known = old.unwrap_or_else(|| {
                let new = Arc::new(self.boards(kind, number, rest));
                self.boards.insert((kind, number), new.clone());
                new
            });
            return Some(Answer::Lift(known));
        }
        let net = &mut self.nets[kind];
        let mut f = Feeler {
            touch: &mut self.still,
            near,
            world: &world,
            down: DOWN,
            rest,
        };
        Some(Answer::Way(match ask {
            Ask::Way { from, goal, need } => net.way(&mut f, from, goal, need),
            Ask::Swim { from, within } => {
                let need = Need {
                    rides: false,
                    most: 6000,
                };
                match pool(&mut f, &mut self.rng, from, within) {
                    Some(at) => {
                        let goal = Goal {
                            at,
                            near: 2.0,
                            level: false,
                        };
                        net.way(&mut f, from, goal, need)
                    }
                    None => Found::Nothing,
                }
            }
            Ask::Shut { from, to } => {
                net.shut(from, to);
                return None;
            }
            Ask::Lift { .. } => return None,
        }))
    }

    fn boards(
        &mut self,
        kind: usize,
        number: usize,
        rest: &mut dyn FnMut(),
    ) -> Vec<Option<Vec<Vec3>>> {
        let world = self.world.clone();
        let Some(lift) = world.kinds[kind].spots.lifts.get(number) else {
            return Vec::new();
        };
        let one = |stop: &crate::data::Stop| {
            self.moves.set_time((stop.from + stop.until) * 0.5);
            // Its box as it stands there now.
            let corners = (0..8).map(|k| {
                let pick = |i: usize| lift.ends[k >> i & 1][i];
                stop.pose.pos + stop.pose.turn * Vec3::new(pick(0), pick(1), pick(2))
            });
            let ends = corners.fold([Vec3::INFINITY, Vec3::NEG_INFINITY], |[a, b], p| {
                [a.min(p), b.max(p)]
            });
            let mut f = Feeler {
                touch: &mut self.moves,
                near: [Near {
                    zone: kind as u32,
                    at: Vec3::ZERO,
                }],
                world: &world,
                // It is walked the other way round, too.
                down: 0.42,
                rest: &mut *rest,
            };
            aboard(&mut f, &mut self.still, (ends[0] + ends[1]) * 0.5, ends)
        };
        lift.stops.iter().map(one).collect()
    }
}

/// A place in open water, at its surface.
fn pool(f: &mut Feeler, rng: &mut crate::Rng, from: Vec3, within: f32) -> Option<Vec3> {
    let water = f.world.water_of(f.near[0].zone as usize)?;
    for _ in 0..60 {
        let (turn, far) = (rng.upto(0.0, std::f32::consts::TAU), rng.upto(5.0, within));
        let at = from + Vec3::new(turn.cos(), 0.0, turn.sin()) * far;
        if at.abs().with_y(0.0).max_element() > crate::data::PITCH * 0.5 - 4.0 {
            continue;
        }
        let Some(high) = water.level(at).filter(|h| (h - from.y).abs() < 25.0) else {
            continue;
        };
        let top = at.with_y(high - crate::paths::FLOATS);
        f.fetch(top);
        (f.rest)();
        // Nothing solid from the feet of a swimmer up.
        let clear = f.ground(top + Vec3::Y * 0.4, 0.5);
        if clear.is_some_and(|g| (g.at.y - top.y).abs() < 0.05) && water.over(top).is_some() {
            return Some(top);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::made;
    use crate::ways::{Place, Way, What};

    #[test]
    fn a_known_way_is_taken_at_once_until_somebody_can_t_go_on() {
        let place = |what, at| Place {
            what,
            at,
            aboard: vec![],
        };
        let (a, b) = (Vec3::ZERO, Vec3::X * 8.0);
        let way = |from, to, points| Way {
            from,
            to,
            rides: false,
            points,
        };
        let mut known = Known::new(1);
        let ways = Ways {
            places: vec![place(What::Middle(0), a), place(What::Middle(1), b)],
            ways: vec![way(0, 1, vec![a, b]), way(1, 0, vec![b, a])],
            ..Ways::default()
        };
        known.put(0, ways, vec![]);
        let finder = Finder::with(Arc::new(made::yard()), 1.0, Some(known));
        let to = |at| Ask::Way {
            from: a,
            goal: Goal {
                at,
                near: 1.0,
                level: true,
            },
            need: Need {
                rides: false,
                most: 5000,
            },
        };
        let asks = |at| {
            finder.ask(3, 0, to(at));
            let (who, answer) = finder.answers.recv().unwrap();
            assert!(who == 3 && answer.helps(), "{answer:?}");
            finder.at_once()
        };
        assert_eq!(asks(b), 1);
        // Nobody knows a way there, so the ground is looked at.
        assert_eq!(asks(Vec3::Z * -9.0), 1);
        finder.ask(
            3,
            0,
            Ask::Shut {
                from: a,
                to: a + Vec3::Z,
            },
        );
        assert_eq!(asks(b), 1);
        assert_eq!(asks(b), 2);
    }
}
