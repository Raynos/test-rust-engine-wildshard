// Cut: the room's two height surveys of real mountains came in through its bundler. Here they are files.
import { readFileSync } from 'node:fs';

const read = (name: string): string => `data:,${readFileSync(new URL(`../../assets/survey/${name}.bin`, import.meta.url)).toString('base64')}`;
export const wasatch = read('wasatch'), capitan = read('capitan');
