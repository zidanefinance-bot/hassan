"""Ek Naam, the key shot: a hand writes the name on the hamper's card.
write.py prep | write.py still t1 t2 ... (seconds since the shot began) | write.py run      -> a/clips/s4/%04d.png (Full HD, camera move included)
needs st/s4p.png (box and blank card), st/arm.png (arm on a plain ground), a/write.json (card corners, pen tip, angle, size)"""
import sys,os,json,glob,cv2,numpy as np
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; sys.path[:0]=[R,R+'a']; import tl
cv2.setNumThreads(2); W,H=1080,1920; MW,MH=1296,2304; FPS=30; N=int(round((tl.S5A-tl.S4)*FPS))+14; w0,w1=tl.W0-tl.S4,tl.W1-tl.S4
C=json.load(open(R+'a/write.json')); cl=lambda x:float(min(1,max(0,x))); ss=lambda x:(lambda y:y*y*(3-2*y))(cl(x))
def hi(src,dst,w,h,mix=.62):
    if not os.path.exists(dst):
        from up import esr
        im=cv2.imread(src); e=cv2.resize(esr(im,2),(w,h),interpolation=cv2.INTER_AREA); b=cv2.resize(im,(w,h),interpolation=cv2.INTER_LANCZOS4).astype(np.float32); cv2.imwrite(dst,(e*mix+b*(1-mix)).clip(0,255).astype(np.uint8))
    return cv2.imread(dst)
def matte():
    """arm cut-out: everything that differs from the plain ground (its slow light fall-off is fitted first)"""
    f=R+'a/arm_rgba.png'
    if os.path.exists(f): return cv2.imread(f,-1)
    im=cv2.imread(R+'st/arm.png'); h,w=im.shape[:2]; x=cv2.cvtColor((im/255.).astype(np.float32),cv2.COLOR_BGR2LAB); yy,xx=np.mgrid[0:h,0:w].astype(np.float32); u,v=xx/w-.5,yy/h-.5; B=np.stack([np.ones_like(u),u,v,u*u,v*v,u*v],-1); ok=(np.hypot(x[...,1],x[...,2])<9)&(x[...,0]>62)&(xx>200)
    for _ in range(8):
        c=[np.linalg.lstsq(B[ok],x[...,k][ok],rcond=None)[0] for k in range(3)]; g=np.stack([B@q for q in c],-1); d=np.abs(x-g).max(2); ok=ok&(d<max(4,np.percentile(d[ok],92)))
    # soft shadows only darken the ground a little and keep its colour: they do not count as arm
    ch=np.hypot(x[...,1],x[...,2]); m=((ch>15)|(x[...,0]<28)).astype(np.uint8); cu=np.zeros_like(m); cv2.fillPoly(cu,[np.int32(C.get('cuff',[[722,196],[776,196],[776,376],[716,376]]))],1); m|=((x[...,0]>74)&(cu>0)).astype(np.uint8); m[:,:300]=0
    for q in C.get('add',[]): cv2.fillPoly(m,[np.int32(q)],1)
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); n,l,st,_=cv2.connectedComponentsWithStats(m); m=(l==1+np.argmax(st[1:,4])).astype(np.uint8); cn,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); m=np.zeros_like(m); cv2.drawContours(m,cn,-1,1,-1)
    for q in C.get('cut',[]): cv2.fillPoly(m,[np.int32(q)],0)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3))); cv2.imwrite(R+'a/arm_m.png',m*255)
    big=hi(R+'st/arm.png',R+'a/arm_hi.png',w*2,h*2,.6); M=cv2.resize(m.astype(np.float32),(w*2,h*2),interpolation=cv2.INTER_CUBIC); M=cv2.GaussianBlur(M,(0,0),1.8); a=np.clip((M-.50)/.38,0,1)
    from scipy import ndimage as nd
    inn=cv2.erode((a>.98).astype(np.uint8),np.ones((3,3),np.uint8),iterations=2)>0; _,(iy,ix)=nd.distance_transform_edt(~inn,return_indices=True); col=np.where(inn[...,None],big,big[iy,ix]).astype(np.float32)
    # the sleeve is nearer to the lens than the pen: let it fall out of focus
    a=a[...,None].astype(np.float32); P=cv2.copyMakeBorder(np.dstack([col*a,a]),40,40,40,40,cv2.BORDER_REPLICATE); wt=np.clip((np.arange(w*2)/2-600)/330,0,1); wt=(wt*wt*(3-2*wt))[None,:,None]; o=np.dstack([col,a*255])
    for sg,k0 in ((3.,.0),(7.,.45)): Q=cv2.GaussianBlur(P,(0,0),sg)[40:-40,40:-40]; q=np.dstack([Q[...,:3]/np.maximum(Q[...,3:],1e-3),Q[...,3:]*255]); k=np.clip((wt-k0)/.5,0,1); o=o*(1-k)+q*k
    o=o.clip(0,255).astype(np.uint8); cv2.imwrite(f,o); return o
