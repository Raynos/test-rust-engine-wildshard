//! Oneself and others, between how the engine knows them and how the server is told: see `crates/net`.

use glam::Vec3;
use hero::Ride;
use net::{Person, State};

use crate::camera::WorldPos;
use crate::others::Other;
use crate::params::Choice;
use crate::who::Who;

/// Metres a second at which `Ride::speed` is 1.
const FASTEST: f32 = 40.0;
/// Slower than this, in metres a second, the body looks where it did.
const TURNS: f32 = 0.5;

/// Oneself in this frame.
#[derive(Clone, Copy, Debug)]
pub struct Me {
    /// Only looks on, from a camera at `at`. Nobody sees them.
    pub watches: bool,
    /// The soles of the feet, also on a board.
    pub at: WorldPos,
    pub velocity: Vec3,
    /// Where the eyes look, as `Other::yaw` counts.
    pub looks: f32,
    pub on_ground: bool,
    /// On a board: where it looks, how far into a curve, and how deep in the knees.
    pub ride: Option<[f32; 3]>,
    pub choice: Choice,
}

/// `yaw`: where the body looked before, and does now.
pub fn state(me: &Me, yaw: &mut Option<f32>) -> State {
    let [vx, _, vz] = me.velocity.to_array();
    let (body, bank, low) = match me.ride {
        Some([yaw, bank, low]) => (yaw, bank, low),
        None if vx.hypot(vz) > TURNS => (vx.atan2(vz), 0.0, 0.0),
        None => (yaw.unwrap_or(me.looks), 0.0, 0.0),
    };
    *yaw = Some(body);
    State {
        cell: me.at.cell,
        feet: me.at.pos.to_array(),
        velocity: me.velocity.to_array(),
        yaw: body,
        bank,
        low,
        on_ground: me.on_ground,
        rides: me.ride.is_some(),
        choice: match me.choice {
            // They see with their own eyes, and others see them all the same.
            Choice::Nobody | Choice::Zones => 0,
            // Four bits; whoever has no number there looks like the zone's.
            Choice::Always(who) if who.number() < 15 => 1 + who.number() as u8,
            Choice::Always(_) => 0,
        },
    }
}

pub fn other(p: &Person) -> Other {
    let s = &p.state;
    let velocity = Vec3::from(s.velocity);
    Other {
        id: p.id.0.into(),
        // Somebody whom this page doesn't know yet looks like the zone's.
        choice: (s.choice as usize)
            .checked_sub(1)
            .and_then(Who::nth)
            .map_or(Choice::Zones, Choice::Always),
        at: WorldPos::new(s.cell, Vec3::from(s.feet)),
        velocity,
        yaw: s.yaw,
        on_ground: s.on_ground,
        ride: s.rides.then(|| Ride {
            yaw: s.yaw,
            bank: s.bank,
            speed: (velocity.with_y(0.0).length() / FASTEST).min(1.0),
            low: s.low,
            face: Vec3::Y,
        }),
        shows: p.shows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpu::rows::CELL_METRES;
    use net::Id;

    fn me() -> Me {
        Me {
            watches: false,
            at: WorldPos::new([-3, 7], Vec3::new(280.0, 12.5, -100.0)),
            velocity: Vec3::new(5.0, 0.0, 0.0),
            looks: 1.0,
            on_ground: true,
            ride: None,
            choice: Choice::Always(Who::ROOK),
        }
    }

    /// Through the 16 bytes to another page, whose own cell is `near`.
    fn seen(me: &Me, yaw: &mut Option<f32>, near: [i32; 2]) -> Other {
        let packed = state(me, yaw).pack(Id(9), 0);
        let (id, _, state) = State::unpack(&packed, near);
        other(&Person {
            id,
            state,
            shows: 1.0,
        })
    }

    #[test]
    fn others_see_what_one_does() {
        assert_eq!(net::PITCH, CELL_METRES);
        let mut yaw = None;
        let o = seen(&me(), &mut yaw, [-2, 6]);
        assert!(o.at.from(me().at).length() < 0.02, "{:?}", o.at);
        assert_eq!((o.id, o.choice, o.on_ground), (9, me().choice, true));
        assert!((o.yaw - std::f32::consts::FRAC_PI_2).abs() < 0.01 && o.ride.is_none());
        // Standing still they go on looking there, wherever the camera looks.
        let still = Me {
            velocity: Vec3::ZERO,
            looks: 3.0,
            ..me()
        };
        assert!((seen(&still, &mut yaw, [-3, 7]).yaw - o.yaw).abs() < 0.01);
        assert!((seen(&still, &mut None, [-3, 7]).yaw - 3.0).abs() < 0.01);

        let rides = Me {
            velocity: Vec3::new(0.0, 0.0, 20.0),
            ride: Some([0.5, -0.6, 0.4]),
            choice: Choice::Nobody,
            ..me()
        };
        let o = seen(&rides, &mut yaw, [-3, 7]);
        let r = o.ride.unwrap();
        assert!((r.yaw - 0.5).abs() < 0.01 && (r.bank + 0.6).abs() < 0.04);
        assert!((r.speed - 0.5).abs() < 0.01 && (r.low - 0.4).abs() < 0.17);
        assert_eq!(o.choice, Choice::Zones);
    }
}
