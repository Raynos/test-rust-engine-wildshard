//! Whom one can be: the spirit, and the heroes of the world's zones. The engine knows none of them by name but the
//! spirit. A zone says who lives in it (`zone.hero` in its TypeScript), and the head of `world.traits` has the list of
//! all, in an order that stays: pages tell each other the places in it. A hero is their file in the data folder; if
//! that is missing, one stays the spirit there.
//!
//! The list is told once, when the world's traits have come. Before that there is only the spirit.

use crate::traits::Told;
use std::sync::{PoisonError, RwLock};

/// What one is before one is anybody. Every world has it, in the first place.
const SPIRIT: Known = Known { name: "spirit", text: "Spirit", home: "" };

#[derive(Clone, Copy, Debug, PartialEq)]
struct Known {
    /// Of the file, and in `?hero=` and `engine2.hero()`.
    name: &'static str,
    /// In the menu.
    text: &'static str,
    /// What the zone is called where they live. Empty: nowhere in this world.
    home: &'static str,
}

/// Those of one world, and `net::heroes::print` of the list that everybody has.
#[derive(Debug, Default, PartialEq)]
struct List(Vec<Known>, u32);

static LIST: RwLock<List> = RwLock::new(List(Vec::new(), 0));

fn keep(s: &str) -> &'static str {
    Box::leak(s.to_string().into_boxed_str())
}

impl List {
    /// The list in the world's head, and behind it whoever a zone has and the head doesn't. Those have no place that
    /// others know, since only a page of single zones has no head.
    fn of(told: &Told) -> List {
        let mut all = vec![SPIRIT];
        let lives = |t: &crate::traits::Traits| t.hero.clone().map(|h| (h, t.called.clone()));
        let zones: Vec<_> = told.zones.iter().filter_map(|(_, t)| lives(t)).collect();
        let names = told.heroes.iter().chain(zones.iter().map(|z| &z.0.name));
        for name in names {
            if all.iter().any(|k| k.name == name) {
                continue;
            }
            let own = zones.iter().find(|z| z.0.name == *name);
            let (text, home) = own.map_or((&name[..], ""), |(h, called)| (&h.text, called));
            all.push(Known { name: keep(name), text: keep(text), home: keep(home) });
        }
        let [heroes, mounts] = [&told.heroes, &told.mounts].map(|l| l.iter().map(String::as_str));
        List(all, net::heroes::print(heroes, mounts, told.grid.as_deref()))
    }
    /// For the menu: name, text and zone, a line for each.
    fn lines(&self) -> String {
        let line = |k: &Known| format!("{}\t{}\t{}", k.name, k.text, k.home);
        self.0.iter().map(line).collect::<Vec<_>>().join("\n")
    }
}

fn read<T>(f: impl Fn(&List) -> T) -> T {
    f(&LIST.read().unwrap_or_else(PoisonError::into_inner))
}

/// The world's traits have come: whom one can be there, and what one can ride.
pub fn meet(told: &Told) {
    crate::steeds::meet(told);
    *LIST.write().unwrap_or_else(PoisonError::into_inner) = List::of(told);
}

/// `net::heroes::print` of the list, for the first word to a server. 0: no list has come.
pub fn print() -> u32 {
    read(|l| l.1)
}

/// The place of somebody in the world's list. Unless something is known: the spirit.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Who(u16);

impl Who {
    pub const SPIRIT: Who = Who(0);
    /// The first after the spirit, for tests.
    #[cfg(test)]
    pub const ROOK: Who = Who(1);

