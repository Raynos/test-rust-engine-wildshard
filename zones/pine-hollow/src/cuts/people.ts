// Cut: people and crawlers. The room's rig file names them; only its riding animals are built here.
const gone = (what: string) => (..._: unknown[]): any => { throw new Error(`${what} stayed behind in the room`); };
export const buildCrawler = gone('crawlers'), buildPersonRig = gone('people'), varyLook = gone('people'), revolverGeometry = gone('the hunter\'s revolver');
export const NPC_LOOKS: Record<string, any> = {}, MAREN: any = {};
export class Avatar { [name: string]: any; constructor(..._: unknown[]) { gone('people')(); } }
