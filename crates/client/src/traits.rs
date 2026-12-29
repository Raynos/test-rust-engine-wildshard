//! What each zone says of itself beside its shapes, `name.traits` beside a zone's file: how its light and picture are
//! finished. `packages/sdk/src/traits.ts` writes it out of the zone's TypeScript, `tables` puts those of all zones into
//! the world's own, and the page asks for that at the start, since the first picture needs it. The engine knows no zone
//! by name: whoever isn't in there gets what every zone gets.

use crate::looks::Looks;
use crate::plants::Needs;
use crate::steeds::Own;

/// Degrees that a zone may say for `Traits::steepest`. Below that its own stairs and ramps would hold nobody, and above it a wall is a way.
pub const STEEPEST: std::ops::RangeInclusive<f32> = 30.0..=70.0;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Traits {
    /// What people call it.
    pub called: String,
    /// Who lives there.
    pub hero: Option<Lives>,
    pub looks: Looks,
    /// What its fields of plants need, each by `FieldRow::seed`.
    pub fields: Vec<(u32, Needs)>,
    /// The shaders that its ground wears, by name: `Facts::stand_on`.
    pub underfoot: Vec<String>,
    /// Low graphics make its looks that keep their picture far away too: `Facts::afar_in_low`.
    pub afar_in_low: bool,
    /// Low graphics draw its ground with its own shader: a wet street that mirrors its lamps. Painted, it has none of them.
    pub ground_in_low: bool,
    /// Phones draw no more of it than before their pages lay in pieces: finer land takes time where a wood stands on it.
    pub coarse_on_phones: bool,
    /// The steepest ground that one walks on there, in degrees. `None`: 50, as everywhere.
    pub steepest: Option<f32>,
    /// What its files must hold, since without it nothing on the screen would say what is wrong. Only tools ask.
    pub must: Vec<String>,
    /// The mounts that it brings.
    pub mounts: Vec<Own>,
    pub card: Card,
}

/// What a menu and a map say of a zone. The engine asks for none of it, and what can't be read isn't there.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Card {
    /// A good place to be: metres in the zone, then the way one looks there.
    pub view: Option<[f64; 5]>,
    /// Where one is there, as in "on the island".
    pub inside: Option<String>,
    /// Seconds of its loop of music.
    pub music: Option<f64>,
    /// How the menu shows it, if not like any other: `early`, or `none` for no card.
    pub menu: Option<String>,
}
impl Card {
    /// Whether the line was one of these.
    fn read(&mut self, what: &str, rest: &[&str]) -> bool {
        let all = rest.join(" ");
        match what {
            "view" => self.view = rest.iter().map_while(|n| n.parse().ok()).collect::<Vec<f64>>().try_into().ok(),
            "inside" => self.inside = Some(all),
            "music" => self.music = all.parse().ok(),
            "menu" => self.menu = Some(all),
            _ => return false,
        }
        true
    }
}

/// The hero of a zone: their file is `name.wshero`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lives {
    pub name: String,
    /// In the menu.
    pub text: String,
}

/// Those of all zones, and whom one can be in their world.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Told {
    /// `net::heroes::names`: the places in here are what pages tell each other.
    pub heroes: Vec<String>,
    /// `net::heroes::mounts`, and the same goes for their places.
    pub mounts: Vec<String>,
    /// The zone where people meet.
    pub home: Option<String>,
    /// `net::heroes::grid`: page and server must have the same.
    pub grid: Option<String>,
    /// Seconds of the loop of music for the roads.
    pub roads: Option<f64>,
    pub zones: Vec<(String, Traits)>,
}

