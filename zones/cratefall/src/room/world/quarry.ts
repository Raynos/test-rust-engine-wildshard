import { ledgePine } from './trees.ts';
import type { Game } from '../../cuts/types.ts';
import { Rng, fbm } from '../core/util.ts';
import { freeGround } from './flora.ts';
import { ridgeAt } from './layout.ts';

/** Pine stands follow the traversable terrain's shelves. Gate openings keep their sightlines. */
export function plantQuarry(game: Game) {
  const random = new Rng(70241);
  const pine = (x:number,y:number,z:number,h:number,spruce:boolean) => {
    // One draw stream with the trees at the foot of the ridge. Keep the
    // placement sequence independent of branch density and drawing detail.
    const g = game.chunks.leaf(x,z), yaw=random.range(0,Math.PI);
    const seed = Math.floor(x * 8191 + z * 4109);
    g.at(x,y,z,yaw,()=>{
      ledgePine(g,h,spruce,seed);
      // Match low trunk to the stem on accessible ground. Nothing
      // projects into walking space from overhead on the ledges.
      if (game.terrain.reachable(x,z) && game.terrain.slope(x,z) < .38) {
        const height = Math.min(3.8,h*.54);
        g.colCyl(h*(spruce ? .022 : .032),height,{at:[0,height*.5,0],tag:'ridge-pine'});
      }
    });
  };
  for (let z0 = -89; z0 <= 89; z0 += 3.9) for (let x0 = 15; x0 <= 130; x0 += 3.9) {
    const x = x0 + random.range(-1.5, 1.5), z = z0 + random.range(-1.5, 1.5);
    const ridge = ridgeAt(x,z);
    if (ridge < 1.4 || !freeGround(x,z,3.4) || game.terrain.slope(x,z) > 0.57) continue;
    const cover = fbm(x*0.045,z*0.045,3,117);
    if (random.next() > Math.max(0.05,(cover-0.29)*2.7)) continue;
    const species = random.chance(0.65) ? 1 : 0;
    const h = random.range(4.5,10.3) * (0.90+cover*0.24);
    pine(x,game.terrain.h(x,z)-.38,z,h,!!species);
  }
  // Small, wind-exposed pines mark shelves on the eastern sandstone rim.
  // Leave the toe open for the drone camps. Each trunk stands on terrain.
  for(let z0=101;z0<238;z0+=3.4) for(let x0=237;x0<249;x0+=3.3){
    const x=x0+random.range(-1.1,1.1), z=z0+random.range(-1.1,1.1);
    const slope=game.terrain.slope(x,z);
    if(slope>.28 || !freeGround(x,z,1.3) || fbm(x*.043,z*.071,2,905)<.43)continue;
    const h=random.range(2.5,5.8)*(1-slope);
    pine(x,game.terrain.h(x,z)-.15,z,h,true);
  }
}
