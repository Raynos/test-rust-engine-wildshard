# python3 tools/road-map.py map.json out.png [x0 z0 x1 z1]   draws the map; reddish = rock, white = things, lines = roads from roads.json beside the map
import json,sys,os
from PIL import Image,ImageDraw
m=json.load(open(sys.argv[1]));N=m['N'];box=[int(v) for v in sys.argv[3:7]] or [-250,-250,250,250];w=box[2]-box[0];h=box[3]-box[1];k=max(1,1500//max(w,h))
im=Image.new('RGB',(w+1,h+1));px=im.load()
for z in range(box[1],box[3]+1):
    for x in range(box[0],box[2]+1):
        i=(z+250)*N+x+250;y=m['land'][i];v=max(0,min(1,(y+20)/60));c=[int(40+150*v),int(50+120*v),int(90+30*v)]
        if int(y//5)!=int(m['land'][min(N*N-1,i+1)]//5) or int(y//5)!=int(m['land'][min(N*N-1,i+N)]//5): c=[a//2 for a in c]
        if m['rock'][i]: c=[190,70,50]
        if m['thing'][i]: c=[250,250,250]
        px[x-box[0],z-box[1]]=tuple(c)
im=im.resize(((w+1)*k,(h+1)*k),0);d=ImageDraw.Draw(im);at=lambda x,z:((x-box[0]+.5)*k,(z-box[1]+.5)*k)
for g in range(-250,251,25 if w>200 else 10):
    d.line([at(g,box[1]),at(g,box[3])],fill=(90,90,90));d.line([at(box[0],g),at(box[2],g)],fill=(90,90,90));d.text(at(g,box[1]),str(g),fill='yellow');d.text(at(box[0],g),str(g),fill='yellow')
p=os.path.join(os.path.dirname(sys.argv[1]),'roads.json')
if os.path.exists(p):
    for r in json.load(open(p)): d.line([at(a[0],a[-1]) for a in r],fill=(80,255,120),width=3)
im.save(sys.argv[2])
