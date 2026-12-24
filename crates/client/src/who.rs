//! Whom one can be: the spirit, and the hero of each zone that has one. A new hero is one line in `HEROES`, and
//! their file in the data folder. If that is missing, one stays the spirit there.

struct Known {
    /// Of the file, and in `?hero=` and `engine2.hero()`.
    name: &'static str,
    /// In the menu.
    text: &'static str,
    /// Where they live: the name of the zone's file, and the zone's own.
    zone: [&'static str; 2],
}
const fn hero(name: &'static str, text: &'static str, zone: [&'static str; 2]) -> Known {
    Known { name, text, zone }
}

/// Pages tell each other the places in here: new ones go to the end.
const HEROES: &[Known] = &[
    // What one is before one is anybody.
    hero("spirit", "Spirit", ["", ""]),
    hero("rook", "Rook", ["cratefall", "Cratefall"]),
    hero("rider", "Rider", ["nalati", "Nalati"]),
    hero("courier", "Courier", ["signal-dunes", "Signal Dunes"]),
    hero("castaway", "Castaway", ["driftwood", "Driftwood"]),
    hero("lamplighter", "Lamplighter", ["mossgate", "Mossgate"]),
    hero("drifter", "Drifter", ["brasscap", "Brasscap"]),
    hero("windrider", "Windrider", ["sky-reach", "Sky Reach"]),
    hero("hunter", "Hunter", ["pine-hollow", "Pine Hollow"]),
];

/// One of `HEROES`. Unless something is known: the spirit.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Who(u8);

impl Who {
    pub const SPIRIT: Who = Who(0);
    pub const ROOK: Who = Who(1);

    pub fn all() -> impl Iterator<Item = Who> {
        (0..HEROES.len()).map(|n| Who(n as u8))
    }
    pub fn number(self) -> usize {
        self.0 as usize
    }
    pub fn nth(n: usize) -> Option<Who> {
        (n < HEROES.len()).then_some(Who(n as u8))
    }
    pub fn name(self) -> &'static str {
        HEROES[self.number()].name
    }
    pub fn named(name: &str) -> Option<Who> {
        Who::all().find(|who| who.name() == name)
    }
    /// For the menu: name, text and zone, a line for each.
    pub fn list() -> String {
        let line = |h: &Known| format!("{}\t{}\t{}", h.name, h.text, h.zone[1]);
        HEROES.iter().map(line).collect::<Vec<_>>().join("\n")
    }
    pub fn url(self) -> String {
        format!("./data/{}.wshero", self.name())
    }

    /// The hero of a zone, by the name of its file: `cratefall`, or `cratefall.travel`.
    pub fn of_zone(name: &str) -> Option<Who> {
        let zone = name.split('.').next().filter(|zone| !zone.is_empty())?;
        Who::all().find(|who| HEROES[who.number()].zone[0] == zone)
    }

    /// Somebody who has no file, for tests.
    #[cfg(test)]
    pub const fn made_up(n: u8) -> Who {
        Who(n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_zone_has_its_own_hero_or_none() {
        assert_eq!(Who::of_zone("cratefall.travel"), Some(Who::ROOK));
        assert_eq!(Who::of_zone("cratefall"), Some(Who::ROOK));
        assert_eq!(Who::of_zone("village.travel"), None);
        assert_eq!(Who::of_zone(""), None);
        assert_eq!(Who::default(), Who::SPIRIT);
        for who in Who::all() {
            assert_eq!(Who::named(who.name()), Some(who));
            assert_eq!(Who::nth(who.number()), Some(who));
            let zone = HEROES[who.number()].zone[0];
            assert_eq!(Who::of_zone(zone).is_none(), zone.is_empty());
            assert!(Who::of_zone(zone).is_none_or(|w| w == who), "{zone} twice");
        }
        assert_eq!(Who::nth(HEROES.len()), None);
    }

    #[test]
    fn the_menu_gets_a_line_for_each() {
        let list = Who::list();
        assert_eq!(list.lines().count(), HEROES.len());
        assert!(list.starts_with("spirit\tSpirit\t\nrook\tRook\tCratefall"));
    }
}
