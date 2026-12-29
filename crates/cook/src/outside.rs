//! `cook people <file.wslife> [file.wsvoice]`: whether the people of a zone from outside may stand in the world. A page reads such a
//! file as strictly as it can, and everything in it is there then. Here it is also not too much, its shader ends, and its texts say
//! only what a text may say.

use crate::browsers::pipelines;
use crate::steps::{self, Cost, Stands};
use crate::wspack::Result;
use format::life::{Life, Shown};
use format::voice::Voices;
use hero::strict::is_hidden;

/// The most of each, for one zone, and the most that any of ours has.
const ACTORS: [usize; 2] = [160, 103];
const MOVES: [usize; 2] = [300, 205];
const PAGES: usize = 2_000;
/// Bytes of one word or one page of a talk.
const WORD: usize = 1_200;
/// Pixels along a side of the picture on the bodies.
const SIDE: u32 = 4_096;
/// What the shading of a body may cost in a pixel, and what ours cost at most.
const SHADING: [Cost; 2] = [Cost { steps: 5_000, reads: 24 }, Cost { steps: 3_733, reads: 17 }];
/// More faults of one file than this help nobody.
const FAULTS: usize = 30;

/// What was found, each a sentence for whoever made the files.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Looked {
    /// What is in them.
    pub is: String,
    /// What the `.wslife` is refused for, and then what the `.wsvoice` is.
    pub faults: [Vec<String>; 2],
    /// What is allowed, and dearer than any of ours.
    pub dear: Vec<String>,
}

impl Looked {
    pub fn may_come(&self) -> bool {
        self.faults.iter().all(Vec::is_empty)
    }
}

/// Looks at all of both files, not only as far as the first fault. Only what can't be read at all ends it.
pub fn people(life: &[u8], voice: Option<&[u8]>) -> Looked {
    let mut looked = Looked::default();
    let read = Life::read(life).map_err(|e| looked.faults[0].push(e.to_string())).ok();
    let (life, shown) = read.unzip();
    if let (Some(life), Some(shown)) = (&life, &shown) {
        looked.is = who(life, shown, &mut looked.faults[0], &mut looked.dear);
    }
    if let Some(file) = voice {
        match voices(file, life.as_ref()) {
            Ok(seconds) => looked.is += &format!("; {seconds} s spoken"),
            Err(e) => looked.faults[1].push(e),
        }
    }
    for faults in &mut looked.faults {
        let more = faults.len().saturating_sub(FAULTS);
        faults.truncate(FAULTS);
        if more > 0 {
            faults.push(format!("and {more} faults more"));
        }
    }
    looked
}

fn who(life: &Life, shown: &Shown, faults: &mut Vec<String>, dear: &mut Vec<String>) -> String {
    for (what, has, [most, ours]) in [
        ("people and animals", life.actors.len(), ACTORS),
        ("movements", life.moves.len(), MOVES),
        ("pages of talk", life.pages.len(), [PAGES, PAGES]),
    ] {
        if has > most {
            faults.push(format!("it has {has} {what}, and {most} are the most"));
        } else if has > ours {
            dear.push(format!("it has {has} {what}, and no zone of ours has more than {ours}"));
        }
    }
    let of_actors = life.actors.iter().flat_map(|a| [a.id, a.name, a.role]).chain(life.manners.iter().map(|m| m.word));
    let of_pages = life.pages.iter().flat_map(|p| [p.says, p.sound, p.by]);
    let mut had = std::collections::HashSet::new();
    for w in of_actors.chain(of_pages).chain(life.answers.iter().map(|a| a.says)) {
        let word = life.word(w);
        if had.insert(word) {
            faults.extend(text(word).err());
        }
    }
    faults.extend(look_of_box(&life.theme).err());
    match hero::strict::webp_size(&shown.picture) {
        // A page always reads one. The kit writes a small white one for bodies that have colours alone.
        None => faults.push("the picture on its bodies is missing or no WebP".into()),
        Some([w, h]) if w.max(h) > SIDE => faults.push(format!("the picture on its bodies is {w} x {h}, and {SIDE} is the longest side")),
        Some(_) => {}
    }
    let shading = match shading(&shown.code) {
        Ok(cost) => {
            let ours = SHADING[1];
            if cost.steps > ours.steps || cost.reads > ours.reads {
                dear.push(format!("the shading of its bodies takes {} steps and {} looks into its picture, and none of ours more than {} and {}", cost.steps, cost.reads, ours.steps, ours.reads));
            }
            format!("the shading takes {} steps and {} looks into its picture", cost.steps, cost.reads)
        }
        Err(e) => {
            faults.push(format!("the shading of its bodies: {e}"));
            "the shading can't be used".into()
        }
    };
    format!("{} people and animals, {} movements, {} pages of talk; {shading}", life.actors.len(), life.moves.len(), life.pages.len())
}

