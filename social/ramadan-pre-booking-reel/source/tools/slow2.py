"""Even slow motion for an acted shot: every output frame is a soft (cubic B-spline) average of four clip frames, each moved along the motion to exactly that moment.
No pulsing, and the texture that boils from frame to frame in the clip calms down.   slow2.py shot n_out W H     clips/<shot>_{col,es} -> clips/<shot>_h    env T0 T1 EASE TH GAIN OUT"""
import sys,os,glob,numpy as np,cv2
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; E=lambda k,d: float(os.environ.get(k,d)); cv2.setNumThreads(int(E('TH',2)))
def main(shot,n,W,H):
    c=sorted(glob.glob(f'{R}clips/{shot}_col/*.png')); es=sorted(glob.glob(f'{R}clips/{shot}_es/*.png')); K=min(len(c),len(es)); t0,t1=E('T0',0),min(E('T1',K-1),K-1); x=np.linspace(0,1,n); z=E('EASE',0); ts=t0+(t1-t0)*((1-z)*x+z*(1-(1-x)**2))
    h,w=cv2.imread(c[0]).shape[:2]; yy,xx=np.mgrid[0:h,0:w].astype(np.float32); YY,XX=np.mgrid[0:H,0:W].astype(np.float32); cl=cv2.createCLAHE(2.,(6,10)); D=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); D.setFinestScale(0); D.setGradientDescentIterations(30); D.setVariationalRefinementIterations(8)
    Im={}; Fl={}; Hi={}
    def im(k):
        if k not in Im: a=cv2.imread(c[k]); Im[k]=(a.astype(np.float32),cl.apply(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY)))
        return Im[k]
    def fl(a,b):
        if (a,b) not in Fl: f=D.calc(im(a)[1],im(b)[1],None); Fl[a,b]=cv2.GaussianBlur(cv2.merge([cv2.medianBlur(f[...,0].copy(),5),cv2.medianBlur(f[...,1].copy(),5)]),(0,0),.8)
        return Fl[a,b]
    def hi(k):
        if k not in Hi: Hi[k]=cv2.imread(es[k])
        return Hi[k]
    wl=lambda a,F: cv2.remap(a,xx+F[...,0],yy+F[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    def wh(a,F): G=cv2.resize(F,(W,H),interpolation=cv2.INTER_LINEAR)*np.float32([W/w,H/h]); return cv2.remap(a,XX+G[...,0],YY+G[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    o=f'{R}clips/{shot}_{os.environ.get("OUT","h")}'; os.makedirs(o,exist_ok=True); [os.remove(p) for p in glob.glob(o+'/*.png')]; B=lambda u: [(1-u)**3/6,(3*u**3-6*u*u+4)/6,(-3*u**3+3*u*u+3*u+1)/6,u**3/6]; gain=E('GAIN',1.35)
    for j,t in enumerate(ts):
        i=int(min(max(int(t),0),K-2)); u=float(t-i)
        for q in (Im,Hi): [q.pop(k) for k in list(q) if k<i-1]
        [Fl.pop(k) for k in list(Fl) if min(k)<i-1]
        f01,f10=fl(i,i+1),fl(i+1,i); a=-(1-u)*u*f01+u*u*f10; b=(1-u)**2*f01-u*(1-u)*f10; P={i:a,i+1:b}
        if i>0: f=fl(i,i-1); P[i-1]=a+wl(f,a)
        if i+2<K: f=fl(i+1,i+2); P[i+2]=b+wl(f,b)
        L={k:cv2.GaussianBlur(wl(im(k)[0],P[k]),(0,0),1.6) for k in P}; ref=L[i]*(1-u)+L[i+1]*u; bw=dict(zip((i-1,i,i+1,i+2),B(u))); num=0; den=0
        for k in P:
            e=np.linalg.norm(L[k]-ref,axis=2); q=np.exp(-(e/26.)**2)+(.02+.35*((1-u) if k==i else u) if k in (i,i+1) else 0); q=cv2.resize(cv2.GaussianBlur((bw[k]*q).astype(np.float32),(0,0),1.2),(W,H),interpolation=cv2.INTER_LINEAR)[...,None]; num=num+wh(hi(k),P[k])*q; den=den+q
        y=num/np.maximum(den,1e-5); s=cv2.GaussianBlur(y,(0,0),1.3); s2=cv2.GaussianBlur(y,(0,0),3.2); y=y+(gain-1)*((y-s)*1.2+(s-s2)*.35)
        cv2.imwrite(f'{o}/{j:04d}.png',y.clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
    print(shot,n,'frames',flush=True)
if __name__=='__main__': a=sys.argv; main(a[1],int(a[2]),int(a[3]),int(a[4]))
