"""Full HD version of the still with exactly the crop the clip has. hi.py shot still W H (clip size)"""
import sys,cv2,numpy as np
from up import esr
MIX=float(sys.argv[5]) if len(sys.argv)>5 else .62
n,f,W,H=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); im=cv2.imread(f); h,w=im.shape[:2]; k=max(W/w,H/h); rw,rh=round(w*k),round(h*k); a,b=(rw-W)//2,(rh-H)//2
x0,x1,y0,y1=a/rw,(a+W)/rw,b/rh,(b+H)/rh; OW,OH=round(1920*W/H),1920
e=esr(im,2); E,F=e.shape[0],e.shape[1]; M=lambda q,ww,hh: cv2.resize(q[round(y0*hh):round(y1*hh),round(x0*ww):round(x1*ww)],(OW,OH),interpolation=cv2.INTER_AREA if ww>OW*1.05 else cv2.INTER_LANCZOS4)
o=M(e,F,E)*MIX+M(im.astype(np.float32),w,h)*(1-MIX); cv2.imwrite(f'hi/{n}.png',o.clip(0,255).astype(np.uint8)); print(n,o.shape)
