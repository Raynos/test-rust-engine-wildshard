//! Whom one can be in a world, and what one can ride there. The world's own file says it, `world.traits`: its head, before
//! the first zone, is `world 1`, then `home name`, the zone where people meet, a line `hero name` for each, the spirit
//! first, a line `mount name` for each mount that a zone brings, and `grid number`: which zone stands in which cell. Pages tell each other the places in these lists, so a
//! page and its server must have the same ones: the first word of a page carries `print`, and whoever has another list is
//! told to load the page again. A place is a cell and metres in it, so the same goes for another grid: there somebody would
//! walk through others' walls.

/// So many a world can have: a place has eleven bits, and 0 says that one is whoever the zone has.
pub const MOST_HEROES: usize = 2047;
/// The highest number that a mount can have: `State::rides` has five bits, and 0 is on foot.
pub const MOST_RIDES: u8 = 31;
/// Up to here they are those that every page knows: the board and seven more. The first of a world has the next one.
pub const KNOWN_RIDES: u8 = 8;
/// So many mounts the zones of a world can bring.
pub const MOST_MOUNTS: usize = (MOST_RIDES - KNOWN_RIDES) as usize;

fn said<'a>(traits: &'a str, what: &'a str) -> impl Iterator<Item = &'a str> {
    let head = traits.lines().take_while(|l| !l.starts_with("zone "));
    head.filter_map(move |l| l.strip_prefix(what)).map(str::trim).filter(|n| !n.is_empty())
}
/// The names in the head of a world's traits. Empty if it says nothing, as an old world does.
pub fn names(traits: &str) -> Vec<&str> {
    said(traits, "hero ").collect()
}
/// The mounts in it that its zones bring.
pub fn mounts(traits: &str) -> Vec<&str> {
    said(traits, "mount ").collect()
}
/// The zone where people meet, by the name of its file.
pub fn home(traits: &str) -> Option<&str> {
    said(traits, "home ").next()
}

/// A number for which zone stands in which cell. A world from before release 57 says none.
pub fn grid(traits: &str) -> Option<&str> {
    said(traits, "grid ").next()
}

/// `print` of what a world's traits say.
pub fn print_of(traits: &str) -> u32 {
    print(names(traits), mounts(traits), grid(traits))
}

/// One number for both lists and the grid, 0 only if there is nothing of them. FNV-1a over the names, each with an end, and with
/// an empty one between the lists if there are mounts. The grid comes last, behind two empty ones.
pub fn print<'a>(
    heroes: impl IntoIterator<Item = &'a str>,
    mounts: impl IntoIterator<Item = &'a str>,
    grid: Option<&'a str>,
) -> u32 {
    let mut any = false;
    let mut print = 0x811c_9dc5_u32;
    let mut mounts = mounts.into_iter().peekable();
    let between = mounts.peek().map(|_| "");
    let grid = grid.into_iter().flat_map(|g| ["", "", g]);
    for name in heroes.into_iter().chain(between).chain(mounts).chain(grid) {
        any = true;
        for b in name.bytes().chain(*b"\n") {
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
        let of = |n: &[&'static str]| print(n.iter().copied(), [], None);
        assert_eq!(of(&[]), 0);
        assert_ne!(of(&["spirit", "smith"]), of(&["smith", "spirit"]));
        assert_ne!(of(&["ab", "c"]), of(&["a", "bc"]));
        assert_ne!(of(&["spirit"]), of(&["spirit", "smith"]));
        // A mount counts too, and not as a hero.
        let rides = "world 1\nhero spirit\nmount dragon\nzone a\ntraits 1\nmount dragon like ship\n";
        assert_eq!(mounts(rides), ["dragon"]);
        assert_eq!(print_of(rides), print(["spirit"], ["dragon"], None));
        assert_ne!(print_of(rides), of(&["spirit"]));
        assert_ne!(print_of(rides), of(&["spirit", "dragon"]));
        assert_ne!(print([], ["dragon"], None), 0);
        // The same zones in other cells are another world.
        let [one, other] = ["1f", "2e"].map(|g| rides.replace("zone a", &format!("grid {g}\nzone a")));
        assert_eq!((grid(&one), grid(rides)), (Some("1f"), None));
        assert_ne!(print_of(&one), print_of(rides));
        assert_ne!(print_of(&one), print_of(&other));
    }
}
