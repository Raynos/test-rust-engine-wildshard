//! One fixed backing store. Costs are KiB. Sent tickets reserve the worst case,
//! held tickets pay the loader's exact sizes, and copied slots own their charge
//! through the frame fence. A coarse page stays live if a finer group cannot fit.
use crate::{brain::TICKETS, meta::MAX_PAGES, pool::Slot, pieces::{PIECE, PIECES, Pieces}, wheel::NONE};

pub(crate) const FULL: u32 = 16;
const GROUP: u32 = FULL * MAX_PAGES as u32;

pub(crate) struct Blocks {
    pub(crate) capacity: u32,
    /// So much may be needed at once. The rest is for what is on its way.
    limit: u32,
    pub(crate) free: u32,
    pub(crate) waiting: u32,
    pub(crate) spare: u32,
    pub(crate) ticket: Vec<[u8; MAX_PAGES]>,
    pub(crate) slot: Vec<u8>,
    pub(crate) released: Vec<Slot>,
    pub(crate) resident: u32,
    pub(crate) lie: Option<Lie>,
}

/// Where the pages lie, if each takes only the pieces it needs.
pub(crate) struct Lie {
    pub(crate) pieces: Pieces,
    /// By slot: its first piece, or NONE.
    pub(crate) at: Vec<u32>,
    /// So many of them are there for good.
    fixed: u32,
    /// A page came that found no run long enough: old ones have to go.
    pub(crate) tight: bool,
    /// How often that was so.
    pub(crate) waits: u32,
}
impl Blocks {
    pub(crate) fn new(slots: usize, capacity: u32) -> Self {
        Self {
            capacity,
            limit: capacity.saturating_sub(GROUP),
            free: capacity,
            waiting: 0,
            resident: 0,
            spare: 0,
            ticket: vec![[0; MAX_PAGES]; TICKETS],
            slot: vec![0; slots],
            released: Vec::with_capacity(slots),
            lie: None,
        }
    }
    /// The same with places, for a card on which `fixed` whole pages lie before all others. Before them lie the `closed` ones.
    pub(crate) fn with_places(slots: usize, [rooms, needed]: [u32; 2], fixed: u32, closed: u32) -> Self {
        let at = (0..slots as u32).map(|s| if s < fixed { (closed + s) * PIECES } else { NONE }).collect();
        let lie = Lie { pieces: Pieces::new(rooms, closed + fixed, closed), at, fixed, tight: false, waits: 0 };
        Self { lie: Some(lie), limit: (needed - fixed) * FULL, ..Self::new(slots, (rooms - closed - fixed) * FULL) }
    }
    /// The closed ones are there. From now on so many may be needed at once.
    pub(crate) fn open(&mut self, closed: u32, needed: u32) {
        let Some(l) = &mut self.lie else { return };
        (0..closed).for_each(|room| l.pieces.give(room * PIECES, PIECES));
        self.limit = (needed - l.fixed) * FULL;
        self.capacity += closed * FULL;
        self.free += closed * FULL;
    }
    /// Finds the next page of a ticket its place, before it gets a slot. None: not now.
    pub(crate) fn place(&mut self, ticket: usize, part: usize) -> Option<u32> {
        let n = u32::from(self.ticket[ticket][part]);
        let Some(l) = &mut self.lie else { return Some(NONE) };
        let at = l.pieces.take(n / PIECE);
        if at.is_none() {
            l.tight = true;
            l.waits += 1;
        }
        at
    }
    pub(crate) fn short(&self) -> bool {
        // With places, old pages leave as much free as with whole pages: only in much free room is a long run soon found.
        self.free + self.waiting < GROUP || self.lie.is_some() && self.paid() + self.spare > self.limit
    }
    /// Only steering estimates future costs. Active slots and tickets pay
    /// their actual charge. Use the active mix to price the unsent queue.
    pub(crate) fn pressure(&self, wanted: u32, loaded: u32, promised: u32) -> f32 {
        let queued = wanted - loaded - promised;
        (self.paid() as f32 + queued as f32 * self.mean(loaded, promised)) / self.limit.max(1) as f32
    }
    fn paid(&self) -> u32 {
        self.capacity - self.free - self.waiting - self.spare
    }
    fn mean(&self, loaded: u32, promised: u32) -> f32 {
        if loaded > 0 {
            (self.resident - self.waiting - self.spare) as f32 / loaded as f32
        } else if promised > 0 {
            self.paid() as f32 / promised as f32
        } else {
            FULL as f32
        }
    }
    /// So many pages of the active mix fit. However many slots there are: steering looks ahead with this.
    pub(crate) fn pages_fit(&self, loaded: u32, promised: u32) -> f32 {
        self.limit.max(1) as f32 / self.mean(loaded, promised).max(1.0)
    }
    pub(crate) fn bytes(&self) -> usize {
        self.slot.capacity() + self.released.capacity() * 4 + self.ticket.capacity() * MAX_PAGES
            + self.lie.as_ref().map_or(0, |l| l.pieces.bytes() + l.at.len() * 4)
    }
    // Parked slots remain charged but can be evicted. As with page_limit,
    // avoid lowering quality just because the spare cache filled.
    pub(crate) fn park(&mut self, slots: &[Slot], parked: bool) {
        let n: u32 = slots
            .iter()
            .map(|&s| u32::from(self.slot[s as usize]))
            .sum();
        if parked {
            self.spare += n;
        } else {
            self.spare -= n;
        }
    }
    pub(crate) fn reserve(&mut self, ticket: usize, n: usize) -> bool {
        let cost = FULL * n as u32;
        if cost > self.free {
            return false;
        }
        self.free -= cost;
        let t = &mut self.ticket[ticket];
        debug_assert_eq!(*t, [0; MAX_PAGES]);
        t[..n].fill(FULL as u8);
        true
    }
    pub(crate) fn sizes(&mut self, ticket: usize, sizes: &[u8]) {
        for (old, &n) in self.ticket[ticket].iter_mut().zip(sizes) {
            let n = if self.lie.is_some() { n.next_multiple_of(PIECE as u8) } else { n };
            debug_assert!(n > 0 && n <= *old);
            self.free += u32::from(*old - n);
            *old = n;
        }
    }
    pub(crate) fn copied(&mut self, ticket: usize, part: usize, slot: Slot, at: u32) {
        let n = std::mem::take(&mut self.ticket[ticket][part]);
        debug_assert!(n != 0 && self.slot[slot as usize] == 0);
        self.slot[slot as usize] = n;
        self.resident += u32::from(n);
        if let Some(l) = &mut self.lie {
            l.at[slot as usize] = at;
        }
    }
    pub(crate) fn close(&mut self, ticket: usize) {
        for n in &mut self.ticket[ticket] {
            self.free += u32::from(std::mem::take(n));
        }
    }
    pub(crate) fn wait(&mut self, slot: Slot) {
        self.waiting += u32::from(self.slot[slot as usize]);
    }
    pub(crate) fn release(&mut self, slot: Slot, waited: bool) {
        let n = u32::from(std::mem::take(&mut self.slot[slot as usize]));
        if waited {
            self.waiting -= n;
        }
        self.free += n;
        self.resident -= n;
        if let Some(l) = &mut self.lie {
            l.pieces.give(std::mem::replace(&mut l.at[slot as usize], NONE), n / PIECE);
        }
        self.released.push(slot);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn queued_pages_follow_the_loaded_mix_without_spending_the_estimate() {
        let mut b = Blocks::new(64, GROUP + 128);
        assert!(b.reserve(0, 2));
        b.sizes(0, &[14, 2]);
        b.copied(0, 0, 3, NONE);
        b.copied(0, 1, 4, NONE);
        b.close(0);
        assert!(b.reserve(1, 1));
        assert_eq!(b.pressure(3, 2, 1), 32.0 / 128.0);
        assert_eq!(b.pressure(19, 2, 1), 160.0 / 128.0);
        b.park(&[4], true);
        assert_eq!(b.pressure(9, 1, 1), 128.0 / 128.0);
        b.park(&[4], false);
        b.wait(4);
        assert_eq!(b.pressure(9, 1, 1), 128.0 / 128.0);
        assert_eq!(b.free, GROUP + 96);
    }
    /// Without it old pages fill every gap, and each new one waits until some have gone.
    #[test]
    fn with_places_old_pages_leave_the_reserve_free() {
        let mut b = Blocks::with_places(100, [100, 80], 0, 0);
        for k in 0..81 {
            assert!(!b.short(), "{k}");
            assert!(b.reserve(k, 1));
            let at = b.place(k, 0).unwrap();
            b.copied(k, 0, k as Slot, at);
            b.close(k);
            b.park(&[k as Slot], true);
        }
        assert!(b.short(), "1,296 of 1,600 KiB are taken, and 1,280 may be");
        b.release(0, false);
        b.spare -= FULL;
        assert!(!b.short());
    }
    /// What isn't there yet is neither given to a page nor counted as free, and afterwards all of it is.
    #[test]
    fn closed_rooms_open_later() {
        let mut b = Blocks::with_places(200, [100, 50], 2, 40);
        let l = b.lie.as_ref().unwrap();
        assert_eq!((l.at[0], l.at[1], l.at[2]), (40 * PIECES, 41 * PIECES, NONE));
        assert_eq!((b.free, b.limit), (58 * FULL, 48 * FULL));
        for k in 0..58 {
            assert!(b.reserve(k, 1));
            let at = b.place(k, 0).unwrap();
            assert!(at >= 42 * PIECES);
            b.copied(k, 0, k as Slot + 2, at);
        }
        assert!(!b.reserve(60, 1));
        b.open(40, 90);
        assert_eq!((b.free, b.capacity, b.limit), (40 * FULL, 98 * FULL, 88 * FULL));
        assert!(b.reserve(60, 1) && b.place(60, 0).unwrap() < 40 * PIECES);
    }
    #[test]
    fn promises_hold_before_arrival_and_cancel_refunds_only_the_uncopied_part() {
        let mut b = Blocks::new(10, 48);
        assert!(b.reserve(3, 2));
        assert!(!b.reserve(7, 2));
        assert_eq!(b.free, 16);
        b.sizes(3, &[13, 2]);
        assert!(b.reserve(7, 2));
        b.copied(3, 0, 1, NONE);
        b.close(3);
        assert_eq!(b.free, 3);
        b.close(7);
        assert_eq!(b.free, 35);
        b.release(1, false);
        assert_eq!(b.free, 48);
    }
    #[test]
    fn a_waiting_slot_cannot_fund_a_new_group() {
        let mut s = crate::pool::Slots::new(4);
        s.blocks = Some(Blocks::new(4, 32));
        let slot = s.take().unwrap();
        let b = s.blocks.as_mut().unwrap();
        assert!(b.reserve(0, 1));
        b.copied(0, 0, slot, NONE);
        b.close(0);
        s.give(slot, 12);
        s.reclaim(11);
        assert!(!s.blocks.as_mut().unwrap().reserve(1, 2));
        s.reclaim(12);
        let b = s.blocks.as_mut().unwrap();
        assert!(b.reserve(1, 2));
        assert_eq!(b.released, [slot]);
    }
}

#[cfg(test)]
fn fixture() -> crate::sim::model::World {
    use crate::sim::model::{LIGHT, World, Zone};
    use crate::{meta::Placement, pos::WorldPos};
    let at = WorldPos::new(0, 0, [0.0; 3]);
    World {
        places: vec![Placement {
            origin: at,
            content: 0,
        }],
        zones: vec![Zone::exact(
            LIGHT[0],
            1,
            [400, 60, 300, 50, 200, 40, 100, 20, 30, 1],
            4,
            650,
        )],
        real: Vec::new(),
    }
}

#[cfg(test)]
#[test]
fn refused_pages_are_asked_for_at_once_when_they_may_come() {
    use crate::{
        Config, WorldPos,
        sim::{flight::Rig, host::Net},
    };
    let world = fixture();
    let mut rig = Rig::new(Config::laptop(), Net::local(), &world, 1);
    let eye = WorldPos::new(0, 0, [10.0, 2.0, 10.0]);
    for _ in 0..120 {
        rig.frame(eye, [0.0; 3], false, &mut |work| work());
        let b = &mut rig.brain;
        let Some(a) = b.asks().iter().find(|a| !a.tiles).copied() else {
            continue;
        };
        let h = b.tickets[a.ticket as usize % TICKETS].asset;
        b.asset_mut(h).tries = 5;
        b.arrived(a.ticket, None);
        let pause = b.asset(h).not_before - b.now;
        assert!(pause > 7.0, "{pause}");
        b.may_come(a.content + 1);
        assert!(b.asset(h).not_before > b.now);
        b.may_come(a.content);
        assert!(b.asset(h).not_before <= b.now && b.asset(h).tries == 0);
        return;
    }
    panic!("nothing was asked for");
}

#[cfg(test)]
#[test]
fn wrong_payload_is_retried_before_any_copy() {
    use crate::{
        Config, Record, WorldPos, check,
        pool::State,
        sim::{flight::Rig, host::Net},
    };
    let world = fixture();
    for damage in 0..6 {
        let mut rig = Rig::new(Config::laptop(), Net::local(), &world, 1);
        rig.brain.limit_page_blocks(4096).unwrap();
        let eye = WorldPos::new(0, 0, [10.0, 2.0, 10.0]);
        let mut tested = false;
        for _ in 0..120 {
            rig.frame(eye, [0.0; 3], false, &mut |work| work());
            let b = &mut rig.brain;
            let Some(a) = b.asks().iter().find(|a| !a.tiles && a.pages > 1).copied() else {
                continue;
            };
            let n = a.pages as usize;
            let i = a.ticket as usize % TICKETS;
            let h = b.tickets[i].asset;
            let free = b.pages.slots.blocks.as_ref().unwrap().free;
            let retries = b.stats.retries;
            let mut sizes = vec![12; n];
            match damage {
                0 => sizes.truncate(n - 1),
                1 => sizes.clear(),
                2 => sizes.push(12),
                3 => sizes[0] = 0,
                4 => sizes[0] = 17,
                _ => {}
            }
            if damage == 5 {
                assert!(!b.arrived_tiles(a.ticket, n));
            } else {
                assert!(!b.arrived_sized(a.ticket, Some(Record::default()), &[], &sizes));
            }
            assert_eq!(b.stats.retries, retries + 1);
            assert_eq!(b.asset(h).state, State::Queued);
            assert_eq!(b.asset(h).copied, 0);
            assert!(!b.asset(h).has_record);
            assert_eq!(
                b.pages.slots.blocks.as_ref().unwrap().free,
                free + n as u32 * FULL
            );
            assert!(!b.arrived_sized(a.ticket, Some(Record::default()), &[], &vec![12; n]));
            check::books(b).unwrap();
            rig.check().unwrap();
            tested = true;
            break;
        }
        assert!(tested);
    }
}

#[cfg(test)]
#[test]
fn shortage_never_publishes_half_a_group() {
    use crate::brain::{PAGE, PAGE_BYTES};
    use crate::sim::{flight::Rig, host::Net};
    use crate::{Config, check, pos::WorldPos};
    let world = fixture();
    let cfg = Config {
        frame_bytes: PAGE_BYTES + 8192,
        open_bytes: PAGE_BYTES + 8192,
        page_slots: 1000,
        page_limit: 900,
        ..Config::laptop()
    };
    let mut rig = Rig::new(cfg, Net::local(), &world, 1);
    rig.pose_bytes = 0;
    let s = &rig.brain.pages.slots;
    let fixed = (s.all() - s.free()) as u32;
    rig.brain.limit_page_blocks((fixed + 19) * FULL).unwrap();
    let (mut refused, mut partial, mut complete) = (false, false, false);
    for _ in 0..120 {
        rig.frame(
            WorldPos::new(0, 0, [10.0, 2.0, 10.0]),
            [0.0; 3],
            false,
            &mut |work| work(),
        );
        rig.check().unwrap();
        let b = &rig.brain;
        check::books(b).unwrap();
        let ledger = b.pages.slots.blocks.as_ref().unwrap();
        let used = ledger
            .slot
            .iter()
            .chain(ledger.ticket.iter().flatten())
            .map(|&n| n as u32)
            .sum::<u32>();
        assert_eq!(used + ledger.free, ledger.capacity);
        for &h in &b.queued {
            if h & crate::load::TILE == 0 && u32::from(b.asset(h).n) * FULL > ledger.free {
                refused = true;
                assert_eq!(b.asset(h).copied, 0);
            }
        }
        for c in b.copies().iter().filter(|c| !c.tiles) {
            if c.last {
                complete |= c.part > 0;
                continue;
            }
            if b.copies().iter().any(|p| p.ticket == c.ticket && p.last) {
                continue;
            }
            partial = true;
            let asset = b.asset(b.tickets[c.ticket as usize % TICKETS].asset);
            let slots = &asset.slots[..asset.copied as usize];
            assert!(
                !b.entries()
                    .iter()
                    .any(|e| e.kind == PAGE && slots.contains(&e.slot))
            );
        }
    }
    assert!(
        refused && partial && complete,
        "refused={refused} partial={partial} complete={complete}"
    );
}

#[cfg(test)]
mod hard {
    use super::*;
    use crate::sim::flight::{Camera, Rig, jumpy};
    use crate::sim::{host::Net, model::World};
    use crate::{Config, check};

