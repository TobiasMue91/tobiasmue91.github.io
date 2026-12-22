"""
Step 1 of the handwriting reader in games/brain_training.html: every digit as a 20x20 picture, digits.npz.

    node variants.mjs 1 30000 syn.json; node variants.mjs 99 3000 synt.json
    python prepare.py <folder with the MNIST ubyte files>     # npm pack mnist-data has them in package/data
    python train.py                                           # writes net.json, the page's NET

Strokes are drawn the way the page draws them (Core.raster); MNIST is cropped and centred to match. Needs numpy, pillow, jax.
"""
import json, random, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw
N=20
def load(kind):
    d=sys.argv[1]+'/';im=np.frombuffer(open(d+kind+'-images-idx3-ubyte','rb').read(),np.uint8,offset=16).reshape(-1,28,28)
    lb=np.frombuffer(open(d+kind+'-labels-idx1-ubyte','rb').read(),np.uint8,offset=8);return im,lb
def norm_img(a):
    # bounding box, long side to 16, centred by box in 20x20
    ys,xs=np.where(a>60);a=a[ys.min():ys.max()+1,xs.min():xs.max()+1];h,w=a.shape;s=16/max(h,w)
    im=Image.fromarray(a).resize((max(1,round(w*s)),max(1,round(h*s))),Image.BILINEAR);o=Image.new('L',(N,N));o.paste(im,((N-im.width)//2,(N-im.height)//2));return np.asarray(o)
def raster(strokes,w=2.0):
    P=np.concatenate([np.array(s) for s in strokes]);mn=P.min(0);mx=P.max(0);s=(16-w)/max(max(mx-mn),1e-6);off=(N-(mx-mn)*s)/2;K=4
    im=Image.new('L',(N*K,N*K));d=ImageDraw.Draw(im);r=w*K/2
    for st in strokes:
        q=[tuple(((np.array(p)-mn)*s+off)*K) for p in st]
        if len(q)>1:d.line(q,fill=255,width=int(w*K),joint='curve')
        for e in (q[0],q[-1]):d.ellipse([e[0]-r,e[1]-r,e[0]+r,e[1]+r],fill=255)
    return np.asarray(im.resize((N,N),Image.BOX))
def f(x):
    return raster(x[1],random.uniform(1.5,2.8))
def g(a):return norm_img(a)
if __name__=='__main__':
    o={}
    with Pool(4) as p:
        for k,s in(('tr','train'),('te','t10k')):
            im,lb=load(s);o['x'+k]=np.stack(p.map(g,list(im),200));o['y'+k]=lb
        for k,s in(('str','syn'),('ste','synt')):
            d=json.load(open(s+'.json'));o['x'+k]=np.stack(p.map(f,d,200));o['y'+k]=np.array([x[0] for x in d])
    np.savez('digits.npz',**o);print({k:v.shape for k,v in o.items()})
