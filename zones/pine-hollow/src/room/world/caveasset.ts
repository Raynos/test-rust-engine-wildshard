import { caveUrls } from './caveurls.ts';

/** The pack is compressed independently of HTTP Content-Encoding. */
type AssetId=keyof typeof caveUrls;
const prefetched=new Map<AssetId,ReturnType<typeof decode>>();
export function prefetchCaveAssets(ids:AssetId[]):void{
  for(const id of ids)if(caveUrls[id]&&!prefetched.has(id))prefetched.set(id,decode(id));
}
export function readCaveAsset(id:AssetId){
  const ready=prefetched.get(id);
  prefetched.delete(id);
  return ready??decode(id);
}
async function decode(id:AssetId){
  const url=caveUrls[id];
  if(!url || typeof DecompressionStream==='undefined')return;
  try{
    const response=await fetch(url);
    if(!response.ok || !response.body)return;
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const buffer=await new Response(stream).arrayBuffer();
    const size=new DataView(buffer).getUint32(0,true);
    const header=new TextDecoder().decode(new Uint8Array(buffer,4,size));
    const {rows,input} = JSON.parse(header);
    return {rows,input,buffer,offset:(size+7)&~3};
  }catch{return;}
}
