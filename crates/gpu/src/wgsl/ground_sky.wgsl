// The light of sky and ground that ground looking `up` gets in its zone, where the cook found `sky` of the whole sky open:
// `ZoneRow.light.x` has the kinds. Between 0 and 1 the zone's own shaders give that part of what is dimmed back, and with 1
// nothing is dimmed. Whoever lays a shadow has to know it: with less than there is, what the sun leaves behind comes out black.
fn ws_ground_sky(up: f32, sky: f32, z: ZoneRow) -> vec3f {
  return ws_sky_light(up, mix(sky, 1.0, select(z.light.x, 0.0, z.light.x > 1.0)), z);
}
