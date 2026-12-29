//! What a zone's small files may hold. A zone can come from anybody, and its texts are put behind one another in the world's
//! own, each after a line `zone name`. So whoever puts them there asks here first. The page's readers leave out what they
//! don't know, so that an old page can read a newer file. This one refuses it: a text with a line `zone name` of its own would
//! speak for another zone.

use crate::looks::Look;
use hero::strict::is_hidden;

/// What one of these files may hold at most.
struct May {
    bytes: usize,
    lines: usize,
    /// Letters of a line.
    long: usize,
    /// All first words, but for the file's own name in line 1.
    words: &'static [&'static str],
}

fn may(what: &str) -> Option<May> {
    let of = |bytes, lines, long, words| Some(May { bytes, lines, long, words });
    match what {
        "traits" => of(20_000, 200, 400, &TRAITS),
        "winds" => of(200_000, 1_000, 8_000, &["stream", "lift", "blast", "lost", "hard", "deep", "dark", "ladder", "wall", "mount", "door"]),
        "water" => of(200_000, 5_000, 4_000, &["cell", "open", "row"]),
        "loose" => of(200_000, 500, 400, &["box", "drum", "at"]),
        "carries" => of(200_000, 500, 200_000, &["mover", "points", "sight-points", "faces", "sight-faces"]),
        // A line of roads for each width: ours have eight at most.
        "map" => of(20_000, 40, 8_000, &["colour", "wide", "roads", "road", "low", "step", "tops", "stands", "build"]),
        _ => None,
    }
}

/// Those from `shade` on are `Look::WORDS`.
const TRAITS: [&str; 38] = [
    "called", "hero", "mount", "field", "underfoot", "afar", "ground", "land", "steepest", "must", "view", "music", "inside", "menu", "phones", "trial", "shade", "back",
    "crowns", "wide", "frame", "shadows", "shadows_from", "even", "tall", "glow_from", "lens", "outside", "shafts", "below", "evening", "eye", "eye_halls", "contact",
    "beams", "air", "lamp_fade", "least",
];
/// The page takes the first such line of a zone and the engine the last, so there may be no two.
const ONCE: [&str; 8] = ["steepest", "called", "hero", "view", "music", "inside", "menu", "phones"];
/// What `Needs::read` knows of a field.
const FIELD: [&str; 6] = ["whole", "phone_reach", "phone_whole", "shapes", "phone_shapes", "dark"];

/// Cells of water in a zone: four bytes each for as long as it is open. Ours have 34,386 at most.
const CELLS: usize = 200_000;
/// Triangles that carry somebody or stop a look. Ours have 4,806 at most.
const TRIANGLES: usize = 20_000;
/// No number is larger in a zone's winds, waters, loose things and movers: 1 km in centimetres. What is made of finite numbers can still
/// be too large to be one, and then somebody is nowhere. Ours have 9,400 at most.
const FARTHEST: f32 = 100_000.0;
/// Metres as far as which a field of plants may stand whole: from one side of a zone to the other.
const WHOLE: f32 = 500.0;
/// Seconds of a loop of music, which a page may unpack as a whole. `LONGEST` in packages/sdk/src/music-file.ts is the same.
const LONGEST: f32 = 300.0;
/// Metres round the middle of an opening in the water: no wider one is drawn. See `brims` in crates/physics.
const OPENING: f32 = 32.0;

