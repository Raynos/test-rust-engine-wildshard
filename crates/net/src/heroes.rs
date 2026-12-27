//! Whom one can be in a world. The world's own file says it, `world.traits`: its head, before the first zone, is
//! `world 1`, then `home name`, the zone where people meet, and a line `hero name` for each, the spirit first. Pages tell each other the place in that list, so a page and its server must have the
//! same one: the first word of a page carries `print`, and whoever has another list is told to load the page again.

/// So many a world can have: a place has eleven bits, and 0 says that one is whoever the zone has.
pub const MOST_HEROES: usize = 2047;

fn said<'a>(traits: &'a str, what: &'a str) -> impl Iterator<Item = &'a str> {
    let head = traits.lines().take_while(|l| !l.starts_with("zone "));
    head.filter_map(move |l| l.strip_prefix(what)).map(str::trim).filter(|n| !n.is_empty())
}
/// The names in the head of a world's traits. Empty if it says nothing, as an old world does.
pub fn names(traits: &str) -> Vec<&str> {
    said(traits, "hero ").collect()
}
/// The zone where people meet, by the name of its file.
pub fn home(traits: &str) -> Option<&str> {
    said(traits, "home ").next()
}

/// One number for a list, 0 only for an empty one. FNV-1a over the names, each with an end.
pub fn print<'a>(names: impl IntoIterator<Item = &'a str>) -> u32 {
    let mut any = false;
    let mut print = 0x811c_9dc5_u32;
    for name in names {
        any = true;
        for b in name.bytes().chain([b'\n']) {
            print = (print ^ u32::from(b)).wrapping_mul(0x0100_0193);
        }
    }
    if any { print.max(1) } else { 0 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_is_known_by_its_names_and_their_order() {
        let text = "world 1\nhome a\nhero spirit\nhero smith\nzone a\ntraits 1\nhero smith Smith\n";
        assert_eq!(names(text), ["spirit", "smith"]);
        assert_eq!((names(""), home(text), home("")), (vec![], Some("a"), None));
        let of = |n: &[&'static str]| print(n.iter().copied());
        assert_eq!(of(&[]), 0);
        assert_ne!(of(&["spirit", "smith"]), of(&["smith", "spirit"]));
        assert_ne!(of(&["ab", "c"]), of(&["a", "bc"]));
        assert_ne!(of(&["spirit"]), of(&["spirit", "smith"]));
    }
}
