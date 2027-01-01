"""Living photo in two layers. The clip only tells how the people move; every pixel comes from the Full HD still.
people layer (matte) moves with a smooth field, the background stands still behind it, with the strip behind the people filled in.
live3.py shot still n_out [W H]   reads clips/<shot>_q, hi/<shot>.png, st/<still>.png, r/<still>_{d.npy,m.png}, a/held.json -> clips/<shot>_h
env: AMP SG CAP CX CY ST T0 T1 REUSE TH"""
import sys,os,glob,json,numpy as np,cv2
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; E=lambda k,d: float(os.environ.get(k,d)); cv2.setNumThreads(int(E('TH',3))); AMP,SG,CAP,CX,CY=E('AMP',1.05),E('SG',10),E('CAP',16),E('CX',5),E('CY',1.5)
ss=lambda x,a,b: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); gray=lambda x: cv2.cvtColor(x.clip(0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY); g_=lambda x,s: cv2.GaussianBlur(x.astype(np.float32),(0,0),s)
def crop(a,w,h,i=cv2.INTER_CUBIC):
    h0,w0=a.shape[:2]; k=max(w/w0,h/h0); q=cv2.resize(a,(round(w0*k),round(h0*k)),interpolation=i); y,x=(q.shape[0]-h)//2,(q.shape[1]-w)//2; return q[y:y+h,x:x+w]
def maps(still):
    """depth and people matte in still size; things the people hold (a/held.json: rectangles + depth limit) join the people"""
    im=cv2.imread(f'{R}st/{still}.png'); h,w=im.shape[:2]; d=cv2.resize(np.load(f'{R}r/{still}_d.npy'),(w,h),interpolation=cv2.INTER_CUBIC).clip(0,1); m=cv2.imread(f'{R}r/{still}_m.png',0).astype(np.float32)/255
    for x0,x1,y0,y1,lim in json.load(open(R+'a/held.json')).get(still,[]):
        z=np.zeros_like(m); z[y0:y1,x0:x1]=1; z=g_(z,2)*ss(cv2.erode(d,np.ones((3,3))),lim-.03,lim+.03); m=np.maximum(m,z)
    m=np.maximum(m,cv2.morphologyEx(m,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))*ss(d,.25,.45)); n,l,s,_=cv2.connectedComponentsWithStats((m>.4).astype(np.uint8))
    for i in range(1,n):
        if s[i,4]<900: m[cv2.dilate((l==i).astype(np.uint8),np.ones((9,9),np.uint8))>0]=0
    return im,d,m
