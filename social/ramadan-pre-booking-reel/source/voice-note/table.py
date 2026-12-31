"""photo of the phone on the table -> table.jpg (phone made perfectly straight) + table.json. python table.py still.png "x,y x,y x,y x,y" (rim corners TL TR BR BL, 4x picture)"""
import sys,json,cv2,numpy as np
sys.path.insert(0,'/tmp/claude-0/s/889291220374/scratchpad/real'); import up
im=cv2.imread(sys.argv[1]); e=up.esr(im); b=cv2.resize(im,(e.shape[1],e.shape[0]),interpolation=cv2.INTER_LANCZOS4).astype(np.float32); a=e*.62+b*.38
Q=np.float32([[float(v) for v in q.split(',')] for q in sys.argv[2].split()]); w=(np.linalg.norm(Q[1]-Q[0])+np.linalg.norm(Q[2]-Q[3]))/2; h=(np.linalg.norm(Q[3]-Q[0])+np.linalg.norm(Q[2]-Q[1]))/2; c=Q.mean(0)
P=np.float32([[c[0]-w/2,c[1]-h/2],[c[0]+w/2,c[1]-h/2],[c[0]+w/2,c[1]+h/2],[c[0]-w/2,c[1]+h/2]]); M=cv2.getPerspectiveTransform(Q,P); o=cv2.warpPerspective(a,M,(a.shape[1],a.shape[0]),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
r=np.random.default_rng(2); o+=cv2.GaussianBlur(r.standard_normal(o.shape[:2]).astype(np.float32),(0,0),1.1)[...,None]*3.2; cv2.imwrite('c/table.jpg',o.clip(0,255).astype(np.uint8),[1,97])
z=float(sys.argv[3]) if len(sys.argv)>3 else 24; sw=w-2*z; sh=min(h-2*z,sw*2340/1080); R=dict(rect=[float(c[0]-sw/2),float(c[1]-sh/2),float(sw),float(sh)],radius=float(sw*.128),end=.60,dy=-40); json.dump(R,open('c/table.json','w')); print('rim',round(w),round(h),'screen',round(sw),round(sh),round(sh/sw,3),'centre',c)
