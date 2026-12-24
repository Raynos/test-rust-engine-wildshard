//! The horse, in numbers: those of Nalati's own, which plays well there. He carries his rider on the same spring as
//! the hoverboard, so stones and steps go by under him, and his legs are drawn down to the ground.

use crate::rider::Mount;

pub static HORSE: Mount = Mount {
    // Grass is as good to him as a road.
    fastest: 14.8,
    off_road: 14.8,
    speeds_up: 7.5,
    coasts: [5.0, 0.35],
    brakes: 14.0,
    eases_off: 9.5,
    stops: 20.0,
    turns: [3.0, 1.6],
    hovers: 0.45,
    // Up to 1.3 m, over a fence.
    jump: 7.6,
    jumps: 1,
    // His head is 1.6 m ahead of the saddle.
    nose: 1.5,
    // Walk, trot, canter and gallop: the speeds of the four clips in `horse.wshero`, where his hooves don't slide.
    paces: Some([1.9, 4.4, 8.6, 14.8]),
    // To the belly.
    wades: Some(1.0),
};
