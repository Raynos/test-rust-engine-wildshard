//! The judge of a file's light must see what is wrong, and nothing where all is well.

use ::cook::lit::{Seen, look, sums};
use ::cook::wspack::{IDENTITY, Kind, Pack, PackBuilder, Sun};
use ::cook::{Options, cook};

/// Open ground, and a roof high above its middle if asked for. The ground has bumps of 20 cm, or it would be
/// joined into a few huge faces. The sun stands a little to one side, so that no ray runs along an edge of the roof.
fn pack(roof: bool) -> Vec<u8> {
    pack_with(roof.then_some(5.0), None)
}

/// The same with the roof so many metres up, and a sun whose shadows reach so far.
fn pack_with(roof: Option<f32>, reach: Option<f32>) -> Vec<u8> {
    let mut b = PackBuilder::new("lit", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let sheet = |half: f32, y: f32, n: u32| {
        let at = |v: u32| (v as f32 / n as f32 * 2.0 - 1.0) * half;
        let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))).map(|(x, z)| [at(x), if n > 9 && (x + z) % 2 == 1 { y + 0.2 } else { y }, at(z)]).collect();
        let tris: Vec<[u32; 3]> = (0..n * n)
            .flat_map(|k| {
                let a = k / n * (n + 1) + k % n;
                [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]
            })
            .collect();
        (pos, tris)
    };
    let (pos, tris) = sheet(250.0, 0.0, 100);
    let land = b.mesh("land", &pos, &tris, &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    if let Some(high) = roof {
        let (pos, tris) = sheet(60.0, high, 4);
        let roof = b.mesh("roof", &pos, &tris, &[]);
        b.place(roof, 0, Kind::Static, &[IDENTITY]);
    }
    b.json.spaces[0].sun = Some(Sun { dir: glam::Vec3::new(0.11, 1.0, 0.07).normalize().to_array(), color: [1.0; 3], offset: None, reach });
    b.finish()
}

#[test]
fn it_finds_light_that_isnt_there_and_nothing_else() {
    let (open, roofed) = (pack(false), pack(true));
    let [open_file, roofed_file] = [&open, &roofed].map(|p| cook(p, &Options::default()).expect("cook").file);
    let judge = |pack: &[u8], file: &[u8]| look(&Pack::read(pack).expect("pack"), file, 1, None).expect("judged");
    // Square metres of full sun that the file has too much. Faces are larger than the roof's edge is long, so how many of
    // them are evenly lit says little; how much light is wrong doesn't depend on that.
    let extra = |seen: &[Seen]| seen.iter().map(|s| (s.given[0] - s.truth[0]) / 255.0 * s.area).sum::<f32>();
    let same = judge(&open, &open_file);
    let all = sums(same.iter())[7];
    assert!((all - 250_000.0).abs() < 1_000.0, "every face is looked at: {all} m2");
    assert_eq!(sums(same.iter())[..7], [0.0; 7], "nothing is wrong in the open");
    // The file knows nothing of the roof: 120 x 120 m have sun and sky that can't be there.
    let seen = judge(&roofed, &open_file);
    let [dark_sun, bright_sun, dark_sky, bright_sky, edge, uneven, spoilt, _] = sums(seen.iter());
    assert_eq!((dark_sun, dark_sky, spoilt), (0.0, 0.0, 0.0));
    assert!((extra(&seen) - 14_400.0).abs() < 500.0, "{} m2 of sun that isn't there", extra(&seen));
    assert!(bright_sun > 1_000.0 && bright_sun + edge > 14_400.0, "{bright_sun} and {edge} m2 with too much sun");
    assert!(bright_sky + uneven > 12_000.0, "{bright_sky} and {uneven} m2 with too much sky");
    // And the other way round: a roof in the file that isn't there. Around its shadow faces have a corner in it.
    let seen = judge(&open, &roofed_file);
    let [dark_sun, bright_sun, .., spoilt, _] = sums(seen.iter());
    assert_eq!(bright_sun, 0.0);
    assert!((extra(&seen) + 14_400.0).abs() < 1_500.0, "{} m2 of sun are missing", -extra(&seen));
    assert!(dark_sun > 14_400.0, "{dark_sun} m2 with too little sun");
    assert!(spoilt > 10_000.0, "{spoilt} m2 with a corner in the shade");
}

