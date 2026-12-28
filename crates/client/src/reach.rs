//! What E does: somebody to talk to, or a door that only opens this way. Whoever has something to offer says so in
//! each frame, and what is nearest in front of the player has the hint over it and gets the press.

use crate::camera::WorldPos;
use glam::Vec3;
use net::Name;

/// Something that E can be pressed at, with its number among its own kind.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum What {
    Talk(u32),
    Enter(u32),
    /// The same way out again.
    Leave(u32),
}
impl What {
    /// Which goes first where two are as near.
    fn rank(self) -> u32 {
        match self {
            Self::Talk(_) => 0,
            Self::Enter(_) => 1,
            Self::Leave(_) => 2,
        }
    }
}

/// Metres up or down from which anything can be reached.
const HIGH: f32 = 2.2;
/// So near nobody has to look at it.
const CLOSE: f32 = 0.7;
/// The cosine of how far to the side of where one looks it may be.
const AHEAD: f32 = 0.35;
/// Two things are equally far within so many metres. What has the hint keeps it that much longer.
const SAME: f32 = 0.3;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Offer {
    what: What,
    word: Name,
    hint: WorldPos,
    off: f32,
}

#[derive(Debug, Default)]
pub struct Reach {
    /// The player's eyes and where they look. None while E does nothing: in the air, or on a mount.
    from: Option<(WorldPos, Vec3)>,
    best: Option<Offer>,
    /// What had the hint in the last frame.
    had: Option<What>,
    presses: i32,
}

impl Reach {
    /// `presses`: how often E was pressed before.
    pub fn new(presses: i32) -> Self {
        Self { presses, ..Self::default() }
    }
    /// What stands over something that can be done. A phone has a button, and no E.
    pub fn hint_of(word: &str, phone: bool) -> Option<Name> {
        Name::of(&if phone { word.into() } else { format!("E {word}") })
    }

    /// A new frame. `looks` is where one looks. `can`: one is on one's own feet.
    pub fn begin(&mut self, eyes: WorldPos, looks: Vec3, can: bool) {
        let ahead = looks.with_y(0.0).normalize_or_zero();
        (self.from, self.best) = (can.then_some((eyes, ahead)), None);
    }

    /// How far away on the ground that is, if E can be pressed at it from here.
    pub fn off(&self, reach: f32, at: WorldPos) -> Option<f32> {
        let (eyes, ahead) = self.from?;
        let to = at.from(eyes);
        let flat = to.with_y(0.0);
        let off = flat.length();
        let is_out = off > reach || to.y.abs() > HIGH || (off > CLOSE && flat.dot(ahead) < AHEAD * off);
        (!is_out).then_some(off)
    }
    /// There is something, there, at the height of the eyes, for whoever is within `reach` metres on the ground.
    /// `word` stands at `hint`: see `hint_of`.
    pub fn offer(&mut self, what: What, word: Name, reach: f32, at: WorldPos, hint: WorldPos) {
        let Some(off) = self.off(reach, at) else { return };
        // Whoever has it already counts as a little nearer, or it would jump to and fro between two.
        let off = if self.had == Some(what) {
            off - SAME
        } else {
            off
        };
        let is_better = self.best.is_none_or(|b| {
            let ranks = (what.rank(), b.what.rank());
            if ranks.0 != ranks.1 && (off - b.off).abs() <= SAME {
                ranks.0 < ranks.1
            } else {
                off < b.off
            }
        });
        if is_better {
            self.best = Some(Offer { what, word, hint, off });
        }
    }

