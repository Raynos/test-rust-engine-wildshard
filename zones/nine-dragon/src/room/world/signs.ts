// Where every sign sits in the picture textures/signs.png. The original drew that picture itself, with its
// own canvas and fonts; tools/shoot-room.ts saved it once, so the lettering is exactly its own.
// Channels: red = main tubes, green = second tubes (frame, subtitle), blue = lit plate.
import type { Texture } from 'three';

export interface SignTile { u0: number; v0: number; u1: number; v1: number; /** width / height */ aspect: number; text: string }
export interface SignAtlas { texture: Texture; vertical: SignTile[]; horizontal: SignTile[]; square: SignTile[]; banner: SignTile[] }

const VERTICAL = [
  '九龍茶樓', '太平大押', '金龍酒家', '永安藥房', '麻雀耍樂', '雲吞麵家', '大排檔', '義體診所',
  '富貴桑拿', '夜來香', '龍鳳冰室', '同福旅館', '和記燒臘', '萬壽香燭', '算命睇相', '跌打醫館',
  '電子零件', '鐘錶金行', '紙紮花店', '天后廟', '網絡茶室', '神經接駁', '涼茶舖', '海鮮酒舫',
  '黑市機件', '上海理髮', '牙科', '當舖', '賭', '霓虹製作', '機械義肢', '長生店',
];
const HORIZONTAL = [
  '九龍疊城', '太平坊', '玉兔茶樓', '龍喉', '平安大藥房', '夜市', '好運麻雀館', '單軌站',
  '義體 CYBER', '酒 BAR 吧', '24H 雲吞', '懸賞', '天后宮', '金鯉舫', '鏽爐', '雲閣',
];
const SQUARE = ['茶', '酒', '押', '藥', '麵', '當', '龍', '福', '賭', '禪', '電', '鬼', '夜', '雨', '囍', '壽'];
const SIZE = 2048;

export function signAtlas(texture: Texture): SignAtlas {
  const tile = (x: number, y: number, w: number, h: number, text: string): SignTile => ({
    u0: (x + 2) / SIZE, v0: 1 - (y + h - 2) / SIZE, u1: (x + w - 2) / SIZE, v1: 1 - (y + 2) / SIZE, aspect: w / h, text,
  });
  const vertical = VERTICAL.map((t, i) => tile((i % 16) * 128, Math.floor(i / 16) * 512, 128, 512, t));
  return {
    texture, vertical,
    horizontal: HORIZONTAL.map((t, i) => tile((i % 4) * 512, 1024 + Math.floor(i / 4) * 128, 512, 128, t)),
    square: SQUARE.map((t, i) => tile((i % 8) * 256, 1536 + Math.floor(i / 8) * 256, 256, 256, t)),
    banner: Array.from({ length: 8 }, (_, i) => vertical[(i * 5) % vertical.length]),
  };
}
