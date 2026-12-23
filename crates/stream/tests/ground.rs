//! A ground picture may only come and go slowly, however few tiles there is room for. And the
//! texture of plants is there while any of them stand.

use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::{FRAME, Rig};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, PICTURE_MIPS, PLANTS, World, Zone};
use stream::{Config, Sabotage};

/// Flies up and down over one zone, past where its picture goes, turning back at different
/// moments. Returns how often the last tile went, and how often a picture turned half way.
fn up_and_down(sabotage: Sabotage) -> Result<(u32, u32), String> {
    let zone = Zone::new(
        Kind {
            picture: true,
            ..LIGHT[0]
        },
        5,
        0.0,
        650,
    );
    let places = vec![Placement {
        origin: WorldPos::new(0, 0, [0.0; 3]),
        content: 0,
    }];
    let world = World {
        places,
        zones: vec![zone],
        real: Vec::new(),
    };
    // So few that a spare tile is dropped at once.
    let cfg = Config {
        tile_slots: 32,
        tile_limit: 32,
        sabotage,
        ..Config::laptop()
    };
    let step = FRAME as f32 / cfg.ease_s + 1.0e-3;
    let mut rig = Rig::new(cfg, Net::local(), &world, 7);
    let (mut high, mut up, mut trips) = (10_000.0f32, true, 0);
    let (mut last, mut had, mut rising, mut most) = (0.0f32, false, true, 0.0f32);
    let (mut gone, mut turned, mut going) = (0, 0, 0);
    for f in 0..14_000 {
        let speed = if up { 2000.0 } else { -2000.0 };
        high += speed * FRAME as f32;
        rig.frame(
            WorldPos::new(0, 0, [0.0, high, 0.0]),
            [0.0, speed, 0.0],
            false,
            &mut |work| work(),
        );
        if f % 16 == 0 {
            rig.check()?;
        }
        let shows = rig.brain.picture(0, PICTURE_MIPS);
        let has = PICTURE_MIPS
            .iter()
            .any(|&m| rig.brain.tile_block(0, m).is_some());
        if (shows - last).abs() > step {
            return Err(format!(
                "frame {f}, {high:.0} m up: from {last} to {shows} at once"
            ));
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
    assert!(
        gone > 3 && turned > 3,
        "{gone} and {turned}: the flight must try both"
    );
    let e = up_and_down(Sabotage::CutPicturesShort).expect_err("the check must notice");
    println!("without the rule: {e}");
    assert!(e.contains("at once"), "{e}");
}

/// Flies past a zone with plants, over and over, with this much room for tiles. Returns in how
/// many frames their texture was missing within their reach, and how often it went.
fn past_plants(tiles: u32) -> (u32, u32) {
    let zone = Zone::new(
        Kind {
            plants: true,
            ..LIGHT[0]
        },
        5,
        0.0,
        650,
    );
    let edge = zone.info().bounds[3];
    let places = vec![Placement {
        origin: WorldPos::new(0, 0, [0.0; 3]),
        content: 0,
    }];
    let world = World {
        places,
        zones: vec![zone],
        real: Vec::new(),
    };
    let cfg = Config {
        tile_slots: tiles,
        tile_limit: tiles,
        ..Config::laptop()
    };
    let mut rig = Rig::new(cfg, Net::local(), &world, 7);
    let (mut x, mut speed) = (edge + 1500.0, -120.0f32);
    let (mut had, mut missing, mut went) = (false, 0, 0);
    for _ in 0..7_000 {
        x += speed * FRAME as f32;
        if x < edge - 100.0 || x > edge + 1500.0 {
            speed = -speed;
        }
        rig.frame(
            WorldPos::new(0, 0, [x, 60.0, 0.0]),
            [speed, 0.0, 0.0],
            false,
            &mut |work| work(),
        );
        let has = rig.brain.tile_block(0, PLANTS.block).is_some();
        missing += u32::from(!has && x < edge + PLANTS.reach);
        went += u32::from(had && !has);
        had = has;
    }
    (missing, went)
}

/// Without their texture they'd be whole cards.
#[test]
fn plants_have_their_texture_wherever_they_stand() {
    assert_eq!(
        past_plants(64),
        (0, 0),
        "with room, it comes in time and stays as a spare"
    );
    let (_, went) = past_plants(32);
    assert!(went > 0, "without room, it goes when nobody is near");
}
