"""write the name on the blank card in the still: python a/name.py st/s4.png st/s4n.png "x,y x,y x,y x,y" (card corners TL TR BR BL as seen, in picture pixels) [scale]"""
import sys,cv2,numpy as np
im=cv2.imread(sys.argv[1]).astype(np.float32); Q=np.float32([[float(v) for v in q.split(',')] for q in sys.argv[3].split()]); k=float(sys.argv[4]) if len(sys.argv)>4 else .74
t=cv2.imread('tx/nm.png',-1); ys,xs=np.where(t[...,3]>60); a=t[ys.min()-6:ys.max()+7,xs.min()-6:xs.max()+7,3].astype(np.float32)/255
w=(np.linalg.norm(Q[1]-Q[0])+np.linalg.norm(Q[2]-Q[3]))/2; h=(np.linalg.norm(Q[3]-Q[0])+np.linalg.norm(Q[2]-Q[1]))/2; S=4; cw,ch=int(w*S),int(h*S); s=min(cw*k/a.shape[1],ch*k*.86/a.shape[0]); a=cv2.resize(a,None,fx=s,fy=s,interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC); C=np.zeros((ch,cw),np.float32); y=(ch-a.shape[0])//2; x=(cw-a.shape[1])//2; C[y:y+a.shape[0],x:x+a.shape[1]]=a
# a hand never writes perfectly even: let the ink breathe a little
r=np.random.default_rng(5); n=cv2.resize(r.uniform(.78,1.,(ch//40+2,cw//40+2)).astype(np.float32),(cw,ch),interpolation=cv2.INTER_CUBIC); C=C*n
M=cv2.getPerspectiveTransform(np.float32([[0,0],[cw,0],[cw,ch],[0,ch]]),Q); H,W=im.shape[:2]; U=3; Mu=np.diag([U,U,1.]).astype(np.float32)@M; m=cv2.warpPerspective(C,Mu,(W*U,H*U),flags=cv2.INTER_AREA); m=cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA); m=cv2.GaussianBlur(m,(0,0),.55)[...,None]
o=im*(1-m*.93)+np.array([34,24,22],np.float32)*m*.93; cv2.imwrite(sys.argv[2],o.clip(0,255).astype(np.uint8)); print('done',w,h)
