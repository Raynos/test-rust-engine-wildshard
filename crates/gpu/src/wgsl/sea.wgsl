// The sea of cloud round the world. There is none yet.
fn ws_sea_share(d: vec3f) -> f32 { return 0.0 * d.x; }
fn ws_sea_level(d: vec3f, share: f32) -> vec3f { return d; }
fn ws_sea(sky: vec3f, d: vec3f, share: f32, z: ZoneRow) -> vec3f { return sky; }