    fn count() -> usize {
        // Tests have two, although nobody has told them.
        read(|l| l.0.len()).max(if cfg!(test) { 2 } else { 1 })
    }
    pub fn all() -> impl Iterator<Item = Who> {
        (0..Who::count()).map(|n| Who(n as u16))
    }
    pub fn number(self) -> usize {
        self.0 as usize
    }
    /// None: this world has nobody there.
    pub fn nth(n: usize) -> Option<Who> {
        (n < Who::count()).then_some(Who(n as u16))
    }
    pub fn name(self) -> &'static str {
        read(|l| l.0.get(self.number()).copied()).unwrap_or(SPIRIT).name
    }
    pub fn named(name: &str) -> Option<Who> {
        Who::all().find(|who| who.name() == name)
    }
    /// For the menu: name, text and zone, a line for each. Empty until the world has said who there is.
    pub fn list() -> String {
        read(List::lines)
    }
    pub fn url(self) -> String {
        format!("./data/{}.wshero", self.name())
    }

    /// Somebody who has no file, for tests.
    #[cfg(test)]
    pub const fn made_up(n: u16) -> Who {
        Who(n)
    }
}

/// A hero by name, before anybody knows whether the world has them: the page and the address say it so. It is a sum
/// of the name, so that it fits into one number of the memory that the page shares with its worker.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Called(u32);

impl Called {
    pub const SPIRIT: Called = Called::sum(SPIRIT.name);

    /// None if nobody can be called that.
    pub fn of(name: &str) -> Option<Called> {
        let is_well = name.starts_with(|c: char| c.is_ascii_lowercase())
            && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        is_well.then(|| Called::sum(name))
    }
    const fn sum(name: &str) -> Called {
        let (bytes, mut sum, mut i) = (name.as_bytes(), 0x811c_9dc5_u32, 0);
        while i < bytes.len() {
            sum = (sum ^ bytes[i] as u32).wrapping_mul(0x0100_0193);
            i += 1;
        }
        // The page keeps it with a sign, and three more numbers beside it.
        Called(sum >> 2)
    }
    pub fn number(self) -> u32 {
        self.0
    }
    pub fn numbered(n: u32) -> Called {
        Called(n)
    }
    /// None: this world has nobody of that name, or hasn't said yet whom it has.
    pub fn who(self) -> Option<Who> {
        Who::all().find(|who| Called::sum(who.name()) == self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WORLD: &str = "world 1\nhero spirit\nhero smith\nhero gone\nhero elf\n\
        zone wood\ntraits 1\ncalled The Wood\nhero elf Wood Elf\n\
        zone bare\ntraits 1\ncalled Bare\n\
        zone forge\ntraits 1\ncalled Forge\nhero smith Smith\n";

    #[test]
    fn the_worlds_list_says_the_places_and_the_zones_who_lives_there() {
        let list = List::of(&Told::read(WORLD).unwrap());
        let lines = "spirit\tSpirit\t\nsmith\tSmith\tForge\ngone\tgone\t\nelf\tWood Elf\tThe Wood";
        assert_eq!(list.lines(), lines);
        assert_eq!(list.1, net::heroes::print_of(WORLD));
        assert_eq!(List::of(&Told::default()), List(vec![SPIRIT], 0));
        // Whoever isn't in the head comes last, and a page of single zones has only those.
        let zones = &WORLD[WORLD.find("zone ").unwrap()..];
        let alone = List::of(&Told::read(zones).unwrap());
        assert_eq!(alone.lines(), "spirit\tSpirit\t\nelf\tWood Elf\tThe Wood\nsmith\tSmith\tForge");
        assert_eq!(alone.1, 0);
    }

    #[test]
    fn the_order_of_the_zones_changes_nobodys_place() {
        let (head, zones) = WORLD.split_at(WORLD.find("zone ").unwrap());
        let turned: Vec<_> = zones.split("zone ").filter(|z| !z.is_empty()).map(|z| format!("zone {z}")).collect();
        let turned: String = turned.into_iter().rev().collect();
        assert_ne!(zones, turned);
        let of = |zones: &str| List::of(&Told::read(&format!("{head}{zones}")).unwrap());
        assert_eq!(of(zones), of(&turned));
    }

    #[test]
    fn a_name_goes_as_one_number() {
        assert_eq!(Called::of("spirit"), Some(Called::SPIRIT));
        assert_eq!(Called::SPIRIT.who(), Some(Who::SPIRIT));
        assert_eq!(Called::of("nobody-here").unwrap().who(), None);
        for odd in ["", "1", "King", "a b", "../x"] {
            assert_eq!(Called::of(odd), None, "{odd}");
        }
    }
}
