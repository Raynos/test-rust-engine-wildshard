//! The one number that the page's own rules need of the renderer, so that this tool builds without a graphics library.
pub mod rows {
    /// Metres from one cell's centre to the next, as in `crates/gpu/src/rows.rs`: a test checks that.
    pub const CELL_METRES: f32 = 562.5;
}

#[cfg(test)]
#[test]
fn a_cell_is_as_large_as_the_renderers() {
    let real = include_str!("../../../../crates/gpu/src/rows.rs");
    assert!(real.contains(&format!(
        "pub const CELL_METRES: f32 = {};",
        rows::CELL_METRES
    )));
}
