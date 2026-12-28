//! What has legs, in numbers: those of the zones that they come from, where they play well. They carry their rider on
//! the same spring as the hoverboard, so stones and steps go by under them, and their legs are drawn down to the ground.

use crate::rider::{Mount, OnWater};

/// The horse.
pub static HORSE: Mount = Mount {
    number: 2,
    // Grass is as good to him as a road.
    fastest: 14.8,
    off_road: 14.8,
    speeds_up: 7.5,
    coasts: [5.0, 0.35],
    brakes: 14.0,
    eases_off: 9.5,
    stops: 20.0,
    turns: [3.0, 1.6],
    grips: 7.0,
    hovers: 0.45,
    // Up to 1.3 m, over a fence.
    jump: 7.6,
    jumps: 1,
    // His head is 1.6 m ahead of the saddle.
    nose: 1.5,
    // Walk, trot, canter and gallop: the speeds of the four clips in `horse.wshero`, where his hooves don't slide.
    paces: Some([1.9, 4.4, 8.6, 14.8]),
    // To the belly.
    has_body: true,
    water: OnWater::Wades(1.0),
    hull: None,
    sails: None,
    flies: None,
};

/// The camel: slower than the horse, and wide in its curves.
pub static CAMEL: Mount = Mount {
    number: 3,
    fastest: 11.5,
    off_road: 11.5,
    speeds_up: 5.4,
    coasts: [5.0, 0.35],
    brakes: 15.0,
    eases_off: 9.5,
    stops: 20.0,
    turns: [2.6, 0.95],
    grips: 7.0,
    hovers: 0.45,
    // Up to 1.1 m.
    jump: 6.9,
    jumps: 1,
    nose: 1.6,
    // Walk, two speeds of its pace, and gallop, as in `camel.wshero`.
    paces: Some([2.4, 5.5, 7.5, 11.5]),
    has_body: true,
    water: OnWater::Wades(1.0),
    hull: None,
    sails: None,
    flies: None,
};

/// The boar: quick off the mark, quick round a corner, and he leaps like no other.
pub static BOAR: Mount = Mount {
    number: 4,
    fastest: 16.5,
    off_road: 16.5,
    speeds_up: 10.0,
    coasts: [5.0, 0.35],
    brakes: 15.0,
    eases_off: 12.0,
    stops: 24.0,
    turns: [4.6, 1.9],
    grips: 7.0,
    hovers: 0.45,
    // Up to 2.4 m.
    jump: 10.3,
    jumps: 1,
    nose: 1.2,
    // Walk, trot, gallop and charge, as in `boar.wshero`.
    paces: Some([2.0, 5.5, 12.5, 16.5]),
    has_body: true,
    // His legs are short.
    water: OnWater::Wades(0.7),
    hull: None,
    sails: None,
    flies: None,
};

/// The canopy elk: no faster than a horse's canter, but he turns on the spot and clears a high gate.
pub static ELK: Mount = Mount {
    number: 5,
    fastest: 9.5,
    off_road: 9.5,
    speeds_up: 5.8,
    coasts: [5.0, 0.35],
    brakes: 12.0,
    eases_off: 9.5,
    stops: 20.0,
    turns: [3.8, 1.4],
    grips: 7.0,
    hovers: 0.45,
    // Up to 2 m, as an elk does. In his game he never leaves the ground.
    jump: 9.4,
    jumps: 1,
    nose: 1.5,
    // Walk, trot, canter and gallop, as in `elk.wshero`.
    paces: Some([2.1, 5.1, 7.3, 9.5]),
    has_body: true,
    water: OnWater::Wades(0.85),
    hull: None,
    sails: None,
    flies: None,
};
