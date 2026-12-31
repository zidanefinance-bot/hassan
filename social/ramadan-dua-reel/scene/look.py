"""quick look: mix light passes and tone-map.  look.py out.jpg scale  file:gain[:r,g,b] ..."""
import sys,numpy as np,cv2
def tone(x): 
    x=np.maximum(x,0); a=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14); return np.clip(a,0,1)
s=0
for q in sys.argv[3:]:
    p=q.split(':'); c=np.array([float(v) for v in p[2].split(',')]) if len(p)>2 else 1; s=s+np.load(p[0]+'.npy')[...,:3].astype(np.float32)*float(p[1])*c
y=tone(s*.62)**(1/2.2)*255; y=y[...,::-1].astype(np.uint8); k=float(sys.argv[2]); cv2.imwrite(sys.argv[1],cv2.resize(y,None,fx=k,fy=k,interpolation=3) if k!=1 else y)
