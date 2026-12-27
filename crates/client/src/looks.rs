//! What each zone has of its own in light: how its shade is lit, whether it takes the sun from the shadow picture, and how
//! dark the corners of the picture are. `world` writes them into the card's rows.

use crate::params::Params;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};

/// How a zone's original lights what is in the shade, for zones that had a look beside it. All others dim the
/// light of sky and ground, together, by the share of open sky that the cook found.
/// 1: a plain hemisphere light, which nothing dims.
/// 2: the sky's light by the share of sky that is seen, and the light off the ground on top of it.
/// It holds for a zone's first space, under the open sky. Caves and vaults are spaces of their own and stay.
/// Brasscap, Cratefall, Driftwood, Mossgate and Sky Reach aren't here: their own shaders light everything, and none of
/// them asks for the share of open sky.
const SHADE: [(&str, f32); 5] = [
    ("glowfen", 1.0),
    ("nalati", 1.0),
    ("pine-hollow", 1.0),
    ("signal-dunes", 1.0),
    ("village", 2.0),
];

/// How much sun a leaf gets on the outside of a crown where it faces the sun, as a share; less the more it faces away,
/// down to none. For crowns the shadow picture doesn't reach. The Village's is calculated from the trailer's oaks and
/// lindens, with the leaves they have there. Less than 1, as it shares a number with the bits below.
const CROWNS: [(&str, f32); 1] = [("village", 0.8)];

/// How much darker the corners of the picture are, and from where on: `Looks::frame`. From the originals' last steps,
/// fitted to their own formulas. Glowfen's and the Village's have none.
const FRAMES: [(&str, [f32; 2]); 8] = [
    ("brasscap", [0.180, 0.0]),
    ("cratefall", [0.166, 0.2]),
    ("driftwood", [0.130, 0.15]),
    ("mossgate", [0.037, 0.3]),
    ("nalati", [0.354, 0.2]),
    ("pine-hollow", [0.288, 0.15]),
    ("signal-dunes", [0.246, 0.0]),
    ("sky-reach", [0.118, 0.3]),
];

/// The wide glow round bright things, `shrink` in bloom.wgsl, and how strong each of its three sizes is; 0 is none. Glowfen's original is
/// UnrealBloomPass at strength 0.9 and radius 0.55. The engine's own glow stands for its two narrow sizes, this one for the other three.
const WIDE: [(&str, f32); 1] = [("glowfen", 1.4)];

/// What of all this somebody has looked at in a zone, with the very file of it that goes online. The rest stays switched
/// off, and such a zone looks as it did in release 42. So one zone can go online alone.
struct Goes {
    zone: &'static str,
    shade: bool,
    /// It takes the sun from the shadow picture and not from what the cook stored at the corners of triangles.
    shadows: bool,
    /// Far crowns lie in the shade of their own leaves: `CROWNS`.
    crowns: bool,
    frame: bool,
    /// How bright a painted point glows goes across a triangle, and not how many times its colour: `ws_glow` in shade.wgsl.
    glow: bool,
}
const GOES: [Goes; 2] = [
    Goes {
        zone: "signal-dunes",
        shade: true,
        shadows: true,
        crowns: false,
        frame: true,
        glow: true,
    },
    Goes {
        zone: "village",
        shade: true,
        shadows: true,
        crowns: true,
        frame: false,
        glow: false,
    },
];

/// `?looks=1`, for trials: everything in every zone, whoever has looked at it.
static ALL: AtomicBool = AtomicBool::new(false);

/// What an address asks for of the two trials, `looks` and `wide`. Online nothing: there it is the same picture for everybody.
fn asked(p: &Params) -> (bool, f32) {
    if p.made.is_empty() {
        (p.looks, p.wide)
    } else {
        (false, 1.0)
    }
}
/// Before the first zone's rows are written.
pub fn try_out(p: &Params) {
    let (all, wider) = asked(p);
    ALL.store(all, Relaxed);
    WIDER.store(wider.to_bits(), Relaxed);
}

fn goes(zone: &str, all: bool) -> Goes {
    let none = Goes {
        zone: "",
        shade: all,
        shadows: all,
        crowns: all,
        frame: all,
        glow: all,
    };
    GOES.into_iter()
        .find(|g| !all && g.zone == zone)
        .unwrap_or(none)
}

/// Zones whose own shaders give things in the shade this part of the sky's light back, since the cook dims it more than their
/// authors did. In what it paints the cook has that too, but for plants: it can't know what they will stand under.
const BACK: [(&str, f32); 1] = [("pine-hollow", 0.75)];

/// In `ZoneRow::light`'s second number.
const SHADOW: u32 = 1;
const GLOW: u32 = 2;

