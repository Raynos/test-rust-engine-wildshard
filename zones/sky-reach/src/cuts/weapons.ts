// Cut: weapons. The market stall paints three fans in these colours (room: entities/weapons.ts).
export interface FanStyle { cloth: [number, number]; rib: number; edge: number; glow: number; print?: string }
export const FAN_STYLES: Record<string, FanStyle> = {
  fan_paper: { print: 'orchard', cloth: [0xdb5445, 0xffedbe], rib: 0x95452e, edge: 0x609568, glow: 0 },
  fan_hornrib: { print: 'horn', cloth: [0x8f4829, 0xffc463], rib: 0xebe0a3, edge: 0xdd9934, glow: 0.45 },
  fan_lantern: { print: 'lantern', cloth: [0x971c30, 0xffb642], rib: 0x491631, edge: 0xff9241, glow: 2.05 },
  fan_mossleaf: { print: 'moss', cloth: [0x147560, 0xaed747], rib: 0x224738, edge: 0xe2f664, glow: 0.96 },
};