/// What is wrong with the text of a zone's `name.what`, in a sentence for its author.
pub fn fault(what: &str, text: &str) -> Option<String> {
    let Some(may) = may(what) else { return Some(format!("nobody knows what a .{what} is")) };
    if text.len() > may.bytes {
        return Some(format!("it has {} bytes, and {} are the most", text.len(), may.bytes));
    }
    // A browser and Rust don't cut lines at the same signs. Without any but the plain one they do. And a name shows all that is in it.
    if let Some(c) = text.chars().find(|c| is_hidden(*c)) {
        return Some(format!("it holds a hidden sign, {}: only plain text is allowed", c.escape_unicode()));
    }
    let lines = text.lines().count();
    if lines > may.lines {
        return Some(format!("it has {lines} lines, and {} are the most", may.lines));
    }
    let first = format!("{what} 1");
    if text.lines().next() != Some(&first) {
        return Some(format!("it doesn't begin with `{first}`"));
    }
    // The next zone's name would stand behind it, in the same line.
    if !text.ends_with('\n') {
        return Some("its last line has no end: it is cut off, or a line break is missing".into());
    }
    for (i, line) in text.lines().enumerate().skip(1) {
        if let Some(why) = fault_of_line(what, &may, line) {
            return Some(format!("line {}: {why}", i + 1));
        }
    }
    let over = |n: usize, most: usize, of: &str| (n > most).then(|| format!("it has {n} {of}, and {most} are the most"));
    let times = |word: &str| text.lines().skip(1).filter(|l| l.split(' ').next() == Some(word)).count();
    match what {
        "traits" => {
            let twice = ONCE.iter().find(|w| times(w) > 1).map(|w| format!("it says two things of its {w}"));
            twice.or_else(|| crate::traits::Traits::read(text).err())
        }
        "winds" => touch::Winds::read(text).err(),
        "loose" => touch::Loose::read(text).err(),
        "water" if times("cell") > 1 || times("open") > 1 => Some("it says two things of its cell, or of its opening".into()),
        "water" => match touch::Water::read(text) {
            Err(e) => Some(e),
            Ok(water) => over(water.cells(), CELLS, "cells of water"),
        },
        "carries" => {
            let faces = text.lines().filter(|l| l.contains("faces "));
            let many = faces.map(|l| l.split(' ').count().saturating_sub(3) / 3).sum();
            over(many, TRIANGLES, "triangles").or_else(|| touch::Carries::read(text).err())
        }
        // A map says each thing once, but for the roads of each width. Those, and which build it shows, are missing in older ones.
        _ => may.words.iter().filter(|w| **w != "road").find_map(|word| match times(word) {
            1 => None,
            0 if *word == "build" => None,
            0 => Some(format!("it says nothing of its {word}")),
            _ => Some(format!("it says two things of its {word}")),
        }),
    }
}

fn fault_of_line(what: &str, may: &May, line: &str) -> Option<String> {
    if line.len() > may.long {
        return Some(format!("it has {} letters, and {} are the most", line.len(), may.long));
    }
    if line.trim().is_empty() {
        return None;
    }
    let mut words = line.split(' ');
    let word = words.next().unwrap_or_default();
    if !may.words.contains(&word) {
        return Some(format!("`{}` is no word of a .{what}. It knows: {}", short(word), may.words.join(", ")));
    }
    let rest: Vec<&str> = words.collect();
    // `1.5*20` is twenty times the same.
    let far = |w: &&&str| number(w.split('*').next().unwrap_or_default()).is_some_and(|n| n.abs() > FARTHEST);
    if !["traits", "map"].contains(&what)
        && let Some(far) = rest.iter().find(far)
    {
        return Some(format!("`{}` is too large a number: {FARTHEST} is the most", short(far)));
    }
    let is_right = match what {
        "traits" => is_trait(word, &rest),
        "map" => is_of_map(word, &rest),
        "water" if word == "open" => numbers(&rest).is_some_and(|n| n.len() == 3 && n[2] > 0.0 && n[2] <= OPENING),
        // Which places in the zone's file draw it finds out whoever takes the zone: more numbers would be believed.
        "loose" if word == "at" => rest.len() == 8,
        // Its round in seconds, which the clock is divided by.
        "carries" if word == "mover" => rest.get(1).and_then(|n| number(n)).is_some_and(|n| n > 0.0),
        _ => true,
    };
    (!is_right).then(|| format!("`{word}` has something wrong behind it: {}", short(&rest.join(" "))))
}

fn short(word: &str) -> String {
    word.chars().take(30).collect()
}

fn number(word: &str) -> Option<f32> {
    word.parse().ok().filter(|n: &f32| n.is_finite())
}

/// None if one of them is no number.
fn numbers(words: &[&str]) -> Option<Vec<f32>> {
    words.iter().map(|w| number(w)).collect()
}

