// In place of hidden.wgsl and hidden_points.wgsl for the first pictures, in which nothing is left out: `wgsl::first_steps`.
fn ws_shows(from_eye: vec3f, radius: f32) -> bool { return ws_ball_in_view(from_eye, radius); }
fn ws_hidden(from_eye: vec3f, radius: f32) -> bool { return false; }