/// A slab whose corners lie in posts, in full sun. A zone that asks for it gets corners that suit the slab's faces, and one
/// that doesn't keeps each corner's own light, to the byte.
#[test]
fn a_zone_says_whether_its_corners_suit_their_faces() {
    let make = |asked: Option<bool>| {
        let mut b = PackBuilder::new("slab", [-50.0, 0.0, -50.0, 50.0, 20.0, 50.0]);
        let slab = b.mesh("slab", &[[-3.0, 0.0, -3.0], [3.0, 0.0, -3.0], [3.0, 0.0, 3.0], [-3.0, 0.0, 3.0]], &[[0, 2, 1], [0, 3, 2]], &[]);
        let corner = |i: usize| [0, 1, 2].map(|k| [0.9, 0.1, 0.9][k] * if i >> k & 1 == 1 { 1.0f32 } else { -1.0 });
        let sides = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
        let post = b.mesh("post", &(0..8).map(corner).collect::<Vec<_>>(), &sides, &[]);
        let at = |x: f32, z: f32| [1., 0., 0., x, 0., 1., 0., 5., 0., 0., 1., z];
        b.place(slab, 0, Kind::Static, &[at(0.0, 0.0)]);
        b.place(post, 0, Kind::Static, &[at(-3.0, -3.0), at(3.0, -3.0), at(3.0, 3.0), at(-3.0, 3.0)]);
        b.json.spaces[0].face_light = asked;
        let pack = b.finish();
        let file = cook(&pack, &Options::default()).expect("cook").file;
        let seen = look(&Pack::read(&pack).expect("pack"), &file, 1, None).expect("judged");
        let up: Vec<&Seen> = seen.iter().filter(|s| s.normal.y > 0.9).collect();
        let area = up.iter().map(|s| s.area).sum::<f32>();
        // How much sun and sky the faces are short of on average, of 255.
        let short = [0, 1].map(|k| up.iter().map(|s| (s.truth[k] - s.given[k]) * s.area).sum::<f32>() / area);
        (file, short)
    };
    let [none, no, yes] = [None, Some(false), Some(true)].map(make);
    assert!(none.0 == no.0, "a zone that doesn't ask is cooked as ever");
    for k in 0..2 {
        assert!(no.1[k] > 10.0, "corners in posts darken the slab: {:?}", no.1);
        assert!(yes.1[k] < no.1[k] * 0.7, "the faces are short of {:?}, and of {:?} before", yes.1, no.1);
    }
}

/// A roof 40 m up, and a sun whose shadows end after 30 m: the finished file has full sun on the ground below, as if no
/// roof were there. A sun that says nothing of it still throws the shadow.
#[test]
fn a_zone_says_how_far_its_shadows_reach() {
    let open = pack(false);
    let missing = |reach: Option<f32>| {
        let file = cook(&pack_with(Some(40.0), reach), &Options::default()).expect("cook").file;
        let seen = look(&Pack::read(&open).expect("pack"), &file, 1, None).expect("judged");
        seen.iter().map(|s| (s.truth[0] - s.given[0]) / 255.0 * s.area).sum::<f32>()
    };
    let (endless, short) = (missing(None), missing(Some(30.0)));
    assert!((endless - 14_400.0).abs() < 1_500.0, "{endless} m2 of sun are missing under the roof");
    assert_eq!(short, 0.0, "m2 of sun are missing past the end of its shadow");
    let wrong = pack_with(None, Some(5.0));
    assert!(Pack::read(&wrong).err().is_some_and(|e| e.to_string().contains("sun.reach")), "5 m are refused");
}
