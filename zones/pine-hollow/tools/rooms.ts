// Writes rooms.txt from src/rooms.ts: node zones/pine-hollow/tools/rooms.ts
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { roomsText } from '../src/rooms.ts';
writeFileSync(join(import.meta.dirname, '../rooms.txt'), roomsText());