    /// Jumps, losses, damage and a budget far below the slots; then a rest in which all must come in.
    fn storm(seed: u64, full_pages: u32, (slots, share): (u32, u32), view_first: bool, lost: f32) -> bool {
        let world = World::nine_kinds(5, seed, true, 650);
        let cfg = Config { page_slots: slots, page_limit: slots * share / 100, view_first, ..Config::laptop() };
        let net = Net { lost, broken: lost, latency_s: 0.03, jitter_s: 0.05, bytes_per_s: 60.0e6, ..Net::local() };
        let mut rig = Rig::new(cfg, net, &world, seed);
        rig.host.packed = true;
        rig.host.short = lost > 0.0;
        let s = &rig.brain.pages.slots;
        let fixed = (s.all() - s.free()) as u32;
        if full_pages > 0 { rig.brain.limit_page_blocks((fixed + full_pages) * FULL).unwrap(); }
        let flight = jumpy(seed, 12, 4);
        let mut cam = Camera::new(&flight);
        let (mut refused, mut fullest, mut least, mut n) = (0, 0.0f32, 1.0f32, 0);
        while !cam.done && n < 6000 {
            cam.step(world.surface(&cam.pos));
            let (pos, vel, jump) = (cam.pos, cam.vel, cam.jumped);
            rig.frame(pos, vel, jump, &mut |f| f());
            if let Err(e) = check::books(&rig.brain) { panic!("seed {seed}, frame {n}: {e}") }
            if n % 16 == 0 {
                check::books(&rig.brain).unwrap();
                rig.check().unwrap();
            }
            refused += rig.brain.pages.slots.blocks.as_ref().map_or(0, |l| u32::from(l.free < GROUP));
            fullest = fullest.max(rig.brain.stats.full[0]);
            least = least.min(rig.brain.stats.quality);
            n += 1;
        }
        let pos = cam.pos;
        rig.host.net.lost = 0.0;
        rig.host.net.broken = 0.0;
        rig.host.short = false;
        if std::env::var_os("TRACE").is_some() {
            rig.settle(pos, 40.0);
            let mut was = [0.0f32; 4];
            for f in 0..600 {
                rig.frame(pos, [0.0; 3], false, &mut |f| f());
                let b = &rig.brain;
                let now = [b.stats.quality, b.stats.margin, b.winners.behind, b.stats.full[0]];
                if now != was || f % 60 == 0 {
                    let s = &b.stats;
                    println!("  {f}: detail {:.4} aims {:.4} down {:.4} margin {:.3} behind {:.3} full {:.3} {:.3} {:.3} {:.3} needed {} queued {} sent {} easing {} due {} {} asked {}", s.quality, b.aims, b.down, s.margin, b.winners.behind, s.full[0], s.full[2], s.full[3], s.full[6], s.pages_needed, s.queued, s.in_flight, s.easing, s.cut_left, s.want_left, s.asked);
                }
                was = now;
            }
        }
        let took = rig.settle(pos, 120.0);
        check::books(&rig.brain).unwrap();
        let s = &rig.brain.stats;
        let (free, spare) = rig.brain.pages.slots.blocks.as_ref().map_or((0, 0), |l| (l.free, l.spare));
        println!(
            "seed {seed} pages {full_pages} view {view_first} lost {lost}: {n} frames, {refused} without room for a group, fullest {fullest:.3}, detail least {least:.2}; at rest {took:.1} s, queued {} in flight {} detail {:.2} free {} spare {} slots needed {} of {slots}, easing {} due {} {}",
            s.queued, s.in_flight, s.quality, free, spare, rig.brain.pages.needed, s.easing, s.cut_left, s.want_left
        );
        took < 60.0 && s.queued == 0 && s.in_flight == 0
    }