/// What the shading of bodies costs, if it ends, keeps to itself and a browser takes it.
fn shading(own: &str) -> Result<Cost> {
    steps::is_plain(own)?;
    let code = gpu::bodies::code(own);
    let cost = steps::of(&code, own, &["body_look"], Stands::Alone)?.first().copied().unwrap_or_default();
    let most = SHADING[0];
    if cost.steps > most.steps || cost.reads > most.reads {
        return Err(format!("it takes {} steps and {} looks into its picture, and {} and {} are the most", cost.steps, cost.reads, most.steps, most.reads));
    }
    pipelines(&code).map_err(|e| e.says)?;
    crate::even::fault(&code, own).map_or(Ok(cost), Err)
}

/// How many seconds are spoken. Without a `.wslife` that can be read nobody knows whose lines they are.
fn voices(file: &[u8], life: Option<&Life>) -> Result<u64> {
    let voices = Voices::read(file).map_err(|e| e.to_string())?;
    let mut spoken = 0;
    for (i, line) in voices.lines().iter().enumerate() {
        let place = voices.place(i);
        let packets = usize::try_from(place.start).ok().zip(usize::try_from(place.end).ok()).and_then(|(a, b)| file.get(a..b));
        voices.check(i, packets.ok_or("a line is cut off")?).map_err(|e| e.to_string())?;
        spoken += u64::from(line.samples);
    }
    if let Some(life) = life {
        let known = life.pages.iter().filter_map(|p| voices.find(life.word(p.sound))).collect::<std::collections::HashSet<_>>().len();
        if known < voices.lines().len() {
            return Err(format!("{} of {} lines belong to nobody", voices.lines().len() - known, voices.lines().len()));
        }
    }
    Ok(spoken / u64::from(format::voice::RATE))
}

/// The page sets words as text, so no code gets in. Hidden signs could still turn a line round, or make a box without an end.
fn text(word: &str) -> Result<()> {
    if word.len() > WORD {
        return Err(format!("a text has {} bytes, and {WORD} are the most: {}...", word.len(), short(word)));
    }
    match word.chars().find(|c| is_hidden(*c)) {
        Some(c) => Err(format!("a text holds a hidden sign, {}: {}", c.escape_unicode(), short(word))),
        None => Ok(()),
    }
}

fn short(word: &str) -> String {
    word.chars().filter(|c| !is_hidden(*c) && *c != '\n').take(40).collect()
}

