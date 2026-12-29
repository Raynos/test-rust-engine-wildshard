
// Metres from the eye where the own look of zones begins to give way to the painted one: 160 on a large screen, less on a
// small one or when detail gives way. What ends with it has to be out of sight by then.
fn ws_own_look() -> f32 { return ws_frame.blend.x; }