def strokes():
    """the name split into pen strokes in writing order: list of (mask, x-right, x-left, path of the pen in text pixels, seconds, dots?)"""
    t=cv2.imread(R+'tx/nm.png',-1)[...,3].astype(np.float32)/255; ys,xs=np.where(t>.2); t=t[ys.min()-4:ys.max()+5,xs.min()-4:xs.max()+5]; n,l,s,c=cv2.connectedComponentsWithStats((t>.35).astype(np.uint8),connectivity=8)
    P=[dict(i=i,x0=s[i,0],x1=s[i,0]+s[i,2],y0=s[i,1],y1=s[i,1]+s[i,3],a=s[i,4],c=c[i]) for i in range(1,n) if s[i,4]>40]; dg=lambda p:np.hypot(p['x1']-p['x0'],p['y1']-p['y0']); big=sorted([p for p in P if dg(p)>=85],key=lambda p:-p['x1']); dots=[p for p in P if dg(p)<85]; O=[]
    lab=cv2.dilate(l.astype(np.uint16),np.ones((5,5),np.uint8)).astype(np.int32)              # soft edges belong to their stroke
    for p in big: p['d']=[]
    for d in dots: min(big,key=lambda p:abs(p['c'][0]-d['c'][0]) if not p['x0']-6<=d['c'][0]<=p['x1']+6 else 0)['d'].append(d)
    for p in big:
        m=(l==p['i']); X=np.arange(p['x1']-1,p['x0']-1,-1); y=np.array([np.where(m[:,x])[0].mean() if m[:,x].any() else np.nan for x in X]); y=np.interp(np.arange(len(y)),np.where(~np.isnan(y))[0],y[~np.isnan(y)]); O.append(dict(id=[p['i']],x1=p['x1'],x0=p['x0'],px=X,py=cv2.GaussianBlur(y.reshape(-1,1).astype(np.float32),(0,0),3).ravel(),w=.7+len(X)/95.,dot=0))
        for d in sorted(p['d'],key=lambda d:(round(d['c'][1]/40),-d['c'][0])): O.append(dict(id=[d['i']],x1=d['x1'],x0=d['x0'],px=np.array([d['c'][0]]),py=np.array([d['c'][1]]),w=.30,dot=1))
    return t,lab,O
