# most-off.py FOLDER : the largest difference of any dot in any colour between NAME-own.png and each other picture, the page's two signs left out.
import glob,os,sys
import numpy as np
from PIL import Image
def load(p):
    v=np.asarray(Image.open(p).convert('RGB')).astype(np.int16).copy(); v[:100,1300:2200]=0; v[:80,2540:]=0; return v
f=sorted(glob.glob(os.path.join(sys.argv[1],'*-own.png')))[0]; a=load(f)
for p in sorted(glob.glob(f.replace('-own.png','-*.png'))):
    if p==f: continue
    d=np.abs(load(p)-a).max(2); y,x=np.unravel_index(d.argmax(),d.shape)
    print(f"{os.path.basename(p):<34} most {d.max():3d} of 255 at {x},{y} | dots off by 1: {int((d==1).sum())}, by 2 or more: {int((d>1).sum())}, by 5 or more: {int((d>4).sum())}")