/// The page puts these into the style of its box, where a value such as `url(https://...)` would make every visitor's browser ask somebody
/// else's server. So only colours, numbers, kinds of lines and names of letters may stand there. The names are `PLAIN` in `web/talk.js`.
fn look_of_box(theme: &str) -> Result<()> {
    const PLAIN: [&str; 15] =
        ["wide", "foot", "pad", "round", "box", "shade", "edge", "side", "plate", "plate_edge", "name", "role", "text", "more", "key"];
    for line in theme.lines() {
        let (name, value) = line.split_once('\t').ok_or("the look of its box has a line without a value")?;
        let is_colour = |w: &str| w.strip_prefix('#').is_some_and(|h| matches!(h.len(), 3 | 4 | 6 | 8) && h.bytes().all(|b| b.is_ascii_hexdigit()));
        let is_number = |w: &str| w.len() < 12 && w.bytes().all(|b| b.is_ascii_digit() || b == b'.') && w.parse::<f32>().is_ok();
        let is_line = |w: &str| ["solid", "dashed", "dotted", "double", "none"].contains(&w);
        let is_right = match name {
            "font" => value.len() <= 200 && value.chars().all(|c| c.is_ascii_alphanumeric() || " ,'\"-".contains(c)),
            "continue" | "finish" => text(value).is_ok() && (1..=40).contains(&value.chars().count()),
            _ if PLAIN.contains(&name) || name == "types" => {
                let words = value.split(' ');
                words.clone().count() <= 6 && words.into_iter().all(|w| is_colour(w) || is_number(w) || is_line(w))
            }
            _ => return Err(format!("the look of its box: nobody knows `{}`", short(name))),
        };
        if !is_right {
            return Err(format!("the look of its box: `{name}` can't be `{}`. It takes numbers and colours such as #10161e", short(value)));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_box_may_look_as_it_likes_and_ask_nobody() {
        let good = "font\tIowan Old Style, 'Palatino', serif\nwide\t720 0.9\nbox\t#10161ef0 #0a0e14f5\nedge\t1 solid #fff\ntypes\t28 120 300\ncontinue\tWeiter\n";
        assert_eq!(look_of_box(good), Ok(()));
        assert_eq!(look_of_box(""), Ok(()));
        for odd in [
            "plate\turl(https://a.example/x)",
            "plate\turl(//a.example/x)",
            "plate\timage-set('//a.example/x' 1x)",
            "plate\t#fff;background:red",
            "plate\tvar(--x)",
            "plate\tred",
            "box\t#fff url(x)",
            "font\turl(x)",
            "font\ta\\75rl",
            "shade\t1e9",
            "background\t#fff",
            "plate",
            "finish\t",
            "text\t1 2 3 4 5 6 7",
        ] {
            assert!(look_of_box(odd).is_err(), "{odd}");
        }
    }

    #[test]
    fn a_text_is_plain_and_has_an_end() {
        assert_eq!(text("Good evening.\nMind the step, \u{2019}tis worn."), Ok(()));
        assert!(text("turned \u{202e}round").unwrap_err().contains("hidden sign"));
        assert!(text("\u{7}").is_err());
        assert!(text(&"a".repeat(WORD + 1)).unwrap_err().contains("1200 are the most"));
    }

    #[test]
    fn what_is_no_file_of_people_is_refused() {
        for odd in [&b""[..], b"WSLIFE01 and more"] {
            let looked = people(odd, None);
            assert!(!looked.may_come() && looked.faults[0].len() == 1 && looked.faults[1].is_empty(), "{looked:?}");
        }
    }

    /// One broken file doesn't hide what is wrong with the other.
    #[test]
    fn both_files_are_looked_at() {
        let looked = people(b"nobody", Some(b"no voice"));
        assert_eq!(looked.faults.each_ref().map(Vec::len), [1, 1], "{looked:?}");
    }

    #[test]
    fn a_shading_ends_keeps_to_itself_and_costs_what_it_may() {
        let body = |more: &str| format!("fn body_look(b: BodyIn) -> BodyOut {{\n  var c = b.colour.rgb;\n  {more}\n  return BodyOut(c, 0.0, 1.0, 1.0, vec3f(0.0), true, 1.0);\n}}\n");
        assert_eq!(shading(gpu::bodies::PLAIN), Ok(Cost { steps: 0, reads: 0 }));
        assert_eq!(shading(&body("c *= 0.5;")), Ok(Cost { steps: 1, reads: 0 }));
        for (more, why) in [
            ("while (c.x < 1.0) { c *= 2.0; }", "line 3: nobody can tell here when this loop ends"),
            ("for (var i = 0; i < 32; i++) { for (var j = 0; j < 32; j++) { c = sin(c) * 0.5 + 0.1; } }", "and 5000 and 24 are the most"),
            ("c = body_looks[0].p[0].rgb;", "line 3: it reaches into the engine's own memory"),
            ("if (c.x > 0.5) { c *= dpdx(c.x); }", "line 3: "),
            ("c = nobody(c);", "line 3: it isn't right WGSL"),
            ("/* /* */ */", "in another one"),
        ] {
            let said = shading(&body(more)).unwrap_err();
            assert!(said.contains(why), "{more}: {said}");
        }
    }
}
