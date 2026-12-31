"""find the windows of a night still. python lights.py r2 [th]  -> prints them and draws numbers"""
import sys,os; H0=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[H0,H0+'/..']
from relight import *
n=sys.argv[1]; th=float(sys.argv[2]) if len(sys.argv)>2 else .30; amin=int(sys.argv[3]) if len(sys.argv)>3 else 60; hi,d=prep(n); M,A=split(hi); l,p,k=panes(A,th,amin); print(n,len(p)); p=sorted(p,key=lambda q:q[1])
o=hi.copy()
if len(p)<90:
    for i,(x,y,a) in enumerate(p): cv2.circle(o,(int(x),int(y)),5,(0,255,0),-1); cv2.putText(o,str(i),(int(x)+6,int(y)-6),0,1.,(0,255,0),2); print(i,int(x),int(y),int(a),end=' | ')
os.makedirs(H0+'/pv',exist_ok=True); m=(gam(M)*255).clip(0,255).astype(np.uint8); a=(gam(np.clip(A,0,None))*255).clip(0,255).astype(np.uint8); cv2.imwrite(f'{H0}/pv/{n}_l.jpg',cv2.resize(np.hstack([o,m,a,cv2.cvtColor((d*255).astype(np.uint8),cv2.COLOR_GRAY2BGR)]),None,fx=.42,fy=.42,interpolation=cv2.INTER_AREA),[1,90]); np.save(f'{H0}/{n}_p.npy',np.array(p,np.float32))
