// Level bands of Pine Hollow. One per part of the zone, stacked from the pond to the crown.
import type { ZoneDef, ZoneId } from '../../../cuts/types.ts';

export const ZONES: Record<ZoneId, ZoneDef> = {
  stillwater: {
    id: 'stillwater', name: 'Stillwater Woods', levels: [1, 3],
    blurb: 'Southern pine and birch around Hollow Lodge and the still pond. The wolves have started to glow.',
  },
  ashridge: {
    id: 'ashridge', name: 'Ashridge', levels: [4, 6],
    blurb: 'Western woods under the granite crag: Barrow Sawmill, the Ashcloak camp and the old fire lookout.',
  },
  brakkenhold: {
    id: 'brakkenhold', name: 'Brakkenhold', levels: [7, 9],
    blurb: 'Dwarven halls, mines and crystal caverns beneath the forest floor. The great forge has gone cold.',
  },
  silverbough: {
    id: 'silverbough', name: 'Silverbough', levels: [10, 12],
    blurb: 'The elven city in the crowns of the tallest firs, strung together by bridges and moonlight.',
  },
  hush: {
    id: 'hush', name: 'The Hush', levels: [13, 15],
    blurb: 'The Greywood, the lost deep mine and the Heartwood itself. Where the hollowing began.',
  },
};
