import { balanceGates } from '../dungeon/balance.ts';
import type { UndercroftLayout } from '../dungeon/layout.ts';
import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';
import { Relief } from './embossing.ts';
const G=M.gilt, B=M.bronze, N=M.cavity, S=M.signal_glass;

// Two cheeks cast around the belt in the wall. The ornament at the
// spring line repeats the diamond cut of the Keeper's palm. The bottom
// of the case leaves the existing two-metre navigation space untouched.
export function balanceHouses(g:Builder,L:UndercroftLayout) {
  for(const gate of balanceGates(L)) {
    const {x,y,z,yaw}=gate,u=Math.sin(yaw),v=Math.cos(yaw);
    const point=(across:number,out:number)=>[x+v*across-u*out,z-u*across-v*out];
    const face=(out:number)=>{
      const [a,b]=point(0,out);
      return new Relief(g,a,y,b,yaw);
    };
    const beam=(across:number,h:number,out:number,w:number,t:number,d:number,m:number)=>{
      const [a,b]=point(across,out);
      g.box(a,y+h,b,w,t,d,yaw,0,m,3);
    };
    beam(0,1.38,-.955,1.42,2.67,.32,M.carved);
    beam(0,1.32,-.59,1.18,2.54,.072,N);
    const plate=face(-.496);
    for(const sign of [-1,1]){
      const k=sign*1.14;
      beam(k,1.23,-.12,.176,2.448,.708,M.carved);
      beam(k,1.24,.559,.216,2.46,.04,B);
      beam(k,1.09,.607,.085,2.176,.027,M.jade);
      beam(k,1.34,.645,.031,2.47,.027,G);
      for(const cx of [.607,.8,.928]){
        const [a,b]=point(sign*cx,.5);
        g.cyl(a,y+1.03,b,cx===.8?.036:.024,2.23,B,7);
      }
      plate.rib([[.776*sign,-1.1],[.776*sign,2.51],[.569*sign,3.03],[0,3.55]],.06,0,B);
      plate.rib([[.65*sign,-1.1],[.65*sign,2.41],[.49*sign,2.866],[0,3.29]],.019,.042,G);
      const r=face(.67);
      r.rib([[1.14*sign,1.47],[.855*sign,1.76],[.772*sign,2.103],[.46*sign,2.354],[0,2.45]],.093,.041,B);
      r.rib([[1.14*sign,1.37],[.798*sign,1.73],[.69*sign,2.046],[.396*sign,2.259],[0,2.346]],.022,.06,G);
      for(const t of [-.78,.78,2.72])r.gem(1.14*sign,t,.11,.198,G,.052,4,.018);
    }
    for(const [h,t,d,m] of [[-1.256,.072,.83,B],[-1.162,.042,.91,G],[-1.077,.052,.85,N],
      [3.397,.097,.83,B],[3.55,.046,.89,G],[3.79,.157,.794,M.carved],[3.98,.062,.86,B]]){
      beam(0,h,-.015,1.45,t,d,m);
    }
    // Ears key into the wall. On the upper parapet they grab its edge.
    const seat=gate.room==='loft'?-1.04:1.18;
    for(const s of [-1,1]){
      beam(s*1.14,seat,-1.014,.157,.214,.408,M.bronze);
      beam(s*1.14,seat,-.67,.202,.253,.097,M.gilt);
      if(gate.room==='chamber')beam(s*1.12,-3.29,-.764,.213,2.33,.337,M.carved);
    }
    const cap=face(.544);
    cap.panel([[-.992,3.39],[-.97,1.913],[-.851,2.31],[-.46,2.53],[0,2.59],[.46,2.53],[.851,2.31],[.97,1.913],[.992,3.39]],M.lapis,.018,.81,.041);
    cap.eye(0,2.994,.376,.317,.057,.092,G);
    cap.gem(0,2.994,.126,.21,M.jade,.1,4);
    for(const j of [-2,-1,1,2])cap.rib([[.377*j,2.692],[.387*j,3.326]],.013,.052,B);
  }
}

// The fourth casting is a hand turned down. The long lower fingers have
// been rubbed back to bright copper by the keepers. Its double cable
// moves with the weight and disappears into the dark throat of the case.
export function hangingHand(g:Builder) {
  for(const s of [-1,1]) {
    g.cyl(.143*s,1.481,.067,.036,1.123,N,7);
    g.cyl(.143*s+.031,1.481,.061,.009,1.121,G,5);
    g.lathe(s*.143,0,.067,[[.56,.046,G],[.67,.069,B],[.721,.061,B],[.77,.05,N]],10);
  }
  g.lathe(0,0,.06,[[.066,.216,N],[.11,.239,G],[.139,.264,B],[.17,.258,M.lapis],
    [.446,.359,B],[.49,.397,G],[.515,.381,B],[.569,.394,G],[.631,.256,B],[.65,0,N]],24,6);
  g.box(0,-.138,.042,.267,.27,.129,0,0,B);
  const r=new Relief(g,0,0,-.094);
  r.panel([[-.268,.19],[.267,.19],[.316,-.213],[.262,-.426],[-.246,-.401],[-.322,-.238]],M.ochre,.004,1,.044,G);
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.142;
    const bottom=[-.786,-.983,-.954,-.825][i];
    const drift=(i-1.5)*.071;
    const joint=bottom*.45-.238;
    r.rib([[x,-.36],[x+drift*.58,joint],[x+drift,bottom]],.067,.015,B);
    r.rib([[x,-.372],[x+drift*.58,joint],[x+drift,bottom]],.021,.066,G);
    r.gem(x+drift*.58,joint,.071,.057,G,.081,7);
    r.gem(x+drift,bottom,.045,.078,M.jade,.055,4,.013);
  }
  r.rib([[-.201,-.049],[-.385,-.197],[-.436,-.385],[-.541,-.482]],.071,.081,G);
  r.gem(-.396,-.251,.092,.097,B,.098,8);
  r.gem(0,-.114,.231,.241,N,.047,8,.031);
  r.eye(0,-.114,.157,.177,.021,.082,G,8);
  r.gem(0,-.114,.097,.146,S,.103,4,.016);
  for(const s of [-1,1])r.rib([[s*.226,.101],[s*.336,.467],[s*.361,.523]],.021,.29,G);
}
