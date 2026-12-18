"""Extract real webcam frames and source-app cues. Usage: python video-frames.py EXTERNAL_DIR"""
import sys
import json
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageSequence

root = Path(sys.argv[1])
if root.resolve().is_relative_to(Path.cwd().resolve()):
    raise ValueError("Keep footage outside the project")

def read_movie():
    video = cv2.VideoCapture(str(root/'air.mp4'))
    prev = None
    while True:
        ok, frame = video.read()
        if not ok:
            break
        t = int(round(video.get(cv2.CAP_PROP_POS_MSEC)))
        crop = frame[27:207,:240]
        b,g,r = cv2.split(crop[27:41,37:111].astype('int16'))
        on = bool((g-r).sum()>0)
        # The right half is a second, same-scale canvas. Ignore its UI.
        ink = (frame[27:207,240:480].mean(axis=2)<80).astype(np.uint8)
        ink[:20,:]=0
        ink[:,195:]=0
        point=None
        if on and prev is not None and ink.any():
            # A new stroke tip is the most distant part of the new ink.
            delta = cv2.distanceTransform(1-prev,cv2.DIST_L2,5)*ink
            if 2 < delta.max() < 55:
                y,x = np.where(delta>delta.max()-1.6)
                if np.ptp(x) < 12 and np.ptp(y) < 12:
                    point=[round(float(x.mean()),1),round(float(y.mean()),1)]
        prev=ink
        yield t,crop,on,point
    video.release()

def read_gif():
    t=0
    grid=np.arange(-10,11)
    radius=np.hypot(grid[:,None],grid)
    marker=np.where(radius<7,1,np.where(radius<=10,-1,0)).astype('float32')
    for frame in ImageSequence.Iterator(Image.open(root/'white.gif')):
        crop=cv2.cvtColor(np.asarray(frame.convert('RGB'))[75:555,662:1302],cv2.COLOR_RGB2BGR)
        b,g,r=cv2.split(crop.astype('int16'))
        red=(r-g>100)&(r-b>100)
        on=bool(red[:50,:170].sum()>200)
        point=None
        if on:
            signal=np.where(red,1,np.where((b>210)&(g>210)&(r>210),-1,0)).astype('float32')
            score=cv2.matchTemplate(signal[54:,:],marker,cv2.TM_CCORR)
            _,peak,_,(x,y)=cv2.minMaxLoc(score)
            if peak>235:
                point=[x+10,y+64]
        yield t,crop,on,point
        t+=frame.info['duration']

def read_pointing():
    # Single-finger drawing and hand movements. No source pinch labels.
    t=0
    for frame in ImageSequence.Iterator(Image.open(root/'pro.gif')):
        crop=cv2.cvtColor(np.asarray(frame.convert('RGB')),cv2.COLOR_RGB2BGR)
        yield t,cv2.copyMakeBorder(crop,37,38,0,0,cv2.BORDER_CONSTANT),None,None
        t+=frame.info['duration']

for name,read in [('air',read_movie),('white',read_gif),('pro',read_pointing)]:
    if sys.argv[2:] and name not in sys.argv[2:]:
        continue
    folder=root/name
    folder.mkdir(exist_ok=True)
    rows=[]
    for i,(t,crop,on,point) in enumerate(read()):
        if point is not None:
            point=[round((.5+(crop.shape[1]/2-point[0])/crop.shape[0])*560,2),round(point[1]*560/crop.shape[0],2)]
        rows.append(dict(t=t,on=on,ref=point))
        cv2.imencode('.png',crop,[cv2.IMWRITE_PNG_COMPRESSION,1])[1].tofile(folder/f'{i}.png')
    print(name,len(rows),rows[-1]['t'],sum(bool(r['on']) for r in rows),sum(bool(r['ref']) for r in rows))
    print([i for i,r in enumerate(rows) if i==0 or r['on']!=rows[i-1]['on']])
    (folder/'frames.json').write_text(json.dumps(rows))
