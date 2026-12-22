// Cut: people and crawlers. The room's rig file names them; only its riding animals are built here.
const gone = (what: string) => (): never => { throw new Error(`${what} stayed behind in the room`); };
export const buildCrawler = gone('crawlers'), buildPersonRig = gone('people');