fn light(zone: &str, space: usize, all: bool) -> [f32; 4] {
    let goes = goes(zone, all);
    let shade = SHADE
        .iter()
        .find(|s| goes.shade && space == 0 && s.0 == zone);
    let shadow = goes.shadows && space == 0;
    let bits = if shadow { SHADOW } else { 0 } | if goes.glow { GLOW } else { 0 };
    let crown = CROWNS
        .iter()
        .find(|c| goes.crowns && space == 0 && c.0 == zone);
    [
        shade.map_or(BACK.iter().find(|b| b.0 == zone).map_or(0.0, |b| b.1), |s| s.1),
        bits as f32 + crown.map_or(0.0, |c| c.1),
        0.0,
        0.0,
    ]
}

/// `ZoneRow::light` of a zone's space.
pub fn light_of(zone: &str, space: usize) -> [f32; 4] {
    light(zone, space, ALL.load(Relaxed))
}

/// The same for a shape that belongs to many zones at once: only what all of them have.
pub fn light_of_all<'a>(mut zones: impl Iterator<Item = &'a str>) -> [f32; 4] {
    let glows = zones.all(|z| goes(z, ALL.load(Relaxed)).glow);
    [0.0, if glows { GLOW as f32 } else { 0.0 }, 0.0, 0.0]
}

pub fn takes_shadows(light: [f32; 4]) -> bool {
    light[1] as u32 & SHADOW != 0
}

/// `Looks::frame` of a zone, or none.
pub fn frame_of(zone: &str) -> [f32; 2] {
    let known = FRAMES
        .iter()
        .find(|f| f.0 == zone && goes(zone, ALL.load(Relaxed)).frame);
    known.map_or([0.0; 2], |f| f.1)
}

/// `?wide=0` leaves the wide glow out, `?wide=1.5` makes it half as strong again: the bits of the number.
static WIDER: AtomicU32 = AtomicU32::new(1f32.to_bits());

/// How strong the wide glow of a zone is, or 0.
pub fn wide_of(zone: &str) -> f32 {
    let known = WIDE.iter().find(|w| w.0 == zone);
    known.map_or(0.0, |w| w.1 * f32::from_bits(WIDER.load(Relaxed)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_address_changes_the_picture_online() {
        let mut p = Params::parse("?looks=1&wide=0").unwrap();
        assert_eq!(asked(&p), (true, 0.0));
        p.made = "-45".into();
        assert_eq!(asked(&p), asked(&Params::default()));
    }

    #[test]
    fn only_zones_with_a_look_get_their_own_shade() {
        let shade = |zone, space| light(zone, space, true)[0];
        assert_eq!(shade("signal-dunes", 0), 1.0);
        assert_eq!(shade("signal-dunes", 1), 0.0, "the Undercroft");
        assert_eq!(shade("village", 0), 2.0);
        assert_eq!(shade("brasscap", 0), 0.0, "its own shaders do it");
    }

    /// The other zones look as they did in release 42 until somebody has seen their own pictures.
    #[test]
    fn what_nobody_has_looked_at_stays_as_it_was() {
        for (zone, frame) in FRAMES.into_iter().filter(|f| f.0 != "signal-dunes") {
            let back = BACK.iter().find(|b| b.0 == zone).map_or(0.0, |b| b.1);
            assert_eq!(light(zone, 0, false), [back, 0.0, 0.0, 0.0], "{zone}");
            assert!(back < 1.0, "from 1 on it is a shade of its own");
            assert!(frame[0] > 0.0 && !goes(zone, false).frame && goes(zone, true).frame);
        }
        assert_eq!(light("signal-dunes", 0, false), [1.0, 3.0, 0.0, 0.0]);
        assert_eq!(
            light("signal-dunes", 1, false),
            [0.0, 2.0, 0.0, 0.0],
            "the Undercroft"
        );
        assert!(wide_of("glowfen") > 0.0 && wide_of("village") == 0.0);
        assert_eq!(light("village", 0, false), [2.0, 1.8, 0.0, 0.0]);
        assert_eq!(light("village", 0, true), [2.0, 3.8, 0.0, 0.0]);
        assert_eq!(light("village", 1, false), [0.0; 4], "under a roof");
        assert!(
            takes_shadows(light("nalati", 0, true)) && !takes_shadows(light("nalati", 0, false))
        );
    }

    #[test]
    fn every_name_is_a_zone() {
        let zones = concat!(env!("CARGO_MANIFEST_DIR"), "/../../zones");
        let names = SHADE.iter().chain(&CROWNS).chain(&WIDE).map(|s| s.0);
        for name in names
            .chain(FRAMES.iter().map(|f| f.0))
            .chain(GOES.iter().map(|g| g.zone))
        {
            let there = std::path::Path::new(zones).join(name).is_dir();
            assert!(there, "{name}: nobody would notice a wrong name");
        }
    }
}