/// A hero's file has this name and lies beside all others.
fn is_name(word: &str) -> bool {
    word.len() <= 32
        && word.starts_with(|c: char| c.is_ascii_lowercase())
        && word.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// What `Traits::read` leaves to the page, and names. The rest it looks at itself.
fn is_trait(word: &str, rest: &[&str]) -> bool {
    let numbers = numbers(rest).unwrap_or_default();
    let letters = rest.concat().chars().count();
    match (word, rest) {
        ("called" | "inside", _) => (1..=60).contains(&letters),
        ("hero", [name, ..]) => is_name(name) && letters <= 90,
        ("hero", []) => false,
        ("view", _) => numbers.len() == 5 && numbers.iter().all(|n| n.abs() <= FARTHEST),
        ("menu", _) => matches!(rest, ["early" | "none"]),
        // Pools of phones: a name that nobody has shuts the zone for all of them, and that is written `none`.
        ("phones", _) => rest == ["none"] || (1..=8).contains(&rest.len()) && rest.iter().all(|n| is_name(n) && *n != "none"),
        ("field", [_, _, needs @ ..]) => needs.chunks(2).all(|pair| match pair {
            ["whole" | "phone_reach" | "phone_whole", n] => number(n).is_some_and(|n| n <= WHOLE),
            [what, _] => FIELD.contains(what),
            _ => false,
        }),
        ("music", _) => numbers.len() == 1 && (1.0..=LONGEST).contains(&numbers[0]),
        ("trial", [what, rest @ ..]) => Look::WORDS.contains(what) && Look::default().read(what, rest).is_some(),
        ("trial", []) => false,
        ("afar" | "ground", _) => rest == ["low"],
        ("land", _) => rest == ["coarse"],
        ("steepest", _) => numbers.len() == 1 && rest.len() == 1 && crate::traits::STEEPEST.contains(&numbers[0]),
        _ => true,
    }
}

/// The page hands these to its canvas as they are.
fn is_of_map(word: &str, rest: &[&str]) -> bool {
    let all = rest.join(" ");
    let is_number = |from: f32, to: f32| number(&all).is_some_and(|n| (from..=to).contains(&n));
    // A dot is a place with nothing there, of a zone that is smaller than its cell for example.
    let is_digits = |n: usize| all.len() == n && all.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
    match word {
        "colour" => all.len() == 7 && all.starts_with('#') && all.bytes().skip(1).all(|b| b.is_ascii_hexdigit()),
        "wide" => is_number(0.0, 100.0),
        "low" => is_number(-10_000.0, 10_000.0),
        "step" => is_number(0.0, 1_000.0),
        "roads" => is_way(&all),
        // How wide they are, in metres, and where they go.
        "road" => {
            let (wide, way) = all.split_once(' ').unwrap_or_default();
            number(wide).is_some_and(|w| w > 0.0 && w <= 100.0) && way.starts_with('M') && is_way(way)
        }
        "tops" => is_digits(1024),
        // Which build it shows: `buildOf` in packages/sdk.
        "build" => all.len() == 16 && all.bytes().all(|b| b.is_ascii_hexdigit()),
        _ => is_digits(2048),
    }
}

/// Lines for a `Path2D`: from place to place in whole metres.
fn is_way(way: &str) -> bool {
    way.bytes().all(|b| b"ML- ".contains(&b) || b.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map() -> String {
        let head = "map 1\ncolour #75756d\nwide 13\nroads M0 -250L0 0\nroad 13 M0 -250L0 -40\nroad 6 M0 -40L0 0\nlow -230\nstep 7.57\n";
        format!("{head}tops {}\nstands {}\nbuild 5dca4c9c1ab1a676\n", "f.".repeat(512), "b_..".repeat(512))
    }

    fn good() -> [(&'static str, String); 6] {
        let traits = "traits 1\ncalled An Old Mill\nhero miller The Miller\nshade 2\ntrial frame 0.2 0.3\nview 1 2 3 0.5 -0.1\nmusic 96.5\n\
            inside in the mill\nfield 7 moss whole 45 phone_reach 0 shapes 2 phone_shapes 1 dark ed9ad4e3\nunderfoot mill_ground\n\
            afar low\nground low\nland coarse\nsteepest 42\nshadows_from 280\nmust shade hides\nmenu early\nphones none\n\
            mount dragon like ship\nmount dragon speed 14 9\nshafts 1.3\nbelow 1\nevening 0.4\nleast 0.55\ntall 1\nglow_from 3.432\nlens 1 0.057 0.516 1.5\noutside 0.45\n\
            eye 0.42 0 0.66 0.16 0.24 1.7 1.5 3\neye_halls 0.1 0.3 0.8 0.1 0.3 1.4\ncontact 0.8\nlamp_fade 1.6\nbeams 1.3 1 0.815 0.51 44 14 34\nair 1 1 0.5 0\n";
        [
            ("traits", traits.into()),
            ("winds", "winds 1\nmount elk 1 0 0 0\ndeep pit -300\nlost well 1 2 3 4 5\n".into()),
            ("water", "water 1\ncell 2\nopen 140 -145 32\nrow -19 -120 -80 -1.25*12 3\n".into()),
            ("loose", "loose 1\nbox crate 0.5 0.5 0.5 0 0.5 0 40\nat 1 2 3 0 0 0 1 0.8\n".into()),
            ("carries", "carries 1\nmover wheel 10 1 2 3\npoints 0 0 0 100 0 0 0 0 100\nfaces wood 1 0 1 2\n".into()),
            ("map", map()),
        ]
    }

    #[test]
    fn what_a_zone_says_of_itself_passes() {
        for (what, text) in good() {
            assert_eq!(fault(what, &text), None, ".{what}");
        }
    }

    /// Wherever such a line stands, what follows it would be another zone's.
    #[test]
    fn no_zone_speaks_for_another() {
        for (what, text) in good() {
            for line in ["zone village", "zone village ", " zone village", "zone\u{a0}village", "zone\tvillage", "Zone village"] {
                assert!(fault(what, &format!("{text}{line}\n{text}")).is_some(), ".{what} {line:?}");
                assert!(fault(what, &format!("{line}\n{text}")).is_some(), ".{what} {line:?} first");
            }
            for sign in ["\r", "\u{2028}", "\u{b}", "\u{85}", "\0", "\u{202e}", "\u{2066}", "\u{200b}"] {
                let why = fault(what, &format!("{text}{sign}zone village\n")).unwrap();
                assert!(why.contains("hidden sign"), ".{what} {sign:?}: {why}");
            }
            assert!(fault(what, text.trim_end()).unwrap().contains("no end"), ".{what} would swallow the next zone");
            for more in [&format!("{what} 1")[..], "loose 1\nzone village", "home village", "world 1"] {
                assert!(fault(what, &format!("{text}{more}\n")).is_some(), ".{what} {more:?}");
            }
        }
        let why = fault("winds", "winds 1\nzone village\nwinds 1\n").unwrap();
        assert!(why.starts_with("line 2: `zone` is no word of a .winds. It knows: stream, "), "{why}");
    }

    #[test]
    fn all_words_of_a_look_may_be_said() {
        assert_eq!(TRAITS[16..], Look::WORDS);
        for word in Look::WORDS {
            assert_eq!(Look::default().read(word, &["x"]), None, "{word} isn't read");
        }
    }

    #[test]
    fn there_is_a_most_of_everything() {
        for (what, text) in good() {
            let May { bytes, lines, .. } = may(what).unwrap();
            assert!(fault(what, &format!("{text}{}", " ".repeat(bytes))).unwrap().contains("bytes"), ".{what}");
            assert!(fault(what, &format!("{text}{}", "\n".repeat(lines))).unwrap().contains("lines"), ".{what}");
        }
        let water = format!("water 1\ncell 1\n{}", "row 0 0 0 1*4096\n".repeat(50));
        assert_eq!(fault("water", &water).unwrap(), "it has 204800 cells of water, and 200000 are the most");
        let line = format!("faces wood 1{}\n", " 0 1 2".repeat(11_000));
        let carries = format!("carries 1\nmover a 1 0 0 0\npoints 0 0 0 1 0 0 0 0 1\n{line}{line}");
        assert_eq!(fault("carries", &carries).unwrap(), "it has 22000 triangles, and 20000 are the most");
    }

    /// Each line stands behind a good file. Of the water, which says some things once, the lines that begin alike go.
    #[test]
    fn odd_numbers_and_files_that_are_cut_off_are_refused() {
        for (what, line) in [
            ("winds", "deep pit inf"), ("winds", "deep pit NaN"), ("winds", "deep pit"), ("winds", "deep pit 1e9"), ("winds", "lost well 1 2 3 4"),
            ("winds", "stream a 1 1 1 1 1 0 0 0 0 1e30 0 0"), ("winds", "lift a 0 0 0 9 -1 5"), ("winds", "door a 0 0 0 0 0 0 0 0 1"), ("winds", "ladder a 0 0 0"),
            ("water", "open 1 2"), ("water", "open 1 2 0"), ("water", "open 1 2 33"), ("water", "open 1 inf 3"), ("water", "cell 0"), ("water", "cell NaN"),
            ("water", "row 0 0"), ("water", "row 0 0 inf 1"), ("water", "row 0 0 0 1*x"), ("water", "row 0 0 0 1*5000"), ("water", "row 0 0 0 1e9*2"),
            ("water", "row 0 0 0 1*18446744073709551615"),
            ("loose", "box a 0.5 0.5 0.5 0 0 0"), ("loose", "box a 0.5 0.5 inf 0 0 0 1"), ("loose", "drum a 0.5 0.5 0 0 0 -1"), ("loose", "at 1 2 3 0 0 0 9 1"),
            ("loose", "at 1 2 3 0 0 0 1 1e9"), ("loose", "at 1 2 3 0 0 0 1 1 5 640 3"), ("loose", "at 1 2 3 0 0 0"),
            ("carries", "mover a 0 1 2 3"), ("carries", "mover a inf 1 2 3"), ("carries", "mover a 10 1 2"), ("carries", "points 0 0"), ("carries", "points 0 0 1e9"),
            ("carries", "faces wood 1 0 1 3"), ("carries", "faces wood 1 0 1"), ("carries", "faces wood 1 0 1 -1"), ("carries", "sight-faces wood 1 0 1 99"),
        ] {
            let alike = |l: &&str| what == "water" && l.split(' ').next() == line.split(' ').next();
            let good = good().into_iter().find(|g| g.0 == what).unwrap().1;
            let good: String = good.lines().filter(|l| !alike(l)).map(|l| format!("{l}\n")).collect();
            assert!(fault(what, &format!("{good}{line}\n")).is_some(), ".{what} {line}");
        }
        // Wherever it breaks off: in the middle of a line, for a line break is the last thing of each.
        for (what, text) in good() {
            for end in (0..text.len()).filter(|e| !text[..*e].ends_with('\n')) {
                assert!(fault(what, &text[..end]).is_some(), ".{what} up to {end}");
            }
        }
    }

    #[test]
    fn what_only_the_page_reads_is_looked_at_too() {
        let traits = [
            "view 1 2 3 4", "view 1 2 3 4 inf", "music inf", "music 0", "music 1 2", "music 300.5", "called The \u{202e}lliM", "hero ../../boat Boat", "hero", "called", "trial",
            "trial hero x X", "trial shade 7", "shade NaN", "view 1 2 3 4 1e9", "menu", "menu late", "menu early none", "phones", "phones none iphone",
            "phones iphone <b>", "field 7 moss singing 3", "field 7 moss whole 9000", "field 7 moss whole NaN", "field 7 moss phone_reach", "outside 2",
            "afar", "afar high", "ground low low", "land", "land fine", "shadows_from 50",
            "lens 1 0.057", "eye 0.1 0 0.66 0.2 0 1.7 1 1", "eye 1", "eye_halls 1 1", "contact 2.1", "lamp_fade 0.5", "lamp_fade 3", "beams 1.3 1 1 1 44 34 14", "beams 9 1 1 1 44 14 34", "air 1 1 1", "air 1 0 0 1", "mount dragon like ship\nmount dragon speed 9 14", "called A\ncalled B", "hero elf Elf\nhero cook Cook", "menu early\nmenu none",
        ];
        for odd in traits {
            assert!(fault("traits", &format!("traits 1\n{odd}\n")).is_some(), "{odd}");
        }
        let maps = [
            ("#75756d", "red"), ("#75756d", "#7575é"), ("wide 13", "wide inf"), ("L0 0", "A9 9"), ("7.57", "7,57"), ("low -230\n", ""),
            ("low -230\nstep 7.57", "low -230\nlow 1"), ("tops f", "tops <"), ("tops f", "tops "), ("build 5dca", "build 5d<a"), ("build 5dca", "build 5"),
            ("road 13 M", "road M"), ("road 13", "road 0"), ("road 13", "road 1e9"), ("road 13", "road inf"), ("road 13 M0", "road 13 A0"), ("road 13 M0 -250L0 -40", "road 13"),
        ];
        for (from, to) in maps {
            assert!(fault("map", &map().replacen(from, to, 1)).is_some(), "{to}");
        }
        assert_eq!(fault("map", &map().replace("build 5dca4c9c1ab1a676\n", "")), None, "older ones don't say it");
        let older: String = map().lines().filter(|l| !l.starts_with("road ")).map(|l| format!("{l}\n")).collect();
        assert_eq!(fault("map", &older), None, "older ones have one width");
        assert_eq!(fault("wslife", "").unwrap(), "nobody knows what a .wslife is");
    }
}
