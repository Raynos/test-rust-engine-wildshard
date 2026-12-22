import type { CaveChunk } from './cavemesh.worker.ts';
import { verifyCavePack } from './cavesignature.ts';
import { readCaveAsset } from './caveasset.ts';

export async function packedCave(id:'mines'|'heartwood'|'heartCrown', expected: string):Promise<CaveChunk[]|null>{
  const asset=await readCaveAsset(id);
  if(!asset)return null;
  try { verifyCavePack(asset.input,expected); } catch (err) { console.warn(err); return null; }
  try{
    type Row=Pick<CaveChunk,'key'|'origin'|'bounds'>&{lengths:number[]};
    const rows:Row[]=asset.rows, data=asset.buffer;
    let offset=asset.offset;
    return rows.map(({key,origin,bounds,lengths})=>{
      const f=(n:number)=>{const a=new Float32Array(data,offset,n);offset+=n*4;return a;};
      const positions=f(lengths[0]),normals=f(lengths[1]),attrs=f(lengths[2]);
      const indices=new Uint32Array(data,offset,lengths[3]);offset+=indices.byteLength;
      return {key,origin,bounds,positions,normals,attrs,indices};
    });
  }catch{return null;}
}
