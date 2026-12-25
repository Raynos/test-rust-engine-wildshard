//! Which rows of the card's tables for models a zone may read: `world::seated` writes them into its row.

use gpu::rows::NONE;

use crate::rooms::{Room, Rows};

/// `models`, `shapes`, `parts` and `part_count` of a zone's `CellRow`. Without its kind's seat it has no
/// parts, whatever room it holds: those rows may be another kind's by now.
pub fn model_rows(seat: Option<[Rows; 2]>, room: Option<Room>) -> [u32; 4] {
    match (seat, room) {
        (Some([models, shapes]), Some(room)) => {
            [models.first, shapes.first, room.parts.first, room.parts.len]
        }
        _ => [0, 0, NONE, 0],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::held::Held;
    use crate::rooms::{News, Rooms, Want};

    /// Kinds take turns on the seats for models. In every picture each zone that shows models finds the
    /// rows of its own kind, though they change hands all the time.
    #[test]
    fn no_zone_reads_the_parts_of_another_kind() {
        const KINDS: usize = 9;
        const NOBODY: usize = usize::MAX;
        let all = |len| Rows { first: 0, len };
        let needs = |kind: usize| [40 + kind as u32 * 7, 100 + kind as u32 * 31];
        // Three seats, five zones of each kind, and too few rows for the rooms of all of them.
        let mut held = Held::new(3, [all(330), all(1_200)]);
        let mut rooms = Rooms::new(KINDS * 5, all(2_500), all(0));
        let mut news = News::default();
        let mut seats = [None::<(u16, u32, [Rows; 2])>; KINDS];
        // What the card holds: whose rows these are, and each zone's four numbers.
        let mut card = [vec![NOBODY; 330], vec![NOBODY; 1_200]];
        let mut cells = [[0, 0, NONE, 0]; KINDS * 5];
        let (mut seed, mut shown, mut turns) = (5u32, 0, 0);
        for turn in 0..4_000u32 {
            let mut random = |n: usize| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (seed >> 8) as usize % n
            };
            let mut stale = vec![];
            let sat = |s: &[Option<(u16, u32, [Rows; 2])>; KINDS], seat| {
                (0..KINDS).find(|&k| s[k].is_some_and(|s| s.0 == seat))
            };
            // As `World::seat`: somebody leaves, and another kind sits down in the same picture.
            let (seat, kind) = (random(3) as u16, random(KINDS));
            if let Some(k) = sat(&seats, seat) {
                let (_, turn, _) = seats[k].take().unwrap();
                assert!(held.leave(seat, turn));
                // The fifth is too far off to be looked at, so it keeps its room until it is wanted elsewhere.
                (0..4).for_each(|z| rooms.leave(k * 5 + z));
                stale.push(k);
            }
            if seats[kind].is_none()
                && let Ok(rows) = held.sit(seat, turn, needs(kind))
            {
                for (card, r) in card.iter_mut().zip(rows) {
                    card[r.first as usize..][..r.len as usize].fill(kind);
                }
                seats[kind] = Some((seat, turn, rows));
                stale.push(kind);
                turns += 1;
            }
            let row = |rooms: &Rooms, place: usize| {
                model_rows(seats[place / 5].map(|s| s.2), rooms.of(place))
            };
            for place in stale.iter().flat_map(|k| k * 5..k * 5 + 5) {
                cells[place] = row(&rooms, place);
            }
            // As `World::share_rooms`.
            let asks = (0..KINDS * 5).filter(|&p| seats[p / 5].is_some() && rooms.of(p).is_none());
            let mut wants: Vec<Want> = asks
                .map(|p| Want {
                    place: p as u32,
                    away: ((p * 7 + turn as usize / 50) % 11) as i32,
                    parts: needs(p / 5)[1],
                    poses: 0,
                    slides: false,
                })
                .collect();
            Rooms::nearest_first(&mut wants);
            let away = |p: usize| ((p * 7 + turn as usize / 50) % 11) as i32;
            rooms.share(
                &wants,
                turn as f64,
                400,
                away,
                |p| needs(p / 5)[1],
                &mut news,
            );
            let took = news.took.iter().map(|t| t.place);
            for place in news.less.iter().copied().chain(took) {
                cells[place as usize] = row(&rooms, place as usize);
            }
            // The picture.
            for (place, &[models, shapes, parts, count]) in cells.iter().enumerate() {
                if parts == NONE {
                    continue;
                }
                let kind = place / 5;
                assert_eq!(count, needs(kind)[1]);
                for (card, first, len) in [
                    (&card[0], models, needs(kind)[0]),
                    (&card[1], shapes, count),
                ] {
                    let rows = &card[first as usize..][..len as usize];
                    assert!(
                        rows.iter().all(|&k| k == kind),
                        "zone {place}, picture {turn}"
                    );
                }
                shown += 1;
            }
        }
        assert!(
            shown > 10_000 && turns > 1_000,
            "{shown} shown, {turns} turns"
        );
    }
}