class Shot:
    def __init__(s):
        s.bg=hi(R+'st/s4p.png',R+'a/s4p_hi.png',MW,MH).astype(np.float32); K=MW/576; s.arm=matte(); s.t,s.lab,s.O=strokes(); th,tw=s.t.shape; Q=np.float32(C['card'])*K
        w=(np.linalg.norm(Q[1]-Q[0])+np.linalg.norm(Q[2]-Q[3]))/2; h=(np.linalg.norm(Q[3]-Q[0])+np.linalg.norm(Q[2]-Q[1]))/2*C.get('tall',1.); k=min(w*C.get('fill',.74)/tw,h*.72/th); s.k=k; ox,oy=(w-tw*k)/2+C.get('dx',0)*w,(h-th*k)/2+C.get('dy',0)*h
        s.M=cv2.getPerspectiveTransform(np.float32([[0,0],[w,0],[w,h],[0,h]]),Q)@np.array([[k,0,ox],[0,k,oy],[0,0,1]]); s.tt=[]; T=sum(o['w'] for o in s.O); u=0.
        for o in s.O: a=u; u+=o['w']/T; s.tt.append((a,a+(u-a)*(.78 if not o['dot'] else .55),u))
        r=np.random.default_rng(4); s.ink=cv2.resize(r.uniform(.80,1.,(th//26+2,tw//26+2)).astype(np.float32),(tw,th),interpolation=cv2.INTER_CUBIC); s.map=lambda x,y:(lambda q:q[:2]/q[2])(s.M@np.array([x,y,1.])); s.path=[s.pen(i/FPS) for i in range(N+8)]
        P=np.array([[p[0],p[1],p[2]] for p in s.path],np.float32); g=np.exp(-.5*(np.arange(-3,4)/.85)**2); g/=g.sum(); s.P=np.stack([np.convolve(np.pad(P[:,k],3,mode='edge'),g,'valid') for k in range(3)],1)
    def pen(s,t):
        """where the tip is (picture px) and how high it is lifted 0..1"""
        O=s.O; first=s.map(O[0]['px'][0],O[0]['py'][0]); last=s.map(O[-1]['px'][-1],O[-1]['py'][-1]); far=np.array(C.get('from',[720,900]),float); near=np.array(C.get('from_in',[300,360]),float)
        if t<w0: e=1-ss(t/w0*.98+.02); return (*(first+near*e+np.array([0,-14])*np.sin(np.pi*cl(t/w0))),.0+1.*cl((w0-t)/.18))
        if t>w1: e=cl((t-w1-.05)/.98); return (*(last+far*(e**1.75)*1.25+np.array([6,-26])*ss((t-w1)/.2)),cl((t-w1)/.16))
        u=(t-w0)/(w1-w0)
        for o,(a,b,c),j in zip(O,s.tt,range(len(O))):
            if u<=c or j==len(O)-1:
                q=(u-a)/(b-a)
                if q<=1: k=int(cl(q)*(len(o['px'])-1)); return (*s.map(o['px'][k],o['py'][k]),0.)
                n=O[min(j+1,len(O)-1)]; e=ss((u-b)/max(c-b,1e-6)); A=s.map(o['px'][-1],o['py'][-1]); B=s.map(n['px'][0],n['py'][0]); return (*(A+(B-A)*e),.45*np.sin(np.pi*e))
    def written(s,t):
        u=(t-w0)/(w1-w0); m=np.zeros_like(s.t)
        if u<=0: return m
        for o,(a,b,c) in zip(s.O,s.tt):
            if u<a: break
            q=cl((u-a)/(b-a)); sel=(s.lab==o['id'][0]); 
            if q<1 and not o['dot']: x=o['x1']-(o['x1']-o['x0'])*q; X=np.arange(m.shape[1])[None]; m+=sel*np.clip((X-x)/5+.5,0,1)
            else: m+=sel*(1. if q>=1 else ss(q*1.6))
        return np.minimum(m,1)*s.t
    def shot(s,i,n=5):
        """one film frame: a fast hand is blurred like with a real shutter"""
        v=np.linalg.norm(s.P[min(i+1,len(s.P)-1),:2]-s.P[i,:2])
        if v<16: return s.frame(i/FPS)
        n=int(np.clip(v/9,3,9)); return sum(s.frame((i+.55*(j+.5)/n-.275)/FPS) for j in range(n))/n
    def frame(s,t,cam=True):
        X=s.bg.copy(); a=(s.written(t)*s.ink*255).astype(np.uint8); m=cv2.warpPerspective(a,np.diag([2.,2.,1.])@s.M,(MW*2,MH*2),flags=cv2.INTER_AREA); m=cv2.resize(m,(MW,MH),interpolation=cv2.INTER_AREA).astype(np.float32)/255; m=cv2.GaussianBlur(m,(0,0),.7)[...,None]*C.get('ink',.92)
        lum=X.mean(2,keepdims=True)/255; X=X*(1-m)+np.array(C.get('ink_bgr',[46,30,26]),np.float32)*(.45+.75*lum)*m
        i=t*FPS; j=int(np.clip(i,0,len(s.P)-2)); f=float(np.clip(i-j,0,1)); px,py,lf=s.P[j]*(1-f)+s.P[j+1]*f; tx,ty=np.array(C['tip'],float)*2; sc=C.get('size',1.)/2*(1+.03*lf); th=np.deg2rad(C.get('angle',35)+1.2*np.sin(t*3.1)+lf*2)
        def A(dx=0,dy=0,rot=0.): c_,s_=np.cos(th+rot)*sc,np.sin(th+rot)*sc; return np.float32([[c_,-s_,px+dx-(c_*tx-s_*ty)],[s_,c_,py+dy-(s_*tx+c_*ty)]])
        al=s.arm[...,3]; sh=cv2.warpAffine(al,A(9+46*lf,8+40*lf,C.get('shrot',.07)),(MW,MH),flags=cv2.INTER_AREA).astype(np.float32)/255; q=cv2.resize(sh,(MW//3,MH//3),interpolation=cv2.INTER_AREA); sh=cv2.resize(cv2.GaussianBlur(q,(0,0),4.5+5*lf),(MW,MH),interpolation=cv2.INTER_LINEAR)[...,None]; X=X*(1-sh*np.array([.40,.46,.50],np.float32)*C.get('shadow',1.))
        k=A(); c=cv2.warpAffine(s.arm[...,:3],k,(MW,MH),flags=cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE).astype(np.float32); al=cv2.warpAffine(al,k,(MW,MH),flags=cv2.INTER_AREA).astype(np.float32)[...,None]/255; c=((c/255)**C.get('gamma',1.))*255*np.array(C.get('gain',[1,1,1]),np.float32); y=c@np.array([.11,.59,.30],np.float32); c=y[...,None]+(c-y[...,None])*C.get('sat',1.); X=X*(1-al)+c*al
        if not cam: return X
        u=cl(t/(N/FPS)); z=MW/W/(1.0+C.get('push',.20)*(u*.45+ss(u)*.55)); cx,cy=np.array(C.get('look',[288,470]),float)*MW/576; hx=2.6*np.sin(t*1.7)+1.4*np.sin(t*3.3+1); hy=2.2*np.sin(t*1.3+2)+1.2*np.sin(t*2.9); vw,vh=W*z,H*z; x0=np.clip(cx-vw*(cx/MW)+hx,0,MW-vw); y0=np.clip(cy-vh*(cy/MH)+hy,0,MH-vh)
        return cv2.warpAffine(X,np.float32([[z,0,x0],[0,z,y0]]),(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
if __name__=='__main__':
    c=sys.argv[1]
    if c=='prep': hi(R+'st/s4p.png',R+'a/s4p_hi.png',MW,MH); matte(); sys.exit()
    S=Shot()
    if c=='still':
        for a in sys.argv[2:]: cv2.imwrite(R+f'a/pv/w{a}.jpg',S.frame(float(a)).clip(0,255).astype(np.uint8),[1,93])
    else:
        os.makedirs(R+'a/clips/s4',exist_ok=True); a,b=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,N)
        for i in range(a,min(b,N)): cv2.imwrite(R+f'a/clips/s4/{i:04d}.png',S.shot(i).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
