/** The lookouts laid the stones on the actual bearings of the five
 * roads. They still work as a compass if the map is closed. */
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { PI, TAU, V } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone } from '../zone.ts';

const {sin,cos}=Math;
const dark:Paint={color:0x443448};
const brass:Paint={color:0xdfa655,kind:KIND.metal};
const warm:Paint={color:0xffe4a7};
const red:Paint={color:0xc14a32};
const tile=[0x275162,0x315769,0x366571,0x40717e,0x2e555d,0x2b555f];
const chalk=[0xd4b188,0xe0bc8d,0xb99474,0xdac08f,0xe2c897,0xd2b593];

export function bearings(z:Zone){
  const at=z.pt('windfall',25.6,-13.6);
  const b=z.kit('windfall').at(at.x,at.y,at.z,0).b;
  const pt=(a:number,r:number,h:number)=>V(sin(a)*r,h,cos(a)*r);
  b.cyl(3.09,3.11,.094,72,dark,0,-.088);
  function ring(n:number,ri:number,ro:number,y:number,tones:number[],gap=.0032){
    for(let i=0;i<n;i++){
      const a=i*TAU/n+gap,c=(i+1)*TAU/n-gap;
      b.quad(pt(a,ri,y),pt(a,ro,y),pt(c,ro,y),pt(c,ri,y),{color:tones[(i*13+Math.floor(i/2)+Math.round(15*ri))%tones.length]});
    }
  }
  // Slate and sun-bleached limestone, broken at the outer edge.
  ring(24,.05,1.29,.008,tile);
  ring(36,1.31,1.84,.009,tile);
  ring(48,1.87,2.04,.009,chalk);
  ring(48,2.061,2.667,.009,tile);
  ring(60,2.688,3.057,.008,chalk);
  for(const r of [1.3,1.855,2.051,2.68,3.074])b.ring(r,.017,5,80,brass,0,.008);
  for(let i=0;i<16;i++){
    const a=TAU*i/16,r=i%2?1.071:i%4?1.46:1.786;
    const side=i%4?.112:.192;
    b.tri(pt(a,.112,.018),pt(a,r,.018),pt(a+side,.683,.018),i%4===0?red:brass);
    b.tri(pt(a,.112,.018),pt(a-side,.683,.018),pt(a,r,.018),warm);
  }
  b.cyl(.391,.409,.021,36,brass,0,.01);
  b.cyl(.353,.371,.015,36,red,0,.018);
  const close=detail(b,'near');
  for(let i=0;i<72;i++){
    const a=TAU*i/72;
    b.push().rotateY(a);
    b.box(i%6?.014:.041,.01,i%6?.093:.201,i%6?brass:warm,0,.014,i%6?2.60:2.54);
    if(i%2===0){
      b.push().translate(0,.011,2.863).rotateY(PI/4).box(.143,.008,.143,i%6?dark:red).pop();
    }
    b.pop();
  }
  for(const id of ['northgate','eastmarch','anchorhold','kitewick','goatfell']){
    const d=z.isl(id).def;
    const a=Math.atan2(d.x-at.x,d.z-at.z);
    b.push().rotateY(a).translate(0,.019,2.306).rotateY(PI).rotateX(-PI/2);
    caption(b,id.toUpperCase(),.168,1.104,warm);
    b.pop();
    b.tri(pt(a,3.047,.02),pt(a+.048,2.726,.02),pt(a-.048,2.726,.02),dark);
    b.tri(pt(a,3.012,.024),pt(a+.033,2.75,.024),pt(a-.033,2.75,.024),warm);
  }
  for(let i=0;i<12;i++){
    const a=i*TAU/12;
    b.tri(pt(a,.313,.035),pt(a+.22,.183,.035),pt(a-.22,.183,.035),brass);
  }
  b.cyl(.158,.169,.015,24,brass,0,.038);
  close();
}