    /// Few blocks for many slots, and for few: what fits must not hang on that.
    fn storms(slots: (u32, u32), view_first: bool) {
        let mut busy = Vec::new();
        for seed in 1..=4 {
            for pages in [900, 2000, 3500] {
                if !storm(seed, pages, slots, view_first, 0.04) {
                    busy.push((seed, pages));
                }
            }
        }
        assert!(busy.is_empty(), "never at rest, by seed and pages: {busy:?}");
    }
    #[test]
    #[ignore = "for looking"]
    fn looking() {
        let n = |k: &str| std::env::var(k).ok().and_then(|v| v.parse().ok()).unwrap_or(0);
        let rests = storm(n("SEED").into(), n("PAGES"), (n("SLOTS"), n("SHARE").max(1)), n("VIEW") == 1, 0.04);
        assert!(rests);
    }
    #[test]
    fn a_storm_with_many_slots() {
        storms((9000, 85), false);
    }
    #[test]
    fn a_storm_with_few_slots() {
        storms((3000, 85), false);
    }
    #[test]
    fn many_slots_and_the_view_first() {
        storms((9000, 85), true);
    }
    #[test]
    fn few_slots_and_the_view_first() {
        storms((3000, 85), true);
    }
    /// What a phone does, see `new_brain` in client: it leaves only a twentieth for what is on its way.
    #[test]
    fn many_slots_and_few_to_spare() {
        storms((9000, 95), true);
    }
    #[test]
    fn few_slots_and_few_to_spare() {
        storms((3000, 95), true);
    }
    /// Here nothing behind the camera has anything left to give, and that must not make it swing.
    #[test]
    fn a_full_pool_comes_to_rest() {
        for (slots, share) in [(3000, 88), (3000, 93), (6000, 88), (6000, 92), (6000, 93)] {
            assert!(storm(1, 3500, (slots, share), true, 0.04), "{slots} slots, {share} % of them");
        }
    }
}