def fields(shot,still,Z=4):
    f=sorted(glob.glob(f'{R}clips/{shot}_q/*.png')); h,w=cv2.imread(f[0]).shape[:2]; im,d,m=maps(still); S1=crop(im,w,h,cv2.INTER_AREA).astype(np.float32); M1=crop(m,w,h).clip(0,1)
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); cl=cv2.createCLAHE(2.5,(6,10)); mk=lambda it: (lambda D:(D.setFinestScale(0),D.setGradientDescentIterations(it),D)[-1])(cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)); D1,D2=mk(20),mk(25)
    rm=lambda a,F: cv2.remap(a,xx+F[...,0],yy+F[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); gS=cl.apply(gray(S1)); F=np.zeros((h,w,2),np.float32); gp=None; out=[]; cams=[]
    for k,p in enumerate(f):
        g=cl.apply(gray(cv2.imread(p)))
        if gp is not None: a=D1.calc(g,gp,None); F=a+rm(F,a)
        gp=g; r=D2.calc(g,rm(gS,F),None); n=np.linalg.norm(r,axis=2,keepdims=True); raw=r*np.minimum(1,3/np.maximum(n,1e-3)); raw=raw+rm(F,raw)
        A,B=g.astype(np.float32),rm(gS,raw).astype(np.float32); ma,mb=g_(A,3.2),g_(B,3.2); va,vb=g_(A*A,3.2)-ma*ma,g_(B*B,3.2)-mb*mb; n=(g_(A*B,3.2)-ma*mb)/np.sqrt(np.maximum(va,0)*np.maximum(vb,0)+900.)
        c=ss(n,.25,.75)*ss(np.maximum(vb,0),30,300)+.004; pk=rm(M1,raw)
        bg=(pk<.05)&(c>.5); ys,xs=np.nonzero(bg); i=np.random.default_rng(1).permutation(len(ys))[:5000]; P=np.stack([xs[i],ys[i]],1).astype(np.float32); Q=P+raw[ys[i],xs[i]]
        M=cv2.estimateAffinePartial2D(P,Q,ransacReprojThreshold=1.2)[0] if len(i)>60 else None; M=np.float32([[1,0,0],[0,1,0]]) if M is None or abs(np.hypot(M[0,0],M[1,0])-1)>.15 else M.astype(np.float32)
        cams.append(M); G=np.stack([M[0,0]*xx+M[0,1]*yy+M[0,2]-xx,M[1,0]*xx+M[1,1]*yy+M[1,2]-yy],2); own=raw-G; gate=np.exp(-(np.linalg.norm(own,axis=2)/CAP)**4).astype(np.float32)
        sm=lambda v,q,s,l: g_(v*q[...,None],s)/(g_(q,s)[...,None]+l); wp=c*gate*ss(pk,.5,.95)+1e-6; wb=c*gate*(1-pk)+1e-6
        o=sm(own,wp,SG*4,1e-5)                                                     # whole body first, then head, hands, face; odd patches are left out
        for q_,kp,lim in ((SG*2,.10,9),(SG,.16,6.5),(SG*.6,.30,4.5)): wq=wp*np.exp(-(np.linalg.norm(own-o,axis=2)/lim)**2).astype(np.float32); o=(g_(own*wq[...,None],q_)+kp*o)/(g_(wq,q_)[...,None]+kp)
        o=o.astype(np.float32); near=cv2.GaussianBlur(cv2.dilate(pk,np.ones((9,9))),(0,0),3)[...,None]; F=(G+o*near+(1-near)*sm(own,wb,SG*1.5,.05)).astype(np.float32)
        I=cv2.invertAffineTransform(M); X=(I[0,0]*xx+I[0,1]*yy+I[0,2]).astype(np.float32); Y=(I[1,0]*xx+I[1,1]*yy+I[1,2]).astype(np.float32); Fs=cv2.remap(o,X,Y,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); out.append(cv2.resize(Fs,(w//Z,h//Z),interpolation=cv2.INTER_AREA))
        if k%16==0: q=np.linalg.norm(Fs,axis=2)[M1>.5]; print(k,'match',round(float(c[pk>.5].mean()),2),'people move',round(float(q.mean()),2),'most',round(float(np.quantile(q,.99)),2),'camera',[round(float(x),3) for x in M.ravel()],flush=True)
    np.save(f'{R}clips/{shot}_c.npy',np.stack(cams)); V=np.stack(out); V[0]=0; s=E('ST',1.3); q=int(4*s); ker=np.exp(-np.arange(-q,q+1)**2/(2*s*s)); ker/=ker.sum(); p=np.concatenate([-V[q:0:-1],V,np.stack([2*V[-1]-V[-1-i] for i in range(1,q+1)])]); return np.stack([np.tensordot(ker,p[i:i+2*q+1],1) for i in range(len(V))]).astype(np.float32),w,h
def plate(S,m):
    """the still without people: nearest background flows in from the edge"""
    H,W=m.shape; z=2; s=cv2.resize(S,(W//z,H//z),interpolation=cv2.INTER_AREA); w=cv2.resize((cv2.dilate(m,np.ones((11,11),np.uint8))<.02).astype(np.float32),(W//z,H//z),interpolation=cv2.INTER_AREA); w=(w>.99).astype(np.float32); o=np.zeros_like(s); have=np.zeros((H//z,W//z,1),np.float32)
    for q in (2,4,8,16,32,64,128):
        b=g_(w,q)[...,None]; v=g_(s*w[...,None],q)/np.maximum(b,1e-5); t=ss(b,.02,.14)*(1-have); o+=v*t; have+=t
    o/=np.maximum(have,1e-4); k=cv2.GaussianBlur(w,(0,0),1.5)[...,None]; k=k*(w[...,None]); o=o*(1-k)+s*k; B=cv2.resize(o,(W,H),interpolation=cv2.INTER_CUBIC); out=cv2.GaussianBlur((cv2.dilate(m,np.ones((9,9),np.uint8))<.02).astype(np.float32),(0,0),1.2)[...,None]; return B*(1-out)+S*out
class Street:
    """a part of the far background that really moves (someone walking by) comes from the clip: steadied, without the main people, in the still's colours"""
    def __init__(s,shot,still,S,m,K,w,h):
        c=json.load(open(R+'a/street.json')).get(shot); s.on=c is not None and not E('NOST',0)
        if not s.on: return
        s.f=sorted(glob.glob(f'{R}clips/{c["src"]}/*.png')); s.r=c['rect']; s.K=K; s.C=np.load(f'{R}clips/{shot}_c.npy'); s.w,s.h=w,h; s.W,s.H=S.shape[1],S.shape[0]; s.blur=c.get('blur',1.2); x0,x1,y0,y1=s.r; s.S=cv2.resize(S,(w,h),interpolation=cv2.INTER_AREA); s.m=cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA)
        k=np.zeros((h,w),np.float32); k[y0:y1,x0:x1]=1; f=c.get('soft',7); k=cv2.copyMakeBorder(k,40,40,40,40,cv2.BORDER_REPLICATE); s.k=cv2.resize(cv2.GaussianBlur(k,(0,0),f)[40:-40,40:-40],(s.W,s.H),interpolation=cv2.INTER_LINEAR)[...,None]; z=(s.m<.02); z[:y0]=0; z[y1:]=0; z[:,:x0]=0; z[:,x1:]=0; s.z=z; s.ref=[s.S[z].mean(0),s.S[z].std(0)]; s.pl=plate(np.repeat(cv2.resize(s.S,(w*2,h*2)),1,2),cv2.resize(s.m,(w*2,h*2)))
    def __call__(s,b,t,mk):
        u=t/(s.K-1)*(len(s.f)-1); i=min(int(u),len(s.f)-2); a=cv2.imread(s.f[i]).astype(np.float32)*(1-u+i)+cv2.imread(s.f[i+1]).astype(np.float32)*(u-i); i=min(int(t),s.K-2); M=s.C[i]*(1-t+i)+s.C[i+1]*(t-i); a=cv2.warpAffine(a,M,(s.w,s.h),flags=cv2.INTER_LINEAR|0,borderMode=cv2.BORDER_REPLICATE) if 0 else cv2.remap(a,*inv(M,s.w,s.h),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        q=cv2.resize(mk,(s.w,s.h),interpolation=cv2.INTER_AREA); q=np.maximum(q,s.m); z=s.z&(q<.02); a=(a-a[z].mean(0))/np.maximum(a[z].std(0),1)*s.ref[1]+s.ref[0]; x0,x1,y0,y1=s.r; X1=min(s.w,x1+60); Y0,Y1=max(0,y0-30),min(s.h,y1+30)
        X0=max(0,x0-30); ca=a[Y0:Y1,X0:X1]; cq=cv2.dilate(q,np.ones((7,7),np.uint8))[Y0:Y1,X0:X1]; sz=(ca.shape[1]*2//2*2,ca.shape[0]*2//2*2); g=plate(cv2.resize(ca.astype(np.float32),sz,interpolation=cv2.INTER_CUBIC),cv2.resize(cq,sz)); kx,ky=s.W/s.w,s.H/s.h; px0,px1,py0,py1=round(X0*kx),round(X1*kx),round(Y0*ky),round(Y1*ky)
        g=cv2.GaussianBlur(cv2.resize(g,(px1-px0,py1-py0),interpolation=cv2.INTER_CUBIC),(0,0),s.blur); e=s.k[py0:py1,px0:px1]*min(1,t/1.5); b=b.copy(); b[py0:py1,px0:px1]=b[py0:py1,px0:px1]*(1-e)+g*e; return b
def inv(M,w,h):
    """where in the clip frame a steady picture point is found"""
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); I=cv2.invertAffineTransform(M.astype(np.float32)); return (I[0,0]*xx+I[0,1]*yy+I[0,2]).astype(np.float32),(I[1,0]*xx+I[1,1]*yy+I[1,2]).astype(np.float32)
def main(shot,still,n,W=1080,H=1920):
    vf=f'{R}clips/{shot}_v.npy'
    if E('REUSE',0): V=np.load(vf).astype(np.float32); h,w=V.shape[1]*4,V.shape[2]*4
    else: V,w,h=fields(shot,still); np.save(vf,V.astype(np.float16))
    S=cv2.imread(f'{R}hi/{shot}.png'); S=(cv2.resize(S,(W,H),interpolation=cv2.INTER_AREA) if S.shape[:2]!=(H,W) else S).astype(np.float32); im,d,m=maps(still); m=crop(m,W,H).clip(0,1).astype(np.float32); m=ss(m,.04,.96).astype(np.float32); d=crop(d,W,H).clip(0,1).astype(np.float32)
    B=plate(S,m); df=float(np.median(d[m>.9])); db=cv2.resize(plate(np.repeat(d[...,None],3,2)*255,m),(W,H))[...,0]/255; db=g_(np.minimum(db,df),9)-.5; al=m[...,None]; P=np.clip(S-(1-al)*B,0,None)     # people without their background
    cv2.imwrite(f'{R}clips/{shot}_plate.jpg',B.clip(0,255).astype(np.uint8)); o=f'{R}clips/{shot}_h'; os.makedirs(o,exist_ok=True)
    for g in glob.glob(o+'/*.png'): os.remove(g)
    st=Street(shot,still,S,m,len(V),w,h)
    YY,XX=np.mgrid[0:H,0:W].astype(np.float32); K=len(V); t0,t1=E('T0',0),E('T1',K-1)
    for j,t in enumerate(np.linspace(t0,t1,n)):
        i=min(int(t),K-2); u=t-i; p=[V[max(0,min(K-1,i+a))] for a in (-1,0,1,2)]; v=.5*((2*p[1])+(p[2]-p[0])*u+(2*p[0]-5*p[1]+4*p[2]-p[3])*u*u+(3*p[1]-p[0]-3*p[2]+p[3])*u**3); v=cv2.resize(v.astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC)*AMP
        e=j/max(n-1,1)*2-1; ax,ay=float(CX*e),float(CY*np.sin(e*1.6)); x,y=(XX+v[...,0]*W/w+(df-.5)*ax).astype(np.float32),(YY+v[...,1]*H/h+(df-.5)*ay).astype(np.float32)
        b=cv2.remap(B,(XX+db*ax).astype(np.float32),(YY+db*ay).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT_101); q=cv2.remap(P,x,y,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); a=cv2.remap(m,x,y,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[...,None]
        if st.on: b=st(b,t,a[...,0])
        cv2.imwrite(f'{o}/{j:04d}.png',(q+(1-a)*b).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
    print(shot,n,'frames, people depth',round(df,2))
if __name__=='__main__': a=sys.argv; main(a[1],a[2],int(a[3]),*(int(x) for x in a[4:6]))
