// Only in groups that call ws_sea, so changing this never recompiles other shaders.
// The clock that the waves of a sea go by, the same for everybody who looks at it. x: seconds, which begin anew every 1,200
// (`ROUND` in crates/net), so every wave has to fit into that a whole number of times. y: how high the waves stand, 0 to 1:
// it is 1, but for moments in which the clock was wrong and is set.
fn ws_sea() -> vec2f { return vec2f(ws_frame.right.w, ws_frame.up.w); }