    /// After everybody has offered theirs. Returns what E was pressed at, if it was.
    pub fn choose(&mut self, presses: i32) -> Option<What> {
        let is_new = std::mem::replace(&mut self.presses, presses) != presses;
        self.had = self.best.map(|b| b.what);
        self.had.filter(|_| is_new)
    }
    /// What E would be pressed at.
    pub fn at(&self) -> Option<What> {
        self.best.map(|b| b.what)
    }
    /// What E does here, for a phone's button.
    pub fn word(&self) -> Option<String> {
        self.best.map(|b| b.word.as_str().to_owned())
    }
    /// What stands where, for `names.rs`.
    pub fn hint(&self) -> Option<(WorldPos, Name)> {
        self.best.map(|b| (b.hint, b.word))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TALK: What = What::Talk(7);
    const ENTER: What = What::Enter(2);
    const REACH: f32 = 2.6;
    fn word(what: What) -> Name {
        let word = match what {
            What::Talk(_) => "Talk",
            What::Enter(_) => "Enter",
            What::Leave(_) => "Leave",
        };
        Reach::hint_of(word, false).unwrap()
    }

    fn at(x: f32, z: f32) -> WorldPos {
        WorldPos::new([3, 4], Vec3::new(x, 1.7, z))
    }
    /// One press at those things.
    fn press(things: &[(What, WorldPos)], had: Option<What>) -> Option<What> {
        let mut r = Reach {
            had,
            ..Reach::new(0)
        };
        r.begin(at(0.0, 0.0), Vec3::new(0.0, -0.4, -1.0), true);
        things
            .iter()
            .for_each(|(what, p)| r.offer(*what, word(*what), REACH, *p, *p));
        r.choose(1)
    }

    #[test]
    fn the_nearest_in_front_has_it() {
        let (far, near) = ((TALK, at(0.0, -2.4)), (ENTER, at(0.0, -1.2)));
        // In whatever order they come.
        assert_eq!(press(&[far, near], None), Some(ENTER));
        assert_eq!(press(&[near, far], None), Some(ENTER));
        let above = at(0.0, -1.0).moved(Vec3::Y * 3.0);
        for nowhere in [at(0.0, 1.5), at(0.0, -2.7), at(2.0, 0.0), above] {
            assert_eq!(press(&[(TALK, nowhere)], None), None);
        }
        // Whoever stands on one's toes needn't be looked at.
        assert_eq!(press(&[(TALK, at(0.0, 0.5))], None), Some(TALK));
    }
    #[test]
    fn somebody_goes_before_a_door_that_is_as_near() {
        let (door, person) = ((ENTER, at(0.0, -1.4)), (TALK, at(0.0, -1.5)));
        assert_eq!(press(&[door, person], None), Some(TALK));
        assert_eq!(press(&[person, door], None), Some(TALK));
    }
    #[test]
    fn it_does_not_jump_between_two() {
        let (one, two) = (What::Talk(1), What::Talk(2));
        let both = [(one, at(0.3, -1.5)), (two, at(-0.3, -1.4))];
        assert_eq!(press(&both, None), Some(two));
        assert_eq!(press(&both, Some(one)), Some(one));
    }
    #[test]
    fn a_press_counts_once_and_only_on_foot() {
        let mut r = Reach::new(0);
        let mut frame = |can, presses| {
            r.begin(at(0.0, 0.0), Vec3::NEG_Z, can);
            r.offer(TALK, word(TALK), REACH, at(0.0, -1.0), at(0.0, -1.0));
            (r.choose(presses), r.hint().map(|h| h.1))
        };
        let hint = Name::of("E Talk");
        assert_eq!(frame(true, 1), (Some(TALK), hint));
        assert_eq!(frame(true, 1), (None, hint));
        assert_eq!(frame(false, 2), (None, None));
        // What was pressed at nothing isn't kept for later.
        assert_eq!(frame(true, 2), (None, hint));
    }
    #[test]
    fn a_large_door_is_reached_from_farther() {
        for (reach, there) in [(4.5, false), (7.0, true)] {
            let mut r = Reach::new(0);
            r.begin(at(0.0, 0.0), Vec3::NEG_Z, true);
            r.offer(What::Leave(0), word(What::Leave(0)), reach, at(0.0, -6.0), at(0.0, -6.0));
            assert_eq!(r.choose(1).is_some(), there);
            assert_eq!(r.hint().map(|h| h.1), Name::of("E Leave").filter(|_| there));
        }
    }
    #[test]
    fn a_phone_has_the_word_alone() {
        assert_eq!(Reach::hint_of("Enter", true), Name::of("Enter"));
        assert_eq!(Reach::hint_of("Enter", false), Name::of("E Enter"));
    }
}
