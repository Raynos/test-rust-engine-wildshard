// What the zone takes out of the room's code. Paths begin at the room's folder (tools/import-room.ts).
export { Shape } from '/src/look/parts/shape';
export { SCANS } from '/src/look/scans/scans';
export { EVERY, spread, inside } from '/src/zone/city/district';
export { undress } from '/src/zone/city/undress';
export { builtCity, waterOf } from '/src/page/city-file';
export { unpackCity, packCity } from '/src/page/city-pack';
export { cutRooms, opened } from '/src/zone/city/cut';
export { hollows } from '/src/zone/city/bodies';
export { roomsOf } from '/src/zone/city/cuts';
export { standing, thingsOf } from '/src/zone/city/roofs';
export * as roofShapes from '/src/zone/city/roof-shapes';
export { default as roofRows } from '/src/zone/city/roofs/878defec.json';
export { raisedIn } from '/src/zone/city/files';
export { RockLand } from '/src/page/rock';
export { landTris } from '/src/page/land';
export { sheetsOf } from '/src/page/water';
export { sortCity, kindAt } from '/src/page/kinds';
export { HOURS, SUNS } from '/pages/city/hours';
export { default as places } from '/pages/city/places.json';
export { default as now } from '/pages/city/now.json';
export const districts = import.meta.glob('/src/districts/*/shapes.ts', { import: 'shapes', eager: true }) as Record<string, (o: { phone: boolean }) => any>;
export { DETAIL, TURNED } from '/src/look/things/make';
export { Green } from '/src/look/green/green';
export { Rock } from '/src/look/green/cliff';
export { FEW } from '/src/look/stand/street';
export { default as leafList } from '/src/look/green/leaves.json';
export { bakeNoise } from '/src/look/noise';
// what moves by itself: its forms, and where each stands
export { builds as movingForms } from '/src/moving/forms';
export { default as movingRows } from '/src/moving/878defec.json';
export { movers, TOLD } from '/src/moving/movers';
export { Lane } from '/src/moving/lanes';
export { hash2 } from '/src/core/rng';
// steam over the market's pots, and the light it takes from the lamps round it
export { POTS } from '/src/districts/night-market/steam';
export { litBy } from '/src/look/parts/steam';
export { Baker } from '/src/look/light/bake';
export { reaches } from '/src/look/light/round';
export { lying } from '/src/districts/night-market/colours';
export { Boxes as Upright, upright } from '/src/look/light/boxes';
export { lampsOf } from '/tools/city-light';
export { cityLamps } from '/tools/city-lamps';
export { stairLamps, lightAt } from '/src/zone/city/stair-lamps';
export { SignAtlas, SIGNS } from '/src/look/signs';
export { CUT } from '/src/look/street/signs';
// the fronts of the plain city's houses: which window, door, shop, cage or awning is where, and the kit that draws them
export { Block } from '/src/look/kit/block';
import '/src/fronts/kit';
export { fillerOf, hangerOf, inCity, jointOf } from '/src/fronts/form';
export { CityFronts, packFronts, hash as frontHash, nameOf } from '/src/fronts/plain';
export { feetOf } from '/src/fronts/feet';
export { ROOMS } from '/src/look/parts/panes';
// and as plain boxes from some way off
export { Middle, LAMPS, SIGN_LIGHT, IS } from '/src/fronts/middle';
export { keyOf, isHouse, isBoard } from '/src/fronts/plain';