impl Traits {
    /// The text of one zone. Its first line is `traits 1`, and then each says one thing, in any order. A word that this
    /// version doesn't know is left out, so that a later one can say more.
    /// - `shade n`: how things in the shade are lit, `Look::shade`
    /// - `back share`, `crowns share`, `wide strength`, `outside share`, `shafts strength`, `contact strength`, `frame dark from`: the numbers of `Look`
    /// - `shadows 1`, `even 1`, `tall 1`: `Look::shadows`, `Look::even` and `Look::tall`
    /// - `shadows_from metres`, `lamp_fade power`: `Look::shadows_from` and `Look::lamp_fade`
    /// - `least part`: `Look::least`
    /// - `glow_from brightness`, `lens exposure key share most`: `Look::glow_from` and `Look::lens`
    /// - `beams strength red green blue reach from to`: `Look::beams`, or `beams 0`
    /// - `air far light mist clouds`: `Look::air`
    /// - `eye above top to below top to up down`, `eye_halls above top to below top to`: `Look::eye`, or `eye 0` for none in a trial
    /// - `called What People Say`, `hero name What The Menu Says`
    /// - `field seed name` and then any of `whole metres`, `phone_reach metres`, `phone_whole metres`, `shapes count`,
    ///   `phone_shapes count`, `dark hexadecimal`: see `Needs`
    /// - `menu early` or `menu none`, `view x y z yaw pitch`, `inside words`, `music seconds`: see `Card`. Only the menus and maps ask,
    ///   `web/menu.js` and `lands.rs` in crates/app
    /// - `phones none`, or `phones iphone phone`, the pools of phones that carry it: only `web/menu.js` asks
    /// - `underfoot shader shader`: see `underfoot`
    /// - `afar low`: see `afar_in_low`
    /// - `ground low`: see `ground_in_low`
    /// - `land coarse`: see `coarse_on_phones`
    /// - `steepest degrees`: see `steepest`
    /// - `must shade hides`: see `must`
    /// - `mount name like horse`, and then `mount name word numbers` for what is different: see `Own::hears`
    /// - `trial ...`: one of these that shows only with `?looks=1`
    pub fn read(text: &str) -> Result<Traits, String> {
        let mut lines = text.lines();
        if lines.next().map(str::trim) != Some("traits 1") {
            return Err("it doesn't begin with `traits 1`".into());
        }
        let mut all = Traits::default();
        let mut trials = Vec::new();
        for line in lines {
            let mut words: Vec<&str> = line.split_whitespace().collect();
            if words.first() == Some(&"zone") {
                return Err(format!("`{}` would begin the text of another zone", line.trim()));
            }
            let is_trial = words.first() == Some(&"trial");
            if is_trial {
                words.remove(0);
            }
            let Some((what, rest)) = words.split_first() else { continue };
            match (*what, rest) {
                ("called", rest) => {
                    all.called = rest.join(" ");
                    continue;
                }
                ("underfoot", names) => {
                    all.underfoot.extend(names.iter().map(|w| w.to_string()));
                    continue;
                }
                ("afar", ["low"]) => {
                    all.afar_in_low = true;
                    continue;
                }
                ("ground", ["low"]) => {
                    all.ground_in_low = true;
                    continue;
                }
                ("land", ["coarse"]) => {
                    all.coarse_on_phones = true;
                    continue;
                }
                ("steepest", said) => {
                    let own = numbers::<1>(said).map(|[d]| d).filter(|d| STEEPEST.contains(d));
                    all.steepest = Some(own.ok_or_else(|| format!("odd line: {line}"))?);
                    continue;
                }
                ("must", what) => {
                    all.must.extend(what.iter().map(|w| w.to_string()));
                    continue;
                }
                ("field", [seed, _, needs @ ..]) => {
                    let own = seed.parse().ok().zip(Needs::read(needs));
                    all.fields.push(own.ok_or_else(|| format!("odd line: {line}"))?);
                    continue;
                }
                ("mount", [name, says @ ..]) => {
                    Own::hears(&mut all.mounts, name, says).map_err(|e| format!("odd line: {line}: {e}"))?;
                    continue;
                }
                ("hero", [name, text @ ..]) => {
                    all.hero = Some(Lives { name: name.to_string(), text: text.join(" ") });
                    continue;
                }
                _ => {}
            }
            if is_trial {
                trials.push((line, words));
                continue;
            }
            if all.card.read(what, rest) {
                continue;
            }
            all.looks.own.read(what, rest).ok_or_else(|| format!("odd line: {line}"))?;
        }
        // On top of all that is its own, wherever that stands.
        all.looks.trial = all.looks.own;
        for (line, words) in trials {
            all.looks.trial.read(words[0], &words[1..]).ok_or_else(|| format!("odd line: {line}"))?;
        }
        Ok(all)
    }
}

