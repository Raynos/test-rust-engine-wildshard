import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';

export type Temple = 0 | 1 | 2;
export const names=['Ember','Gale','Echo'];
export const beat=[8,5,3];
export const dye=[0xce4232,0x23848b,0x884469];
export const trim=[0xffbc4c,0x8fdccd,0xf4a79e];
export const enamel:Paint[]=dye.map((color,i)=>({
  color:[color,trim[i]],finish:26,ao:[.71,.94],
}));
export const ink:Paint[]=[0x863634,0x1b5863,0x622f54].map(color=>({color,finish:26}));
export const light:Paint[]=trim.map((color,i)=>({
  color:[dye[i],color],kind:KIND.glow,emissive:1.151,
}));
export const rose:Paint={color:[0x886068,0xc99682],kind:KIND.rock,ao:[.67,.997],jitter:.058};
export const white:Paint={color:[0xa47976,0xe4bf9c],kind:KIND.rock,ao:[.78,1],jitter:.037};
export const salt:Paint={color:[0xc99175,0xffdeb1],kind:KIND.rock,ao:[.79,.98],jitter:.041};
export const slate:Paint={color:[0x452e47,0x775865],kind:KIND.rock,ao:[.64,.989]};
export const marble:Paint={color:[0x69505d,0x9c7c7a],kind:KIND.rock,jitter:.043,ao:[.68,.99]};
export const bronze:Paint={color:[0x754031,0xd98c48],kind:KIND.metal,ao:[.77,.972]};
export const gilt:Paint={color:[0xce7433,0xffdb85],kind:KIND.metal};
export const verde:Paint={color:[0x214154,0x4f7d7c],kind:KIND.metal};
export const night:Paint={color:[0x302139,0x594054],kind:KIND.metal};
