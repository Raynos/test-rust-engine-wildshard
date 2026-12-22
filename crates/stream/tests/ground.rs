//! A ground picture may only come and go slowly, however few tiles there is room for.

use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::{FRAME, Rig};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, PICTURE_MIPS, World, Zone};
use stream::{Config, Sabotage};

/// Flies up and down over one zone, past where its picture goes, turning back at different
/// moments. Returns how often the last tile went, and how often a picture turned half way.
fn up_and_down(sabotage: Sabotage) -> Result<(u32, u32), String> {
    let zone = Zone::new(Kind { picture: true, ..LIGHT[0] }, 5, 0.0, 650);
    let places = vec![Placement { origin: WorldPos::new(0, 0, [0.0; 3]), content: 0 }];
    let world = World { places, zones: vec![zone], real: Vec::new() };
    // So few that a spare tile is dropped at once.
    let cfg = Config { tile_slots: 32, tile_limit: 32, sabotage, ..Config::laptop() };
    let step = FRAME as f32 / cfg.ease_s + 1.0e-3;
    let mut rig = Rig::new(cfg, Net::local(), &world, 7);
    let (mut high, mut up, mut trips) = (10_000.0f32, true, 0);
    let (mut last, mut had, mut rising, mut most) = (0.0f32, false, true, 0.0f32);
    let (mut gone, mut turned, mut going) = (0, 0, 0);
    for f in 0..14_000 {
        let speed = if up { 2000.0 } else { -2000.0 };
        high += speed * FRAME as f32;
        rig.frame(WorldPos::new(0, 0, [0.0, high, 0.0]), [0.0, speed, 0.0], false, &mut |work| work());
        if f % 16 == 0 {
            rig.check()?;
        }
        let shows = rig.brain.picture(0, PICTURE_MIPS);
        let has = PICTURE_MIPS.iter().any(|&m| rig.brain.tile_block(0, m).is_some());
        if (shows - last).abs() > step {
            return Err(format!("frame {f}, {high:.0} m up: from {last} to {shows} at once"));
        }
        gone += u32::from(had && !has);
        if shows != last {
            turned += u32::from((shows > last) != rising && last > 0.05 && last < 0.95);
            rising = shows > last;
        }
        most = most.max(shows);
        going = if up && shows < last { going + 1 } else { 0 };
        (last, had) = (shows, has);
        // Every second trip turns back while the picture is going, the others far above.
        if up && (high > 21_000.0 || (trips % 2 == 1 && going > 2 + trips % 16)) {
            (up, trips) = (false, trips + 1);
        } else if !up && high < 14_000.0 {
            up = true;
        }
    }
    assert_eq!(most, 1.0, "it must come in fully");
    Ok((gone, turned))
}

#[test]
fn a_ground_picture_comes_and_goes_slowly() {
    let (gone, turned) = up_and_down(Sabotage::None).unwrap();
    println!("the last tile went {gone} times, and {turned} pictures turned half way");
    assert!(gone > 3 && turned > 3, "{gone} and {turned}: the flight must try both");
    let e = up_and_down(Sabotage::CutPicturesShort).expect_err("the check must notice");
    println!("without the rule: {e}");
    assert!(e.contains("at once"), "{e}");
}