impl Told {
    /// Those of all zones in one file: `zone name` before each, and then its own text. A world has a head before them,
    /// see `net::heroes`; single zones have none.
    pub fn read(text: &str) -> Result<Told, String> {
        let [heroes, mounts] = [net::heroes::names(text), net::heroes::mounts(text)].map(|l| l.into_iter().map(String::from).collect());
        let [home, grid] = [net::heroes::home(text), net::heroes::grid(text)].map(|l| l.map(String::from));
        let at = if text.starts_with("zone ") { Some(0) } else { text.find("\nzone ").map(|at| at + 1) };
        let head = &text[..at.unwrap_or(text.len())];
        let roads = head.lines().find_map(|l| l.strip_prefix("music roads ")?.trim().parse().ok());
        if !head.trim().is_empty() && head.lines().next() != Some("world 1") {
            return Err("it doesn't begin with `world 1` or a zone".into());
        }
        let Some(first) = at.and_then(|at| text[at..].strip_prefix("zone ")) else {
            return Ok(Told { heroes, mounts, home, grid, roads, zones: Vec::new() });
        };
        let one = |part: &str| {
            let (name, own) = part.split_once('\n').unwrap_or((part, ""));
            let name = name.trim().to_string();
            let own = Traits::read(own).map_err(|e| format!("{name}: {e}"))?;
            Ok((name, own))
        };
        let zones = first.split("\nzone ").map(one).collect::<Result<_, String>>()?;
        Ok(Told { heroes, mounts, home, grid, roads, zones })
    }
}

