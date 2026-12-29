//! Not in `mod.rs`: the tests of client and server read that too, and know nothing of `physics`.

/// Gives `touch` what lies beside a zone's file, as the page has it: its water, without which people sink where a player swims,
/// and its winds, which say how deep a fall may go.
pub fn put(touch: &mut physics::Touch, zone: u32, path: &str) {
    let text = |end: &str| std::fs::read_to_string(std::path::Path::new(path).with_extension(end)).ok();
    if let Some(text) = text("water") {
        touch.put_water(zone, physics::Water::read(&text).expect("its water"));
        println!("  with its water");
    }
    if let Some(text) = text("winds") {
        touch.put_winds(zone, physics::Winds::read(&text).expect("its winds"));
        println!("  with its winds");
    }
}
