// How near to the eye anything of a seen cluster can be, in metres: `cull` has written it into its bits, in steps
// (`ws_list_step` in cut.wgsl, which has the same numbers). What one sees through has no step there, and counts as near.
// So whoever looks for something near by leaves out what is far without opening it.
const BEGINS = vec4f(0.0, 20.0, 50.0, 110.0);
fn ws_begins(bits: u32) -> f32 { return BEGINS[(bits >> 12u) & 3u]; }