/// So many numbers, all of them real ones.
pub fn numbers<const N: usize>(words: &[&str]) -> Option<[f32; N]> {
    let all: Vec<f32> = words.iter().map(|w| w.parse().ok()).collect::<Option<_>>()?;
    all.iter().all(|n| n.is_finite()).then_some(())?;
    all.try_into().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::looks::Look;
    use gpu::rows::Lens;

    #[test]
    fn a_zone_says_how_its_light_is_finished() {
        let said = "traits 1\nshade 2\nback 0.75\nshadows 1\ntall 1\nglow_from 3.432\nlens 1 0.057 0.516 1.5\ncrowns 0.8\neven 1\nwide 1.4\noutside 0.45\nshafts 1.3\ncontact 0.8\nbelow 1\nevening 0.4\nleast 0.55\nframe 0.246 0\ntrial frame 0.18 0.3\n";
        let looks = Traits::read(said).unwrap().looks;
        let lens = Some(Lens { exposure: 1.0, key: 0.057, share: 0.516, most: 1.5 });
        let own = Look { shade: 2.0, back: 0.75, shadows: true, tall: true, glow_from: 3.432, lens, crowns: 0.8, even: true, wide: 1.4, outside: 0.45, shafts: 1.3, contact: 0.8, below: true, evening: 0.4, least: 0.55, frame: [0.246, 0.0], ..Look::default() };
        assert_eq!(looks.own, own);
        assert_eq!(looks.trial, Look { frame: [0.18, 0.3], ..own });
        let off = Traits::read("traits 1\ntrial wide 0\ntrial lens 0\nwide 1.4\nlens 1 0.057 0.516 1.5\n").unwrap().looks;
        assert_eq!((off.own.wide, off.trial), (1.4, Look::default()), "a trial can switch something off");
    }

    #[test]
    fn a_field_says_what_it_needs() {
        let said = "traits 1\nfield 2026 grass whole 45 dark ed9ad4e3\nfield 7 blue-bells shapes 2 singing 3\n";
        let grass = Needs { whole: Some(45.0), dark: 0xed9a_d4e3, ..Needs::default() };
        let bells = Needs { shapes: 2, ..Needs::default() };
        assert_eq!(Traits::read(said).unwrap().fields, [(2026, grass), (7, bells)]);
        for odd in ["x grass", "1 grass whole", "1 grass whole x", "1 grass dark z", "1 grass shapes -1"] {
            assert!(Traits::read(&format!("traits 1\nfield {odd}\n")).is_err(), "{odd}");
        }
    }

    #[test]
    fn a_zone_says_what_its_ground_wears() {
        let said = Traits::read("traits 1\nunderfoot mill_ground bog\n").unwrap();
        assert_eq!(said.underfoot, ["mill_ground", "bog"]);
        assert!(!said.afar_in_low && Traits::read("traits 1\nafar low\n").unwrap().afar_in_low);
        assert!(!said.coarse_on_phones && Traits::read("traits 1\nland coarse\n").unwrap().coarse_on_phones);
        assert_eq!((said.steepest, Traits::read("traits 1\nsteepest 38.5\n").unwrap().steepest), (None, Some(38.5)));
        for odd in ["29", "71", "x", "NaN", "", "40 50"] {
            assert!(Traits::read(&format!("traits 1\nsteepest {odd}\n")).is_err(), "{odd}");
        }
        assert!(!said.ground_in_low && Traits::read("traits 1\nground low\n").unwrap().ground_in_low);
        // What only menus and maps ask for changes nothing else, and an odd one there spoils nothing.
        let card = Card { view: Some([1.0, 2.0, 3.0, 0.5, -0.1]), inside: Some("in the mill".into()), music: Some(120.0), menu: None };
        let more = "traits 1\nview 1 2 3 0.5 -0.1\nmusic 120\ninside in the mill\n";
        assert_eq!(Traits::read(more), Ok(Traits { card, ..Traits::default() }));
        assert_eq!(Traits::read("traits 1\nview 1 2\nmusic loud\n"), Ok(Traits::default()));
    }

    #[test]
    fn a_word_of_a_later_version_spoils_nothing_and_an_odd_number_does() {
        let said = "traits 1\nsinging loud 7\n\ntrial dancing\nback 0.5\n";
        assert_eq!(Traits::read(said).unwrap().looks.own.back, 0.5);
        for odd in ["back", "back x", "back 1 2", "frame 1", "shade NaN", "outside 0", "outside 1.5", "lens 1 0.057", "lens 1 0 1 1", "glow_from -1", "evening 0.01", "evening 2", "least 0.4", "least 0.8"] {
            assert!(Traits::read(&format!("traits 1\n{odd}\n")).is_err(), "{odd}");
        }
        assert!(Traits::read("winds 1\n").is_err());
        // Every other word that nobody knows is left out. This one would speak for a neighbour once all are one text.
        for zone in ["zone village", " zone  village", "zone\tvillage"] {
            let said = Traits::read(&format!("traits 1\ncalled Mill\n{zone}\ntraits 1\nshade 2\n"));
            assert!(said.unwrap_err().contains("another zone"), "{zone}");
        }
        assert_eq!(Traits::read("traits 1\ncalled The Zone\n").unwrap().called, "The Zone");
    }

    #[test]
    fn a_world_has_those_of_all_its_zones() {
        let zones = "zone a\ntraits 1\nback 0.5\ncalled An  A\nhero elf Wood Elf\nzone b-c\ntraits 1\n";
        let all = Told::read(zones).unwrap();
        assert!(all.heroes.is_empty());
        let a = &all.zones[0].1;
        let elf = Lives { name: "elf".into(), text: "Wood Elf".into() };
        assert_eq!((&a.called[..], a.hero.clone()), ("An A", Some(elf)));
        let headed = Told::read(&format!("world 1\nhome a\nhero spirit\nhero elf\n{zones}")).unwrap();
        assert_eq!(headed.home.as_deref(), Some("a"));
        assert_eq!((headed.heroes, &headed.zones), (vec!["spirit".to_string(), "elf".into()], &all.zones));
        assert_eq!(all.zones.iter().map(|a| (&a.0[..], a.1.looks.own.back)).collect::<Vec<_>>(), [("a", 0.5), ("b-c", 0.0)]);
        assert_eq!(Told::read(""), Ok(Told::default()));
        assert!(Told::read("traits 1\n").is_err());
        assert!(Told::read("zone a\ntraits 1\nback x\n").unwrap_err().starts_with("a: "));
    }

    /// A zone is what its files say. What it is called and where it stands in the list changes nothing for it, nor for anybody else.
    #[test]
    fn another_name_or_another_order_changes_nothing() {
        let own = [
            "traits 1\ncalled One\nhero elf Elf\nshade 2\nshadows 1\nframe 0.2 0.1\nmust shade\n",
            "traits 1\ncalled Two\nhero cook Cook\nback 0.75\nfield 7 moss whole 45 shapes 1 dark ff84a0ae\n",
            "traits 1\ntrial shade 1\nwide 1.4\n",
        ];
        let world = |list: &[(&str, usize)]| {
            let zones = list.iter().map(|(name, i)| format!("zone {name}\n{}", own[*i]));
            Told::read(&format!("world 1\nhero spirit\nhero elf\nhero cook\n{}", zones.collect::<String>())).unwrap()
        };
        let was = world(&[("wood", 0), ("isle", 1), ("town", 2)]);
        // Names that begin or end as another's, and words the engine used to look for.
        let is = world(&[("four-wood", 2), ("village", 0), ("wood.new", 1)]);
        assert_eq!(was.heroes, is.heroes);
        for (i, name, new) in [(0, "wood", "village"), (1, "isle", "wood.new"), (2, "town", "four-wood")] {
            let of = |told: &Told, name: &str| told.zones.iter().find(|z| z.0 == name).unwrap().1.clone();
            assert_eq!(of(&was, name), of(&is, new));
            assert_eq!(of(&was, name), Traits::read(own[i]).unwrap());
        }
    }
}
