"""For a shot where the person really acts (turns, looks up): the clip's own frames, with the colours of the still, sharpened, in smooth slow motion.
acted.py shot still n_out W H      reads clips/<shot>_f (best decoder) -> clips/<shot>_col (colour), _es (sharp), _r (slow motion), _h (final)      env T0 T1 MIX TH STEP"""
import sys,os,glob,numpy as np,cv2
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; sys.path.insert(0,R); E=lambda k,d: float(os.environ.get(k,d)); TH=int(E('TH',2)); cv2.setNumThreads(TH); sys.argv_=sys.argv
from live3 import crop,ss,g_,gray
def colour(shot,still):
    """second-order colour map clip -> still, learned on points that match, slowly changing over the clip"""
    f=sorted(glob.glob(f'{R}clips/{shot}_f/*.png')); T=[cv2.imread(x).astype(np.float32) for x in f]; h,w=T[0].shape[:2]; S=crop(cv2.imread(f'{R}st/{still}.png'),w,h,cv2.INTER_AREA).astype(np.float32); yy,xx=np.mgrid[0:h,0:w].astype(np.float32); cl=cv2.createCLAHE(2.5,(6,10))
    D=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); D.setFinestScale(0); D.setGradientDescentIterations(20); rm=lambda a,F: cv2.remap(a,xx+F[...,0],yy+F[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); gS=cl.apply(gray(S)); F=np.zeros((h,w,2),np.float32); gp=None; AA=[]; BB=[]; rng=np.random.default_rng(3)
    ft=lambda x: np.concatenate([np.ones_like(x[:,:1]),x,x*x,x[:,[0]]*x[:,[1]],x[:,[1]]*x[:,[2]],x[:,[0]]*x[:,[2]]],1)
    for k,t in enumerate(T):
        g=cl.apply(gray(t))
        if gp is not None: a=D.calc(g,gp,None); F=a+rm(F,a)
        gp=g; r=D.calc(g,rm(gS,F),None); n=np.linalg.norm(r,axis=2,keepdims=True); r=r*np.minimum(1,3/np.maximum(n,1e-3)); F=r+rm(F,r); F=cv2.GaussianBlur(F,(0,0),4)
        A,B=g.astype(np.float32),rm(gS,F).astype(np.float32); ma,mb=g_(A,4),g_(B,4); n=(g_(A*B,4)-ma*mb)/np.sqrt(np.maximum(g_(A*A,4)-ma*ma,0)*np.maximum(g_(B*B,4)-mb*mb,0)+60.); c=ss(n,.45,.85)
        ys,xs=np.nonzero(c>.3); i=rng.permutation(len(ys))[:12000]; ys,xs=ys[i],xs[i]; x=cv2.GaussianBlur(t,(0,0),2.5)[ys,xs]/255; y=cv2.GaussianBlur(rm(S,F),(0,0),2.5)[ys,xs]/255; W=c[ys,xs][:,None]; X=ft(x); AA.append((X*W).T@X); BB.append((X*W).T@y)
        if k%16==0: print('colour',k,'matched',round(float((c>.3).mean()),2),flush=True)
    AA,BB=np.stack(AA),np.stack(BB); K=len(T); os.makedirs(f'{R}clips/{shot}_col',exist_ok=True); reg=np.diag([1,1,1,1]+[60.]*6).astype(np.float64); I0=np.zeros((10,3)); I0[1:4]=np.eye(3)
    for k,t in enumerate(T):
        kk=min(k,int(E('JMAX',K))); q=np.exp(-((np.arange(K)-kk)/min(6.,.8+.7*kk))**2)+.02*min(1,k/4); q=q*(np.arange(K)<=max(int(E('JMAX',K)),1)); A=np.tensordot(q,AA,1)+reg*40; B=np.tensordot(q,BB,1)+reg@I0*40; C=np.linalg.solve(A,B); o=(ft(t.reshape(-1,3)/255)@C).reshape(h,w,3)*255; e=1-(1-E('STR',1))*min(1,k/10); hl=E('HL',.0)*ss(t.max(2)/255,.80,.98)*ss(t.min(2)/255,.45,.75); e=(e*(1-cv2.GaussianBlur(hl.astype(np.float32),(0,0),2)))[...,None] if E('HL',0) else e; o=t+(o-t)*e; cv2.imwrite(f'{R}clips/{shot}_col/{k:04d}.png',o.clip(0,255).astype(np.uint8))
def sharp(shot,W,H,mix):
    from up import esr
    o=f'{R}clips/{shot}_es'; os.makedirs(o,exist_ok=True)
    for p in sorted(glob.glob(f'{R}clips/{shot}_col/*.png')):
        q=f'{o}/{os.path.basename(p)}'
        if os.path.exists(q): continue
        a=cv2.imread(p); e=cv2.resize(esr(a,TH),(W,H),interpolation=cv2.INTER_AREA); b=cv2.resize(a,(W,H),interpolation=cv2.INTER_CUBIC).astype(np.float32); cv2.imwrite(q,(e*mix+b*(1-mix)).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
def slow(shot,n,W,H):
    import rife; c=sorted(glob.glob(f'{R}clips/{shot}_col/*.png')); K=len(c); t0,t1=E('T0',0),E('T1',K-1); x_=np.linspace(0,1,n); z_=E('EASE',0); ts=t0+(t1-t0)*((1-z_)*x_+z_*(1-(1-x_)**2)); rd=f'{R}clips/{shot}_r'; os.makedirs(rd,exist_ok=True); [os.remove(x) for x in glob.glob(rd+'/*.png')]; rife.main(f'{R}clips/{shot}_col',rd,n,t0,t1,TH,ts); print('slow motion ready',flush=True)
    o=f'{R}clips/{shot}_h'; os.makedirs(o,exist_ok=True); [os.remove(x) for x in glob.glob(o+'/*.png')]; es=sorted(glob.glob(f'{R}clips/{shot}_es/*.png')); D=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); D.setFinestScale(0); h,w=cv2.imread(c[0]).shape[:2]; YY,XX=np.mgrid[0:H,0:W].astype(np.float32); up=lambda a: cv2.resize(a.astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC)
    Q={}
    def res(k):
        if k not in Q:
            a=cv2.imread(c[k]); Q[k]=(gray(a),cv2.imread(es[k]).astype(np.float32)-up(a))
            for z in [z for z in Q if z<k-1]: del Q[z]
        return Q[k]
    for j,t in enumerate(ts):
        a=cv2.imread(f'{rd}/{j:04d}.png'); g=gray(a); i=min(int(t),K-2); u=t-i; v=0
        for k,z in ((i,1-u),(i+1,u)):
            if z<.02: continue
            gk,rk=res(k); fl=D.calc(g,gk,None); fl=up(cv2.GaussianBlur(fl,(0,0),1))*np.float32([W/w,H/h]); v=v+z*cv2.remap(rk,XX+fl[...,0],YY+fl[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        cv2.imwrite(f'{o}/{j:04d}.png',(up(a)+v*(1/max(np.hypot(1-u,u),.707))**.6).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
    print(shot,n,'frames')
if __name__=='__main__':
    a=sys.argv; st=os.environ.get('STEP','csm'); W,H=int(a[4]),int(a[5])
    if 'c' in st: colour(a[1],a[2])
    if 'k' in st:
        x0,x1,y0,y1=(int(v) for v in os.environ['CROP'].split(','))
        for p in glob.glob(f'{R}clips/{a[1]}_col/*.png'): cv2.imwrite(p,cv2.imread(p)[y0:y1,x0:x1])
    if 's' in st: sharp(a[1],W,H,E('MIX',.6))
    if 'm' in st: slow(a[1],int(a[3]),W,H)
