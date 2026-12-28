// The city's signs in numbers, assets/boards.json, and the letters they wear, assets/letters.png: red the glow round a letter's tubes, green the tubes, blue the letter filled (the room: src/things/signs.ts, letterSheet). The letters of a word lie one behind the other.
//   node tools/boards.ts <room folder> <import-things' file>
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { newest, noted } from '../src/lists.ts';
import { LETTERS } from '../shaders/boards.ts';

const [room, file] = process.argv.slice(2) as [string, string], assets = new URL('../assets/', import.meta.url), { across, down, cell } = LETTERS;
const lists = newest('boards', file);
const { words, signs } = JSON.parse(readFileSync(`${file}.signs.json`, 'utf8')) as { words: string[][]; signs: number[][] };
for (const [name, face] of [['song', 'Nine Dragon Song'], ['kai', 'Nine Dragon Kai']] as const) if (!GlobalFonts.register(readFileSync(`${room}/src/look/letters/${name}.woff2`), face)) throw new Error(`${face} can't be read`);
const letters = words.flat(); if (letters.length > across * down) throw new Error(`${letters.length} letters, and the sheet has room for ${across * down}`);
const canvas = createCanvas(across * cell, down * cell), c = canvas.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height); c.globalCompositeOperation = 'lighter'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
letters.forEach((is, i) => {
  const kai = is.startsWith('kai'), letter = is.slice(kai ? 3 : 4), x = (i % across + .5) * cell, y = (Math.floor(i / across) + .53) * cell, k = cell / 96;
  c.save(); c.beginPath(); c.rect(x - cell / 2 + 1, y - cell * .53 + 1, cell - 2, cell - 2); c.clip(); c.font = kai ? `700 ${cell * .8}px "Nine Dragon Kai"` : `900 ${cell * .76}px "Nine Dragon Song"`;
  c.shadowColor = c.strokeStyle = '#f00'; c.shadowBlur = 11 * k; c.lineWidth = 3 * k; c.strokeText(letter, x, y); c.shadowBlur = 0; c.strokeStyle = '#0f0'; c.lineWidth = 3.4 * k; c.strokeText(letter, x, y); c.fillStyle = '#00f'; c.fillText(letter, x, y); c.restore();
});
let first = 0; const lie = words.map((w) => { const at = [first, w.length]; first += w.length; return at; });
writeFileSync(new URL('letters.png', assets), canvas.toBuffer('image/png')); writeFileSync(new URL('boards.json', assets), JSON.stringify({ words: lie, signs })); noted('boards', lists); console.log(signs.length, 'signs,', words.length, 'words,', letters.length, 'letters');
