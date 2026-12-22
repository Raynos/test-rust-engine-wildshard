import { BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import { verifyCavePack } from './cavesignature.ts';
import { readCaveAsset } from './caveasset.ts';

// Seeded dressing can differ with construction order. Reuse irradiance only
// for identical vertex positions and normals in this realm's light field.
export function lightKey(g:BufferGeometry):string {
  let a=2166136261,b=5381;
  for(const name of ['position','normal']){
    const v=g.getAttribute(name).array;
    const bits=new Uint32Array(v.buffer,v.byteOffset,v.length);
    for(const word of bits){a=Math.imul(a^word,16777619);b=(Math.imul(b,33)^word)>>>0;}
  }
  return g.getAttribute('position').count+'-'+(a>>>0)+'-'+b;
}

export async function caveLight(id:'minesLight'|'heartLight'){
  const asset=await readCaveAsset(id);
  if(!asset)return;
  try{
    const rows:[string,number][]=asset.rows, data=asset.buffer;
    let offset=asset.offset;
    const cache=new Map<string,Float32Array>();
    for(const [key,n] of rows){cache.set(key,new Float32Array(data,offset,n));offset+=4*n;}
    return {cache,input:asset.input};
  }catch{return;}
}

export function checkedLight(pack: Awaited<ReturnType<typeof caveLight>>, expected: string) {
  if (!pack) return;
  try { verifyCavePack(pack.input,expected); } catch (err) { console.warn(err); return; }
  return pack.cache;
}

export function restoreLamp(cache:Map<string,Float32Array>|undefined){
  if(!cache)return undefined;
  return (g:BufferGeometry)=>{
    const data=cache.get(lightKey(g));
    if(!data)return false;
    if(data.length)g.setAttribute('aLampLit',new BufferAttribute(data,3));
    return true;
  };
}
