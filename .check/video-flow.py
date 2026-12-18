"""Independent image-motion proxy near the index, used only for evaluation."""
import json
import sys
from pathlib import Path
import numpy as np
import cv2

root=Path(sys.argv[1])
for name in sys.argv[2:]:
    rows=json.loads((root/(name+'.json')).read_text())
    out=[]
    prev=None
    for i,row in enumerate(rows):
        frame=cv2.imdecode(np.fromfile(root/name/f'{i}.png',dtype='uint8'),cv2.IMREAD_GRAYSCALE)
        h,w=frame.shape
        flow=None
        if i and rows[i-1]['hand'] and row['hand'] and row['t']-rows[i-1]['t']<170:
            finger=rows[i-1]['hand'][8]
            center=np.array([finger['x']*w,finger['y']*h])
            grid=np.mgrid[-2:3,-2:3].reshape(2,-1).T
            pts=np.float32(center+grid*(h/60))
            opts=dict(winSize=(max(11,h//18),)*2,maxLevel=2)
            dst,good,err=cv2.calcOpticalFlowPyrLK(prev,frame,pts,None,**opts)
            back,ok,_=cv2.calcOpticalFlowPyrLK(frame,prev,dst,None,**opts)
            use=(good.ravel()>0)&(ok.ravel()>0)&(err.ravel()<26)&(np.linalg.norm(back-pts,axis=1)<1.6)
            if use.sum()>=10:
                vectors=(dst-pts)[use]*np.array([-560/h,560/h])
                v=np.median(vectors,axis=0)
                if np.median(np.linalg.norm(vectors-v,axis=1))<4:
                    flow=v.tolist()
        out.append(flow)
        prev=frame
    print(name,'reliable pairs',sum(x is not None for x in out))
    (root/(name+'-flow.json')).write_text(json.dumps(out))
